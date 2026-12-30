import type { BookSummary } from '@christian-hub/shared';
import { supabase } from './supabase';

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
    title: 'Walking in Wisdom Study Guide (Phase 3 Preview)',
    author: 'Publisher Partner Catalog',
    category: 'Bible Study',
    language: 'en',
    description:
      'Paid Bookstore item — delivered in Phase 3 via 15-minute signed Cloudflare R2 URLs with Chapa/Stripe dual-rail checkout.',
    page_count: 140,
    has_text_layer: true,
    is_free: false,
    price_cents: 900,
    currency: 'USD',
    pdf_url: null,
  },
];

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
