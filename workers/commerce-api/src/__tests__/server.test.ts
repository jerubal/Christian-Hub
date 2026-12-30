import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRequestHandler, type HttpCommerceStore } from '../server.js';

const BOOK_ID = '11111111-1111-4111-8111-111111111111';
const ORDER_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';

describe('commerce-api HTTP server router', () => {
  let server: Server;
  let baseUrl = '';
  const entitledBooks = new Set<string>();
  const seenTx = new Set<string>();

  const fakeStore: HttpCommerceStore = {
    async verifyBearerToken(header) {
      if (header === 'Bearer valid-jwt') return { id: USER_ID, email: 'reader@example.org' };
      if (header === 'Bearer admin-jwt') return { id: '44444444-4444-4444-8444-444444444444', email: 'admin@example.org' };
      return null;
    },
    async getUserRole(userId) {
      return userId === '44444444-4444-4444-8444-444444444444' ? 'admin' : 'member';
    },
    async hasActiveEntitlement(_u, b) {
      return entitledBooks.has(b);
    },
    async getPaidBookObjectKey(b) {
      return `private/books-paid/${b}.pdf`;
    },
    async getOrderForUser(orderId, userId) {
      if (orderId !== ORDER_ID || userId !== USER_ID) return null;
      return {
        id: ORDER_ID,
        user_id: USER_ID,
        book_id: BOOK_ID,
        book_title: 'Walking in Wisdom',
        total_cents: 900,
        currency: 'USD',
        status: 'pending',
      };
    },
    async fulfillOrder({ provider_tx_id }) {
      if (seenTx.has(provider_tx_id)) return false;
      seenTx.add(provider_tx_id);
      entitledBooks.add(BOOK_ID);
      return true;
    },
    async revokeOrder() {
      entitledBooks.delete(BOOK_ID);
    },
    async listUserSessions() {
      return [
        {
          id: '55555555-5555-4555-8555-555555555555',
          user_agent: 'Mozilla/5.0 Test Browser',
          ip: '127.0.0.1',
          created_at: '2026-12-30T10:00:00Z',
          updated_at: '2026-12-30T12:00:00Z',
          not_after: null,
        },
      ];
    },
    async postChatMessageAsUser({ roomId, body, isAnonymous }) {
      return {
        status: 201,
        error: null,
        message: {
          id: '66666666-6666-4666-8666-666666666666',
          room_id: roomId,
          body,
          is_anonymous: isAnonymous,
          author_display: isAnonymous ? 'Anonymous' : 'Reader',
        },
      };
    },
  };

  beforeAll(async () => {
    const handler = createRequestHandler({
      store: fakeStore,
      r2Config: {
        accountId: 'acc123',
        bucket: 'christian-hub-media',
        accessKeyId: 'AKIA_TEST',
        secretAccessKey: 'SECRET_TEST',
      },
      allowedOrigins: ['https://app.example.org'],
      publicWebUrl: 'https://app.example.org',
      apiBaseUrl: 'https://api.example.org',
      stripeSecretKey: 'sk_test',
      stripeWebhookSecret: 'whsec_test',
      chapaSecretKey: 'chapa_test',
      chapaWebhookSecret: 'chapa_wh_test',
      createStripeSession: async () => ({
        provider: 'stripe',
        checkout_url: 'https://checkout.stripe.test/session_1',
        provider_reference: 'cs_test_1',
      }),
      createChapaSession: async () => ({
        provider: 'chapa',
        checkout_url: 'https://checkout.chapa.test/tx_1',
        provider_reference: 'tx_chapa_1',
      }),
    });

    server = createServer((req, res) => {
      void handler(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (addr && typeof addr === 'object') {
      baseUrl = `http://127.0.0.1:${addr.port}`;
    }
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves /health and enforces CORS allowlist strictly', async () => {
    const ok = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://app.example.org' },
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://app.example.org');

    const denied = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://evil.example' },
    });
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('rejects unauthenticated/unentitled read-session, then unlocks after signed webhook', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/library/books/${BOOK_ID}/read-session`, {
      method: 'POST',
    });
    expect(unauth.status).toBe(401);

    const unentitled = await fetch(`${baseUrl}/api/v1/library/books/${BOOK_ID}/read-session`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt' },
    });
    expect(unentitled.status).toBe(403);

    // Checkout session created with authoritative server order
    const checkout = await fetch(`${baseUrl}/api/v1/orders/${ORDER_ID}/checkout`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt', 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'chapa' }),
    });
    expect(checkout.status).toBe(200);
    const checkoutJson = (await checkout.json()) as { provider: string; checkout_url: string };
    expect(checkoutJson.provider).toBe('chapa');

    // Invalid webhook signature rejected
    const raw = JSON.stringify({
      status: 'success',
      reference: 'chapa_ref_777',
      amount: 9,
      currency: 'USD',
      meta: { order_id: ORDER_ID },
    });
    const badWh = await fetch(`${baseUrl}/api/v1/webhooks/payments/chapa`, {
      method: 'POST',
      headers: { 'x-chapa-signature': 'deadbeef' },
      body: raw,
    });
    expect(badWh.status).toBe(401);

    // Valid webhook unlocks entitlement
    const goodSig = createHmac('sha256', 'chapa_wh_test').update(raw).digest('hex');
    const goodWh = await fetch(`${baseUrl}/api/v1/webhooks/payments/chapa`, {
      method: 'POST',
      headers: { 'x-chapa-signature': goodSig },
      body: raw,
    });
    expect(goodWh.status).toBe(200);

    // Now read-session issues 15-min R2 presigned URL
    const allowed = await fetch(`${baseUrl}/api/v1/library/books/${BOOK_ID}/read-session`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt' },
    });
    expect(allowed.status).toBe(200);
    const signed = (await allowed.json()) as { ttl_sec: number; url: string };
    expect(signed.ttl_sec).toBe(900);
    expect(signed.url).toContain('X-Amz-Signature=');
  });

  it('enforces admin-only R2 quarantine upload URLs and exposes safe session metadata', async () => {
    const memberDenied = await fetch(`${baseUrl}/api/v1/admin/media/upload-url`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt', 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'pdf', content_type: 'application/pdf', size_bytes: 1024 }),
    });
    expect(memberDenied.status).toBe(403);

    const adminOk = await fetch(`${baseUrl}/api/v1/admin/media/upload-url`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'pdf', content_type: 'application/pdf', size_bytes: 1024 }),
    });
    expect(adminOk.status).toBe(200);
    const uploadJson = (await adminOk.json()) as { object_key: string; ttl_sec: number };
    expect(uploadJson.object_key.startsWith('quarantine/pdf/')).toBe(true);
    expect(uploadJson.ttl_sec).toBe(600);

    const sessRes = await fetch(`${baseUrl}/api/v1/me/sessions`, {
      headers: { Authorization: 'Bearer valid-jwt' },
    });
    expect(sessRes.status).toBe(200);
    const sessJson = (await sessRes.json()) as { current: { user_id: string }; sessions: unknown[] };
    expect(sessJson.current.user_id).toBe(USER_ID);
    expect(sessJson.sessions).toHaveLength(1);
  });

  it('relays chat messages via server Broadcast route and protects admin sync trigger', async () => {
    const roomId = '77777777-7777-4777-8777-777777777777';
    const unauthChat = await fetch(`${baseUrl}/api/v1/chat/rooms/${roomId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Peace be with you' }),
    });
    expect(unauthChat.status).toBe(401);

    const chatRes = await fetch(`${baseUrl}/api/v1/chat/rooms/${roomId}/messages`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: 'Praying for you', is_anonymous: true }),
    });
    expect(chatRes.status).toBe(201);
    const chatJson = (await chatRes.json()) as { message: { author_display: string } };
    expect(chatJson.message.author_display).toBe('Anonymous');

    const syncMember = await fetch(`${baseUrl}/api/v1/admin/youtube/trigger-sync`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt' },
    });
    expect(syncMember.status).toBe(403);

    const syncAdminUnconfigured = await fetch(`${baseUrl}/api/v1/admin/youtube/trigger-sync`, {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-jwt' },
    });
    expect(syncAdminUnconfigured.status).toBe(501);
  });
});
