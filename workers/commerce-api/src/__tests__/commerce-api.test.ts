import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ChapaAdapter, StripeAdapter } from '../providers.js';
import { MAX_SIGNED_PDF_TTL_SEC, presignR2GetUrl, presignR2PutUrl } from '../r2-signer.js';
import {
  handlePaymentWebhook,
  issuePaidBookReadSession,
  type CommerceStore,
} from '../service.js';

const R2_CFG = {
  accountId: 'acc123',
  bucket: 'christian-hub-media',
  accessKeyId: 'AKIA_TEST',
  secretAccessKey: 'SECRET_TEST',
};

describe('R2 SigV4 signer', () => {
  it('generates <= 15m presigned URLs for private keys and blocks path traversal', () => {
    const fixed = new Date('2026-12-30T10:00:00Z');
    const signed = presignR2GetUrl(R2_CFG, 'private/books-paid/book-1.pdf', MAX_SIGNED_PDF_TTL_SEC, fixed);
    expect(signed.ttl_sec).toBe(900);
    expect(signed.expires_at).toBe('2026-12-30T10:15:00.000Z');
    expect(signed.url).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
    expect(signed.url).toContain('X-Amz-Expires=900');
    expect(signed.url).toContain('X-Amz-Signature=');

    expect(() => presignR2GetUrl(R2_CFG, 'public/free.pdf')).toThrow();
    expect(() => presignR2GetUrl(R2_CFG, 'private/../secrets.env')).toThrow();
    expect(() => presignR2GetUrl(R2_CFG, 'private/books-paid/a.pdf', 3600)).toThrow();

    const putSigned = presignR2PutUrl(R2_CFG, 'quarantine/pdf/test.pdf', 'application/pdf', 600, fixed);
    expect(putSigned.object_key).toBe('quarantine/pdf/test.pdf');
    expect(putSigned.ttl_sec).toBe(600);
    expect(putSigned.url).toContain('X-Amz-SignedHeaders=content-type%3Bhost');
    expect(() => presignR2PutUrl(R2_CFG, 'public/bypass.pdf', 'application/pdf')).toThrow();
    expect(() => presignR2PutUrl(R2_CFG, 'quarantine/pdf/evil.exe', 'application/x-msdownload')).toThrow();
  });
});

describe('dual-rail payment adapters & webhook idempotency', () => {
  it('verifies Stripe HMAC signatures with 300s replay protection', () => {
    const adapter = new StripeAdapter();
    const secret = 'whsec_test';
    const raw = JSON.stringify({
      id: 'evt_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_1',
          amount_total: 900,
          currency: 'usd',
          metadata: { order_id: 'ord-1' },
        },
      },
    });
    const ts = 1_700_000_000;
    const sig = createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');

    expect(adapter.verifyWebhookSignature(raw, `t=${ts},v1=${sig}`, secret, ts + 60)).toBe(true);
    expect(adapter.verifyWebhookSignature(raw, `t=${ts},v1=${sig}`, secret, ts + 301)).toBe(false);
    expect(adapter.verifyWebhookSignature(raw + 'x', `t=${ts},v1=${sig}`, secret, ts + 60)).toBe(false);
  });

  it('fulfills Chapa webhooks idempotently and revokes access on refund', async () => {
    const seenTx = new Set<string>();
    const activeBooks = new Set<string>();
    const store: CommerceStore = {
      async hasActiveEntitlement(_u, b) {
        return activeBooks.has(b);
      },
      async getPaidBookObjectKey(b) {
        return `private/books-paid/${b}.pdf`;
      },
      async fulfillOrder({ provider_tx_id }) {
        if (seenTx.has(provider_tx_id)) return false;
        seenTx.add(provider_tx_id);
        activeBooks.add('book-paid-1');
        return true;
      },
      async revokeOrder() {
        activeBooks.delete('book-paid-1');
      },
    };

    const adapter = new ChapaAdapter();
    const secret = 'chapa_secret';
    const successBody = JSON.stringify({
      status: 'success',
      reference: 'tx_chapa_99',
      amount: 450,
      currency: 'ETB',
      meta: { order_id: 'ord-99' },
    });
    const successSig = createHmac('sha256', secret).update(successBody).digest('hex');

    // Unentitled before payment
    const denied = await issuePaidBookReadSession({
      userId: 'u1',
      bookId: 'book-paid-1',
      store,
      r2Config: R2_CFG,
    });
    expect(denied.status).toBe(403);

    // First webhook fulfills
    const first = await handlePaymentWebhook({
      adapter,
      rawBody: successBody,
      signatureHeader: successSig,
      webhookSecret: secret,
      store,
    });
    expect(first.body).toEqual({ fulfilled: true, duplicate: false, order_id: 'ord-99' });

    // Duplicate webhook is ignored idempotently
    const second = await handlePaymentWebhook({
      adapter,
      rawBody: successBody,
      signatureHeader: successSig,
      webhookSecret: secret,
      store,
    });
    expect(second.body).toEqual({ fulfilled: false, duplicate: true, order_id: 'ord-99' });

    // Entitled read session returns 15-min signed URL
    const allowed = await issuePaidBookReadSession({
      userId: 'u1',
      bookId: 'book-paid-1',
      store,
      r2Config: R2_CFG,
    });
    expect(allowed.status).toBe(200);
    expect(allowed.body.ttl_sec).toBe(900);

    // Refund webhook revokes entitlement
    const refundBody = JSON.stringify({
      status: 'refunded',
      reference: 'tx_chapa_99_ref',
      meta: { order_id: 'ord-99' },
    });
    const refundSig = createHmac('sha256', secret).update(refundBody).digest('hex');
    await handlePaymentWebhook({
      adapter,
      rawBody: refundBody,
      signatureHeader: refundSig,
      webhookSecret: secret,
      store,
    });

    const postRefund = await issuePaidBookReadSession({
      userId: 'u1',
      bookId: 'book-paid-1',
      store,
      r2Config: R2_CFG,
    });
    expect(postRefund.status).toBe(403);
  });
});
