import { createHash } from 'node:crypto';
import type { PaymentProviderAdapter, PaymentProviderName } from './providers.js';
import { MAX_SIGNED_PDF_TTL_SEC, presignR2GetUrl, type R2SignerConfig } from './r2-signer.js';

export interface CommerceStore {
  hasActiveEntitlement(userId: string, bookId: string): Promise<boolean>;
  getPaidBookObjectKey(bookId: string): Promise<string | null>;
  fulfillOrder(input: {
    order_id: string;
    provider: PaymentProviderName;
    provider_tx_id: string;
    webhook_hash: string;
  }): Promise<boolean>; // false if already processed (idempotent)
  revokeOrder(orderId: string, reason: string): Promise<void>;
}

export async function handlePaymentWebhook(input: {
  adapter: PaymentProviderAdapter;
  rawBody: string;
  signatureHeader: string;
  webhookSecret: string;
  store: CommerceStore;
  nowUnixSec?: number;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const valid = input.adapter.verifyWebhookSignature(
    input.rawBody,
    input.signatureHeader,
    input.webhookSecret,
    input.nowUnixSec
  );
  if (!valid) {
    return { status: 401, body: { error: 'INVALID_WEBHOOK_SIGNATURE' } };
  }

  const event = input.adapter.parseWebhookEvent(input.rawBody);
  if (!event) {
    return { status: 200, body: { ignored: true } };
  }

  const webhookHash = createHash('sha256').update(input.rawBody, 'utf8').digest('hex');

  if (event.type === 'payment.succeeded') {
    const fulfilled = await input.store.fulfillOrder({
      order_id: event.order_id,
      provider: event.provider,
      provider_tx_id: event.provider_tx_id,
      webhook_hash: webhookHash,
    });
    return {
      status: 200,
      body: { fulfilled, duplicate: !fulfilled, order_id: event.order_id },
    };
  }

  if (event.type === 'payment.refunded') {
    await input.store.revokeOrder(event.order_id, `${event.provider}_refund`);
    return { status: 200, body: { revoked: true, order_id: event.order_id } };
  }

  return { status: 200, body: { recorded: event.type, order_id: event.order_id } };
}

export async function issuePaidBookReadSession(input: {
  userId: string;
  bookId: string;
  store: CommerceStore;
  r2Config: R2SignerConfig;
  now?: Date;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const entitled = await input.store.hasActiveEntitlement(input.userId, input.bookId);
  if (!entitled) {
    return {
      status: 403,
      body: { error: 'ENTITLEMENT_REQUIRED', message: 'Purchase required to read this book.' },
    };
  }

  const objectKey = await input.store.getPaidBookObjectKey(input.bookId);
  if (!objectKey) {
    return { status: 404, body: { error: 'NOT_FOUND', message: 'Book object not found.' } };
  }

  const signed = presignR2GetUrl(input.r2Config, objectKey, MAX_SIGNED_PDF_TTL_SEC, input.now);
  return { status: 200, body: signed };
}
