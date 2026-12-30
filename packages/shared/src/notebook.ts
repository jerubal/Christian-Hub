import { buildAudioLink, buildBibleLink, buildLibraryLink, buildVideoLink, formatTimestamp } from './deep-links';
import { formatOsisDisplay, isValidOsisRange } from './osis';
import type { NoteRefType, NoteTemplate, PrayerStatus } from './types';

export interface NoteTemplateMeta {
  id: NoteTemplate;
  label: string;
  description: string;
  starterBody: string;
}

export const NOTE_TEMPLATES: readonly NoteTemplateMeta[] = [
  {
    id: 'sermon',
    label: 'Sermon Notes',
    description: 'Capture teaching points, Scripture references, and takeaways.',
    starterBody: 'Speaker:\nKey Scripture:\n\nMain Points:\n- \n\nApplication:\n',
  },
  {
    id: 'prayer',
    label: 'Prayer Journal',
    description: 'Track personal requests and celebrate answered prayers.',
    starterBody: 'Prayer Request:\n\nScripture to Pray:\n\nReflection / Praise:\n',
  },
  {
    id: 'soap',
    label: 'SOAP Devotion',
    description: 'Scripture, Observation, Application, Prayer study method.',
    starterBody: 'S — Scripture:\n\nO — Observation:\n\nA — Application:\n\nP — Prayer:\n',
  },
  {
    id: 'free',
    label: 'Free Diary',
    description: 'Open personal reflection and spiritual journaling.',
    starterBody: '',
  },
];

export const NOTE_TEMPLATE_MAP: Readonly<Record<NoteTemplate, NoteTemplateMeta>> = {
  sermon: NOTE_TEMPLATES[0]!,
  prayer: NOTE_TEMPLATES[1]!,
  soap: NOTE_TEMPLATES[2]!,
  free: NOTE_TEMPLATES[3]!,
};

export interface NoteEntity {
  id: string;
  template: NoteTemplate;
  title: string;
  content_text: string;
  is_encrypted: boolean;
  prayer_status: PrayerStatus | null;
  answered_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface NoteReferenceEntity {
  id: string;
  note_id: string;
  ref_type: NoteRefType;
  target_id: string;
  translation_code?: string | null;
  position_sec?: number | null;
  page_number?: number | null;
  excerpt_text?: string | null;
  created_at: string;
}

export function buildReferenceLabel(ref: NoteReferenceEntity): string {
  switch (ref.ref_type) {
    case 'bible_verse':
      return `${formatOsisDisplay(ref.target_id)}${ref.translation_code ? ` (${ref.translation_code})` : ''}`;
    case 'audio_ts':
      return `Audio ${formatTimestamp(ref.position_sec ?? 0)}`;
    case 'youtube_ts':
      return `Video ${formatTimestamp(ref.position_sec ?? 0)}`;
    case 'book_quote':
      return `Book${ref.page_number ? ` p.${ref.page_number}` : ''}`;
  }
}

export function buildReferenceDeepLink(ref: NoteReferenceEntity): string {
  switch (ref.ref_type) {
    case 'bible_verse':
      if (isValidOsisRange(ref.target_id)) {
        return buildBibleLink(ref.translation_code || 'WEB', ref.target_id);
      }
      return '/bible';
    case 'audio_ts':
      return buildAudioLink(ref.target_id, ref.position_sec ?? undefined);
    case 'youtube_ts':
      return buildVideoLink(ref.target_id, ref.position_sec ?? undefined);
    case 'book_quote':
      return buildLibraryLink(ref.target_id, ref.page_number ?? undefined);
  }
}

export type ConflictResolution =
  | { strategy: 'apply_local'; nextVersion: number }
  | { strategy: 'no_change' }
  | {
      strategy: 'conflict_copy';
      primary: NoteEntity;
      conflictCopyTitle: string;
      conflictCopyBody: string;
    };

/**
 * Deterministic optimistic-lock conflict resolver (docs/architecture.md §8):
 * - Matching version: apply local edit and increment version
 * - Diverged remote & local content: keep remote as primary and preserve
 *   the losing local edit as a recoverable "(Offline Copy)" note.
 */
export function resolveNoteConflict(
  local: Pick<NoteEntity, 'title' | 'content_text' | 'prayer_status'>,
  localBaseVersion: number,
  remote: NoteEntity
): ConflictResolution {
  if (remote.version === localBaseVersion) {
    return { strategy: 'apply_local', nextVersion: remote.version + 1 };
  }

  const sameContent =
    remote.title.trim() === local.title.trim() &&
    remote.content_text.trim() === local.content_text.trim() &&
    remote.prayer_status === local.prayer_status;

  if (sameContent) {
    return { strategy: 'no_change' };
  }

  const baseTitle = local.title.trim() || 'Untitled Note';
  const suffix = ' (Offline Copy)';
  const maxBaseLen = Math.max(0, 200 - suffix.length);
  return {
    strategy: 'conflict_copy',
    primary: remote,
    conflictCopyTitle: `${baseTitle.slice(0, maxBaseLen)}${suffix}`,
    conflictCopyBody: local.content_text,
  };
}

export interface NoteFilter {
  template?: NoteTemplate | 'all';
  prayerStatus?: PrayerStatus | 'all';
  query?: string;
  fromDate?: string; // YYYY-MM-DD
  toDate?: string;   // YYYY-MM-DD
  refTarget?: string;
}

export function filterNotes(
  notes: readonly NoteEntity[],
  refsByNote: ReadonlyMap<string, readonly NoteReferenceEntity[]>,
  filter: NoteFilter,
  decryptedBodyById?: ReadonlyMap<string, string>
): NoteEntity[] {
  const q = filter.query?.trim().toLowerCase() ?? '';
  const refNeedle = filter.refTarget?.trim().toLowerCase() ?? '';

  return notes
    .filter((note) => {
      if (note.deleted_at) return false;
      if (filter.template && filter.template !== 'all' && note.template !== filter.template) {
        return false;
      }
      if (
        filter.prayerStatus &&
        filter.prayerStatus !== 'all' &&
        (note.template !== 'prayer' || note.prayer_status !== filter.prayerStatus)
      ) {
        return false;
      }
      if (filter.fromDate && note.updated_at.slice(0, 10) < filter.fromDate) {
        return false;
      }
      if (filter.toDate && note.updated_at.slice(0, 10) > filter.toDate) {
        return false;
      }
      const refs = refsByNote.get(note.id) ?? [];
      if (refNeedle && !refs.some((r) => r.target_id.toLowerCase().includes(refNeedle))) {
        return false;
      }
      if (q) {
        // Encrypted notes are searched ONLY when client-side decrypted text is unlocked in memory
        const searchableBody = note.is_encrypted
          ? (decryptedBodyById?.get(note.id) ?? '')
          : note.content_text;
        const haystack = [
          note.title,
          searchableBody,
          ...refs.map((r) => `${buildReferenceLabel(r)} ${r.excerpt_text ?? ''}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export const DAILY_VERSE_OSIS_POOL: readonly string[] = [
  'PHP.4.6',
  'PSA.23.1',
  'JHN.3.16',
  'PRO.3.5',
  'ROM.8.28',
  'ISA.41.10',
  'PSA.1.1',
  'MAT.11.28',
];

export function pickDailyVerseOsis(date: Date = new Date()): string {
  const utcDay = Math.floor(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86_400_000
  );
  const idx = ((utcDay % DAILY_VERSE_OSIS_POOL.length) + DAILY_VERSE_OSIS_POOL.length) % DAILY_VERSE_OSIS_POOL.length;
  return DAILY_VERSE_OSIS_POOL[idx] ?? 'PHP.4.6';
}
