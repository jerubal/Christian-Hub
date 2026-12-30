import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  NOTE_TEMPLATES,
  NOTE_TEMPLATE_MAP,
  buildReferenceDeepLink,
  buildReferenceLabel,
  filterNotes,
  formatOsisDisplay,
  isValidOsisRange,
  type NoteEntity,
  type NoteRefType,
  type NoteReferenceEntity,
  type NoteTemplate,
  type PrayerStatus,
} from '@christian-hub/shared';
import {
  NotebookPinGate,
  NotebookPrivacyPanel,
} from '../components/NotebookPrivacyControls';
import { RichTextEditor } from '../components/RichTextEditor';
import { useAuth } from '../context/AuthContext';
import {
  attachNoteReferenceLocal,
  createNoteLocal,
  detachNoteReferenceLocal,
  loadLocalNotesSnapshot,
  softDeleteNoteLocal,
  syncNotesWithSupabase,
  updateNoteLocal,
} from '../lib/notebook-store';
import {
  decryptNoteBlob,
  encryptNotePlaintext,
  hasLocalPinLock,
  type EncryptedNoteBlob,
} from '../lib/privacy-crypto';

interface PendingIncomingRef {
  ref_type: NoteRefType;
  target_id: string;
  translation_code?: string | null;
  position_sec?: number | null;
  page_number?: number | null;
  excerpt_text?: string | null;
  label: string;
}

function parseIncomingRef(params: URLSearchParams): PendingIncomingRef | null {
  const kind = params.get('ref');
  if (kind === 'bible') {
    const osis = params.get('osis') ?? '';
    if (!isValidOsisRange(osis)) return null;
    const tr = (params.get('translation') ?? 'WEB').toUpperCase();
    return {
      ref_type: 'bible_verse',
      target_id: osis.toUpperCase(),
      translation_code: tr,
      label: `${formatOsisDisplay(osis)} (${tr})`,
    };
  }
  if (kind === 'audio') {
    const id = params.get('id') ?? '';
    if (!id) return null;
    const t = Math.max(0, Number(params.get('t') ?? 0) || 0);
    return {
      ref_type: 'audio_ts',
      target_id: id,
      position_sec: t,
      label: `Audio @ ${Math.floor(t)}s`,
    };
  }
  if (kind === 'video') {
    const id = params.get('id') ?? '';
    if (!id) return null;
    const t = Math.max(0, Number(params.get('t') ?? 0) || 0);
    return {
      ref_type: 'youtube_ts',
      target_id: id,
      position_sec: t,
      label: `Video @ ${Math.floor(t)}s`,
    };
  }
  if (kind === 'book') {
    const id = params.get('id') ?? '';
    if (!id) return null;
    const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
    const excerpt = params.get('excerpt');
    return {
      ref_type: 'book_quote',
      target_id: id,
      page_number: page,
      excerpt_text: excerpt,
      label: `Book p.${page}`,
    };
  }
  return null;
}

export function NotebookPage() {
  const { authUser, configured } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [notes, setNotes] = useState<NoteEntity[]>([]);
  const [refsByNote, setRefsByNote] = useState<Map<string, NoteReferenceEntity[]>>(new Map());
  const [pendingCount, setPendingCount] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [templateFilter, setTemplateFilter] = useState<NoteTemplate | 'all'>('all');
  const [prayerFilter, setPrayerFilter] = useState<PrayerStatus | 'all'>('all');
  const [query, setQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Draft editor state
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftTemplate, setDraftTemplate] = useState<NoteTemplate>('free');
  const [draftPrayerStatus, setDraftPrayerStatus] = useState<PrayerStatus | null>(null);
  const [dirty, setDirty] = useState(false);

  // Quick reference input
  const [osisInput, setOsisInput] = useState('');
  const [refError, setRefError] = useState<string | null>(null);

  // Sync & toast feedback
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Phase 2 privacy: local PIN gate (FR-AUTH-05) & optional E2EE key in memory (FR-NOT-06)
  const [pinLocked, setPinLocked] = useState(() => hasLocalPinLock());
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [e2eeKey, setE2eeKey] = useState<CryptoKey | null>(null);
  const [decryptedBodyMap, setDecryptedBodyMap] = useState<Map<string, string>>(new Map());

  // Transparently decrypt encrypted notes in volatile memory for client-side search only
  useEffect(() => {
    if (!e2eeKey) {
      setDecryptedBodyMap(new Map());
      return;
    }
    let cancelled = false;
    const encryptedNotes = notes.filter((n) => n.is_encrypted);
    if (encryptedNotes.length === 0) return;

    void Promise.all(
      encryptedNotes.map(async (n) => {
        try {
          const parsed = JSON.parse(n.content_text) as EncryptedNoteBlob;
          const plain = await decryptNoteBlob(e2eeKey, parsed);
          return [n.id, plain] as const;
        } catch {
          return null;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      const map = new Map<string, string>();
      for (const e of entries) {
        if (e) map.set(e[0], e[1]);
      }
      setDecryptedBodyMap(map);
    });

    return () => {
      cancelled = true;
    };
  }, [e2eeKey, notes]);

  const incomingRef = useMemo(() => parseIncomingRef(searchParams), [searchParams]);
  const incomingReturnUrl = incomingRef
    ? buildReferenceDeepLink({
        id: 'incoming',
        note_id: 'incoming',
        ref_type: incomingRef.ref_type,
        target_id: incomingRef.target_id,
        translation_code: incomingRef.translation_code,
        position_sec: incomingRef.position_sec,
        page_number: incomingRef.page_number,
        created_at: '',
      })
    : null;
  const noteParamId = searchParams.get('note');
  const autosaveTimerRef = useRef<number | null>(null);

  const reloadLocal = useCallback(async (selectId?: string | null) => {
    const snap = await loadLocalNotesSnapshot();
    setNotes(snap.notes);
    setRefsByNote(snap.refsByNote);
    setPendingCount(snap.pendingCount);
    if (selectId !== undefined) {
      setSelectedId(selectId);
    } else {
      setSelectedId((cur) => {
        if (cur && snap.notes.some((n) => n.id === cur)) return cur;
        if (noteParamId && snap.notes.some((n) => n.id === noteParamId)) return noteParamId;
        return snap.notes[0]?.id ?? null;
      });
    }
    setLoading(false);
  }, [noteParamId]);

  const handleSyncNow = useCallback(async () => {
    if (!authUser?.id || !configured) return;
    setSyncing(true);
    const report = await syncNotesWithSupabase(authUser.id);
    setSyncing(false);
    await reloadLocal();
    if (report.conflicts > 0) {
      setNotice(
        `Synced with ${report.conflicts} conflict${report.conflicts === 1 ? '' : 's'} — saved your offline version as "(Offline Copy)" so nothing was lost.`
      );
    } else if (report.failed > 0) {
      setNotice(`Synced ${report.synced} change(s); ${report.failed} will retry automatically when online.`);
    } else if (report.synced > 0) {
      setNotice(`All ${report.synced} change(s) synced securely.`);
    }
  }, [authUser?.id, configured, reloadLocal]);

  useEffect(() => {
    void reloadLocal();
  }, [reloadLocal]);

  useEffect(() => {
    if (!authUser?.id || !configured) return;
    void handleSyncNow();
    const onOnline = () => void handleSyncNow();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [authUser?.id, configured, handleSyncNow]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? null,
    [notes, selectedId]
  );

  // Sync draft editor fields whenever user selects a different note
  useEffect(() => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (activeNote) {
      setDraftTitle(activeNote.title);
      setDraftBody(activeNote.content_text);
      setDraftTemplate(activeNote.template);
      setDraftPrayerStatus(activeNote.prayer_status);
      setDirty(false);
    }
  }, [activeNote?.id]);

  // 2-second debounced autosave (FR-NOT-01)
  useEffect(() => {
    if (!activeNote || !dirty) return;
    const noteSnapshot = activeNote;
    const patch = {
      template: draftTemplate,
      title: draftTitle,
      content_text: draftBody,
      prayer_status: draftPrayerStatus,
    };
    autosaveTimerRef.current = window.setTimeout(async () => {
      await updateNoteLocal(noteSnapshot, patch);
      setDirty(false);
      await reloadLocal(noteSnapshot.id);
    }, 2000);
    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [activeNote, dirty, draftTemplate, draftTitle, draftBody, draftPrayerStatus, reloadLocal]);

  const filteredNotes = useMemo(
    () =>
      filterNotes(
        notes,
        refsByNote,
        {
          template: templateFilter,
          prayerStatus: prayerFilter,
          query,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
        decryptedBodyMap
      ),
    [notes, refsByNote, templateFilter, prayerFilter, query, fromDate, toDate, decryptedBodyMap]
  );

  const handleCreateNote = async (template: NoteTemplate, withIncoming = false) => {
    const meta = NOTE_TEMPLATE_MAP[template];
    const title = withIncoming && incomingRef
      ? `${meta.label}: ${incomingRef.label}`
      : `New ${meta.label}`;
    const created = await createNoteLocal({
      template,
      title,
      content_text: meta.starterBody,
      prayer_status: template === 'prayer' ? 'active' : null,
    });
    if (withIncoming && incomingRef) {
      await attachNoteReferenceLocal({
        note_id: created.id,
        ref_type: incomingRef.ref_type,
        target_id: incomingRef.target_id,
        translation_code: incomingRef.translation_code,
        position_sec: incomingRef.position_sec,
        page_number: incomingRef.page_number,
        excerpt_text: incomingRef.excerpt_text,
      });
      navigate('/notebook', { replace: true });
      setNotice(`Saved ${incomingRef.label} into new ${meta.label}.`);
    }
    await reloadLocal(created.id);
  };

  const handleAttachIncomingToExisting = async () => {
    if (!activeNote || !incomingRef) return;
    await attachNoteReferenceLocal({
      note_id: activeNote.id,
      ref_type: incomingRef.ref_type,
      target_id: incomingRef.target_id,
      translation_code: incomingRef.translation_code,
      position_sec: incomingRef.position_sec,
      page_number: incomingRef.page_number,
      excerpt_text: incomingRef.excerpt_text,
    });
    navigate('/notebook', { replace: true });
    setNotice(`Linked ${incomingRef.label} to "${activeNote.title || 'Untitled Note'}".`);
    await reloadLocal(activeNote.id);
  };

  const handleManualSave = async () => {
    if (!activeNote) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    await updateNoteLocal(activeNote, {
      template: draftTemplate,
      title: draftTitle,
      content_text: draftBody,
      prayer_status: draftPrayerStatus,
    });
    setDirty(false);
    await reloadLocal(activeNote.id);
    setNotice('Saved offline.');
  };

  const handleTogglePrayerStatus = async () => {
    if (!activeNote) return;
    const next: PrayerStatus = draftPrayerStatus === 'answered' ? 'active' : 'answered';
    setDraftPrayerStatus(next);
    await updateNoteLocal(activeNote, {
      template: 'prayer',
      title: draftTitle,
      content_text: draftBody,
      prayer_status: next,
    });
    setDirty(false);
    await reloadLocal(activeNote.id);
  };

  const handleDeleteNote = async () => {
    if (!activeNote) return;
    await softDeleteNoteLocal(activeNote);
    await reloadLocal(null);
    setNotice('Note deleted.');
  };

  const handleAddBibleRef = async () => {
    setRefError(null);
    if (!activeNote) return;
    const clean = osisInput.trim().toUpperCase();
    if (!isValidOsisRange(clean)) {
      setRefError('Use canonical OSIS format, e.g. JHN.3.16 or PSA.23.1-6');
      return;
    }
    await attachNoteReferenceLocal({
      note_id: activeNote.id,
      ref_type: 'bible_verse',
      target_id: clean,
      translation_code: 'WEB',
    });
    setOsisInput('');
    await reloadLocal(activeNote.id);
  };

  const activeRefs = activeNote ? refsByNote.get(activeNote.id) ?? [] : [];

  const handleEncryptActiveNote = async () => {
    if (!activeNote || !e2eeKey) return;
    const blob = await encryptNotePlaintext(e2eeKey, draftBody);
    const cipherJson = JSON.stringify(blob);
    await updateNoteLocal(activeNote, {
      template: draftTemplate,
      title: draftTitle,
      content_text: cipherJson,
      is_encrypted: true,
      prayer_status: draftPrayerStatus,
    });
    setDraftBody(cipherJson);
    setDirty(false);
    await reloadLocal(activeNote.id);
    setNotice('Entry encrypted on your device. Only scrambled ciphertext syncs to the cloud.');
  };

  const handleDecryptActiveNote = async () => {
    if (!activeNote || !e2eeKey) return;
    try {
      const parsed = JSON.parse(draftBody) as EncryptedNoteBlob;
      const plain = await decryptNoteBlob(e2eeKey, parsed);
      setDraftBody(plain);
      await updateNoteLocal(activeNote, {
        template: draftTemplate,
        title: draftTitle,
        content_text: plain,
        is_encrypted: false,
        prayer_status: draftPrayerStatus,
      });
      setDirty(false);
      await reloadLocal(activeNote.id);
      setNotice('Decrypted in memory. Re-encrypt before syncing if you want zero-knowledge storage.');
    } catch {
      setNotice('Unable to decrypt — confirm the active body is AES-256-GCM ciphertext.');
    }
  };

  if (pinLocked) {
    return <NotebookPinGate onUnlock={() => setPinLocked(false)} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Spiritual Notebook</h2>
          <p className="text-xs text-secondary">
            Private to your account ·{' '}
            {pendingCount > 0
              ? configured && authUser
                ? `${pendingCount} waiting to sync`
                : 'Saved on this device'
              : configured && authUser
                ? 'Synced'
                : 'Saved on this device'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {configured && authUser && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncNow()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium hover:bg-canvas disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sync Now
            </button>
          )}
          <button
            type="button"
            onClick={() => setPrivacyOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium hover:bg-canvas"
          >
            <Lock className="h-3.5 w-3.5" /> Lock / E2EE
          </button>
          <button
            type="button"
            onClick={() => void handleCreateNote('free')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-accent px-4 text-xs font-semibold text-accent-ink"
          >
            <Plus className="h-3.5 w-3.5" /> New Note
          </button>
        </div>
      </div>

      {privacyOpen && (
        <NotebookPrivacyPanel
          e2eeKey={e2eeKey}
          onE2eeKeyChange={setE2eeKey}
          onLockNow={() => setPinLocked(true)}
        />
      )}

      {(!configured || !authUser) && (
        <div role="status" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          Notes are stored privately on this device (IndexedDB).{' '}
          <Link to="/auth" className="underline font-semibold">
            Sign in
          </Link>{' '}
          when Supabase is configured to enable cross-device encrypted-in-transit sync.
        </div>
      )}

      {notice && (
        <div role="status" className="flex items-center justify-between gap-2 rounded-lg bg-accent/10 px-3 py-2 text-xs font-medium text-accent">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* One-tap "Save to Notebook" incoming reference banner (FR-INT-02) */}
      {incomingRef && (
        <section className="space-y-3 rounded-xl border border-accent bg-accent/5 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              Save reference: <span className="text-accent">{incomingRef.label}</span>
            </p>
            <div className="flex items-center gap-3 text-xs">
              {incomingReturnUrl && incomingReturnUrl.startsWith('/') && (
                <Link to={incomingReturnUrl} className="font-semibold text-accent hover:underline">
                  Back to source
                </Link>
              )}
              <button
                type="button"
                onClick={() => navigate('/notebook', { replace: true })}
                className="text-secondary underline"
              >
                Cancel
              </button>
            </div>
          </div>
          {incomingRef.excerpt_text && (
            <blockquote className="border-l-2 border-accent pl-3 text-xs italic text-secondary">
              {incomingRef.excerpt_text}
            </blockquote>
          )}
          <div className="flex flex-wrap gap-2">
            {NOTE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => void handleCreateNote(tpl.id, true)}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
              >
                New {tpl.label}
              </button>
            ))}
            {activeNote && (
              <button
                type="button"
                onClick={() => void handleAttachIncomingToExisting()}
                className="rounded-lg border border-accent bg-surface px-3 py-1.5 text-xs font-semibold text-accent"
              >
                Attach to &ldquo;{activeNote.title || 'Selected Note'}&rdquo;
              </button>
            )}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* Left List & Filters */}
        <aside className="space-y-3 rounded-xl border border-border bg-surface p-3 lg:col-span-4">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-secondary" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notes & references…"
              className="w-full rounded-lg border border-border bg-canvas py-1.5 pl-8 pr-3 text-xs text-primary"
            />
          </label>

          <div className="flex flex-wrap gap-1">
            {(['all', ...NOTE_TEMPLATES.map((t) => t.id)] as const).map((tpl) => (
              <button
                key={tpl}
                type="button"
                aria-pressed={templateFilter === tpl}
                onClick={() => setTemplateFilter(tpl)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  templateFilter === tpl
                    ? 'border-accent bg-accent text-accent-ink'
                    : 'border-border text-secondary'
                }`}
              >
                {tpl === 'all' ? 'All' : NOTE_TEMPLATE_MAP[tpl].label.split(' ')[0]}
              </button>
            ))}
          </div>

          {(templateFilter === 'all' || templateFilter === 'prayer') && (
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="text-secondary">Prayer:</span>
              {(['all', 'active', 'answered'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPrayerFilter(st)}
                  className={`rounded px-2 py-0.5 font-medium ${
                    prayerFilter === st ? 'bg-answered/15 text-answered' : 'text-secondary hover:bg-canvas'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              aria-label="Filter from date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded border border-border bg-canvas px-2 py-1 text-[11px]"
            />
            <input
              type="date"
              aria-label="Filter to date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded border border-border bg-canvas px-2 py-1 text-[11px]"
            />
          </div>

          {loading ? (
            <p className="py-4 text-center text-xs text-secondary">Loading notes…</p>
          ) : filteredNotes.length === 0 ? (
            <div className="space-y-2 py-4 text-center">
              <p className="text-xs text-secondary">No matching notes yet.</p>
              <div className="flex flex-wrap justify-center gap-1.5">
                {NOTE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => void handleCreateNote(tpl.id)}
                    className="rounded-lg border border-border px-2 py-1 text-[11px] font-medium hover:bg-canvas"
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-0.5">
              {filteredNotes.map((n) => {
                const count = refsByNote.get(n.id)?.length ?? 0;
                const active = n.id === selectedId;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setSelectedId(n.id)}
                    className={`block w-full rounded-lg border px-3 py-2 text-left ${
                      active ? 'border-accent bg-accent/10' : 'border-border bg-canvas hover:border-accent/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold">{n.title || 'Untitled Note'}</p>
                      {n.template === 'prayer' && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                            n.prayer_status === 'answered'
                              ? 'bg-answered/15 text-answered'
                              : 'bg-warning/15 text-warning'
                          }`}
                        >
                          {n.prayer_status}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] text-secondary">
                      {NOTE_TEMPLATE_MAP[n.template].label} · {n.updated_at.slice(0, 10)}
                      {count > 0 ? ` · ${count} ref${count === 1 ? '' : 's'}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Editor Pane */}
        <section className="space-y-4 rounded-xl border border-border bg-surface p-5 lg:col-span-8">
          {!activeNote ? (
            <div className="space-y-4 py-8 text-center">
              <p className="text-sm text-secondary">Select a note or start from a template:</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {NOTE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => void handleCreateNote(tpl.id)}
                    className="rounded-xl border border-border bg-canvas p-4 text-left hover:border-accent"
                  >
                    <p className="text-sm font-semibold">{tpl.label}</p>
                    <p className="mt-1 text-xs text-secondary">{tpl.description}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  aria-label="Note template"
                  value={draftTemplate}
                  onChange={(e) => {
                    const next = e.target.value as NoteTemplate;
                    setDraftTemplate(next);
                    if (next === 'prayer' && !draftPrayerStatus) setDraftPrayerStatus('active');
                    setDirty(true);
                  }}
                  className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold"
                >
                  {NOTE_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.label}
                    </option>
                  ))}
                </select>

                <div className="flex flex-wrap items-center gap-2">
                  {draftTemplate === 'prayer' && (
                    <button
                      type="button"
                      onClick={() => void handleTogglePrayerStatus()}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ${
                        draftPrayerStatus === 'answered'
                          ? 'bg-answered text-white'
                          : 'bg-warning/15 text-warning'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {draftPrayerStatus === 'answered' ? 'Answered' : 'Mark Answered'}
                    </button>
                  )}
                  {e2eeKey && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleEncryptActiveNote()}
                        className="inline-flex items-center gap-1 rounded-lg border border-answered/50 px-2.5 py-1.5 text-xs font-medium text-answered"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Encrypt
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDecryptActiveNote()}
                        className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-canvas"
                      >
                        Decrypt
                      </button>
                    </>
                  )}
                    <button
                      type="button"
                      onClick={() => void handleManualSave()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-accent-ink"
                    >
                      <Save className="h-3.5 w-3.5" /> {dirty ? 'Save draft' : 'Saved on device'}
                    </button>
                  <button
                    type="button"
                    aria-label="Delete note"
                    onClick={() => void handleDeleteNote()}
                    className="rounded-lg border border-border p-1.5 text-danger hover:bg-danger/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <input
                type="text"
                aria-label="Note title"
                value={draftTitle}
                onChange={(e) => {
                  setDraftTitle(e.target.value);
                  setDirty(true);
                }}
                maxLength={200}
                placeholder="Note title…"
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-base font-bold text-primary"
              />

              {activeNote.template === 'prayer' && activeNote.answered_at && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-answered/30 bg-answered/10 px-3.5 py-2 text-xs text-answered">
                  <span className="font-semibold">
                    Answered on {activeNote.answered_at.slice(0, 10)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftBody((cur) => `${cur}\n\n<strong>How God answered:</strong> `);
                      setDirty(true);
                    }}
                    className="font-semibold underline"
                  >
                    + Add answered reflection
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-secondary">
                <span className="inline-flex items-center gap-1 rounded-full bg-elevated px-2.5 py-0.5 font-medium text-primary">
                  <Lock className="h-3 w-3 text-accent" />
                  {activeNote.is_encrypted ? 'Encrypted on device' : 'Private to you'}
                </span>
                <span>
                  {dirty
                    ? 'Saving draft on device…'
                    : pendingCount > 0
                      ? configured && authUser
                        ? 'Waiting to sync'
                        : 'Saved on device'
                      : configured && authUser
                        ? 'Synced'
                        : 'Saved on device'}
                </span>
              </div>

              <RichTextEditor
                ariaLabel="Note content"
                value={draftBody}
                onChange={(next) => {
                  setDraftBody(next);
                  setDirty(true);
                }}
                rows={12}
                isEncrypted={activeNote.is_encrypted}
                placeholder={NOTE_TEMPLATE_MAP[draftTemplate].description}
              />

              {/* Multi-reference chips (note_references) */}
              <div className="space-y-2 border-t border-border pt-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-secondary">
                  <Link2 className="h-3.5 w-3.5" /> Linked References ({activeRefs.length})
                </h3>

                {activeRefs.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {activeRefs.map((ref) => (
                      <span
                        key={ref.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-medium text-accent"
                      >
                        <Link to={buildReferenceDeepLink(ref)} className="hover:underline">
                          {buildReferenceLabel(ref)}
                        </Link>
                        <button
                          type="button"
                          aria-label={`Remove ${buildReferenceLabel(ref)}`}
                          onClick={async () => {
                            await detachNoteReferenceLocal(ref.id);
                            await reloadLocal(activeNote.id);
                          }}
                          className="rounded-full hover:text-danger"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="text"
                    value={osisInput}
                    onChange={(e) => setOsisInput(e.target.value)}
                    placeholder="Add Bible verse (e.g. JHN.3.16 or PSA.23.1-6)"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddBibleRef();
                      }
                    }}
                    className="min-w-[220px] flex-1 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddBibleRef()}
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-canvas"
                  >
                    + Link Verse
                  </button>
                </div>
                {refError && <p className="text-xs text-danger">{refError}</p>}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
