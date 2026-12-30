import Dexie, { type EntityTable } from 'dexie';
import type { NoteTemplate, PrayerStatus } from '@christian-hub/shared';

export interface LocalBibleVerse {
  key: string; // `${translation}:${osis_id}`
  translation_code: string;
  osis_id: string;
  book: string;
  chapter: number;
  verse: number;
  text: string;
}

export interface LocalNoteRecord {
  id: string;
  template: NoteTemplate;
  title: string;
  content_text: string;
  is_encrypted: boolean;
  prayer_status?: PrayerStatus | null;
  version: number;
  updated_at: string;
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
  entity_type: 'note' | 'highlight' | 'reading_progress' | 'playback_progress' | 'plan_day';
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
  notes_cache!: EntityTable<LocalNoteRecord, 'id'>;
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
  }
}

export const localDb = new ChristianHubDB();
