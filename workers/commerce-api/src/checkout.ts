import type { PaymentProviderName } from './providers.js';

export interface CheckoutCreateInput {
  orderId: string;
  bookId: string;
  bookTitle: string;
  amountCents: number;
  currency: string;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutCreateResult {
  provider: PaymentProviderName;
  checkout_url: string;
  provider_reference: string;
}

export async function createStripeCheckoutSession(
  stripeSecretKey: string,
  input: CheckoutCreateInput
): Promise<CheckoutCreateResult> {
  if (!stripeSecretKey) throw new Error('STRIPE_SECRET_KEY is not configured');

  const form = new URLSearchParams({
    mode: 'payment',
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    customer_email: input.customerEmail,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': input.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(input.amountCents),
    'line_items[0][price_data][product_data][name]': input.bookTitle,
    'metadata[order_id]': input.orderId,
    'metadata[book_id]': input.bookId,
  });

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${stripeSecretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });
  const json = (await res.json()) as { id?: string; url?: string; error?: { message?: string } };
  if (!res.ok || !json.url || !json.id) {
    throw new Error(json.error?.message ?? `Stripe checkout failed (${res.status})`);
  }
  return {
    provider: 'stripe',
    checkout_url: json.url,
    provider_reference: json.id,
  };
}

export async function createChapaCheckoutSession(
  chapaSecretKey: string,
  input: CheckoutCreateInput & { callbackUrl: string }
): Promise<CheckoutCreateResult> {
  if (!chapaSecretKey) throw new Error('CHAPA_SECRET_KEY is not configured');
  const txRef = `chub-${input.orderId.slice(0, 8)}-${Date.now()}`;

  const res = await fetch('https://api.chapa.co/v1/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${chapaSecretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: (input.amountCents / 100).toFixed(2),
      currency: input.currency.toUpperCase(),
      email: input.customerEmail,
      tx_ref: txRef,
      callback_url: input.callbackUrl,
      return_url: input.successUrl,
      customization: {
        title: 'Christian Society Hub',
        description: input.bookTitle.slice(0, 80),
      },
      meta: {
        order_id: input.orderId,
        book_id: input.bookId,
      },
    }),
  });

  const json = (await res.json()) as {
    status?: string;
    message?: string;
    data?: { checkout_url?: string };
  };
  const url = json.data?.checkout_url;
  if (!res.ok || !url) {
    throw new Error(json.message ?? `Chapa checkout initialization failed (${res.status})`);
  }
  return {
    provider: 'chapa',
    checkout_url: url,
    provider_reference: txRef,
  };
}
