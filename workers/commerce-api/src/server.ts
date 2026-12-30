import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import {
  createChapaCheckoutSession,
  createStripeCheckoutSession,
  type CheckoutCreateResult,
} from './checkout.js';
import { ChapaAdapter, StripeAdapter, type PaymentProviderName } from './providers.js';
import { presignR2PutUrl, type R2SignerConfig } from './r2-signer.js';
import {
  handlePaymentWebhook,
  issuePaidBookReadSession,
  type CommerceStore,
} from './service.js';
import {
  SupabaseCommerceStore,
  type OrderCheckoutDetails,
  type PostedChatMessageResult,
  type UserSessionSummary,
  type VerifiedAuthUser,
} from './supabase-store.js';

const MAX_BODY_BYTES = 1 * 1024 * 1024; // 1 MiB guard against oversized webhook payloads

export interface HttpCommerceStore extends CommerceStore {
  verifyBearerToken(authHeader: string | undefined): Promise<VerifiedAuthUser | null>;
  getUserRole(userId: string): Promise<string>;
  getOrderForUser(orderId: string, userId: string): Promise<OrderCheckoutDetails | null>;
  listUserSessions?(userJwt: string): Promise<UserSessionSummary[]>;
  postChatMessageAsUser?(input: {
    userJwt: string;
    roomId: string;
    body: string;
    isAnonymous: boolean;
    cardType?: string | null;
    cardPayload?: Record<string, unknown> | null;
  }): Promise<PostedChatMessageResult>;
}

export interface ServerDeps {
  store: HttpCommerceStore;
  r2Config: R2SignerConfig;
  allowedOrigins: readonly string[];
  publicWebUrl: string;
  apiBaseUrl: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  chapaSecretKey: string;
  chapaWebhookSecret: string;
  githubSyncToken?: string;
  githubRepo?: string;
  createStripeSession?: typeof createStripeCheckoutSession;
  createChapaSession?: typeof createChapaCheckoutSession;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function writeJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  corsOrigin: string | null
): void {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (corsOrigin) {
    headers['Access-Control-Allow-Origin'] = corsOrigin;
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function pickCorsOrigin(originHeader: string | undefined, allowedOrigins: readonly string[]): string | null {
  if (!originHeader) return null;
  return allowedOrigins.includes(originHeader) ? originHeader : null;
}

export function createRequestHandler(deps: ServerDeps) {
  const stripeAdapter = new StripeAdapter();
  const chapaAdapter = new ChapaAdapter();
  const stripeInit = deps.createStripeSession ?? createStripeCheckoutSession;
  const chapaInit = deps.createChapaSession ?? createChapaCheckoutSession;

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const corsOrigin = pickCorsOrigin(req.headers.origin, deps.allowedOrigins);
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        ...(corsOrigin
          ? {
              'Access-Control-Allow-Origin': corsOrigin,
              'Access-Control-Allow-Headers': 'Authorization, Content-Type',
              'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
              Vary: 'Origin',
            }
          : {}),
      });
      res.end();
      return;
    }

    try {
      if (method === 'GET' && path === '/health') {
        writeJson(res, 200, { ok: true, service: 'christian-hub-commerce-api' }, corsOrigin);
        return;
      }

      // 1. Signed paid PDF read session (15-min R2 presigned URL)
      const readSessionMatch = /^\/api\/v1\/library\/books\/([^/]+)\/read-session$/.exec(path);
      if (method === 'POST' && readSessionMatch) {
        const bookId = decodeURIComponent(readSessionMatch[1] ?? '');
        if (!UUID_REGEX.test(bookId)) {
          writeJson(res, 400, { error: 'INVALID_BOOK_ID' }, corsOrigin);
          return;
        }
        const user = await deps.store.verifyBearerToken(req.headers.authorization);
        if (!user) {
          writeJson(res, 401, { error: 'UNAUTHENTICATED' }, corsOrigin);
          return;
        }
        const result = await issuePaidBookReadSession({
          userId: user.id,
          bookId,
          store: deps.store,
          r2Config: deps.r2Config,
        });
        writeJson(res, result.status, result.body, corsOrigin);
        return;
      }

      // 2. Initiate hosted checkout session using server-authoritative order amount
      const checkoutMatch = /^\/api\/v1\/orders\/([^/]+)\/checkout$/.exec(path);
      if (method === 'POST' && checkoutMatch) {
        const orderId = decodeURIComponent(checkoutMatch[1] ?? '');
        if (!UUID_REGEX.test(orderId)) {
          writeJson(res, 400, { error: 'INVALID_ORDER_ID' }, corsOrigin);
          return;
        }
        const user = await deps.store.verifyBearerToken(req.headers.authorization);
        if (!user) {
          writeJson(res, 401, { error: 'UNAUTHENTICATED' }, corsOrigin);
          return;
        }

        const raw = await readRawBody(req);
        const body = raw ? (JSON.parse(raw) as { provider?: PaymentProviderName }) : {};
        const provider: PaymentProviderName = body.provider === 'chapa' ? 'chapa' : 'stripe';

        const order = await deps.store.getOrderForUser(orderId, user.id);
        if (!order) {
          writeJson(res, 404, { error: 'ORDER_NOT_FOUND' }, corsOrigin);
          return;
        }
        if (order.status !== 'pending') {
          writeJson(res, 409, { error: 'ORDER_NOT_PENDING', status: order.status }, corsOrigin);
          return;
        }

        const baseWeb = deps.publicWebUrl.replace(/\/$/, '');
        const checkoutInput = {
          orderId: order.id,
          bookId: order.book_id,
          bookTitle: order.book_title,
          amountCents: order.total_cents,
          currency: order.currency,
          customerEmail: user.email,
          successUrl: `${baseWeb}/library/${encodeURIComponent(order.book_id)}?checkout=success`,
          cancelUrl: `${baseWeb}/library/${encodeURIComponent(order.book_id)}?checkout=cancelled`,
        };

        const session: CheckoutCreateResult =
          provider === 'chapa'
            ? await chapaInit(deps.chapaSecretKey, {
                ...checkoutInput,
                callbackUrl: `${deps.apiBaseUrl.replace(/\/$/, '')}/api/v1/webhooks/payments/chapa`,
              })
            : await stripeInit(deps.stripeSecretKey, checkoutInput);

        writeJson(res, 200, { ...session }, corsOrigin);
        return;
      }

      // 3. Stripe raw-body webhook
      if (method === 'POST' && path === '/api/v1/webhooks/payments/stripe') {
        const rawBody = await readRawBody(req);
        const sig = String(req.headers['stripe-signature'] ?? '');
        const result = await handlePaymentWebhook({
          adapter: stripeAdapter,
          rawBody,
          signatureHeader: sig,
          webhookSecret: deps.stripeWebhookSecret,
          store: deps.store,
        });
        writeJson(res, result.status, result.body, null);
        return;
      }

      // 4. Chapa raw-body webhook
      if (method === 'POST' && path === '/api/v1/webhooks/payments/chapa') {
        const rawBody = await readRawBody(req);
        const sig = String(req.headers['x-chapa-signature'] ?? req.headers['chapa-signature'] ?? '');
        const result = await handlePaymentWebhook({
          adapter: chapaAdapter,
          rawBody,
          signatureHeader: sig,
          webhookSecret: deps.chapaWebhookSecret,
          store: deps.store,
        });
        writeJson(res, result.status, result.body, null);
        return;
      }

      // 5. Admin R2 quarantine upload presigner (FR-ADM-03)
      if (method === 'POST' && path === '/api/v1/admin/media/upload-url') {
        const user = await deps.store.verifyBearerToken(req.headers.authorization);
        if (!user) {
          writeJson(res, 401, { error: 'UNAUTHENTICATED' }, corsOrigin);
          return;
        }
        const role = await deps.store.getUserRole(user.id);
        if (role !== 'admin') {
          writeJson(res, 403, { error: 'FORBIDDEN' }, corsOrigin);
          return;
        }
        const raw = await readRawBody(req);
        const payload = JSON.parse(raw || '{}') as {
          kind?: 'audio' | 'pdf';
          content_type?: string;
          size_bytes?: number;
        };
        if (
          (payload.kind !== 'audio' && payload.kind !== 'pdf') ||
          !payload.content_type ||
          !Number.isFinite(payload.size_bytes) ||
          (payload.size_bytes ?? 0) <= 0 ||
          (payload.size_bytes ?? 0) > 50 * 1024 * 1024
        ) {
          writeJson(res, 400, { error: 'INVALID_UPLOAD_METADATA' }, corsOrigin);
          return;
        }
        const objectKey = `quarantine/${payload.kind}/${randomUUID()}`;
        const signed = presignR2PutUrl(deps.r2Config, objectKey, payload.content_type, 600);
        writeJson(res, 200, signed, corsOrigin);
        return;
      }

      // 6. Current + multi-device session listing endpoint (FR-AUTH-02; never exposes bearer token)
      if (method === 'GET' && path === '/api/v1/me/sessions') {
        const user = await deps.store.verifyBearerToken(req.headers.authorization);
        if (!user) {
          writeJson(res, 401, { error: 'UNAUTHENTICATED' }, corsOrigin);
          return;
        }
        const userJwt = String(req.headers.authorization ?? '').slice(7).trim();
        const sessions = deps.store.listUserSessions
          ? await deps.store.listUserSessions(userJwt)
          : [];
        writeJson(
          res,
          200,
          {
            current: {
              user_id: user.id,
              email: user.email,
              user_agent: String(req.headers['user-agent'] ?? 'unknown').slice(0, 160),
            },
            sessions,
            note: 'Global and other-device revocation use Supabase Auth signOut({ scope }).',
          },
          corsOrigin
        );
        return;
      }

      // 7. Server-emitted Broadcast chat relay (FR-CHT-01, FR-CHT-05)
      const chatMatch = /^\/api\/v1\/chat\/rooms\/([^/]+)\/messages$/.exec(path);
      if (method === 'POST' && chatMatch) {
        const roomId = decodeURIComponent(chatMatch[1] ?? '');
        if (!UUID_REGEX.test(roomId)) {
          writeJson(res, 400, { error: 'INVALID_ROOM_ID' }, corsOrigin);
          return;
        }
        const user = await deps.store.verifyBearerToken(req.headers.authorization);
        if (!user) {
          writeJson(res, 401, { error: 'UNAUTHENTICATED' }, corsOrigin);
          return;
        }
        if (!deps.store.postChatMessageAsUser) {
          writeJson(res, 501, { error: 'CHAT_RELAY_UNAVAILABLE' }, corsOrigin);
          return;
        }
        const raw = await readRawBody(req);
        const body = JSON.parse(raw || '{}') as {
          body?: string;
          is_anonymous?: boolean;
          card_type?: string | null;
          card_payload?: Record<string, unknown> | null;
        };
        const userJwt = String(req.headers.authorization ?? '').slice(7).trim();
        const posted = await deps.store.postChatMessageAsUser({
          userJwt,
          roomId,
          body: String(body.body ?? ''),
          isAnonymous: Boolean(body.is_anonymous),
          cardType: body.card_type ?? null,
          cardPayload: body.card_payload ?? null,
        });
        if (!posted.message) {
          writeJson(res, posted.status, { error: posted.error ?? 'CHAT_POST_FAILED' }, corsOrigin);
          return;
        }
        writeJson(res, 201, { message: posted.message }, corsOrigin);
        return;
      }

      // 8. Admin-only manual YouTube sync trigger via GitHub workflow_dispatch (FR-ADM-01)
      if (method === 'POST' && path === '/api/v1/admin/youtube/trigger-sync') {
        const user = await deps.store.verifyBearerToken(req.headers.authorization);
        if (!user) {
          writeJson(res, 401, { error: 'UNAUTHENTICATED' }, corsOrigin);
          return;
        }
        const role = await deps.store.getUserRole(user.id);
        if (role !== 'admin') {
          writeJson(res, 403, { error: 'FORBIDDEN' }, corsOrigin);
          return;
        }
        if (!deps.githubSyncToken || !deps.githubRepo) {
          writeJson(
            res,
            501,
            { error: 'GITHUB_SYNC_NOT_CONFIGURED', message: 'Set GITHUB_SYNC_TOKEN and GITHUB_REPO env vars to trigger remote workflow dispatch.' },
            corsOrigin
          );
          return;
        }
        const dispatchRes = await fetch(
          `https://api.github.com/repos/${deps.githubRepo}/actions/workflows/youtube-sync.yml/dispatches`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${deps.githubSyncToken}`,
              Accept: 'application/vnd.github+json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ ref: 'main' }),
          }
        );
        if (!dispatchRes.ok) {
          writeJson(res, 502, { error: 'DISPATCH_FAILED', status: dispatchRes.status }, corsOrigin);
          return;
        }
        writeJson(res, 202, { ok: true, triggered: true }, corsOrigin);
        return;
      }

      writeJson(res, 404, { error: 'NOT_FOUND' }, corsOrigin);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'INTERNAL_ERROR';
      if (msg === 'PAYLOAD_TOO_LARGE') {
        writeJson(res, 413, { error: 'PAYLOAD_TOO_LARGE' }, corsOrigin);
        return;
      }
      console.error('[commerce-api]', msg);
      writeJson(res, 500, { error: 'INTERNAL_ERROR' }, corsOrigin);
    }
  };
}

function startServerFromEnv() {
  const required = (name: string): string => {
    const val = process.env[name];
    if (!val) throw new Error(`Missing required environment variable: ${name}`);
    return val;
  };

  const port = Number(process.env.PORT ?? 8787);
  const store = new SupabaseCommerceStore({
    supabaseUrl: required('SUPABASE_URL'),
    serviceRoleKey: required('SUPABASE_SERVICE_ROLE_KEY'),
    anonKey: required('SUPABASE_ANON_KEY'),
  });

  const handler = createRequestHandler({
    store,
    r2Config: {
      accountId: required('R2_ACCOUNT_ID'),
      bucket: required('R2_BUCKET'),
      accessKeyId: required('R2_ACCESS_KEY_ID'),
      secretAccessKey: required('R2_SECRET_ACCESS_KEY'),
    },
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    publicWebUrl: process.env.PUBLIC_WEB_URL ?? 'http://localhost:5173',
    apiBaseUrl: process.env.API_BASE_URL ?? `http://localhost:${port}`,
    stripeSecretKey: process.env.STRIPE_SECRET_KEY ?? '',
    stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
    chapaSecretKey: process.env.CHAPA_SECRET_KEY ?? '',
    chapaWebhookSecret: process.env.CHAPA_WEBHOOK_SECRET ?? '',
    githubSyncToken: process.env.GITHUB_SYNC_TOKEN,
    githubRepo: process.env.GITHUB_REPO,
  });

  const server = createServer((req, res) => {
    void handler(req, res);
  });
  server.listen(port, () => {
    console.log(`[commerce-api] listening on http://localhost:${port}`);
  });
}

// Start HTTP listener only when invoked directly (`node dist/server.js`)
const isDirectEntry = process.argv[1]?.endsWith('server.js') || process.argv[1]?.endsWith('server.ts');
if (isDirectEntry) {
  startServerFromEnv();
}
