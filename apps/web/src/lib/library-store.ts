import type {
  BookSummary,
  OrderRecord,
  PaymentProviderName,
} from '@christian-hub/shared';
import { localDb } from './db';
import { decryptBinaryBlob, encryptBinaryBlob } from './privacy-crypto';
import { supabase } from './supabase';

// ----------------------------------------------------------------------------
// Per-device non-extractable AES-GCM key for encrypted offline paid PDFs
// Stored via IndexedDB structured clone (never exported as raw bytes/localStorage)
// ----------------------------------------------------------------------------
const DEVICE_KEY_DB = 'chub-device-keys';
const DEVICE_KEY_STORE = 'keys';
const PAID_PDF_KEY_ID = 'paid-pdf-wrap-key';
const ENC_PREFIX = 'enc:';

function openDeviceKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DEVICE_KEY_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DEVICE_KEY_STORE)) {
        req.result.createObjectStore(DEVICE_KEY_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getOrCreateDevicePdfKey(): Promise<CryptoKey> {
  const db = await openDeviceKeyDb();
  const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
    const tx = db.transaction(DEVICE_KEY_STORE, 'readonly');
    const req = tx.objectStore(DEVICE_KEY_STORE).get(PAID_PDF_KEY_ID);
    req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
    req.onerror = () => reject(req.error);
  });
  if (existing) return existing;

  const created = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // non-extractable
    ['encrypt', 'decrypt']
  );
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DEVICE_KEY_STORE, 'readwrite');
    tx.objectStore(DEVICE_KEY_STORE).put(created, PAID_PDF_KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return created;
}

export async function cacheEncryptedPaidPdfOffline(
  bookId: string,
  signedUrl: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(signedUrl);
    if (!res.ok) return { ok: false, error: `Download failed (${res.status})` };
    const plainBytes = await res.arrayBuffer();
    const key = await getOrCreateDevicePdfKey();
    const { iv, ciphertext } = await encryptBinaryBlob(key, plainBytes);
    const combined = new Uint8Array(12 + ciphertext.byteLength);
    combined.set(iv, 0);
    combined.set(new Uint8Array(ciphertext), 12);
    await localDb.reading_cache.put({
      book_id: `${ENC_PREFIX}${bookId}`,
      blob: new Blob([combined], { type: 'application/octet-stream' }),
      cached_at: new Date().toISOString(),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Encrypted caching failed.' };
  }
}

export async function getCachedPaidPdfBlob(bookId: string): Promise<Blob | null> {
  try {
    const row = await localDb.reading_cache.get(`${ENC_PREFIX}${bookId}`);
    if (!row?.blob) return null;
    const raw = new Uint8Array(await row.blob.arrayBuffer());
    if (raw.byteLength <= 12) return null;
    const iv = new Uint8Array(raw.buffer.slice(0, 12));
    const ciphertext = raw.buffer.slice(12);
    const key = await getOrCreateDevicePdfKey();
    const plain = await decryptBinaryBlob(key, iv, ciphertext);
    return new Blob([plain], { type: 'application/pdf' });
  } catch {
    return null;
  }
}

export async function removeCachedPaidPdf(bookId: string): Promise<void> {
  await localDb.reading_cache.delete(`${ENC_PREFIX}${bookId}`);
}

export async function cleanupRevokedPaidPdfCache(activeBookIds: ReadonlySet<string>): Promise<number> {
  const rows = await localDb.reading_cache.toArray();
  const staleKeys = rows
    .filter((r) => r.book_id.startsWith(ENC_PREFIX) && !activeBookIds.has(r.book_id.slice(ENC_PREFIX.length)))
    .map((r) => r.book_id);
  if (staleKeys.length > 0) {
    await localDb.reading_cache.bulkDelete(staleKeys);
  }
  return staleKeys.length;
}

export async function cacheFreePdfOffline(bookId: string, pdfUrl: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(pdfUrl);
    if (!res.ok) return { ok: false, error: `Download failed (${res.status})` };
    const blob = await res.blob();
    await localDb.reading_cache.put({
      book_id: bookId,
      blob,
      cached_at: new Date().toISOString(),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to cache PDF offline.' };
  }
}

export async function getCachedPdfBlob(bookId: string): Promise<Blob | null> {
  try {
    const row = await localDb.reading_cache.get(bookId);
    return row?.blob ?? null;
  } catch {
    return null;
  }
}

export async function removeCachedPdf(bookId: string): Promise<void> {
  await localDb.reading_cache.delete(bookId);
}

export const SAMPLE_BOOKS: BookSummary[] = [
  {
    id: 'classic-pilgrims-progress',
    title: "The Pilgrim's Progress (Sample Preview)",
    author: 'John Bunyan (Public Domain)',
    category: 'Classics',
    language: 'en',
    description:
      'Allegory of the Christian journey from the City of Destruction to the Celestial City.',
    page_count: 3,
    has_text_layer: true,
    is_free: true,
    price_cents: 0,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'As I walked through the wilderness of this world, I lighted on a certain place where was a Den, and I laid me down in that place to sleep: and, as I slept, I dreamed a dream.',
      'I saw a man clothed with rags, standing in a certain place, with his face from his own house, a book in his hand, and a great burden upon his back.',
      'Then said Evangelist, Keep that light in your eye, and go up directly thereto: so shalt thou see the gate; at which, when thou knockest, it shall be told thee what thou shalt do.',
    ],
  },
  {
    id: 'classic-confessions',
    title: 'Confessions (Sample Preview)',
    author: 'Augustine of Hippo (Public Domain)',
    category: 'Devotional',
    language: 'en',
    description: 'Classic spiritual autobiography of grace, repentance, and prayer.',
    page_count: 2,
    has_text_layer: true,
    is_free: true,
    price_cents: 0,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'Great art Thou, O Lord, and greatly to be praised; great is Thy power, and Thy wisdom infinite.',
      'Thou hast made us for Thyself, and our heart is restless, until it repose in Thee.',
    ],
  },
  {
    id: 'paid-preview-study-guide',
    title: 'Walking in Wisdom Study Guide',
    author: 'Publisher Partner Catalog',
    category: 'Bible Study',
    language: 'en',
    description:
      'Paid Bookstore edition delivered via 15-minute signed Cloudflare R2 URLs with Chapa/Stripe dual-rail checkout.',
    page_count: 140,
    has_text_layer: true,
    is_free: false,
    price_cents: 900,
    currency: 'USD',
    pdf_url: null,
    sample_pages: [
      'Chapter 1 Sample Preview: Wisdom begins with reverent humility before God and attentive reading of Scripture in daily life.',
    ],
  },
];

const LOCAL_ORDERS_KEY = 'chub-demo-orders';

function readLocalOrders(): OrderRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ORDERS_KEY);
    return raw ? (JSON.parse(raw) as OrderRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalOrders(rows: OrderRecord[]): void {
  try {
    localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(rows));
  } catch {
    // Ignore storage errors
  }
}

export async function loadActiveEntitlements(userId?: string | null): Promise<Set<string>> {
  if (!supabase || !userId) return new Set();
  const { data, error } = await supabase
    .from('entitlements')
    .select('book_id')
    .eq('user_id', userId)
    .eq('status', 'active');
  if (error || !data) return new Set();
  return new Set(data.map((r) => String(r.book_id)));
}

export async function loadMyOrders(userId?: string | null): Promise<OrderRecord[]> {
  if (supabase && userId) {
    const { data, error } = await supabase
      .from('orders')
      .select('id, total_cents, currency, status, idempotency_key, created_at, entitlements(book_id, books(title))')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (!error && data) {
      return data.map((row) => {
        const ents = (row.entitlements ?? []) as Array<{
          book_id?: string;
          books?: { title?: string } | Array<{ title?: string }> | null;
        }>;
        const firstEnt = ents[0];
        const bookObj = Array.isArray(firstEnt?.books) ? firstEnt?.books[0] : firstEnt?.books;
        return {
          id: String(row.id),
          book_id: firstEnt?.book_id ? String(firstEnt.book_id) : '',
          book_title: bookObj?.title ? String(bookObj.title) : 'Bookstore Order',
          provider: 'stripe',
          total_cents: Number(row.total_cents),
          currency: String(row.currency),
          status: row.status as OrderRecord['status'],
          idempotency_key: String(row.idempotency_key),
          created_at: String(row.created_at),
        };
      });
    }
  }
  return readLocalOrders();
}

export async function createCheckoutOrder(input: {
  book: BookSummary;
  provider: PaymentProviderName;
  userId?: string | null;
}): Promise<{ order: OrderRecord | null; note: string; error: string | null }> {
  const idempotencyKey = crypto.randomUUID();
  if (supabase && input.userId && /^[0-9a-f-]{36}$/i.test(input.book.id)) {
    const { data, error } = await supabase.rpc('create_paid_order', {
      p_book_id: input.book.id,
      p_idempotency_key: idempotencyKey,
    });
    if (error || !data) {
      return { order: null, note: '', error: error?.message ?? 'Unable to create order.' };
    }
    const row = data as Record<string, unknown>;
    return {
      order: {
        id: String(row.id),
        book_id: input.book.id,
        book_title: input.book.title,
        provider: input.provider,
        total_cents: Number(row.total_cents),
        currency: String(row.currency),
        status: row.status as OrderRecord['status'],
        idempotency_key: idempotencyKey,
        created_at: String(row.created_at),
      },
      note: `Pending order created for ${input.provider.toUpperCase()}. Connect live ${input.provider.toUpperCase()} keys in workers/commerce-api to redirect to hosted checkout and fulfill via verified webhook.`,
      error: null,
    };
  }

  const order: OrderRecord = {
    id: crypto.randomUUID(),
    book_id: input.book.id,
    book_title: input.book.title,
    provider: input.provider,
    total_cents: input.book.price_cents,
    currency: input.book.currency,
    status: 'pending',
    idempotency_key: idempotencyKey,
    created_at: new Date().toISOString(),
  };
  writeLocalOrders([order, ...readLocalOrders()]);
  return {
    order,
    note: `Preview pending order saved locally for ${input.provider.toUpperCase()}. Entitlement unlocks strictly after verified server webhook (never client-side).`,
    error: null,
  };
}

export async function startCheckoutSession(input: {
  orderId: string;
  provider: PaymentProviderName;
}): Promise<{ checkout_url: string | null; error: string | null }> {
  const apiBase = (import.meta.env.VITE_COMMERCE_API_BASE_URL as string | undefined)?.replace(/\/$/, '');
  if (!apiBase || !supabase) {
    return { checkout_url: null, error: null };
  }
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return { checkout_url: null, error: 'Sign in required.' };

  const res = await fetch(`${apiBase}/api/v1/orders/${encodeURIComponent(input.orderId)}/checkout`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ provider: input.provider }),
  });
  const json = (await res.json()) as { checkout_url?: string; error?: string };
  if (!res.ok || !json.checkout_url) {
    return { checkout_url: null, error: json.error ?? `Checkout init failed (${res.status}).` };
  }
  return { checkout_url: json.checkout_url, error: null };
}

export async function requestSignedPaidPdfUrl(bookId: string): Promise<{
  url: string | null;
  expires_at: string | null;
  error: string | null;
}> {
  const apiBase = (import.meta.env.VITE_COMMERCE_API_BASE_URL as string | undefined)?.replace(/\/$/, '');
  if (!apiBase || !supabase) {
    return {
      url: null,
      expires_at: null,
      error: 'Connect VITE_COMMERCE_API_BASE_URL & workers/commerce-api to issue 15-minute R2 presigned PDF URLs.',
    };
  }
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return { url: null, expires_at: null, error: 'Sign in required.' };

  const res = await fetch(`${apiBase}/api/v1/library/books/${encodeURIComponent(bookId)}/read-session`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const json = (await res.json()) as { url?: string; expires_at?: string; message?: string };
  if (!res.ok || !json.url) {
    return { url: null, expires_at: null, error: json.message ?? `Access denied (${res.status}).` };
  }
  return { url: json.url, expires_at: json.expires_at ?? null, error: null };
}

export interface LocalReadingProgress {
  book_id: string;
  last_read_page: number;
  bookmarks: number[];
  updated_at: string;
}

const PROGRESS_KEY = 'chub-reading-progress';

function readProgressMap(): Record<string, LocalReadingProgress> {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LocalReadingProgress>) : {};
  } catch {
    return {};
  }
}

export function getReadingProgress(bookId: string): LocalReadingProgress {
  return (
    readProgressMap()[bookId] ?? {
      book_id: bookId,
      last_read_page: 1,
      bookmarks: [],
      updated_at: new Date().toISOString(),
    }
  );
}

export function getMostRecentReadingProgress(): LocalReadingProgress | null {
  const entries = Object.values(readProgressMap());
  if (entries.length === 0) return null;
  entries.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  return entries[0] ?? null;
}

export async function saveReadingProgress(
  entry: LocalReadingProgress,
  userId?: string | null
): Promise<void> {
  const map = readProgressMap();
  map[entry.book_id] = { ...entry, updated_at: new Date().toISOString() };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(entry.book_id)) {
    await supabase.from('reading_progress').upsert({
      user_id: userId,
      book_id: entry.book_id,
      last_read_page: entry.last_read_page,
      bookmarks: entry.bookmarks.map((page) => ({ page })),
      updated_at: new Date().toISOString(),
    });
  }
}

export async function loadBookCatalog(): Promise<{
  books: BookSummary[];
  isSampleData: boolean;
}> {
  if (supabase) {
    const { data, error } = await supabase
      .from('books')
      .select(
        'id, title, author, category, language, description, page_count, has_text_layer, is_free, price_cents, currency, r2_object_key'
      )
      .eq('is_published', true)
      .order('title', { ascending: true })
      .limit(100);

    const cdnBase = (import.meta.env.VITE_R2_PUBLIC_CDN_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
    if (!error && (data?.length ?? 0) > 0) {
      return {
        books: data!.map((b) => ({
          id: String(b.id),
          title: String(b.title),
          author: String(b.author),
          category: String(b.category),
          language: String(b.language),
          description: String(b.description ?? ''),
          page_count: Number(b.page_count ?? 1),
          has_text_layer: Boolean(b.has_text_layer),
          is_free: Boolean(b.is_free),
          price_cents: Number(b.price_cents ?? 0),
          currency: String(b.currency ?? 'USD'),
          pdf_url: b.is_free && cdnBase ? `${cdnBase}/${String(b.r2_object_key)}` : null,
        })),
        isSampleData: false,
      };
    }
  }
  return { books: SAMPLE_BOOKS, isSampleData: true };
}
