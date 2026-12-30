import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Flag,
  Heart,
  Pencil,
  Send,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  MAX_CHAT_MESSAGE_CHARS,
  RATE_LIMITS,
  REPORT_REASONS,
  canEditMessage,
  checkChatContent,
  checkSlidingWindowRateLimit,
  type ChatMessagePublic,
  type ReportReasonCode,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import {
  deleteRoomMessage,
  editRoomMessage,
  loadPublicRooms,
  loadRoomMessages,
  postRoomMessage,
  submitMessageReport,
  togglePrayerAction,
  type ChatRoomSummary,
} from '../lib/community-store';
import { supabase } from '../lib/supabase';

export function CommunityPage() {
  const { authUser, profile, role } = useAuth();
  const isModOrAdmin = role === 'moderator' || role === 'admin';

  const [rooms, setRooms] = useState<ChatRoomSummary[]>([]);
  const [isSampleData, setIsSampleData] = useState(false);
  const [activeRoomId, setActiveRoomId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessagePublic[]>([]);
  const [loading, setLoading] = useState(true);

  const [body, setBody] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Report modal state
  const [reportingMsg, setReportingMsg] = useState<ChatMessagePublic | null>(null);
  const [reportReason, setReportReason] = useState<ReportReasonCode>('inappropriate');
  const [reportNotes, setReportNotes] = useState('');

  // Sliding-window client rate limits (mirrored server-side in API)
  const msgTimestampsRef = useRef<number[]>([]);
  const anonTimestampsRef = useRef<number[]>([]);

  useEffect(() => {
    let active = true;
    void loadPublicRooms().then((res) => {
      if (!active) return;
      setRooms(res.rooms);
      setIsSampleData(res.isSampleData);
      if (res.rooms[0]) setActiveRoomId(res.rooms[0].id);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const refreshMessages = useCallback(async (roomId: string) => {
    if (!roomId) return;
    const rows = await loadRoomMessages(roomId);
    setMessages(rows);
  }, []);

  useEffect(() => {
    if (!activeRoomId) return;
    void refreshMessages(activeRoomId);

    // Subscribe to Supabase Realtime Broadcast channel (ADR-0004 — never postgres_changes)
    if (!supabase || !/^[0-9a-f-]{36}$/i.test(activeRoomId)) return;
    const channel = supabase
      .channel(`room:${activeRoomId}`)
      .on('broadcast', { event: 'message.created' }, ({ payload }) => {
        const incoming = payload as ChatMessagePublic;
        setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
      })
      .on('broadcast', { event: 'message.updated' }, ({ payload }) => {
        const upd = payload as { id: string; body: string; edited_at: string };
        setMessages((prev) =>
          prev.map((m) => (m.id === upd.id ? { ...m, body: upd.body, edited_at: upd.edited_at } : m))
        );
      })
      .on('broadcast', { event: 'message.deleted' }, ({ payload }) => {
        const del = payload as { id: string };
        setMessages((prev) => prev.filter((m) => m.id !== del.id));
      })
      .on('broadcast', { event: 'prayer.updated' }, ({ payload }) => {
        const p = payload as { id: string; prayer_count: number };
        setMessages((prev) =>
          prev.map((m) => (m.id === p.id ? { ...m, prayer_count: p.prayer_count } : m))
        );
      })
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [activeRoomId, refreshMessages]);

  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? null;

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!activeRoom) return;

    const modCheck = checkChatContent(body, { maskProfanity: true });
    if (!modCheck.cleanedText) {
      setError('Please write a message before sending.');
      return;
    }
    if (modCheck.flaggedSpam) {
      setError(`Message blocked: ${modCheck.reasons.join(', ')}.`);
      return;
    }

    const now = Date.now();
    const stdCheck = checkSlidingWindowRateLimit(
      msgTimestampsRef.current,
      RATE_LIMITS.standardMsgs,
      RATE_LIMITS.standardWindowMs,
      now
    );
    if (!stdCheck.allowed) {
      setError(`Rate limit reached — please wait ${stdCheck.retryAfterSec}s before posting.`);
      return;
    }

    const anonActive = activeRoom.is_prayer_room && isAnonymous;
    if (anonActive) {
      const anonCheck = checkSlidingWindowRateLimit(
        anonTimestampsRef.current,
        RATE_LIMITS.anonPrayers,
        RATE_LIMITS.anonWindowMs,
        now
      );
      if (!anonCheck.allowed) {
        setError(`Anonymous prayer limit reached — wait ${anonCheck.retryAfterSec}s.`);
        return;
      }
      anonTimestampsRef.current = [...anonCheck.pruned, now];
    }
    msgTimestampsRef.current = [...stdCheck.pruned, now];

    const res = await postRoomMessage({
      roomId: activeRoom.id,
      body: modCheck.cleanedText,
      isAnonymous: anonActive,
      userId: authUser?.id,
      displayName: profile?.display_name ?? 'Member (Preview)',
    });

    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.message) {
      setMessages((prev) =>
        prev.some((m) => m.id === res.message!.id) ? prev : [...prev, res.message!]
      );
    }
    setBody('');
    if (modCheck.flaggedProfanity) {
      setNotice('Note: harsh language was masked before posting.');
    }
  };

  const handleSaveEdit = async (msgId: string) => {
    const modCheck = checkChatContent(editText, { maskProfanity: true });
    if (!modCheck.cleanedText) return;
    await editRoomMessage(activeRoomId, msgId, modCheck.cleanedText);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? { ...m, body: modCheck.cleanedText, edited_at: new Date().toISOString() }
          : m
      )
    );
    setEditingId(null);
    setEditText('');
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!reportingMsg) return;
    const res = await submitMessageReport({
      message: reportingMsg,
      reasonCode: reportReason,
      notes: reportNotes,
      reporterId: authUser?.id,
    });
    if (res.error) setError(res.error);
    else setNotice('Report submitted to the moderation queue.');
    setReportingMsg(null);
    setReportNotes('');
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Community Fellowship</h2>
        <p className="text-xs text-secondary">
          Realtime Broadcast channels · Anonymous identities masked via{' '}
          <code>chat_messages_public</code>
        </p>
      </div>

      {isSampleData && (
        <div role="status" className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          Local preview mode active — connect Supabase to sync live Broadcast messages across users.
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-lg bg-answered/10 px-3 py-2 text-xs font-medium text-answered">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-secondary">Loading rooms…</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          {/* Room Picker */}
          <aside className="space-y-1.5 rounded-xl border border-border bg-surface p-3 lg:col-span-3">
            {rooms.map((room) => (
              <button
                key={room.id}
                type="button"
                onClick={() => setActiveRoomId(room.id)}
                className={`block w-full rounded-lg px-3 py-2 text-left ${
                  activeRoomId === room.id
                    ? 'bg-accent/10 text-accent'
                    : 'text-secondary hover:bg-canvas hover:text-primary'
                }`}
              >
                <p className="text-sm font-semibold">#{room.slug}</p>
                <p className="line-clamp-1 text-[11px]">{room.description}</p>
              </button>
            ))}
          </aside>

          {/* Messages & Composer */}
          <section className="flex flex-col rounded-xl border border-border bg-surface lg:col-span-9">
            {activeRoom && (
              <header className="border-b border-border px-4 py-3">
                <h3 className="text-base font-bold">#{activeRoom.slug}</h3>
                <p className="text-xs text-secondary">{activeRoom.description}</p>
              </header>
            )}

            <div className="max-h-[420px] min-h-[260px] space-y-3 overflow-y-auto p-4">
              {messages.length === 0 ? (
                <p className="py-10 text-center text-xs text-secondary">
                  No messages yet. Start the fellowship conversation below!
                </p>
              ) : (
                messages.map((msg) => {
                  const editable = canEditMessage(msg.created_at, msg.is_mine);
                  const canDelete = msg.is_mine || isModOrAdmin;
                  return (
                    <article
                      key={msg.id}
                      className="space-y-2 rounded-xl border border-border bg-canvas p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-primary">
                            {msg.is_anonymous ? 'Anonymous' : msg.author_display}
                          </span>
                          {msg.is_anonymous && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent">
                              <Shield className="h-3 w-3" /> Identity masked
                            </span>
                          )}
                          <span className="text-[11px] text-secondary">
                            {new Date(msg.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {msg.edited_at ? ' (edited)' : ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          {editable && editingId !== msg.id && (
                            <button
                              type="button"
                              aria-label="Edit message"
                              onClick={() => {
                                setEditingId(msg.id);
                                setEditText(msg.body);
                              }}
                              className="rounded p-1 text-secondary hover:bg-surface hover:text-primary"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              aria-label="Delete message"
                              onClick={async () => {
                                await deleteRoomMessage(activeRoomId, msg.id, authUser?.id);
                                setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                              }}
                              className="rounded p-1 text-danger hover:bg-danger/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {!msg.is_mine && (
                            <button
                              type="button"
                              aria-label="Report message"
                              onClick={() => setReportingMsg(msg)}
                              className="rounded p-1 text-secondary hover:bg-surface hover:text-warning"
                            >
                              <Flag className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {editingId === msg.id ? (
                        <div className="space-y-2">
                          <textarea
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            maxLength={MAX_CHAT_MESSAGE_CHARS}
                            rows={2}
                            className="w-full rounded border border-border bg-surface p-2 text-sm"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(msg.id)}
                              className="rounded bg-accent px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded border border-border px-2.5 py-1 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.body}</p>
                      )}

                      {activeRoom?.is_prayer_room && (
                        <button
                          type="button"
                          aria-pressed={msg.has_prayed}
                          onClick={async () => {
                            const updated = await togglePrayerAction(activeRoomId, msg, authUser?.id);
                            setMessages((prev) =>
                              prev.map((m) =>
                                m.id === msg.id
                                  ? {
                                      ...m,
                                      has_prayed: updated.hasPrayed,
                                      prayer_count: updated.prayerCount,
                                    }
                                  : m
                              )
                            );
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                            msg.has_prayed
                              ? 'border-answered bg-answered/15 text-answered'
                              : 'border-border bg-surface text-secondary hover:border-answered'
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${msg.has_prayed ? 'fill-current' : ''}`} />
                          I Prayed · {msg.prayer_count}
                        </button>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSend} className="space-y-2 border-t border-border p-4">
              {activeRoom?.is_prayer_room && (
                <label className="flex items-start gap-2 text-xs text-secondary">
                  <input
                    type="checkbox"
                    checked={isAnonymous}
                    onChange={(e) => setIsAnonymous(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-accent"
                  />
                  <span>
                    <strong>Post Anonymously</strong> — hidden from members and regular moderators;
                    Admin-only audited reveal solely for severe safety risks (`OD-05`).
                  </span>
                </label>
              )}

              {error && (
                <p role="alert" className="rounded bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
                  {error}
                </p>
              )}

              <div className="flex gap-2">
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  maxLength={MAX_CHAT_MESSAGE_CHARS}
                  rows={2}
                  placeholder={`Share in #${activeRoom?.slug ?? 'community'}…`}
                  className="flex-1 rounded-lg border border-border bg-canvas px-3 py-2 text-sm text-primary"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="inline-flex h-fit items-center gap-1 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
              <p className="text-right text-[10px] text-secondary">
                {body.length} / {MAX_CHAT_MESSAGE_CHARS}
              </p>
            </form>
          </section>
        </div>
      )}

      {/* Report Modal */}
      {reportingMsg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Report message"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md space-y-4 rounded-xl border border-border bg-surface p-5 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Report Message</h3>
              <button type="button" onClick={() => setReportingMsg(null)} aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-secondary">Reason</span>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as ReportReasonCode)}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm"
              >
                {REPORT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-secondary">Details (optional)</span>
              <textarea
                value={reportNotes}
                onChange={(e) => setReportNotes(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportingMsg(null)}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-warning px-4 py-2 text-xs font-semibold text-white"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
