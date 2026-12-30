import { describe, expect, it } from 'vitest';
import {
  buildReferenceDeepLink,
  buildReferenceLabel,
  filterNotes,
  pickDailyVerseOsis,
  resolveNoteConflict,
  type NoteEntity,
  type NoteReferenceEntity,
} from '../index';

const BASE_NOTE: NoteEntity = {
  id: 'note-1',
  template: 'prayer',
  title: 'Family Peace',
  content_text: 'Praying for peace and wisdom.',
  is_encrypted: false,
  prayer_status: 'active',
  answered_at: null,
  version: 3,
  created_at: '2026-12-28T08:00:00Z',
  updated_at: '2026-12-29T08:00:00Z',
  deleted_at: null,
};

describe('notebook conflict resolution & filtering', () => {
  it('applies local edit cleanly when base version matches remote', () => {
    const res = resolveNoteConflict(
      { title: 'Updated', content_text: 'New text', prayer_status: 'answered' },
      3,
      BASE_NOTE
    );
    expect(res).toEqual({ strategy: 'apply_local', nextVersion: 4 });
  });

  it('creates recoverable Offline Copy when remote version diverged', () => {
    const remote: NoteEntity = {
      ...BASE_NOTE,
      version: 4,
      content_text: 'Edited on laptop.',
    };
    const res = resolveNoteConflict(
      { title: 'Family Peace', content_text: 'Edited offline on phone.', prayer_status: 'active' },
      3,
      remote
    );
    expect(res.strategy).toBe('conflict_copy');
    if (res.strategy === 'conflict_copy') {
      expect(res.conflictCopyTitle).toBe('Family Peace (Offline Copy)');
      expect(res.conflictCopyBody).toBe('Edited offline on phone.');
      expect(res.primary.content_text).toBe('Edited on laptop.');
    }
  });

  it('returns no_change when diverged versions contain identical text', () => {
    const remote: NoteEntity = { ...BASE_NOTE, version: 5 };
    const res = resolveNoteConflict(
      { title: BASE_NOTE.title, content_text: BASE_NOTE.content_text, prayer_status: 'active' },
      3,
      remote
    );
    expect(res).toEqual({ strategy: 'no_change' });
  });

  it('builds canonical labels and deep links for every reference type', () => {
    const bibleRef: NoteReferenceEntity = {
      id: 'r1',
      note_id: 'note-1',
      ref_type: 'bible_verse',
      target_id: 'JHN.3.16',
      translation_code: 'WEB',
      created_at: '2026-12-29T00:00:00Z',
    };
    expect(buildReferenceLabel(bibleRef)).toBe('John 3:16 (WEB)');
    expect(buildReferenceDeepLink(bibleRef)).toBe('/bible/WEB/JHN.3.16');

    const ytRef: NoteReferenceEntity = {
      id: 'r2',
      note_id: 'note-1',
      ref_type: 'youtube_ts',
      target_id: 'vid-1',
      position_sec: 862,
      created_at: '2026-12-29T00:00:00Z',
    };
    expect(buildReferenceLabel(ytRef)).toBe('Video 14:22');
    expect(buildReferenceDeepLink(ytRef)).toBe('/video/vid-1?t=862');
  });

  it('filters notes by template, prayer status, keyword, date, and reference target', () => {
    const answered: NoteEntity = {
      ...BASE_NOTE,
      id: 'note-2',
      title: 'Job Provision',
      content_text: 'Thanking God for answered prayer!',
      prayer_status: 'answered',
      updated_at: '2026-12-30T08:00:00Z',
    };
    const refs = new Map<string, NoteReferenceEntity[]>([
      [
        'note-1',
        [
          {
            id: 'r1',
            note_id: 'note-1',
            ref_type: 'bible_verse',
            target_id: 'PHP.4.6',
            translation_code: 'WEB',
            created_at: '2026-12-29T00:00:00Z',
          },
        ],
      ],
    ]);

    expect(filterNotes([BASE_NOTE, answered], refs, { prayerStatus: 'answered' }).map((n) => n.id)).toEqual(['note-2']);
    expect(filterNotes([BASE_NOTE, answered], refs, { refTarget: 'PHP.4.6' }).map((n) => n.id)).toEqual(['note-1']);
    expect(filterNotes([BASE_NOTE, answered], refs, { query: 'provision' }).map((n) => n.id)).toEqual(['note-2']);
    expect(filterNotes([BASE_NOTE, answered], refs, { fromDate: '2026-12-30' }).map((n) => n.id)).toEqual(['note-2']);
  });

  it('picks a deterministic daily verse OSIS reference', () => {
    const a = pickDailyVerseOsis(new Date('2026-12-30T01:00:00Z'));
    const b = pickDailyVerseOsis(new Date('2026-12-30T23:00:00Z'));
    expect(a).toBe(b);
  });
});
