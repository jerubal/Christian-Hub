import Dexie, { type EntityTable } from 'dexie';
import type {
  BibleBundle,
  HighlightColor,
  NoteRefType,
  NoteTemplate,
  PrayerStatus,
} from '@christian-hub/shared';

export interface LocalBibleVerse {
  key: string;
  translation_code: string;
  osis_id: string;
  book: string;
  chapter: number;
  verse: number;
  text: string;
}

export interface LocalBibleBundle {
  translation_code: string;
  version: string;
  bundle: BibleBundle;
  loaded_at: string;
}

export interface LocalHighlight {
  id: string;
  osis_range: string;
  translation_code: string;
  color: HighlightColor;
  created_at: string;
  updated_at: string;
  pending_sync: boolean;
}

export interface LocalBookmark {
  id: string;
  osis_id: string;
  translation_code: string;
  label: string;
  created_at: string;
  pending_sync: boolean;
}

export interface LocalBibleTag {
  id: string;
  name: string;
  created_at: string;
}

export interface LocalHighlightTag {
  key: string;
  highlight_id: string;
  tag_id: string;
}

export interface LocalNoteRecord {
  id: string;
  template: NoteTemplate;
  title: string;
  content_text: string;
  is_encrypted: boolean;
  prayer_status?: PrayerStatus | null;
  answered_at?: string | null;
  version: number;
  created_at?: string;
  updated_at: string;
  deleted_at?: string | null;
  pending_sync: boolean;
}

export interface LocalNoteReferenceRecord {
  id: string;
  note_id: string;
  ref_type: NoteRefType;
  target_id: string;
  translation_code?: string | null;
  position_sec?: number | null;
  page_number?: number | null;
  excerpt_text?: string | null;
  created_at: string;
  pending_sync: boolean;
}

export interface LocalReadingCache {
  book_id: string;
  blob: Blob;
  cached_at: string;
}

export interface LocalOfflineAudio {
  track_id: string;
  blob: Blob;
  cached_at: string;
}

export interface OutboxMutation {
  client_mutation_id: string;
  entity_type: 'note' | 'note_ref' | 'highlight' | 'bookmark' | 'reading_progress' | 'playback_progress' | 'plan_day';
  op?: 'upsert' | 'delete';
  payload: Record<string, unknown>;
  base_version?: number;
  attempts: number;
  created_at: string;
}

export interface MetaEntry {
  key: string;
  value: string;
}

class ChristianHubDB extends Dexie {
  bible_verses!: EntityTable<LocalBibleVerse, 'key'>;
  bible_bundles!: EntityTable<LocalBibleBundle, 'translation_code'>;
  bible_highlights!: EntityTable<LocalHighlight, 'id'>;
  bible_bookmarks!: EntityTable<LocalBookmark, 'id'>;
  bible_tags!: EntityTable<LocalBibleTag, 'id'>;
  highlight_tags!: EntityTable<LocalHighlightTag, 'key'>;
  notes_cache!: EntityTable<LocalNoteRecord, 'id'>;
  note_references!: EntityTable<LocalNoteReferenceRecord, 'id'>;
  reading_cache!: EntityTable<LocalReadingCache, 'book_id'>;
  audio_offline!: EntityTable<LocalOfflineAudio, 'track_id'>;
  outbox!: EntityTable<OutboxMutation, 'client_mutation_id'>;
  meta!: EntityTable<MetaEntry, 'key'>;

  constructor() {
    super('christian-hub-local');
    this.version(1).stores({
      bible_verses: 'key, translation_code, book, [translation_code+book+chapter]',
      notes_cache: 'id, template, updated_at, pending_sync',
      reading_cache: 'book_id, cached_at',
      audio_offline: 'track_id, cached_at',
      outbox: 'client_mutation_id, entity_type, created_at',
      meta: 'key',
    });
    this.version(2).stores({
      bible_verses: 'key, translation_code, book, [translation_code+book+chapter]',
      bible_bundles: 'translation_code, version',
      bible_highlights: 'id, osis_range, translation_code, color, updated_at, pending_sync',
      bible_bookmarks: 'id, osis_id, translation_code, created_at, pending_sync',
      bible_tags: 'id, name',
      highlight_tags: 'key, highlight_id, tag_id',
      notes_cache: 'id, template, updated_at, pending_sync',
      reading_cache: 'book_id, cached_at',
      audio_offline: 'track_id, cached_at',
      outbox: 'client_mutation_id, entity_type, created_at',
      meta: 'key',
    });
    this.version(3).stores({
      bible_verses: 'key, translation_code, book, [translation_code+book+chapter]',
      bible_bundles: 'translation_code, version',
      bible_highlights: 'id, osis_range, translation_code, color, updated_at, pending_sync',
      bible_bookmarks: 'id, osis_id, translation_code, created_at, pending_sync',
      bible_tags: 'id, name',
      highlight_tags: 'key, highlight_id, tag_id',
      notes_cache: 'id, template, prayer_status, updated_at, pending_sync',
      note_references: 'id, note_id, ref_type, target_id, created_at, pending_sync',
      reading_cache: 'book_id, cached_at',
      audio_offline: 'track_id, cached_at',
      outbox: 'client_mutation_id, entity_type, created_at',
      meta: 'key',
    });
  }
}

export const localDb = new ChristianHubDB();
