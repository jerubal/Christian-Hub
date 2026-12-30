import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AtSign,
  Ban,
  Check,
  ExternalLink,
  EyeOff,
  Flag,
  Heart,
  KeyRound,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Send,
  Share2,
  Trash2,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import {
  MAX_CHAT_MESSAGE_CHARS,
  RATE_LIMITS,
  REPORT_REASONS,
  canEditMessage,
  checkChatContent,
  checkSlidingWindowRateLimit,
  normalizeChatCardPayload,
  type ChatCardPayload,
  type ChatCardType,
  type ChatMessagePublic,
  type ReportReasonCode,
} from '@christian-hub/shared';
import { useAuth } from '../context/AuthContext';
import {
  computeUnreadCount,
  createPrivateGroup,
  deletePrivateGroup,
  deleteRoomMessage,
  editRoomMessage,
  generateGroupInviteCode,
  joinGroupByCode,
  listRoomMembers,
  loadPublicRooms,
  loadRoomMessages,
  markRoomRead,
  postRoomMessage,
  removeRoomMember,
  revokeGroupInvite,
  submitMessageReport,
  togglePrayerAction,
  type ChatRoomSummary,
  type RoomMemberSummary,
} from '../lib/community-store';
import { supabase } from '../lib/supabase';
import { useModalA11y } from '../lib/useModalA11y';

function renderMessageWithMentions(body: string) {
  const parts = body.split(/(@[A-Za-z0-9_.-]{2,32})/g);
  return parts.map((part, i) =>
    part.startsWith('@') ? (
      <span key={i} className="rounded bg-accent/15 px-1 font-semibold text-accent">
        {part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

export function CommunityPage() {
  const { authUser, profile, role } = useAuth();
  const params = useParams<{ '*': string }>();
  const requestedRoomParam = (params['*'] ?? '').split('/').filter(Boolean)[0] ?? '';
  const [searchParams, setSearchParams] = useSearchParams();
  const isModOrAdmin = role === 'moderator' || role === 'admin';

  const [rooms, setRooms] = useState<ChatRoomSummary[]>([]);
  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>({});
  const [isSampleData, setIsSampleData] = useState(false);
  const [activeRoomId, setActiveRoomId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessagePublic[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loading, setLoading] = useState(true);

  const [body, setBody] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Private fellowship groups (FR-CHT-02)
  const [groupFormOpen, setGroupFormOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [generatedInvite, setGeneratedInvite] = useState<{ code: string; id: string } | null>(null);
  const [membersOpen, setMembersOpen] = useState(false);
  const [groupMembers, setGroupMembers] = useState<RoomMemberSummary[]>([]);

  // Interactive share card state (FR-INT-03)
  const [pendingCard, setPendingCard] = useState<{
    type: ChatCardType;
    payload: ChatCardPayload;
  } | null>(null);
  const [cardPickerOpen, setCardPickerOpen] = useState(false);
  const [cardTypeInput, setCardTypeInput] = useState<ChatCardType>('bible_verse');
  const [cardTitle, setCardTitle] = useState('');
  const [cardExcerpt, setCardExcerpt] = useState('');
  const [cardUrl, setCardUrl] = useState('/bible/WEB/JHN.3.16');
  const [cardIsPaid, setCardIsPaid] = useState(false);

  // Report modal state
  const [reportingMsg, setReportingMsg] = useState<ChatMessagePublic | null>(null);
  const [reportReason, setReportReason] = useState<ReportReasonCode>('inappropriate');
  const [reportNotes, setReportNotes] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [blockedAuthors, setBlockedAuthors] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('chub-blocked-authors');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const reportModalRef = useRef<HTMLDivElement | null>(null);
  useModalA11y(Boolean(reportingMsg), reportModalRef, () => setReportingMsg(null));

  const toggleBlockAuthor = (authorKey: string) => {
    setBlockedAuthors((prev) => {
      const next = prev.includes(authorKey)
        ? prev.filter((k) => k !== authorKey)
        : [...prev, authorKey];
      try {
        localStorage.setItem('chub-blocked-authors', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setOpenMenuId(null);
    setNotice('Updated your personal safety filter.');
  };

  const msgTimestampsRef = useRef<number[]>([]);
  const anonTimestampsRef = useRef<number[]>([]);

  const reloadRooms = useCallback(async (selectId?: string) => {
    const res = await loadPublicRooms();
    setRooms(res.rooms);
    setIsSampleData(res.isSampleData);
    const paramMatch = requestedRoomParam
      ? res.rooms.find((r) => r.id === requestedRoomParam || r.slug === requestedRoomParam)?.id
      : undefined;
    setActiveRoomId((cur) => selectId || paramMatch || cur || res.rooms[0]?.id || '');
    setLoading(false);
  }, [requestedRoomParam]);

  useEffect(() => {
    void reloadRooms();
  }, [reloadRooms]);

  // Accept incoming ?card=... share requests cleanly
  useEffect(() => {
    const cardParam = searchParams.get('card') as ChatCardType | null;
    if (!cardParam) return;
    const url = searchParams.get('url') ?? '/';
    const title = searchParams.get('title') ?? 'Shared Item';
    const excerpt = searchParams.get('excerpt') ?? undefined;
    const isPaid = searchParams.get('paid') === '1';
    const check = normalizeChatCardPayload(cardParam, {
      title,
      excerpt,
      target_url: url,
      is_paid_book: isPaid,
    });
    if (check.valid) {
      setPendingCard({ type: cardParam, payload: check.normalized });
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const refreshMessages = useCallback(async (roomId: string) => {
    if (!roomId) return;
    const rows = await loadRoomMessages(roomId, 30);
    setMessages(rows);
    setHasOlder(rows.length === 30);
    markRoomRead(roomId);
    setUnreadByRoom((prev) => ({ ...prev, [roomId]: 0 }));
  }, []);

  const handleLoadOlder = async () => {
    const oldest = messages[0]?.created_at;
    if (!activeRoomId || !oldest || loadingOlder) return;
    setLoadingOlder(true);
    const older = await loadRoomMessages(activeRoomId, 30, oldest);
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      return [...older.filter((m) => !seen.has(m.id)), ...prev];
    });
    setHasOlder(older.length === 30);
    setLoadingOlder(false);
  };

  useEffect(() => {
    if (!activeRoomId) return;
    void refreshMessages(activeRoomId);

    if (!supabase || !/^[0-9a-f-]{36}$/i.test(activeRoomId)) return;
    const channel = supabase
      .channel(`room:${activeRoomId}`)
      .on('broadcast', { event: 'message.created' }, ({ payload }) => {
        const incoming = payload as ChatMessagePublic;
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          const next = [...prev, incoming];
          markRoomRead(activeRoomId);
          return next;
        });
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

  // Compute unread badges for non-active rooms on initial load
  useEffect(() => {
    if (rooms.length === 0) return;
    void Promise.all(
      rooms.map(async (r) => {
        if (r.id === activeRoomId) return [r.id, 0] as const;
        const rows = await loadRoomMessages(r.id, 20);
        return [r.id, computeUnreadCount(r.id, rows)] as const;
      })
    ).then((pairs) => {
      setUnreadByRoom(Object.fromEntries(pairs));
    });
  }, [rooms, activeRoomId]);

  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? null;

  // Non-anonymous visible participants for @mention helper chips (FR-CHT-06)
  const mentionableHandles = useMemo(() => {
    const names = new Set<string>();
    for (const m of messages) {
      if (!m.is_anonymous && m.author_display && m.author_display !== 'Anonymous') {
        names.add(m.author_display.replace(/\s+/g, '_'));
      }
    }
    return Array.from(names).slice(0, 6);
  }, [messages]);

  const handleAttachCard = () => {
    setError(null);
    const check = normalizeChatCardPayload(cardTypeInput, {
      title: cardTitle || 'Shared Scripture',
      excerpt: cardExcerpt || undefined,
      target_url: cardUrl.trim(),
      is_paid_book: cardIsPaid,
    });
    if (!check.valid) {
      setError(check.error ?? 'Invalid card.');
      return;
    }
    setPendingCard({ type: cardTypeInput, payload: check.normalized });
    setCardPickerOpen(false);
    if (check.normalized.truncated) {
      setNotice('Paid book quote capped at 500 characters per publisher copyright policy.');
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!activeRoom) return;

    const modCheck = checkChatContent(body, { maskProfanity: true });
    if (!modCheck.cleanedText && !pendingCard) {
      setError('Please write a message or attach a card before sending.');
      return;
    }
    const finalBody = modCheck.cleanedText || `Shared ${pendingCard?.payload.title ?? 'a card'}`;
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
      body: finalBody,
      isAnonymous: anonActive,
      cardType: pendingCard?.type ?? null,
      cardPayload: pendingCard?.payload ?? null,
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
    setPendingCard(null);
    markRoomRead(activeRoom.id);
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-primary">
            {activeRoom?.is_prayer_room ? 'Prayer requests' : 'Community'}
          </h2>
          <p className="mt-1 text-sm text-secondary">
            {activeRoom?.is_prayer_room
              ? 'A space to pray together.'
              : 'Fellowship rooms, private groups, and study cards.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRulesOpen((v) => !v)}
            className="inline-flex min-h-[42px] items-center rounded-full border border-border bg-surface px-4 text-xs font-medium text-secondary hover:text-primary"
          >
            Rules &amp; Safety
          </button>
          <button
            type="button"
            onClick={() => setGroupFormOpen((v) => !v)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-xs font-semibold text-primary hover:bg-elevated"
          >
            <Plus className="h-3.5 w-3.5 text-accent" /> Private Group
          </button>
        </div>
      </div>

      {rulesOpen && (
        <section className="space-y-1.5 rounded-2xl border border-border bg-surface p-4 text-xs text-secondary">
          <p className="font-semibold text-primary">Community Rules &amp; Safety Notice</p>
          <p>
            Speak with kindness and respect, avoid spam or harassment, and never post someone
            else&apos;s private details. Use the menu on any message to report or hide a member.
          </p>
          <p>
            This fellowship space is <strong>not monitored for emergencies</strong> and does not
            guarantee absolute anonymity — severe safety risks may be reviewed under audited rules.
          </p>
        </section>
      )}

      {blockedAuthors.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-2.5 text-xs text-secondary">
          <span>
            Hiding messages from {blockedAuthors.length} member{blockedAuthors.length === 1 ? '' : 's'}.
          </span>
          <button
            type="button"
            onClick={() => {
              setBlockedAuthors([]);
              try {
                localStorage.removeItem('chub-blocked-authors');
              } catch {
                // Ignore storage errors
              }
              setNotice('Cleared your hidden members list.');
            }}
            className="font-semibold text-accent hover:underline"
          >
            Show all
          </button>
        </div>
      )}

      {isSampleData && (
        <div role="status" className="rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-warning">
          Preview mode: messages stay on this device until Supabase is connected.
        </div>
      )}

      {/* Private fellowship group create/join drawer (FR-CHT-02) */}
      {groupFormOpen && (
        <section className="grid gap-4 rounded-xl border border-accent/40 bg-surface p-4 sm:grid-cols-2">
          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <Lock className="h-4 w-4 text-accent" /> Create Invite-Only Group
            </h3>
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="e.g. Campus Fellowship"
              maxLength={80}
              className="w-full rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={newGroupDesc}
              onChange={(e) => setNewGroupDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                const res = await createPrivateGroup({
                  name: newGroupName,
                  description: newGroupDesc,
                  userId: authUser?.id,
                });
                if (res.error) setError(res.error);
                else if (res.room) {
                  setNewGroupName('');
                  setNewGroupDesc('');
                  setGroupFormOpen(false);
                  setNotice(`Created private group "${res.room.name}".`);
                  await reloadRooms(res.room.id);
                }
              }}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
            >
              Create Group
            </button>
          </div>
          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <KeyRound className="h-4 w-4 text-accent" /> Join via Invite Code
            </h3>
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Paste invite code…"
              className="w-full rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs uppercase"
            />
            <button
              type="button"
              onClick={async () => {
                const res = await joinGroupByCode(joinCode);
                if (res.error) setError(res.error);
                else if (res.roomId) {
                  setJoinCode('');
                  setGroupFormOpen(false);
                  setNotice('Joined private fellowship group.');
                  await reloadRooms(res.roomId);
                }
              }}
              className="rounded-lg border border-accent px-3 py-1.5 text-xs font-semibold text-accent"
            >
              Join Group
            </button>
          </div>
        </section>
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
          {/* Rooms Sidebar */}
          <aside className="space-y-1.5 rounded-xl border border-border bg-surface p-3 lg:col-span-3">
            {rooms.map((room) => {
              const unread = unreadByRoom[room.id] ?? 0;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => {
                    setActiveRoomId(room.id);
                    setGeneratedInvite(null);
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2 text-left ${
                    activeRoomId === room.id
                      ? 'bg-accent/10 text-accent'
                      : 'text-secondary hover:bg-canvas hover:text-primary'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate text-sm font-semibold">
                      {room.type === 'private_group' && <Lock className="h-3 w-3 shrink-0" />}
                      <span>{room.type === 'public' ? `#${room.slug}` : room.name}</span>
                    </p>
                    <p className="line-clamp-1 text-[11px]">{room.description}</p>
                  </div>
                  {unread > 0 && (
                    <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-ink">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </aside>

          {/* Messages & Composer */}
          <section className="flex flex-col rounded-xl border border-border bg-surface lg:col-span-9">
            {activeRoom && (
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div>
                  <h3 className="flex items-center gap-1.5 text-base font-bold">
                    {activeRoom.type === 'private_group' && <Lock className="h-4 w-4 text-accent" />}
                    {activeRoom.type === 'public' ? `#${activeRoom.slug}` : activeRoom.name}
                  </h3>
                  <p className="text-xs text-secondary">{activeRoom.description}</p>
                </div>

                {activeRoom.type === 'private_group' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const nextOpen = !membersOpen;
                        setMembersOpen(nextOpen);
                        if (nextOpen) {
                          setGroupMembers(await listRoomMembers(activeRoom.id));
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-canvas"
                    >
                      <Users className="h-3.5 w-3.5" /> Members
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (generatedInvite) await revokeGroupInvite(generatedInvite.id);
                        const res = await generateGroupInviteCode(activeRoom.id);
                        if (res.error) setError(res.error);
                        else if (res.code && res.inviteId) {
                          setGeneratedInvite({ code: res.code, id: res.inviteId });
                          setNotice(generatedInvite ? 'Previous invite revoked and rotated.' : 'New invite code created.');
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-canvas"
                    >
                      <KeyRound className="h-3.5 w-3.5" /> {generatedInvite ? 'Rotate Invite' : 'New Invite'}
                    </button>
                    {(activeRoom.owner_id === authUser?.id || activeRoom.owner_id === 'demo-member' || role === 'admin') && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await deletePrivateGroup(activeRoom.id);
                          if (res.error) setError(res.error);
                          else {
                            setNotice(`Deleted private group "${activeRoom.name}".`);
                            setMembersOpen(false);
                            setActiveRoomId('');
                            await reloadRooms();
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-danger/40 px-2.5 py-1.5 text-xs font-medium text-danger hover:bg-danger/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    )}
                  </div>
                )}
              </header>
            )}

            {membersOpen && activeRoom?.type === 'private_group' && (
              <div className="space-y-1.5 border-b border-border bg-canvas px-4 py-2.5 text-xs">
                <p className="font-semibold text-secondary">Group Roster ({groupMembers.length})</p>
                {groupMembers.length === 0 ? (
                  <p className="text-secondary">No members returned.</p>
                ) : (
                  groupMembers.map((mem) => {
                    const isOwnerOrAdmin = activeRoom.owner_id === authUser?.id || role === 'admin';
                    return (
                      <div key={mem.user_id} className="flex items-center justify-between gap-2">
                        <span>
                          <strong className="text-primary">{mem.display_name}</strong>{' '}
                          <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] uppercase text-secondary">
                            {mem.role}
                          </span>
                        </span>
                        {isOwnerOrAdmin && mem.role !== 'owner' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await removeRoomMember(activeRoom.id, mem.user_id);
                              if (res.error) setError(res.error);
                              else {
                                setGroupMembers((prev) => prev.filter((m) => m.user_id !== mem.user_id));
                                setNotice(`Removed ${mem.display_name} from group.`);
                              }
                            }}
                            className="text-danger underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {generatedInvite && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-accent/5 px-4 py-2 text-xs">
                <span>
                  One-time invite code (stored SHA-256 hashed):{' '}
                  <code className="rounded bg-surface px-2 py-0.5 font-bold text-accent">
                    {generatedInvite.code}
                  </code>
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await revokeGroupInvite(generatedInvite.id);
                    setGeneratedInvite(null);
                    setNotice('Invite code revoked.');
                  }}
                  className="text-danger underline"
                >
                  Revoke
                </button>
              </div>
            )}

            <div className="max-h-[420px] min-h-[260px] space-y-3 overflow-y-auto p-4">
              {hasOlder && (
                <div className="text-center">
                  <button
                    type="button"
                    disabled={loadingOlder}
                    onClick={() => void handleLoadOlder()}
                    className="rounded-full border border-border bg-canvas px-3 py-1 text-[11px] font-medium text-accent hover:border-accent disabled:opacity-50"
                  >
                    {loadingOlder ? 'Loading…' : 'Load Older Messages'}
                  </button>
                </div>
              )}
              {messages.length === 0 ? (
                <p className="py-10 text-center text-xs text-secondary">
                  No messages yet. Start the fellowship conversation below!
                </p>
              ) : (
                messages
                  .filter((msg) => msg.is_anonymous || !blockedAuthors.includes(msg.author_display))
                  .map((msg) => {
                  const editable = canEditMessage(msg.created_at, msg.is_mine);
                  const canDelete = msg.is_mine || isModOrAdmin;
                  const card = msg.card_payload as ChatCardPayload | null;
                  const menuOpen = openMenuId === msg.id;
                  return (
                    <article
                      key={msg.id}
                      className="space-y-3 rounded-2xl border border-border bg-canvas p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 text-sm">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-elevated text-secondary">
                            <UserCircle2 className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="font-semibold leading-tight text-primary">
                              {msg.is_anonymous ? 'Anonymous' : msg.author_display}
                            </p>
                            <p className="text-[11px] text-secondary tabular-nums">
                              {new Date(msg.created_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                              {msg.edited_at ? ' · edited' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="relative">
                          <button
                            type="button"
                            aria-label="Message actions"
                            aria-expanded={menuOpen}
                            onClick={() => setOpenMenuId((cur) => (cur === msg.id ? null : msg.id))}
                            className="flex h-9 w-9 items-center justify-center rounded-full text-secondary hover:bg-elevated hover:text-primary"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                          {menuOpen && (
                            <div className="absolute right-0 top-10 z-20 min-w-[160px] rounded-xl border border-border bg-surface p-1.5 shadow-lg text-xs">
                              {editable && editingId !== msg.id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(msg.id);
                                    setEditText(msg.body);
                                    setOpenMenuId(null);
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-primary hover:bg-elevated"
                                >
                                  <Pencil className="h-3.5 w-3.5" /> Edit message
                                </button>
                              )}
                              {!msg.is_mine && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReportingMsg(msg);
                                    setOpenMenuId(null);
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-warning hover:bg-elevated"
                                >
                                  <Flag className="h-3.5 w-3.5" /> Report
                                </button>
                              )}
                              {!msg.is_mine && !msg.is_anonymous && (
                                <button
                                  type="button"
                                  onClick={() => toggleBlockAuthor(msg.author_display)}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-danger hover:bg-elevated"
                                >
                                  <Ban className="h-3.5 w-3.5" /> Hide member
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    setOpenMenuId(null);
                                    await deleteRoomMessage(activeRoomId, msg.id, authUser?.id);
                                    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-danger hover:bg-danger/10"
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Delete
                                </button>
                              )}
                            </div>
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
                            className="w-full rounded-xl border border-border bg-surface p-3 text-sm"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(msg.id)}
                              className="rounded-full bg-accent px-4 py-1.5 text-xs font-semibold text-accent-ink"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="rounded-full border border-border px-4 py-1.5 text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-primary">
                          {renderMessageWithMentions(msg.body)}
                        </p>
                      )}

                      {/* Interactive Preview Card (FR-INT-03) */}
                      {msg.card_type && card && card.target_url?.startsWith('/') && (
                        <Link
                          to={card.target_url}
                          className="block space-y-1 rounded-xl border border-accent/40 bg-surface p-3 hover:border-accent"
                        >
                          <div className="flex items-center justify-between text-[10px] font-semibold uppercase text-accent">
                            <span>{msg.card_type.replace('_', ' ')}</span>
                            <ExternalLink className="h-3 w-3" />
                          </div>
                          <p className="text-sm font-bold text-primary">{card.title}</p>
                          {card.excerpt && (
                            <p className="font-serif text-xs italic text-secondary">{card.excerpt}</p>
                          )}
                        </Link>
                      )}

                      {activeRoom?.is_prayer_room && (
                        <div className="space-y-2 pt-1">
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
                            className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-all ${
                              msg.has_prayed
                                ? 'bg-answered text-white shadow-sm'
                                : 'bg-accent text-accent-ink hover:opacity-95'
                            }`}
                          >
                            {msg.has_prayed ? <Check className="h-4 w-4" /> : <Heart className="h-4 w-4" />}
                            <span>{msg.has_prayed ? 'Prayed with' : 'I prayed with'}</span>
                            <span className="tabular-nums opacity-80">· {msg.prayer_count}</span>
                          </button>
                          {!msg.is_mine && (
                            <button
                              type="button"
                              onClick={() => setReportingMsg(msg)}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-warning"
                            >
                              <Flag className="h-3.5 w-3.5" /> Report
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSend} className="space-y-3 border-t border-border bg-canvas/50 p-4 rounded-b-xl">
              {activeRoom?.is_prayer_room && (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-primary">Share your prayer request</p>
                  <span className="rounded-full bg-elevated px-2.5 py-0.5 text-[10px] font-medium text-secondary">
                    Visible to #{activeRoom.slug}
                  </span>
                </div>
              )}

              {mentionableHandles.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  <AtSign className="h-3 w-3 text-secondary" />
                  {mentionableHandles.map((handle) => (
                    <button
                      key={handle}
                      type="button"
                      onClick={() => setBody((cur) => `${cur}${cur ? ' ' : ''}@${handle} `)}
                      className="rounded-full border border-border px-2 py-0.5 text-secondary hover:border-accent hover:text-accent"
                    >
                      @{handle}
                    </button>
                  ))}
                </div>
              )}

              {pendingCard && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent/5 px-3 py-2 text-xs">
                  <span>
                    Attached{' '}
                    <strong>
                      {pendingCard.type === 'audio_ts'
                        ? 'audio clip'
                        : pendingCard.type === 'bible_verse'
                          ? 'Bible verse'
                          : pendingCard.type === 'youtube_video'
                            ? 'video'
                            : 'book quote'}
                    </strong>
                    : {pendingCard.payload.title}
                  </span>
                  <button type="button" onClick={() => setPendingCard(null)} aria-label="Remove card">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={MAX_CHAT_MESSAGE_CHARS}
                rows={3}
                placeholder={
                  activeRoom?.is_prayer_room
                    ? 'Type your request here…'
                    : `Share in ${activeRoom?.type === 'public' ? `#${activeRoom.slug}` : activeRoom?.name ?? 'room'}…`
                }
                className="w-full rounded-2xl border border-border bg-surface px-4 py-3 text-sm text-primary placeholder:text-secondary/70"
              />

              {activeRoom?.is_prayer_room && (
                <div className="space-y-1.5 rounded-xl bg-surface/60 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-primary">Post anonymously</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isAnonymous}
                      aria-label="Post anonymously"
                      onClick={() => setIsAnonymous((v) => !v)}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                        isAnonymous
                          ? 'border-accent bg-accent'
                          : 'border-border bg-elevated'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          isAnonymous ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                  <p className="flex items-center gap-1.5 text-xs text-secondary">
                    <EyeOff className="h-3.5 w-3.5 shrink-0" />
                    Hidden from members and regular moderators.
                  </p>
                </div>
              )}

              {error && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-danger/10 px-3 py-2 text-xs text-danger">
                  <span>{error} Your draft is kept below.</span>
                  <button
                    type="submit"
                    className="font-semibold underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Attach interactive card"
                  onClick={() => setCardPickerOpen((v) => !v)}
                  className="flex min-h-[46px] items-center justify-center rounded-full border border-border bg-surface px-4 text-secondary hover:border-accent hover:text-accent"
                >
                  <Share2 className="h-4 w-4" />
                </button>
                <button
                  type="submit"
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink shadow-sm transition-opacity hover:opacity-95"
                >
                  {activeRoom?.is_prayer_room ? (
                    'Post prayer'
                  ) : (
                    <>
                      <Send className="h-4 w-4" /> Send message
                    </>
                  )}
                </button>
              </div>
              <p className="text-right text-[10px] text-secondary tabular-nums">
                {body.length} / {MAX_CHAT_MESSAGE_CHARS}
              </p>

              {cardPickerOpen && (
                <div className="space-y-2 rounded-lg border border-border bg-canvas p-3 text-xs">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <select
                      value={cardTypeInput}
                      onChange={(e) => setCardTypeInput(e.target.value as ChatCardType)}
                      className="rounded border border-border bg-surface px-2 py-1.5"
                    >
                      <option value="bible_verse">Bible Verse</option>
                      <option value="youtube_video">YouTube Preaching</option>
                      <option value="audio_ts">Hosted Audio Timestamp</option>
                      <option value="book_quote">Book Quote (paid capped ≤ 500 chars)</option>
                    </select>
                    <input
                      type="text"
                      value={cardTitle}
                      onChange={(e) => setCardTitle(e.target.value)}
                      placeholder="Card title (e.g. John 3:16 WEB)"
                      className="rounded border border-border bg-surface px-2 py-1.5"
                    />
                  </div>
                  <input
                    type="text"
                    value={cardUrl}
                    onChange={(e) => setCardUrl(e.target.value)}
                    placeholder="/bible/WEB/JHN.3.16"
                    className="w-full rounded border border-border bg-surface px-2 py-1.5"
                  />
                  <textarea
                    value={cardExcerpt}
                    onChange={(e) => setCardExcerpt(e.target.value)}
                    rows={2}
                    placeholder="Optional excerpt…"
                    className="w-full rounded border border-border bg-surface px-2 py-1.5"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {cardTypeInput === 'book_quote' ? (
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={cardIsPaid}
                          onChange={(e) => setCardIsPaid(e.target.checked)}
                        />
                        Paid book (enforces 500-char cap)
                      </label>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      onClick={handleAttachCard}
                      className="rounded bg-accent px-3 py-1 font-semibold text-accent-ink"
                    >
                      Attach Card
                    </button>
                  </div>
                </div>
              )}
            </form>
          </section>
        </div>
      )}

      {/* Report Modal */}
      {reportingMsg && (
        <div
          ref={reportModalRef}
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
