import type { BibleBundle, HighlightColor } from '@christian-hub/shared';
import { localDb, type LocalBibleTag, type LocalBookmark, type LocalHighlight } from './db';
import { supabase } from './supabase';

export const BUNDLED_TRANSLATIONS = [
  { code: 'WEB', name: 'World English Bible', version: '1.0.0', url: '/bible/web-v1.json' },
  { code: 'KJV', name: 'King James Version', version: '1.0.0', url: '/bible/kjv-v1.json' },
] as const;

const memoryCache = new Map<string, BibleBundle>();

/**
 * Loads a public-domain Bible translation from:
 * 1) In-memory cache (instant)
 * 2) IndexedDB (offline-ready)
 * 3) Same-origin /bible/{code}-v1.json asset (cached by Service Worker + persisted into IndexedDB)
 */
export async function loadBibleBundle(code: string): Promise<BibleBundle> {
  const upper = code.toUpperCase();
  const meta = BUNDLED_TRANSLATIONS.find((t) => t.code === upper) ?? BUNDLED_TRANSLATIONS[0];

  const inMem = memoryCache.get(meta.code);
  if (inMem && inMem.version === meta.version) {
    return inMem;
  }

  try {
    const cached = await localDb.bible_bundles.get(meta.code);
    if (cached && cached.version === meta.version && Object.keys(cached.bundle.books).length > 0) {
      memoryCache.set(meta.code, cached.bundle);
      return cached.bundle;
    }
  } catch {
    // IndexedDB unavailable in restricted browsing modes; proceed to fetch
  }

  const res = await fetch(meta.url);
  if (!res.ok) {
    throw new Error(`Failed to load ${meta.name} (${res.status})`);
  }
  const bundle = (await res.json()) as BibleBundle;
  memoryCache.set(meta.code, bundle);

  try {
    await localDb.bible_bundles.put({
      translation_code: meta.code,
      version: bundle.version,
      bundle,
      loaded_at: new Date().toISOString(),
    });
  } catch {
    // Best-effort offline persistence
  }

  return bundle;
}

export async function listHighlights(): Promise<LocalHighlight[]> {
  return localDb.bible_highlights.orderBy('updated_at').reverse().toArray();
}

export async function saveHighlight(input: {
  osis_range: string;
  translation_code: string;
  color: HighlightColor;
  userId?: string | null;
}): Promise<LocalHighlight> {
  const existing = await localDb.bible_highlights
    .where('osis_range')
    .equals(input.osis_range)
    .first();

  const now = new Date().toISOString();
  const record: LocalHighlight = {
    id: existing?.id ?? crypto.randomUUID(),
    osis_range: input.osis_range,
    translation_code: input.translation_code,
    color: input.color,
    created_at: existing?.created_at ?? now,
    updated_at: now,
    pending_sync: Boolean(input.userId),
  };

  await localDb.bible_highlights.put(record);

  if (supabase && input.userId) {
    const { error } = await supabase.from('bible_highlights').upsert({
      id: record.id,
      owner_id: input.userId,
      osis_range: record.osis_range,
      translation_code: record.translation_code,
      color: record.color,
    });
    if (!error) {
      record.pending_sync = false;
      await localDb.bible_highlights.put(record);
    }
  }
  return record;
}

export async function deleteHighlight(id: string, userId?: string | null): Promise<void> {
  await localDb.bible_highlights.delete(id);
  const tagLinks = await localDb.highlight_tags.where('highlight_id').equals(id).toArray();
  await localDb.highlight_tags.bulkDelete(tagLinks.map((t) => t.key));
  if (supabase && userId) {
    await supabase.from('bible_highlights').delete().eq('id', id).eq('owner_id', userId);
  }
}

export async function listBookmarks(): Promise<LocalBookmark[]> {
  return localDb.bible_bookmarks.orderBy('created_at').reverse().toArray();
}

export async function toggleBookmark(input: {
  osis_id: string;
  translation_code: string;
  label: string;
  userId?: string | null;
}): Promise<{ saved: boolean; bookmark: LocalBookmark | null }> {
  const existing = await localDb.bible_bookmarks
    .where('osis_id')
    .equals(input.osis_id)
    .first();

  if (existing) {
    await localDb.bible_bookmarks.delete(existing.id);
    if (supabase && input.userId) {
      await supabase.from('bible_bookmarks').delete().eq('id', existing.id).eq('owner_id', input.userId);
    }
    return { saved: false, bookmark: null };
  }

  const bookmark: LocalBookmark = {
    id: crypto.randomUUID(),
    osis_id: input.osis_id,
    translation_code: input.translation_code,
    label: input.label,
    created_at: new Date().toISOString(),
    pending_sync: Boolean(input.userId),
  };
  await localDb.bible_bookmarks.put(bookmark);

  if (supabase && input.userId) {
    const { error } = await supabase.from('bible_bookmarks').upsert({
      id: bookmark.id,
      owner_id: input.userId,
      osis_id: bookmark.osis_id,
      translation_code: bookmark.translation_code,
      label: bookmark.label,
    });
    if (!error) {
      bookmark.pending_sync = false;
      await localDb.bible_bookmarks.put(bookmark);
    }
  }
  return { saved: true, bookmark };
}

export async function listTags(): Promise<LocalBibleTag[]> {
  return localDb.bible_tags.orderBy('name').toArray();
}

export async function createTag(name: string, userId?: string | null): Promise<LocalBibleTag> {
  const clean = name.trim().slice(0, 40);
  const existing = await localDb.bible_tags
    .filter((t) => t.name.toLowerCase() === clean.toLowerCase())
    .first();
  if (existing) return existing;

  const tag: LocalBibleTag = {
    id: crypto.randomUUID(),
    name: clean,
    created_at: new Date().toISOString(),
  };
  await localDb.bible_tags.put(tag);
  if (supabase && userId) {
    await supabase.from('bible_tags').upsert({ id: tag.id, owner_id: userId, name: tag.name });
  }
  return tag;
}

export async function listHighlightTagMap(): Promise<Map<string, string[]>> {
  const rows = await localDb.highlight_tags.toArray();
  const map = new Map<string, string[]>();
  for (const row of rows) {
    const list = map.get(row.highlight_id) ?? [];
    list.push(row.tag_id);
    map.set(row.highlight_id, list);
  }
  return map;
}

export async function toggleHighlightTag(
  highlightId: string,
  tagId: string,
  userId?: string | null
): Promise<boolean> {
  const key = `${highlightId}:${tagId}`;
  const existing = await localDb.highlight_tags.get(key);
  if (existing) {
    await localDb.highlight_tags.delete(key);
    if (supabase && userId) {
      await supabase
        .from('highlight_tags')
        .delete()
        .eq('highlight_id', highlightId)
        .eq('tag_id', tagId);
    }
    return false;
  }
  await localDb.highlight_tags.put({ key, highlight_id: highlightId, tag_id: tagId });
  if (supabase && userId) {
    await supabase.from('highlight_tags').upsert({
      highlight_id: highlightId,
      tag_id: tagId,
      owner_id: userId,
    });
  }
  return true;
}

/**
 * Bidirectional sync for Bible highlights, bookmarks, tags, and highlight_tags (FR-BIB-03).
 * 1) Drains any locally created/updated records with pending_sync=true.
 * 2) Pulls remote records without overwriting pending local edits.
 */
export async function syncBibleStudyData(userId: string): Promise<{
  pushed: number;
  pulled: number;
  error: string | null;
}> {
  if (!supabase || !userId || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { pushed: 0, pulled: 0, error: null };
  }

  let pushed = 0;
  let pulled = 0;
  try {
    const pendingHighlights = await localDb.bible_highlights.filter((h) => h.pending_sync).toArray();
    for (const h of pendingHighlights) {
      const { error } = await supabase.from('bible_highlights').upsert({
        id: h.id,
        owner_id: userId,
        osis_range: h.osis_range,
        translation_code: h.translation_code,
        color: h.color,
      });
      if (!error) {
        await localDb.bible_highlights.put({ ...h, pending_sync: false });
        pushed += 1;
      }
    }

    const pendingBookmarks = await localDb.bible_bookmarks.filter((b) => b.pending_sync).toArray();
    for (const b of pendingBookmarks) {
      const { error } = await supabase.from('bible_bookmarks').upsert({
        id: b.id,
        owner_id: userId,
        osis_id: b.osis_id,
        translation_code: b.translation_code,
        label: b.label,
      });
      if (!error) {
        await localDb.bible_bookmarks.put({ ...b, pending_sync: false });
        pushed += 1;
      }
    }

    const [hlRes, bmRes, tagRes, linkRes] = await Promise.all([
      supabase.from('bible_highlights').select('id, osis_range, translation_code, color, created_at, updated_at').eq('owner_id', userId),
      supabase.from('bible_bookmarks').select('id, osis_id, translation_code, label, created_at').eq('owner_id', userId),
      supabase.from('bible_tags').select('id, name, created_at').eq('owner_id', userId),
      supabase.from('highlight_tags').select('highlight_id, tag_id').eq('owner_id', userId),
    ]);

    if (!hlRes.error && hlRes.data) {
      for (const row of hlRes.data) {
        const local = await localDb.bible_highlights.get(String(row.id));
        if (local?.pending_sync) continue;
        await localDb.bible_highlights.put({
          id: String(row.id),
          osis_range: String(row.osis_range),
          translation_code: String(row.translation_code),
          color: row.color as HighlightColor,
          created_at: String(row.created_at),
          updated_at: String(row.updated_at ?? row.created_at),
          pending_sync: false,
        });
        pulled += 1;
      }
    }

    if (!bmRes.error && bmRes.data) {
      for (const row of bmRes.data) {
        const local = await localDb.bible_bookmarks.get(String(row.id));
        if (local?.pending_sync) continue;
        await localDb.bible_bookmarks.put({
          id: String(row.id),
          osis_id: String(row.osis_id),
          translation_code: String(row.translation_code),
          label: String(row.label),
          created_at: String(row.created_at),
          pending_sync: false,
        });
        pulled += 1;
      }
    }

    if (!tagRes.error && tagRes.data) {
      await localDb.bible_tags.bulkPut(
        tagRes.data.map((r) => ({
          id: String(r.id),
          name: String(r.name),
          created_at: String(r.created_at),
        }))
      );
    }

    if (!linkRes.error && linkRes.data) {
      await localDb.highlight_tags.bulkPut(
        linkRes.data.map((r) => ({
          key: `${String(r.highlight_id)}:${String(r.tag_id)}`,
          highlight_id: String(r.highlight_id),
          tag_id: String(r.tag_id),
        }))
      );
    }

    return { pushed, pulled, error: null };
  } catch (err) {
    return { pushed, pulled, error: err instanceof Error ? err.message : 'Bible sync failed.' };
  }
}

export interface OnlineBibleSearchHit {
  osis_id: string;
  book: string;
  chapter: number;
  verse: number;
  text: string;
}

/**
 * Online PostgreSQL full-text search fallback via bible_verses.search_tsv (FR-BIB-04).
 */
export async function searchBibleOnlineFts(input: {
  translation: string;
  query: string;
  book?: string;
  limit?: number;
}): Promise<{ hits: OnlineBibleSearchHit[]; error: string | null }> {
  if (!supabase) return { hits: [], error: 'Supabase is not configured — using offline bundle search.' };
  const clean = input.query.trim();
  if (clean.length < 2) return { hits: [], error: null };
  let q = supabase
    .from('bible_verses')
    .select('osis_id, book, chapter, verse, text')
    .eq('translation_code', input.translation.toUpperCase())
    .textSearch('search_tsv', clean, { type: 'websearch' })
    .limit(input.limit ?? 50);
  if (input.book) q = q.eq('book', input.book);
  const { data, error } = await q;
  if (error) return { hits: [], error: error.message };
  return {
    hits: (data ?? []).map((r) => ({
      osis_id: String(r.osis_id),
      book: String(r.book),
      chapter: Number(r.chapter),
      verse: Number(r.verse),
      text: String(r.text),
    })),
    error: null,
  };
}
