import type { PaymentProviderName } from './providers.js';
import type { CommerceStore } from './service.js';

export interface SupabaseRestConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  anonKey: string;
}

export interface VerifiedAuthUser {
  id: string;
  email: string;
}

export interface OrderCheckoutDetails {
  id: string;
  user_id: string;
  book_id: string;
  book_title: string;
  total_cents: number;
  currency: string;
  status: string;
}

export interface UserSessionSummary {
  id: string;
  user_agent: string | null;
  ip: string | null;
  created_at: string;
  updated_at: string;
  not_after: string | null;
}

export interface PostedChatMessageResult {
  message: Record<string, unknown> | null;
  error: string | null;
  status: number;
}

export class SupabaseCommerceStore implements CommerceStore {
  private readonly baseUrl: string;

  constructor(private readonly cfg: SupabaseRestConfig) {
    this.baseUrl = cfg.supabaseUrl.replace(/\/$/, '');
  }

  private serviceHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return {
      apikey: this.cfg.serviceRoleKey,
      Authorization: `Bearer ${this.cfg.serviceRoleKey}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }

  async verifyBearerToken(authHeader: string | undefined): Promise<VerifiedAuthUser | null> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;

    const res = await fetch(`${this.baseUrl}/auth/v1/user`, {
      headers: {
        apikey: this.cfg.anonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string; email?: string };
    if (!data.id) return null;
    return { id: data.id, email: data.email ?? '' };
  }

  async getUserRole(userId: string): Promise<string> {
    const url = new URL(`${this.baseUrl}/rest/v1/users`);
    url.searchParams.set('select', 'role');
    url.searchParams.set('id', `eq.${userId}`);
    url.searchParams.set('limit', '1');

    const res = await fetch(url, { headers: this.serviceHeaders() });
    if (!res.ok) return 'member';
    const rows = (await res.json()) as Array<{ role?: string }>;
    return rows[0]?.role ?? 'member';
  }

  async hasActiveEntitlement(userId: string, bookId: string): Promise<boolean> {
    const url = new URL(`${this.baseUrl}/rest/v1/entitlements`);
    url.searchParams.set('select', 'id');
    url.searchParams.set('user_id', `eq.${userId}`);
    url.searchParams.set('book_id', `eq.${bookId}`);
    url.searchParams.set('status', 'eq.active');
    url.searchParams.set('limit', '1');

    const res = await fetch(url, { headers: this.serviceHeaders() });
    if (!res.ok) return false;
    const rows = (await res.json()) as Array<{ id: string }>;
    return rows.length > 0;
  }

  async getPaidBookObjectKey(bookId: string): Promise<string | null> {
    const url = new URL(`${this.baseUrl}/rest/v1/books`);
    url.searchParams.set('select', 'r2_object_key');
    url.searchParams.set('id', `eq.${bookId}`);
    url.searchParams.set('is_published', 'eq.true');
    url.searchParams.set('limit', '1');

    const res = await fetch(url, { headers: this.serviceHeaders() });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ r2_object_key?: string }>;
    return rows[0]?.r2_object_key ?? null;
  }

  async getOrderForUser(orderId: string, userId: string): Promise<OrderCheckoutDetails | null> {
    const ordUrl = new URL(`${this.baseUrl}/rest/v1/orders`);
    ordUrl.searchParams.set('select', 'id,user_id,total_cents,currency,status');
    ordUrl.searchParams.set('id', `eq.${orderId}`);
    ordUrl.searchParams.set('user_id', `eq.${userId}`);
    ordUrl.searchParams.set('limit', '1');

    const ordRes = await fetch(ordUrl, { headers: this.serviceHeaders() });
    if (!ordRes.ok) return null;
    const orders = (await ordRes.json()) as Array<{
      id: string;
      user_id: string;
      total_cents: number;
      currency: string;
      status: string;
    }>;
    const order = orders[0];
    if (!order) return null;

    const entUrl = new URL(`${this.baseUrl}/rest/v1/entitlements`);
    entUrl.searchParams.set('select', 'book_id,books(title)');
    entUrl.searchParams.set('order_id', `eq.${orderId}`);
    entUrl.searchParams.set('limit', '1');

    const entRes = await fetch(entUrl, { headers: this.serviceHeaders() });
    const ents = entRes.ok
      ? ((await entRes.json()) as Array<{ book_id?: string; books?: { title?: string } | null }>)
      : [];
    const firstEnt = ents[0];
    if (!firstEnt?.book_id) return null;

    return {
      id: order.id,
      user_id: order.user_id,
      book_id: firstEnt.book_id,
      book_title: firstEnt.books?.title ?? 'Christian Society Hub eBook',
      total_cents: Number(order.total_cents),
      currency: String(order.currency).toUpperCase(),
      status: String(order.status),
    };
  }

  async fulfillOrder(input: {
    order_id: string;
    provider: PaymentProviderName;
    provider_tx_id: string;
    webhook_hash: string;
  }): Promise<boolean> {
    const res = await fetch(`${this.baseUrl}/rest/v1/rpc/fulfill_paid_order`, {
      method: 'POST',
      headers: this.serviceHeaders(),
      body: JSON.stringify({
        p_order_id: input.order_id,
        p_provider: input.provider,
        p_provider_tx_id: input.provider_tx_id,
        p_webhook_hash: input.webhook_hash,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`fulfill_paid_order RPC failed (${res.status}): ${errText}`);
    }
    return Boolean(await res.json());
  }

  async revokeOrder(orderId: string, reason: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/rest/v1/rpc/revoke_paid_order`, {
      method: 'POST',
      headers: this.serviceHeaders(),
      body: JSON.stringify({
        p_order_id: orderId,
        p_reason: reason,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`revoke_paid_order RPC failed (${res.status}): ${errText}`);
    }
  }

  /**
   * Lists the authenticated user's own sessions via list_my_sessions RPC using their JWT.
   */
  async listUserSessions(userJwt: string): Promise<UserSessionSummary[]> {
    const res = await fetch(`${this.baseUrl}/rest/v1/rpc/list_my_sessions`, {
      method: 'POST',
      headers: {
        apikey: this.cfg.anonKey,
        Authorization: `Bearer ${userJwt}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    if (!res.ok) return [];
    return (await res.json()) as UserSessionSummary[];
  }

  /**
   * Posts a message using the user's own JWT (preserving auth.uid() & RLS) and
   * emits an authoritative Broadcast event via service_role (FR-CHT-01).
   */
  async postChatMessageAsUser(input: {
    userJwt: string;
    roomId: string;
    body: string;
    isAnonymous: boolean;
    cardType?: string | null;
    cardPayload?: Record<string, unknown> | null;
  }): Promise<PostedChatMessageResult> {
    const rpcRes = await fetch(`${this.baseUrl}/rest/v1/rpc/post_chat_message_v2`, {
      method: 'POST',
      headers: {
        apikey: this.cfg.anonKey,
        Authorization: `Bearer ${input.userJwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_room_id: input.roomId,
        p_body: input.body,
        p_is_anonymous: input.isAnonymous,
        p_card_type: input.cardType ?? null,
        p_card_payload: input.cardPayload ?? null,
      }),
    });

    if (!rpcRes.ok) {
      const errText = await rpcRes.text();
      const status = errText.includes('RATE_LIMITED') ? 429 : rpcRes.status >= 400 && rpcRes.status < 500 ? 400 : 500;
      return { message: null, error: errText, status };
    }

    const safeMsg = (await rpcRes.json()) as Record<string, unknown>;
    // Server-side authoritative Broadcast emission
    await fetch(`${this.baseUrl}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: this.serviceHeaders(),
      body: JSON.stringify({
        messages: [
          {
            topic: `realtime:room:${input.roomId}`,
            event: 'message.created',
            payload: { ...safeMsg, is_mine: false, has_prayed: false },
          },
        ],
      }),
    }).catch(() => {
      // Non-fatal if realtime HTTP broadcast is temporarily unreachable
    });

    return { message: safeMsg, error: null, status: 201 };
  }
}
