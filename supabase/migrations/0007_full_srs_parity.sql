-- ============================================================================
-- Christian Society Hub — Migration 0007: Full SRS Parity
-- 1. user_e2ee_vaults (cross-device wrapped DEK metadata — never raw keys)
-- 2. post_chat_message_v2 server-side profanity masking + spam checks
-- 3. chat_rooms.video_id + get_or_create_video_room RPC
-- 4. Private group owner management RPCs (members, kick, delete, owner msg del)
-- 5. youtube_sync_runs quota telemetry table (admin read-only)
-- 6. list_my_sessions safe auth.sessions metadata RPC
-- 7. lift_sanction RPC (mod/admin, audited)
-- 8. Notification helper RPCs (mentions & anonymous prayer milestones)
-- ============================================================================

-- 1. Cross-device E2EE Vault Metadata (FR-NOT-06)
create table if not exists public.user_e2ee_vaults (
  user_id                  uuid primary key references public.users (id) on delete cascade,
  kdf                      text not null check (kdf in ('PBKDF2-SHA256', 'Argon2id')),
  iterations               int not null check (iterations >= 1),
  salt_b64                 text not null,
  wrapped_dek_b64          text not null,
  wrap_iv_b64              text not null,
  recovery_salt_b64        text not null,
  recovery_wrapped_dek_b64 text not null,
  recovery_wrap_iv_b64     text not null,
  updated_at               timestamptz not null default now()
);

alter table public.user_e2ee_vaults enable row level security;

drop policy if exists "e2ee_vault_owner_all" on public.user_e2ee_vaults;
create policy "e2ee_vault_owner_all"
  on public.user_e2ee_vaults
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on table public.user_e2ee_vaults from anon;
grant select, insert, update, delete on table public.user_e2ee_vaults to authenticated;

drop trigger if exists trg_user_e2ee_vaults_updated_at on public.user_e2ee_vaults;
create trigger trg_user_e2ee_vaults_updated_at
  before update on public.user_e2ee_vaults
  for each row execute function public.set_updated_at();

-- 2. Upgrade post_chat_message_v2 with server-side spam checks & profanity masking (FR-CHT-05)
create or replace function public.post_chat_message_v2(
  p_room_id      uuid,
  p_body         text,
  p_is_anonymous boolean               default false,
  p_card_type    public.chat_card_type default null,
  p_card_payload jsonb                 default null
)
returns public.chat_messages_public
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid            uuid := auth.uid();
  v_clean          text := trim(coalesce(p_body, ''));
  v_room           public.chat_rooms;
  v_msg_id         uuid;
  v_safe_row       public.chat_messages_public;
  v_recent_count   int;
  v_recent_anon    int;
  v_url_count      int;
  v_anon_effective boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if char_length(v_clean) < 1 or char_length(v_clean) > 2000 then
    raise exception 'Message length must be between 1 and 2000 characters';
  end if;

  -- Server-side spam defense: max 3 URLs and reject 10+ consecutive identical characters
  select count(*)::int into v_url_count
  from regexp_matches(v_clean, 'https?://', 'gi');
  if v_url_count > 3 then
    raise exception 'SPAM_DETECTED: Too many links in one message.';
  end if;
  if v_clean ~ '([^[:space:]])\1{9,}' then
    raise exception 'SPAM_DETECTED: Excessive repeated characters detected.';
  end if;

  -- Basic server-side profanity masking (mirrors client checkChatContent)
  v_clean := regexp_replace(v_clean, '\y(damn|hell|shit|fuck|bitch|bastard|asshole|crap)\y', '***', 'gi');

  select * into v_room from public.chat_rooms where id = p_room_id;
  if v_room.id is null then
    raise exception 'Chat room not found';
  end if;
  if v_room.type = 'private_group' and not public.is_room_member(p_room_id) and not public.is_admin() then
    raise exception 'Membership required to post in this group';
  end if;
  if public.is_user_sanctioned(v_uid, p_room_id) then
    raise exception 'Your account is currently muted or banned in this room';
  end if;

  -- Rate limit: 10 messages / 30s per user
  select count(*)::int into v_recent_count
  from public.chat_messages
  where author_id = v_uid
    and created_at >= now() - interval '30 seconds';
  if v_recent_count >= 10 then
    raise exception 'RATE_LIMITED: Too many messages sent. Please wait before trying again.';
  end if;

  v_anon_effective := v_room.is_prayer_room and coalesce(p_is_anonymous, false);
  if v_anon_effective then
    -- Anonymous prayer limit: 3 posts / 10m per user
    select count(*)::int into v_recent_anon
    from public.chat_messages
    where author_id = v_uid
      and is_anonymous = true
      and created_at >= now() - interval '10 minutes';
    if v_recent_anon >= 3 then
      raise exception 'RATE_LIMITED: Too many anonymous prayers posted recently.';
    end if;
  end if;

  if p_card_type = 'book_quote'
     and coalesce((p_card_payload ->> 'is_paid_book')::boolean, false)
     and char_length(coalesce(p_card_payload ->> 'excerpt', '')) > 500 then
    raise exception 'Paid book quote excerpts cannot exceed 500 characters in public chat';
  end if;

  if p_card_payload is not null and (
    not (coalesce(p_card_payload ->> 'target_url', '') like '/%')
    or coalesce(p_card_payload ->> 'target_url', '') like '//%'
  ) then
    raise exception 'Card target URL must be an internal relative path';
  end if;

  insert into public.chat_messages (room_id, author_id, is_anonymous, body, card_type, card_payload)
  values (p_room_id, v_uid, v_anon_effective, v_clean, p_card_type, p_card_payload)
  returning id into v_msg_id;

  select * into v_safe_row from public.chat_messages_public where id = v_msg_id;
  return v_safe_row;
end;
$$;

-- 3. Per-video UUID chat rooms (FR-YT-04)
alter table public.chat_rooms
  add column if not exists video_id uuid unique references public.youtube_videos (id) on delete cascade;

create or replace function public.get_or_create_video_room(p_video_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room_id uuid;
  v_title   text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select id into v_room_id from public.chat_rooms where video_id = p_video_id;
  if v_room_id is not null then
    return v_room_id;
  end if;

  select title into v_title from public.youtube_videos where id = p_video_id and is_active and not hidden_by_admin;
  if v_title is null then
    raise exception 'Video not found or unavailable';
  end if;

  insert into public.chat_rooms (slug, name, description, type, is_prayer_room, video_id)
  values (
    'video-' || p_video_id::text,
    left('Video: ' || v_title, 80),
    'App-native discussion thread for this sermon video.',
    'public',
    false,
    p_video_id
  )
  on conflict (video_id) do update set video_id = excluded.video_id
  returning id into v_room_id;

  return v_room_id;
end;
$$;

-- 4. Private group owner message deletion + member roster, kick & soft/hard delete (FR-CHT-02)
create or replace function public.delete_chat_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.chat_messages cm
  set deleted_at = now(),
      deleted_by = v_uid
  where cm.id = p_message_id
    and cm.deleted_at is null
    and (
      cm.author_id = v_uid
      or public.is_moderator_or_admin()
      or exists (
        select 1 from public.chat_rooms cr
        where cr.id = cm.room_id
          and cr.type = 'private_group'
          and cr.owner_id = v_uid
      )
    );

  if not found then
    raise exception 'Message not found or insufficient permissions';
  end if;
end;
$$;

create or replace function public.list_room_members(p_room_id uuid)
returns table (
  user_id      uuid,
  display_name text,
  role         text,
  joined_at    timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.is_room_member(p_room_id) and not public.is_admin() then
    raise exception 'Membership required to view group roster';
  end if;

  return query
  select m.user_id, u.display_name, m.role, m.joined_at
  from public.chat_room_members m
  join public.users u on u.id = m.user_id
  where m.room_id = p_room_id
  order by (case when m.role = 'owner' then 0 else 1 end), m.joined_at asc;
end;
$$;

create or replace function public.remove_room_member(
  p_room_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_room public.chat_rooms;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  select * into v_room from public.chat_rooms where id = p_room_id;
  if v_room.id is null or v_room.type <> 'private_group' then
    raise exception 'Private fellowship group not found';
  end if;
  if v_room.owner_id <> v_uid and not public.is_admin() then
    raise exception 'Only the group owner or admin may remove members';
  end if;
  if p_user_id = v_room.owner_id then
    raise exception 'Cannot remove the group owner';
  end if;

  delete from public.chat_room_members
  where room_id = p_room_id and user_id = p_user_id;
end;
$$;

create or replace function public.delete_private_group(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_room public.chat_rooms;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  select * into v_room from public.chat_rooms where id = p_room_id;
  if v_room.id is null or v_room.type <> 'private_group' then
    raise exception 'Private fellowship group not found';
  end if;
  if v_room.owner_id <> v_uid and not public.is_admin() then
    raise exception 'Only the group owner or admin may delete this group';
  end if;

  delete from public.chat_rooms where id = p_room_id;
end;
$$;

-- 5. YouTube sync telemetry table (FR-ADM-01)
create table if not exists public.youtube_sync_runs (
  id                 uuid primary key default gen_random_uuid(),
  mode               text not null default 'live',
  channels_checked   int not null default 0,
  videos_upserted    int not null default 0,
  videos_deactivated int not null default 0,
  quota_used         int not null default 0,
  quota_limit        int not null default 8000,
  error_message      text,
  ran_at             timestamptz not null default now()
);

alter table public.youtube_sync_runs enable row level security;

drop policy if exists "yt_sync_runs_admin_read" on public.youtube_sync_runs;
create policy "yt_sync_runs_admin_read"
  on public.youtube_sync_runs
  for select
  to authenticated
  using (public.is_admin());

revoke all on table public.youtube_sync_runs from anon;
grant select on table public.youtube_sync_runs to authenticated;
grant all on table public.youtube_sync_runs to service_role;

-- 6. Safe per-user session listing RPC (FR-AUTH-02)
create or replace function public.list_my_sessions()
returns table (
  id         uuid,
  user_agent text,
  ip         text,
  created_at timestamptz,
  updated_at timestamptz,
  not_after  timestamptz
)
language sql
security definer
set search_path = auth, public
as $$
  select s.id, s.user_agent, s.ip::text, s.created_at, s.updated_at, s.not_after
  from auth.sessions s
  where s.user_id = auth.uid()
  order by s.updated_at desc nulls last
  limit 20;
$$;

-- 7. Active sanction lift RPC (FR-ADM-04)
create or replace function public.lift_sanction(
  p_sanction_id uuid,
  p_reason      text default 'lifted by moderator'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_moderator_or_admin() then
    raise exception 'Moderator or administrator role required';
  end if;

  update public.user_sanctions
  set lifted_at = now()
  where id = p_sanction_id and lifted_at is null;

  if not found then
    raise exception 'Active sanction not found';
  end if;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    auth.uid(),
    'sanction.lifted',
    'user_sanction',
    p_sanction_id::text,
    jsonb_build_object('reason', left(trim(coalesce(p_reason, 'lifted')), 300))
  );
end;
$$;

-- 8. In-app notification helper RPCs (FR-NTF-01, 02)
create or replace function public.enqueue_mention_notifications(
  p_room_id    uuid,
  p_message_id uuid,
  p_handles    text[]
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_room  public.chat_rooms;
  v_count int := 0;
begin
  if v_uid is null or coalesce(array_length(p_handles, 1), 0) = 0 then
    return 0;
  end if;

  select * into v_room from public.chat_rooms where id = p_room_id;
  if v_room.id is null then
    return 0;
  end if;
  if v_room.type = 'private_group' and not public.is_room_member(p_room_id) then
    return 0;
  end if;

  with matched as (
    select distinct u.id as target_id
    from public.users u
    where u.id <> v_uid
      and replace(lower(u.display_name), ' ', '_') = any(
        select lower(trim(leading '@' from h)) from unnest(p_handles) h limit 5
      )
    limit 5
  ),
  inserted as (
    insert into public.notifications (user_id, type, payload)
    select
      m.target_id,
      'mention',
      jsonb_build_object(
        'title', 'You were mentioned in ' || case when v_room.type = 'public' then '#' || coalesce(v_room.slug, v_room.name) else v_room.name end,
        'body', 'Tap to view the message in Community.',
        'target_url', '/community',
        'message_id', p_message_id
      )
    from matched m
    returning id
  )
  select count(*)::int into v_count from inserted;

  return v_count;
end;
$$;

create or replace function public.enqueue_prayer_batch_notification(p_message_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_msg public.chat_messages;
begin
  if auth.uid() is null then
    return false;
  end if;

  select * into v_msg from public.chat_messages where id = p_message_id and deleted_at is null;
  if v_msg.id is null or v_msg.author_id = auth.uid() then
    return false;
  end if;

  -- Batched privacy-safe milestone counts (never reveals who prayed)
  if v_msg.prayer_count in (1, 5, 10, 25, 50, 100) then
    insert into public.notifications (user_id, type, payload)
    values (
      v_msg.author_id,
      'prayer_count',
      jsonb_build_object(
        'title', v_msg.prayer_count || case when v_msg.prayer_count = 1 then ' person' else ' people' end || ' prayed for your request',
        'body', 'Your community is standing with you in prayer.',
        'target_url', '/community',
        'message_id', v_msg.id
      )
    );
    return true;
  end if;

  return false;
end;
$$;

-- Strict RPC privilege grants
revoke all on function public.get_or_create_video_room(uuid) from anon;
revoke all on function public.list_room_members(uuid) from anon;
revoke all on function public.remove_room_member(uuid, uuid) from anon;
revoke all on function public.delete_private_group(uuid) from anon;
revoke all on function public.list_my_sessions() from anon;
revoke all on function public.lift_sanction(uuid, text) from anon;
revoke all on function public.enqueue_mention_notifications(uuid, uuid, text[]) from anon;
revoke all on function public.enqueue_prayer_batch_notification(uuid) from anon;

grant execute on function public.get_or_create_video_room(uuid) to authenticated;
grant execute on function public.list_room_members(uuid) to authenticated;
grant execute on function public.remove_room_member(uuid, uuid) to authenticated;
grant execute on function public.delete_private_group(uuid) to authenticated;
grant execute on function public.list_my_sessions() to authenticated;
grant execute on function public.lift_sanction(uuid, text) to authenticated;
grant execute on function public.enqueue_mention_notifications(uuid, uuid, text[]) to authenticated;
grant execute on function public.enqueue_prayer_batch_notification(uuid) to authenticated;
