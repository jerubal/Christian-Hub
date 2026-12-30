import { createHmac, timingSafeEqual } from 'node:crypto';

export type PaymentProviderName = 'stripe' | 'chapa';

export type NormalizedWebhookEvent =
  | {
      type: 'payment.succeeded';
      provider: PaymentProviderName;
      provider_tx_id: string;
      order_id: string;
      amount_cents: number;
      currency: string;
    }
  | {
      type: 'payment.failed';
      provider: PaymentProviderName;
      provider_tx_id: string;
      order_id: string;
    }
  | {
      type: 'payment.refunded';
      provider: PaymentProviderName;
      provider_tx_id: string;
      order_id: string;
    };

export interface PaymentProviderAdapter {
  readonly name: PaymentProviderName;
  verifyWebhookSignature(rawBody: string, signatureHeader: string, secret: string, nowUnixSec?: number): boolean;
  parseWebhookEvent(rawBody: string): NormalizedWebhookEvent | null;
}

export function safeEqualHex(expectedHex: string, actualHex: string): boolean {
  const a = Buffer.from(expectedHex.trim().toLowerCase(), 'utf8');
  const b = Buffer.from(actualHex.trim().toLowerCase(), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Stripe webhook adapter (HMAC-SHA256 `t=...,v1=...` with 300s replay tolerance).
 */
export class StripeAdapter implements PaymentProviderAdapter {
  readonly name = 'stripe' as const;

  verifyWebhookSignature(
    rawBody: string,
    signatureHeader: string,
    secret: string,
    nowUnixSec = Math.floor(Date.now() / 1000)
  ): boolean {
    if (!secret || !signatureHeader) return false;
    const parts = new Map<string, string[]>();
    for (const segment of signatureHeader.split(',')) {
      const idx = segment.indexOf('=');
      if (idx === -1) continue;
      const key = segment.slice(0, idx).trim();
      const val = segment.slice(idx + 1).trim();
      parts.set(key, [...(parts.get(key) ?? []), val]);
    }
    const tsRaw = parts.get('t')?.[0];
    const sigs = parts.get('v1') ?? [];
    if (!tsRaw || sigs.length === 0) return false;
    const ts = Number(tsRaw);
    if (!Number.isFinite(ts) || Math.abs(nowUnixSec - ts) > 300) return false;

    const expected = createHmac('sha256', secret)
      .update(`${tsRaw}.${rawBody}`, 'utf8')
      .digest('hex');

    return sigs.some((sig) => safeEqualHex(expected, sig));
  }

  parseWebhookEvent(rawBody: string): NormalizedWebhookEvent | null {
    const evt = JSON.parse(rawBody) as {
      id?: string;
      type?: string;
      data?: {
        object?: {
          id?: string;
          amount_total?: number;
          currency?: string;
          metadata?: { order_id?: string };
        };
      };
    };
    const obj = evt.data?.object;
    const orderId = obj?.metadata?.order_id;
    const txId = obj?.id ?? evt.id;
    if (!orderId || !txId) return null;

    if (evt.type === 'checkout.session.completed' || evt.type === 'payment_intent.succeeded') {
      return {
        type: 'payment.succeeded',
        provider: 'stripe',
        provider_tx_id: txId,
        order_id: orderId,
        amount_cents: Number(obj?.amount_total ?? 0),
        currency: String(obj?.currency ?? 'USD').toUpperCase(),
      };
    }
    if (evt.type === 'charge.refunded') {
      return { type: 'payment.refunded', provider: 'stripe', provider_tx_id: txId, order_id: orderId };
    }
    if (evt.type === 'payment_intent.payment_failed') {
      return { type: 'payment.failed', provider: 'stripe', provider_tx_id: txId, order_id: orderId };
    }
    return null;
  }
}

/**
 * Chapa webhook adapter (ETB / mobile money, HMAC-SHA256 `x-chapa-signature`).
 */
export class ChapaAdapter implements PaymentProviderAdapter {
  readonly name = 'chapa' as const;

  verifyWebhookSignature(rawBody: string, signatureHeader: string, secret: string): boolean {
    if (!secret || !signatureHeader) return false;
    const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
    return safeEqualHex(expected, signatureHeader);
  }

  parseWebhookEvent(rawBody: string): NormalizedWebhookEvent | null {
    const payload = JSON.parse(rawBody) as {
      event?: string;
      status?: string;
      reference?: string;
      tx_ref?: string;
      amount?: string | number;
      currency?: string;
      meta?: { order_id?: string };
    };
    const txId = payload.reference ?? payload.tx_ref;
    const orderId = payload.meta?.order_id;
    if (!txId || !orderId) return null;

    const status = (payload.status ?? payload.event ?? '').toLowerCase();
    if (status === 'success' || status === 'charge.success') {
      return {
        type: 'payment.succeeded',
        provider: 'chapa',
        provider_tx_id: txId,
        order_id: orderId,
        amount_cents: Math.round(Number(payload.amount ?? 0) * 100),
        currency: String(payload.currency ?? 'ETB').toUpperCase(),
      };
    }
    if (status.includes('refund')) {
      return { type: 'payment.refunded', provider: 'chapa', provider_tx_id: txId, order_id: orderId };
    }
    if (status.includes('fail')) {
      return { type: 'payment.failed', provider: 'chapa', provider_tx_id: txId, order_id: orderId };
    }
    return null;
  }
}
