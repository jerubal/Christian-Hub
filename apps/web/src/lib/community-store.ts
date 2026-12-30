import type { ChatMessagePublic, ReportReasonCode } from '@christian-hub/shared';
import { supabase } from './supabase';

export interface ChatRoomSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  is_prayer_room: boolean;
}

export const SAMPLE_PUBLIC_ROOMS: ChatRoomSummary[] = [
  {
    id: 'room-prayer-requests',
    slug: 'prayer-requests',
    name: 'Prayer Requests',
    description: 'Share prayer needs and stand with others in prayer.',
    is_prayer_room: true,
  },
  {
    id: 'room-bible-study',
    slug: 'bible-study',
    name: 'Bible Study',
    description: 'Discuss chapters, verses, and reading plans together.',
    is_prayer_room: false,
  },
  {
    id: 'room-testimonies',
    slug: 'testimonies',
    name: 'Testimonies',
    description: "Celebrate answered prayers and God's faithfulness.",
    is_prayer_room: false,
  },
  {
    id: 'room-worship-shares',
    slug: 'worship-shares',
    name: 'Worship Shares',
    description: 'Share songs, sermons, and worship moments.',
    is_prayer_room: false,
  },
];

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
      .select('id, slug, name, description, is_prayer_room')
      .eq('type', 'public')
      .order('slug', { ascending: true });
    if (!error && (data?.length ?? 0) > 0) {
      return {
        rooms: data!.map((r) => ({
          id: String(r.id),
          slug: String(r.slug ?? r.id),
          name: String(r.name),
          description: String(r.description ?? ''),
          is_prayer_room: Boolean(r.is_prayer_room),
        })),
        isSampleData: false,
      };
    }
  }
  return { rooms: SAMPLE_PUBLIC_ROOMS, isSampleData: true };
}

/**
 * ALWAYS reads from the security-barrier view `chat_messages_public`
 * — never directly from `chat_messages` (protects anonymous author_id).
 */
export async function loadRoomMessages(
  roomId: string,
  limit = 50
): Promise<ChatMessagePublic[]> {
  if (supabase && /^[0-9a-f-]{36}$/i.test(roomId)) {
    const { data, error } = await supabase
      .from('chat_messages_public')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: true })
      .limit(limit);
    if (!error && data) {
      return data as ChatMessagePublic[];
    }
  }
  return readLocalMsgs()[roomId] ?? [];
}

export async function postRoomMessage(input: {
  roomId: string;
  body: string;
  isAnonymous: boolean;
  userId?: string | null;
  displayName?: string;
}): Promise<{ message: ChatMessagePublic | null; error: string | null }> {
  if (supabase && input.userId && /^[0-9a-f-]{36}$/i.test(input.roomId)) {
    // Uses SECURITY DEFINER RPC (0003) so direct chat_messages privileges stay revoked
    const { data: safeRow, error } = await supabase.rpc('post_chat_message', {
      p_room_id: input.roomId,
      p_body: input.body,
      p_is_anonymous: input.isAnonymous,
    });

    if (error || !safeRow) {
      return { message: null, error: error?.message ?? 'Unable to post message.' };
    }
    const safe = safeRow as ChatMessagePublic;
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
    card_type: null,
    card_payload: null,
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
