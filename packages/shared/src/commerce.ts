export const SIGNED_PDF_TTL_SEC = 900; // 15 minutes (FR-LIB-03)

export type PaymentProviderName = 'stripe' | 'chapa';

export interface CheckoutSessionRequest {
  order_id: string;
  book_id: string;
  book_title: string;
  amount_cents: number;
  currency: string;
  customer_email: string;
  success_url: string;
  cancel_url: string;
}

export interface CheckoutSessionResponse {
  provider: PaymentProviderName;
  checkout_url: string;
  provider_reference: string;
}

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

export interface OrderRecord {
  id: string;
  book_id: string;
  book_title: string;
  provider: PaymentProviderName;
  total_cents: number;
  currency: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded' | 'cancelled';
  idempotency_key: string;
  created_at: string;
}

export function formatPrice(priceCents: number, currency: string): string {
  if (!Number.isFinite(priceCents) || priceCents <= 0) return 'Free';
  const amount = priceCents / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency.toUpperCase()}`;
  }
}

export function isSignedUrlExpiringSoon(expiresAtIso: string | null, skewSec = 60, nowMs = Date.now()): boolean {
  if (!expiresAtIso) return true;
  const expiresMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresMs)) return true;
  return expiresMs - nowMs <= skewSec * 1000;
}

export function canAccessFullBook(isFree: boolean, activeEntitlementBookIds: ReadonlySet<string>, bookId: string): boolean {
  return isFree || activeEntitlementBookIds.has(bookId);
}
