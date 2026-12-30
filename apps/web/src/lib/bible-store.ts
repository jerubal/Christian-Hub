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
