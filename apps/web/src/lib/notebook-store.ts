import {
  MAX_PRIVATE_NOTE_QUOTE_CHARS,
  resolveNoteConflict,
  truncateExcerpt,
  type NoteEntity,
  type NoteRefType,
  type NoteReferenceEntity,
  type NoteTemplate,
  type PrayerStatus,
} from '@christian-hub/shared';
import {
  localDb,
  type LocalNoteRecord,
  type LocalNoteReferenceRecord,
} from './db';
import { supabase } from './supabase';

function toNoteEntity(row: LocalNoteRecord): NoteEntity {
  return {
    id: row.id,
    template: row.template,
    title: row.title,
    content_text: row.content_text,
    is_encrypted: row.is_encrypted,
    prayer_status: row.prayer_status ?? (row.template === 'prayer' ? 'active' : null),
    answered_at: row.answered_at ?? null,
    version: row.version,
    created_at: row.created_at ?? row.updated_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at ?? null,
  };
}

function toRefEntity(row: LocalNoteReferenceRecord): NoteReferenceEntity {
  return {
    id: row.id,
    note_id: row.note_id,
    ref_type: row.ref_type,
    target_id: row.target_id,
    translation_code: row.translation_code ?? null,
    position_sec: row.position_sec ?? null,
    page_number: row.page_number ?? null,
    excerpt_text: row.excerpt_text ?? null,
    created_at: row.created_at,
  };
}

export async function loadLocalNotesSnapshot(): Promise<{
  notes: NoteEntity[];
  refsByNote: Map<string, NoteReferenceEntity[]>;
  pendingCount: number;
}> {
  const [rawNotes, rawRefs, pendingMutations] = await Promise.all([
    localDb.notes_cache.toArray(),
    localDb.note_references.toArray(),
    localDb.outbox.count(),
  ]);

  const notes = rawNotes
    .map(toNoteEntity)
    .filter((n) => !n.deleted_at)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  const refsByNote = new Map<string, NoteReferenceEntity[]>();
  for (const r of rawRefs) {
    const list = refsByNote.get(r.note_id) ?? [];
    list.push(toRefEntity(r));
    refsByNote.set(r.note_id, list);
  }
  return { notes, refsByNote, pendingCount: pendingMutations };
}

export async function createNoteLocal(input: {
  template: NoteTemplate;
  title: string;
  content_text: string;
  prayer_status?: PrayerStatus | null;
}): Promise<NoteEntity> {
  const now = new Date().toISOString();
  const note: NoteEntity = {
    id: crypto.randomUUID(),
    template: input.template,
    title: input.title.trim().slice(0, 200),
    content_text: input.content_text,
    is_encrypted: false,
    prayer_status: input.template === 'prayer' ? (input.prayer_status ?? 'active') : null,
    answered_at: input.prayer_status === 'answered' ? now : null,
    version: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };

  await localDb.notes_cache.put({ ...note, pending_sync: true });
  await localDb.outbox.put({
    client_mutation_id: crypto.randomUUID(),
    entity_type: 'note',
    op: 'upsert',
    base_version: 0,
    payload: { note },
    attempts: 0,
    created_at: now,
  });
  return note;
}

export async function updateNoteLocal(
  existing: NoteEntity,
  patch: {
    template?: NoteTemplate;
    title?: string;
    content_text?: string;
    is_encrypted?: boolean;
    prayer_status?: PrayerStatus | null;
  }
): Promise<NoteEntity> {
  const now = new Date().toISOString();
  const nextTemplate = patch.template ?? existing.template;
  const nextPrayerStatus =
    nextTemplate === 'prayer' ? (patch.prayer_status ?? existing.prayer_status ?? 'active') : null;
  const nextAnsweredAt =
    nextPrayerStatus === 'answered'
      ? (existing.answered_at ?? now)
      : null;

  const updated: NoteEntity = {
    ...existing,
    template: nextTemplate,
    title: (patch.title ?? existing.title).slice(0, 200),
    content_text: patch.content_text ?? existing.content_text,
    is_encrypted: patch.is_encrypted ?? existing.is_encrypted,
    prayer_status: nextPrayerStatus,
    answered_at: nextAnsweredAt,
    updated_at: now,
  };

  await localDb.notes_cache.put({ ...updated, pending_sync: true });

  // Coalesce multiple rapid autosaves for the same note while keeping earliest base_version
  const existingQueued = await localDb.outbox
    .where('entity_type')
    .equals('note')
    .filter((m) => (m.payload.note as NoteEntity | undefined)?.id === updated.id)
    .first();

  await localDb.outbox.put({
    client_mutation_id: existingQueued?.client_mutation_id ?? crypto.randomUUID(),
    entity_type: 'note',
    op: 'upsert',
    base_version: existingQueued?.base_version ?? existing.version,
    payload: { note: updated },
    attempts: 0,
    created_at: existingQueued?.created_at ?? now,
  });

  return updated;
}

export async function softDeleteNoteLocal(note: NoteEntity): Promise<void> {
  const now = new Date().toISOString();
  const deleted: NoteEntity = { ...note, deleted_at: now, updated_at: now };
  await localDb.notes_cache.put({ ...deleted, pending_sync: true });
  await localDb.outbox.put({
    client_mutation_id: crypto.randomUUID(),
    entity_type: 'note',
    op: 'delete',
    base_version: note.version,
    payload: { note: deleted },
    attempts: 0,
    created_at: now,
  });
}

export async function attachNoteReferenceLocal(input: {
  note_id: string;
  ref_type: NoteRefType;
  target_id: string;
  translation_code?: string | null;
  position_sec?: number | null;
  page_number?: number | null;
  excerpt_text?: string | null;
}): Promise<NoteReferenceEntity> {
  const excerpt = input.excerpt_text
    ? truncateExcerpt(input.excerpt_text, MAX_PRIVATE_NOTE_QUOTE_CHARS).text
    : null;
  const now = new Date().toISOString();

  const ref: NoteReferenceEntity = {
    id: crypto.randomUUID(),
    note_id: input.note_id,
    ref_type: input.ref_type,
    target_id: input.target_id,
    translation_code: input.translation_code ?? null,
    position_sec: input.position_sec ?? null,
    page_number: input.page_number ?? null,
    excerpt_text: excerpt,
    created_at: now,
  };

  await localDb.note_references.put({ ...ref, pending_sync: true });
  await localDb.outbox.put({
    client_mutation_id: crypto.randomUUID(),
    entity_type: 'note_ref',
    op: 'upsert',
    payload: { ref },
    attempts: 0,
    created_at: now,
  });
  return ref;
}

export async function detachNoteReferenceLocal(refId: string): Promise<void> {
  await localDb.note_references.delete(refId);
  await localDb.outbox.put({
    client_mutation_id: crypto.randomUUID(),
    entity_type: 'note_ref',
    op: 'delete',
    payload: { id: refId },
    attempts: 0,
    created_at: new Date().toISOString(),
  });
}

export interface SyncReport {
  synced: number;
  conflicts: number;
  failed: number;
}

function fromSupabaseNote(row: Record<string, unknown>): NoteEntity {
  const contentObj = (row.content ?? {}) as { text?: string; payload?: string };
  const isEncrypted = Boolean(row.is_encrypted);
  return {
    id: String(row.id),
    template: (row.template as NoteTemplate) ?? 'free',
    title: String(row.title ?? ''),
    content_text: isEncrypted
      ? String(contentObj.payload ?? '')
      : String(row.content_text ?? contentObj.text ?? ''),
    is_encrypted: isEncrypted,
    prayer_status: (row.prayer_status as PrayerStatus | null) ?? null,
    answered_at: row.answered_at ? String(row.answered_at) : null,
    version: Number(row.version ?? 1),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    deleted_at: row.deleted_at ? String(row.deleted_at) : null,
  };
}

/**
 * Drains the offline IndexedDB outbox to Supabase using optimistic locking
 * (base_version) and conflict-copy preservation (docs/architecture.md §8).
 */
export async function syncNotesWithSupabase(userId: string): Promise<SyncReport> {
  const report: SyncReport = { synced: 0, conflicts: 0, failed: 0 };
  if (!supabase || !navigator.onLine) return report;

  const queue = await localDb.outbox.orderBy('created_at').toArray();

  for (const item of queue) {
    if (item.entity_type === 'note') {
      const localNote = item.payload.note as NoteEntity | undefined;
      if (!localNote) {
        await localDb.outbox.delete(item.client_mutation_id);
        continue;
      }

      if (item.op === 'delete') {
        const { error } = await supabase
          .from('notes')
          .update({ deleted_at: localNote.deleted_at ?? new Date().toISOString() })
          .eq('id', localNote.id)
          .eq('owner_id', userId);
        if (!error) {
          await localDb.outbox.delete(item.client_mutation_id);
          report.synced += 1;
        } else {
          report.failed += 1;
        }
        continue;
      }

      const { data: remoteRow, error: fetchErr } = await supabase
        .from('notes')
        .select('*')
        .eq('id', localNote.id)
        .eq('owner_id', userId)
        .maybeSingle();

      if (fetchErr) {
        report.failed += 1;
        continue;
      }

      if (!remoteRow) {
        const remoteContent = localNote.is_encrypted
          ? { format: 'e2ee', payload: localNote.content_text }
          : { format: 'plain', text: localNote.content_text };
        const { error: insErr } = await supabase.from('notes').insert({
          id: localNote.id,
          owner_id: userId,
          template: localNote.template,
          title: localNote.title,
          content: remoteContent,
          content_text: localNote.is_encrypted ? null : localNote.content_text,
          is_encrypted: localNote.is_encrypted,
          prayer_status: localNote.prayer_status,
          answered_at: localNote.answered_at,
          version: 1,
        });
        if (!insErr) {
          await localDb.notes_cache.put({ ...localNote, version: 1, pending_sync: false });
          await localDb.outbox.delete(item.client_mutation_id);
          report.synced += 1;
        } else {
          report.failed += 1;
        }
        continue;
      }

      const remote = fromSupabaseNote(remoteRow as Record<string, unknown>);
      const resolution = resolveNoteConflict(localNote, item.base_version ?? localNote.version, remote);

      if (resolution.strategy === 'no_change') {
        await localDb.notes_cache.put({ ...remote, pending_sync: false });
        await localDb.outbox.delete(item.client_mutation_id);
        report.synced += 1;
        continue;
      }

      if (resolution.strategy === 'apply_local') {
        const remoteContent = localNote.is_encrypted
          ? { format: 'e2ee', payload: localNote.content_text }
          : { format: 'plain', text: localNote.content_text };
        const { data: updatedRow, error: updErr } = await supabase
          .from('notes')
          .update({
            template: localNote.template,
            title: localNote.title,
            content: remoteContent,
            content_text: localNote.is_encrypted ? null : localNote.content_text,
            is_encrypted: localNote.is_encrypted,
            prayer_status: localNote.prayer_status,
            answered_at: localNote.answered_at,
            version: resolution.nextVersion,
          })
          .eq('id', localNote.id)
          .eq('owner_id', userId)
          .eq('version', remote.version)
          .select('*')
          .maybeSingle();

        if (!updErr && updatedRow) {
          await localDb.notes_cache.put({
            ...fromSupabaseNote(updatedRow as Record<string, unknown>),
            pending_sync: false,
          });
          await localDb.outbox.delete(item.client_mutation_id);
          report.synced += 1;
        } else {
          report.failed += 1;
        }
        continue;
      }

      // Conflict copy: keep remote as primary, preserve local draft as recoverable copy
      const copyId = crypto.randomUUID();
      const now = new Date().toISOString();
      const conflictNote: NoteEntity = {
        ...localNote,
        id: copyId,
        title: resolution.conflictCopyTitle,
        content_text: resolution.conflictCopyBody,
        version: 1,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };
      const copyContent = conflictNote.is_encrypted
        ? { format: 'e2ee', payload: conflictNote.content_text }
        : { format: 'plain', text: conflictNote.content_text };
      const { error: copyErr } = await supabase.from('notes').insert({
        id: conflictNote.id,
        owner_id: userId,
        template: conflictNote.template,
        title: conflictNote.title,
        content: copyContent,
        content_text: conflictNote.is_encrypted ? null : conflictNote.content_text,
        is_encrypted: conflictNote.is_encrypted,
        prayer_status: conflictNote.prayer_status,
        answered_at: conflictNote.answered_at,
        version: 1,
      });

      if (!copyErr) {
        await localDb.notes_cache.put({ ...resolution.primary, pending_sync: false });
        await localDb.notes_cache.put({ ...conflictNote, pending_sync: false });
        await localDb.outbox.delete(item.client_mutation_id);
        report.conflicts += 1;
      } else {
        report.failed += 1;
      }
      continue;
    }

    if (item.entity_type === 'note_ref') {
      if (item.op === 'delete') {
        const refId = String(item.payload.id ?? '');
        const { error } = await supabase
          .from('note_references')
          .delete()
          .eq('id', refId)
          .eq('owner_id', userId);
        if (!error) {
          await localDb.outbox.delete(item.client_mutation_id);
          report.synced += 1;
        } else {
          report.failed += 1;
        }
      } else {
        const ref = item.payload.ref as NoteReferenceEntity | undefined;
        if (!ref) {
          await localDb.outbox.delete(item.client_mutation_id);
          continue;
        }
        const { error } = await supabase.from('note_references').upsert({
          id: ref.id,
          note_id: ref.note_id,
          owner_id: userId,
          ref_type: ref.ref_type,
          target_id: ref.target_id,
          position_sec: ref.position_sec ?? null,
          page_number: ref.page_number ?? null,
          excerpt_text: ref.excerpt_text ?? null,
        });
        if (!error) {
          await localDb.note_references.put({ ...ref, pending_sync: false });
          await localDb.outbox.delete(item.client_mutation_id);
          report.synced += 1;
        } else {
          report.failed += 1;
        }
      }
    }
  }

  // Pull latest remote notes while never overwriting dirty local records
  const [notesRes, refsRes] = await Promise.all([
    supabase.from('notes').select('*').eq('owner_id', userId).is('deleted_at', null),
    supabase.from('note_references').select('*').eq('owner_id', userId),
  ]);

  if (!notesRes.error && notesRes.data) {
    for (const row of notesRes.data) {
      const entity = fromSupabaseNote(row as Record<string, unknown>);
      const localExisting = await localDb.notes_cache.get(entity.id);
      if (!localExisting || !localExisting.pending_sync) {
        await localDb.notes_cache.put({ ...entity, pending_sync: false });
      }
    }
  }
  if (!refsRes.error && refsRes.data) {
    for (const row of refsRes.data) {
      const id = String(row.id);
      const localExisting = await localDb.note_references.get(id);
      if (!localExisting || !localExisting.pending_sync) {
        await localDb.note_references.put({
          id,
          note_id: String(row.note_id),
          ref_type: row.ref_type as NoteRefType,
          target_id: String(row.target_id),
          position_sec: row.position_sec !== null ? Number(row.position_sec) : null,
          page_number: row.page_number !== null ? Number(row.page_number) : null,
          excerpt_text: row.excerpt_text ? String(row.excerpt_text) : null,
          created_at: String(row.created_at),
          pending_sync: false,
        });
      }
    }
  }

  return report;
}
