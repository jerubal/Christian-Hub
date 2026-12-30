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
}
