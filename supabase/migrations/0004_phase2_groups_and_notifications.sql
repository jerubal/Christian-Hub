-- ============================================================================
-- Christian Society Hub — Migration 0004: Phase 2 Private Fellowship Groups,
-- Hashed Revocable Invites & Interactive Chat Cards (FR-CHT-02, FR-INT-03)
-- ============================================================================

-- 1. Create invite-only private fellowship group and enroll creator as owner
create or replace function public.create_private_group(
  p_name        text,
  p_description text default '',
  p_max_members int  default 200
)
returns public.chat_rooms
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
  if char_length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Group name must be at least 2 characters';
  end if;

  insert into public.chat_rooms (name, description, type, is_prayer_room, owner_id, max_members)
  values (
    left(trim(p_name), 80),
    trim(coalesce(p_description, '')),
    'private_group',
    false,
    v_uid,
    greatest(2, least(coalesce(p_max_members, 200), 500))
  )
  returning * into v_room;

  insert into public.chat_room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'owner');

  return v_room;
end;
$$;

-- 2. Issue invite storing SHA-256 code_hash only (raw token shown once by caller)
create or replace function public.create_room_invite(
  p_room_id    uuid,
  p_code_hash  text,
  p_max_uses   int         default 25,
  p_expires_at timestamptz default (now() + interval '7 days')
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid       uuid := auth.uid();
  v_room      public.chat_rooms;
  v_invite_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  select * into v_room from public.chat_rooms where id = p_room_id;
  if v_room.id is null or v_room.type <> 'private_group' then
    raise exception 'Private fellowship group not found';
  end if;
  if v_room.owner_id <> v_uid and not public.is_admin() then
    raise exception 'Only the group owner or admin may issue invites';
  end if;
  if char_length(trim(coalesce(p_code_hash, ''))) < 32 then
    raise exception 'Invalid invite hash';
  end if;

  insert into public.room_invites (room_id, code_hash, created_by, max_uses, expires_at)
  values (p_room_id, trim(p_code_hash), v_uid, p_max_uses, p_expires_at)
  returning id into v_invite_id;

  return v_invite_id;
end;
$$;

-- 3. Join private group by invite SHA-256 hash
create or replace function public.join_room_by_invite(p_code_hash text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid          uuid := auth.uid();
  v_invite       public.room_invites;
  v_room         public.chat_rooms;
  v_member_count int;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_invite
  from public.room_invites
  where code_hash = trim(coalesce(p_code_hash, ''))
    and revoked_at is null
    and (expires_at is null or expires_at > now())
  for update;

  if v_invite.id is null then
    raise exception 'Invite code is invalid or expired';
  end if;
  if v_invite.max_uses is not null and v_invite.uses_count >= v_invite.max_uses then
    raise exception 'Invite code has reached its maximum uses';
  end if;

  select * into v_room from public.chat_rooms where id = v_invite.room_id;
  select count(*)::int into v_member_count from public.chat_room_members where room_id = v_invite.room_id;

  if v_member_count >= v_room.max_members then
    raise exception 'This fellowship group has reached its member limit';
  end if;

  insert into public.chat_room_members (room_id, user_id, role)
  values (v_invite.room_id, v_uid, 'member')
  on conflict (room_id, user_id) do nothing;

  if found then
    update public.room_invites
    set uses_count = uses_count + 1
    where id = v_invite.id;
  end if;

  return v_invite.room_id;
end;
$$;

-- 4. Revoke an active invite link
create or replace function public.revoke_room_invite(p_invite_id uuid)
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

  update public.room_invites ri
  set revoked_at = now()
  from public.chat_rooms cr
  where ri.id = p_invite_id
    and cr.id = ri.room_id
    and (cr.owner_id = v_uid or public.is_admin());

  if not found then
    raise exception 'Invite not found or insufficient permissions';
  end if;
end;
$$;

-- 5. Post chat message with optional interactive preview card (FR-INT-03)
-- Enforces server-side paid-PDF excerpt cap <= 500 chars.
create or replace function public.post_chat_message_v2(
  p_room_id      uuid,
  p_body         text,
  p_is_anonymous boolean              default false,
  p_card_type    public.chat_card_type default null,
  p_card_payload jsonb                default null
)
returns public.chat_messages_public
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_clean    text := trim(coalesce(p_body, ''));
  v_room     public.chat_rooms;
  v_msg_id   uuid;
  v_safe_row public.chat_messages_public;
  v_payload  jsonb := p_card_payload;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if char_length(v_clean) < 1 or char_length(v_clean) > 2000 then
    raise exception 'Message length must be between 1 and 2000 characters';
  end if;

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
  values (
    p_room_id,
    v_uid,
    (v_room.is_prayer_room and coalesce(p_is_anonymous, false)),
    v_clean,
    p_card_type,
    v_payload
  )
  returning id into v_msg_id;

  select * into v_safe_row from public.chat_messages_public where id = v_msg_id;
  return v_safe_row;
end;
$$;

revoke all on function public.create_private_group(text, text, int) from anon;
revoke all on function public.create_room_invite(uuid, text, int, timestamptz) from anon;
revoke all on function public.join_room_by_invite(text) from anon;
revoke all on function public.revoke_room_invite(uuid) from anon;
revoke all on function public.post_chat_message_v2(uuid, text, boolean, public.chat_card_type, jsonb) from anon;

grant execute on function public.create_private_group(text, text, int) to authenticated;
grant execute on function public.create_room_invite(uuid, text, int, timestamptz) to authenticated;
grant execute on function public.join_room_by_invite(text) to authenticated;
grant execute on function public.revoke_room_invite(uuid) to authenticated;
grant execute on function public.post_chat_message_v2(uuid, text, boolean, public.chat_card_type, jsonb) to authenticated;
