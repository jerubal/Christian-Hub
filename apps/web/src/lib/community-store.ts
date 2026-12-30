import {
  normalizeChatCardPayload,
  type ChatCardPayload,
  type ChatCardType,
  type ChatMessagePublic,
  type ReportReasonCode,
} from '@christian-hub/shared';
import { sha256Hex } from './privacy-crypto';
import { supabase } from './supabase';

export interface ChatRoomSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  type: 'public' | 'private_group';
  is_prayer_room: boolean;
  owner_id?: string | null;
}

export interface RoomInviteMeta {
  id: string;
  room_id: string;
  raw_code?: string;
  code_hash: string;
  created_at: string;
  revoked_at: string | null;
}

export const SAMPLE_PUBLIC_ROOMS: ChatRoomSummary[] = [
  {
    id: 'room-prayer-requests',
    slug: 'prayer-requests',
    name: 'Prayer Requests',
    description: 'Share prayer needs and stand with others in prayer.',
    type: 'public',
    is_prayer_room: true,
  },
  {
    id: 'room-bible-study',
    slug: 'bible-study',
    name: 'Bible Study',
    description: 'Discuss chapters, verses, and reading plans together.',
    type: 'public',
    is_prayer_room: false,
  },
  {
    id: 'room-testimonies',
    slug: 'testimonies',
    name: 'Testimonies',
    description: "Celebrate answered prayers and God's faithfulness.",
    type: 'public',
    is_prayer_room: false,
  },
  {
    id: 'room-worship-shares',
    slug: 'worship-shares',
    name: 'Worship Shares',
    description: 'Share songs, sermons, and worship moments.',
    type: 'public',
    is_prayer_room: false,
  },
];

const LOCAL_GROUPS_KEY = 'chub-demo-private-groups';
const LOCAL_INVITES_KEY = 'chub-demo-group-invites';
const LOCAL_LAST_READ_KEY = 'chub-room-last-read';

function readLocalGroups(): ChatRoomSummary[] {
  try {
    const raw = localStorage.getItem(LOCAL_GROUPS_KEY);
    return raw ? (JSON.parse(raw) as ChatRoomSummary[]) : [];
  } catch {
    return [];
  }
}

function readLocalInvites(): RoomInviteMeta[] {
  try {
    const raw = localStorage.getItem(LOCAL_INVITES_KEY);
    return raw ? (JSON.parse(raw) as RoomInviteMeta[]) : [];
  } catch {
    return [];
  }
}

export function getRoomLastReadMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LOCAL_LAST_READ_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function markRoomRead(roomId: string): void {
  try {
    const map = getRoomLastReadMap();
    map[roomId] = new Date().toISOString();
    localStorage.setItem(LOCAL_LAST_READ_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function computeUnreadCount(roomId: string, latestMsgs: readonly ChatMessagePublic[]): number {
  const lastRead = getRoomLastReadMap()[roomId];
  if (!lastRead) return 0;
  return latestMsgs.filter((m) => m.created_at > lastRead && !m.is_mine).length;
}

const LOCAL_MSGS_KEY = 'chub-demo-chat-messages';
const LOCAL_REPORTS_KEY = 'chub-demo-reports';

export interface LocalReportRecord {
  id: string;
  message_id: string;
  room_id: string;
  body_preview: string;
  is_anonymous: boolean;
  reason_code: ReportReasonCode;
  notes: string;
  status: 'open' | 'resolved' | 'dismissed';
  created_at: string;
}

function readLocalMsgs(): Record<string, ChatMessagePublic[]> {
  try {
    const raw = localStorage.getItem(LOCAL_MSGS_KEY);
    if (raw) return JSON.parse(raw) as Record<string, ChatMessagePublic[]>;
  } catch {
    // Ignore storage errors
  }
  return {
    'room-prayer-requests': [
      {
        id: 'sample-msg-1',
        room_id: 'room-prayer-requests',
        author_id: null,
        author_display: 'Anonymous',
        author_avatar: null,
        is_anonymous: true,
        is_mine: false,
        body: 'Praying for strength and peace for my family this week. Thank you for standing with us.',
        card_type: null,
        card_payload: null,
        prayer_count: 7,
        has_prayed: false,
        edited_at: null,
        created_at: new Date(Date.now() - 3600_000).toISOString(),
      },
    ],
  };
}

function writeLocalMsgs(map: Record<string, ChatMessagePublic[]>): void {
  try {
    localStorage.setItem(LOCAL_MSGS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function listLocalReports(): LocalReportRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
    return raw ? (JSON.parse(raw) as LocalReportRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalReports(rows: LocalReportRecord[]): void {
  try {
    localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(rows));
  } catch {
    // Ignore storage errors
  }
}

export async function loadPublicRooms(): Promise<{
  rooms: ChatRoomSummary[];
  isSampleData: boolean;
}> {
  if (supabase) {
    const { data, error } = await supabase
      .from('chat_rooms')
      .select('id, slug, name, description, type, is_prayer_room, owner_id')
      .is('video_id', null)
      .order('type', { ascending: true })
      .order('name', { ascending: true });
    if (!error && (data?.length ?? 0) > 0) {
      return {
        rooms: data!.map((r) => ({
          id: String(r.id),
          slug: String(r.slug ?? r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
          name: String(r.name),
          description: String(r.description ?? ''),
          type: r.type === 'private_group' ? 'private_group' : 'public',
          is_prayer_room: Boolean(r.is_prayer_room),
          owner_id: r.owner_id ? String(r.owner_id) : null,
        })),
        isSampleData: false,
      };
    }
  }
  return { rooms: [...SAMPLE_PUBLIC_ROOMS, ...readLocalGroups()], isSampleData: true };
}

export interface RoomMemberSummary {
  user_id: string;
  display_name: string;
  role: string;
  joined_at: string;
}

export async function getOrCreateVideoRoom(videoId: string): Promise<{ roomId: string | null; error: string | null }> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(videoId)) {
    return { roomId: `video:${videoId}`, error: null };
  }
  const { data, error } = await supabase.rpc('get_or_create_video_room', { p_video_id: videoId });
  if (error || !data) return { roomId: null, error: error?.message ?? 'Sign in to join video discussion.' };
  return { roomId: String(data), error: null };
}

export async function listRoomMembers(roomId: string): Promise<RoomMemberSummary[]> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(roomId)) {
    return [
      {
        user_id: 'demo-member',
        display_name: 'Group Owner (Preview)',
        role: 'owner',
        joined_at: new Date().toISOString(),
      },
    ];
  }
  const { data, error } = await supabase.rpc('list_room_members', { p_room_id: roomId });
  if (error || !data) return [];
  return data as RoomMemberSummary[];
}

export async function removeRoomMember(roomId: string, userId: string): Promise<{ error: string | null }> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(roomId)) {
    return { error: null };
  }
  const { error } = await supabase.rpc('remove_room_member', {
    p_room_id: roomId,
    p_user_id: userId,
  });
  return { error: error ? error.message : null };
}

export async function deletePrivateGroup(roomId: string): Promise<{ error: string | null }> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(roomId)) {
    const remaining = readLocalGroups().filter((g) => g.id !== roomId);
    localStorage.setItem(LOCAL_GROUPS_KEY, JSON.stringify(remaining));
    return { error: null };
  }
  const { error } = await supabase.rpc('delete_private_group', { p_room_id: roomId });
  return { error: error ? error.message : null };
}

export async function enqueueMentionNotifications(
  roomId: string,
  messageId: string,
  body: string
): Promise<void> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(roomId) || !/^[0-9a-f-]{36}$/i.test(messageId)) return;
  const handles = Array.from(body.matchAll(/@([A-Za-z0-9_.-]{2,32})/g)).map((m) => m[1]!).slice(0, 5);
  if (handles.length === 0) return;
  await supabase.rpc('enqueue_mention_notifications', {
    p_room_id: roomId,
    p_message_id: messageId,
    p_handles: handles,
  });
}

export async function enqueuePrayerBatchNotification(messageId: string): Promise<void> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(messageId)) return;
  await supabase.rpc('enqueue_prayer_batch_notification', { p_message_id: messageId });
}

export async function createPrivateGroup(input: {
  name: string;
  description: string;
  userId?: string | null;
}): Promise<{ room: ChatRoomSummary | null; error: string | null }> {
  const cleanName = input.name.trim();
  if (cleanName.length < 2) return { room: null, error: 'Group name must be at least 2 characters.' };

  if (supabase && input.userId) {
    const { data, error } = await supabase.rpc('create_private_group', {
      p_name: cleanName,
      p_description: input.description.trim(),
      p_max_members: 200,
    });
    if (error || !data) return { room: null, error: error?.message ?? 'Unable to create group.' };
    const r = data as Record<string, unknown>;
    return {
      room: {
        id: String(r.id),
        slug: cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: String(r.name),
        description: String(r.description ?? ''),
        type: 'private_group',
        is_prayer_room: false,
        owner_id: input.userId,
      },
      error: null,
    };
  }

  const room: ChatRoomSummary = {
    id: `group-${crypto.randomUUID()}`,
    slug: cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name: cleanName,
    description: input.description.trim(),
    type: 'private_group',
    is_prayer_room: false,
    owner_id: input.userId ?? 'demo-member',
  };
  localStorage.setItem(LOCAL_GROUPS_KEY, JSON.stringify([...readLocalGroups(), room]));
  return { room, error: null };
}

export async function generateGroupInviteCode(roomId: string): Promise<{
  code: string | null;
  inviteId: string | null;
  error: string | null;
}> {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const rawCode = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  const hash = await sha256Hex(rawCode);

  if (supabase && /^[0-9a-f-]{36}$/i.test(roomId)) {
    const { data, error } = await supabase.rpc('create_room_invite', {
      p_room_id: roomId,
      p_code_hash: hash,
      p_max_uses: 25,
    });
    if (error) return { code: null, inviteId: null, error: error.message };
    return { code: rawCode, inviteId: String(data), error: null };
  }

  const invite: RoomInviteMeta = {
    id: crypto.randomUUID(),
    room_id: roomId,
    code_hash: hash,
    created_at: new Date().toISOString(),
    revoked_at: null,
  };
  localStorage.setItem(LOCAL_INVITES_KEY, JSON.stringify([invite, ...readLocalInvites()]));
  return { code: rawCode, inviteId: invite.id, error: null };
}

export async function joinGroupByCode(rawCode: string): Promise<{
  roomId: string | null;
  error: string | null;
}> {
  const clean = rawCode.trim().toUpperCase();
  if (clean.length < 8) return { roomId: null, error: 'Enter a valid invite code.' };
  const hash = await sha256Hex(clean);

  if (supabase) {
    const { data, error } = await supabase.rpc('join_room_by_invite', { p_code_hash: hash });
    if (error) return { roomId: null, error: error.message };
    return { roomId: String(data), error: null };
  }

  const match = readLocalInvites().find((inv) => inv.code_hash === hash && !inv.revoked_at);
  if (!match) return { roomId: null, error: 'Invite code not found or revoked.' };
  return { roomId: match.room_id, error: null };
}

export async function revokeGroupInvite(inviteId: string): Promise<void> {
  if (supabase && /^[0-9a-f-]{36}$/i.test(inviteId)) {
    await supabase.rpc('revoke_room_invite', { p_invite_id: inviteId });
    return;
  }
  const updated = readLocalInvites().map((inv) =>
    inv.id === inviteId ? { ...inv, revoked_at: new Date().toISOString() } : inv
  );
  localStorage.setItem(LOCAL_INVITES_KEY, JSON.stringify(updated));
}

/**
 * ALWAYS reads from the security-barrier view `chat_messages_public`
 * — never directly from `chat_messages` (protects anonymous author_id).
 */
export async function loadRoomMessages(
  roomId: string,
  limit = 50,
  beforeIso?: string
): Promise<ChatMessagePublic[]> {
  if (supabase && /^[0-9a-f-]{36}$/i.test(roomId)) {
    let query = supabase
      .from('chat_messages_public')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (beforeIso) {
      query = query.lt('created_at', beforeIso);
    }
    const { data, error } = await query;
    if (!error && data) {
      return (data as ChatMessagePublic[]).reverse();
    }
  }
  const all = (readLocalMsgs()[roomId] ?? []).filter((m) =>
    beforeIso ? m.created_at < beforeIso : true
  );
  return all.slice(-limit);
}

export async function postRoomMessage(input: {
  roomId: string;
  body: string;
  isAnonymous: boolean;
  cardType?: ChatCardType | null;
  cardPayload?: ChatCardPayload | null;
  userId?: string | null;
  displayName?: string;
}): Promise<{ message: ChatMessagePublic | null; error: string | null }> {
  let finalCardPayload: Record<string, unknown> | null = null;
  if (input.cardType && input.cardPayload) {
    const check = normalizeChatCardPayload(input.cardType, input.cardPayload);
    if (!check.valid) return { message: null, error: check.error ?? 'Invalid card payload.' };
    finalCardPayload = check.normalized as unknown as Record<string, unknown>;
  }

  if (supabase && input.userId && /^[0-9a-f-]{36}$/i.test(input.roomId)) {
    const apiBase = (import.meta.env.VITE_COMMERCE_API_BASE_URL as string | undefined)?.replace(/\/$/, '');
    if (apiBase) {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (token) {
        try {
          const relayRes = await fetch(
            `${apiBase}/api/v1/chat/rooms/${encodeURIComponent(input.roomId)}/messages`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                body: input.body,
                is_anonymous: input.isAnonymous,
                card_type: input.cardType ?? null,
                card_payload: finalCardPayload,
              }),
            }
          );
          if (relayRes.ok) {
            const json = (await relayRes.json()) as { message: ChatMessagePublic };
            void enqueueMentionNotifications(input.roomId, json.message.id, input.body);
            return { message: json.message, error: null };
          }
          if (relayRes.status !== 404 && relayRes.status !== 501) {
            const errJson = (await relayRes.json().catch(() => ({}))) as { error?: string };
            return { message: null, error: errJson.error ?? `Unable to post (${relayRes.status}).` };
          }
        } catch {
          // Fall through cleanly to direct RPC if relay is temporarily unreachable
        }
      }
    }

    const { data: safeRow, error } = await supabase.rpc('post_chat_message_v2', {
      p_room_id: input.roomId,
      p_body: input.body,
      p_is_anonymous: input.isAnonymous,
      p_card_type: input.cardType ?? null,
      p_card_payload: finalCardPayload,
    });

    if (error || !safeRow) {
      return { message: null, error: error?.message ?? 'Unable to post message.' };
    }
    const safe = safeRow as ChatMessagePublic;
    void enqueueMentionNotifications(input.roomId, safe.id, input.body);
    void supabase.channel(`room:${input.roomId}`).send({
      type: 'broadcast',
      event: 'message.created',
      payload: { ...safe, is_mine: false, has_prayed: false },
    });
    return { message: safe, error: null };
  }

  // Local preview mode (preserves exact masked shape!)
  const map = readLocalMsgs();
  const msg: ChatMessagePublic = {
    id: crypto.randomUUID(),
    room_id: input.roomId,
    author_id: input.isAnonymous ? null : (input.userId ?? 'demo-member'),
    author_display: input.isAnonymous ? 'Anonymous' : (input.displayName ?? 'Member (Preview)'),
    author_avatar: null,
    is_anonymous: input.isAnonymous,
    is_mine: true,
    body: input.body,
    card_type: input.cardType ?? null,
    card_payload: finalCardPayload,
    prayer_count: 0,
    has_prayed: false,
    edited_at: null,
    created_at: new Date().toISOString(),
  };
  map[input.roomId] = [...(map[input.roomId] ?? []), msg];
  writeLocalMsgs(map);
  return { message: msg, error: null };
}

export async function editRoomMessage(
  roomId: string,
  messageId: string,
  body: string
): Promise<void> {
  const editedAt = new Date().toISOString();
  if (supabase && /^[0-9a-f-]{36}$/i.test(roomId)) {
    const { data, error } = await supabase.rpc('edit_chat_message', {
      p_message_id: messageId,
      p_body: body,
    });
    if (!error && data) {
      const safe = data as ChatMessagePublic;
      void supabase.channel(`room:${roomId}`).send({
        type: 'broadcast',
        event: 'message.updated',
        payload: {
          id: messageId,
          room_id: roomId,
          body: safe.body,
          edited_at: safe.edited_at ?? editedAt,
        },
      });
    }
    return;
  }
  const map = readLocalMsgs();
  map[roomId] = (map[roomId] ?? []).map((m) =>
    m.id === messageId ? { ...m, body, edited_at: editedAt } : m
  );
  writeLocalMsgs(map);
}

export async function deleteRoomMessage(
  roomId: string,
  messageId: string,
  _deletedBy?: string | null
): Promise<void> {
  if (supabase && /^[0-9a-f-]{36}$/i.test(roomId)) {
    const { error } = await supabase.rpc('delete_chat_message', {
      p_message_id: messageId,
    });
    if (!error) {
      void supabase.channel(`room:${roomId}`).send({
        type: 'broadcast',
        event: 'message.deleted',
        payload: { id: messageId, room_id: roomId },
      });
    }
    return;
  }
  const map = readLocalMsgs();
  map[roomId] = (map[roomId] ?? []).filter((m) => m.id !== messageId);
  writeLocalMsgs(map);
}

export async function togglePrayerAction(
  roomId: string,
  msg: ChatMessagePublic,
  userId?: string | null
): Promise<{ hasPrayed: boolean; prayerCount: number }> {
  const nextPrayed = !msg.has_prayed;
  const nextCount = Math.max(0, msg.prayer_count + (nextPrayed ? 1 : -1));

  if (supabase && userId && /^[0-9a-f-]{36}$/i.test(msg.id)) {
    if (nextPrayed) {
      await supabase.from('prayer_actions').insert({ message_id: msg.id, user_id: userId });
      void enqueuePrayerBatchNotification(msg.id);
    } else {
      await supabase.from('prayer_actions').delete().eq('message_id', msg.id).eq('user_id', userId);
    }
    void supabase.channel(`room:${roomId}`).send({
      type: 'broadcast',
      event: 'prayer.updated',
      payload: { id: msg.id, room_id: roomId, prayer_count: nextCount },
    });
    return { hasPrayed: nextPrayed, prayerCount: nextCount };
  }

  const map = readLocalMsgs();
  map[roomId] = (map[roomId] ?? []).map((m) =>
    m.id === msg.id ? { ...m, has_prayed: nextPrayed, prayer_count: nextCount } : m
  );
  writeLocalMsgs(map);
  return { hasPrayed: nextPrayed, prayerCount: nextCount };
}

export async function submitMessageReport(input: {
  message: ChatMessagePublic;
  reasonCode: ReportReasonCode;
  notes: string;
  reporterId?: string | null;
}): Promise<{ error: string | null }> {
  if (supabase && input.reporterId && /^[0-9a-f-]{36}$/i.test(input.message.id)) {
    const { error } = await supabase.from('message_reports').insert({
      message_id: input.message.id,
      reporter_id: input.reporterId,
      reason_code: input.reasonCode,
      notes: input.notes.trim(),
    });
    return { error: error ? error.message : null };
  }
  const existing = listLocalReports();
  existing.unshift({
    id: crypto.randomUUID(),
    message_id: input.message.id,
    room_id: input.message.room_id,
    body_preview: input.message.body.slice(0, 140),
    is_anonymous: input.message.is_anonymous,
    reason_code: input.reasonCode,
    notes: input.notes.trim(),
    status: 'open',
    created_at: new Date().toISOString(),
  });
  saveLocalReports(existing);
  return { error: null };
}
