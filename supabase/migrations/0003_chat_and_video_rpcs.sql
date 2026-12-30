-- ============================================================================
-- Christian Society Hub — Migration 0003: Safe Chat & Video Telemetry RPCs
-- Keeps direct SELECT/INSERT/UPDATE/DELETE revoked on public.chat_messages
-- so clients can never bypass chat_messages_public identity masking (ADR-0004).
-- ============================================================================

create or replace function public.post_chat_message(
  p_room_id      uuid,
  p_body         text,
  p_is_anonymous boolean default false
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

  insert into public.chat_messages (room_id, author_id, is_anonymous, body)
  values (p_room_id, v_uid, (v_room.is_prayer_room and coalesce(p_is_anonymous, false)), v_clean)
  returning id into v_msg_id;

  select * into v_safe_row from public.chat_messages_public where id = v_msg_id;
  return v_safe_row;
end;
$$;

create or replace function public.edit_chat_message(
  p_message_id uuid,
  p_body       text
)
returns public.chat_messages_public
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_clean    text := trim(coalesce(p_body, ''));
  v_safe_row public.chat_messages_public;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if char_length(v_clean) < 1 or char_length(v_clean) > 2000 then
    raise exception 'Message length must be between 1 and 2000 characters';
  end if;

  update public.chat_messages
  set body = v_clean,
      edited_at = now()
  where id = p_message_id
    and author_id = v_uid
    and deleted_at is null
    and created_at >= now() - interval '15 minutes';

  if not found then
    raise exception 'Message cannot be edited (not found, not author, or 15-minute window expired)';
  end if;

  select * into v_safe_row from public.chat_messages_public where id = p_message_id;
  return v_safe_row;
end;
$$;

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

  update public.chat_messages
  set deleted_at = now(),
      deleted_by = v_uid
  where id = p_message_id
    and deleted_at is null
    and (author_id = v_uid or public.is_moderator_or_admin());

  if not found then
    raise exception 'Message not found or insufficient permissions';
  end if;
end;
$$;

create or replace function public.report_video_embed_error(p_video_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.youtube_videos
  set embed_error_count = embed_error_count + 1
  where id = p_video_id;
end;
$$;

revoke all on function public.post_chat_message(uuid, text, boolean) from anon;
revoke all on function public.edit_chat_message(uuid, text) from anon;
revoke all on function public.delete_chat_message(uuid) from anon;

grant execute on function public.post_chat_message(uuid, text, boolean) to authenticated;
grant execute on function public.edit_chat_message(uuid, text) to authenticated;
grant execute on function public.delete_chat_message(uuid) to authenticated;
grant execute on function public.report_video_embed_error(uuid) to anon, authenticated;
