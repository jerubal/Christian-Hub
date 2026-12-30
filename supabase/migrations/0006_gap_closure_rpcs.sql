-- ============================================================================
-- Christian Society Hub — Migration 0006: Gap Closure
-- 1. Server-side rate limiting inside post_chat_message_v2 (FR-CHT-05)
-- 2. Moderation report context RPC (±3 masked messages, OD-05, FR-ADM-04)
-- 3. 30-day account hard-purge & expired invite cleanup RPC (FR-AUTH-06)
-- ============================================================================

-- 1. Upgrade post_chat_message_v2 with DB-enforced sliding-window rate limits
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
  v_uid           uuid := auth.uid();
  v_clean         text := trim(coalesce(p_body, ''));
  v_room          public.chat_rooms;
  v_msg_id        uuid;
  v_safe_row      public.chat_messages_public;
  v_recent_count  int;
  v_recent_anon   int;
  v_anon_effective boolean;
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

  -- Server-side rate limit: 10 messages / 30s per user
  select count(*)::int into v_recent_count
  from public.chat_messages
  where author_id = v_uid
    and created_at >= now() - interval '30 seconds';
  if v_recent_count >= 10 then
    raise exception 'RATE_LIMITED: Too many messages sent. Please wait before trying again.';
  end if;

  v_anon_effective := v_room.is_prayer_room and coalesce(p_is_anonymous, false);
  if v_anon_effective then
    -- Server-side anonymous prayer limit: 3 posts / 10m per user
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

-- 2. Moderation report context: flagged message + 3 prior/subsequent messages (masked per OD-05)
create or replace function public.get_report_context(p_report_id uuid)
returns table (
  message_id     uuid,
  author_display text,
  is_anonymous   boolean,
  is_flagged     boolean,
  body           text,
  created_at     timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_msg_id  uuid;
  v_room_id uuid;
  v_ts      timestamptz;
begin
  if not public.is_moderator_or_admin() then
    raise exception 'Moderator or administrator role required';
  end if;

  select mr.message_id into v_msg_id
  from public.message_reports mr
  where mr.id = p_report_id;

  if v_msg_id is null then
    raise exception 'Report not found';
  end if;

  select cm.room_id, cm.created_at into v_room_id, v_ts
  from public.chat_messages cm
  where cm.id = v_msg_id;

  return query
  with before_msgs as (
    select cm.id, case when cm.is_anonymous then 'Anonymous' else u.display_name end as ad,
           cm.is_anonymous, false as flagged, cm.body, cm.created_at
    from public.chat_messages cm
    join public.users u on u.id = cm.author_id
    where cm.room_id = v_room_id and cm.created_at < v_ts
    order by cm.created_at desc
    limit 3
  ),
  target_msg as (
    select cm.id, case when cm.is_anonymous then 'Anonymous' else u.display_name end as ad,
           cm.is_anonymous, true as flagged, cm.body, cm.created_at
    from public.chat_messages cm
    join public.users u on u.id = cm.author_id
    where cm.id = v_msg_id
  ),
  after_msgs as (
    select cm.id, case when cm.is_anonymous then 'Anonymous' else u.display_name end as ad,
           cm.is_anonymous, false as flagged, cm.body, cm.created_at
    from public.chat_messages cm
    join public.users u on u.id = cm.author_id
    where cm.room_id = v_room_id and cm.created_at > v_ts
    order by cm.created_at asc
    limit 3
  )
  select combined.id, combined.ad, combined.is_anonymous, combined.flagged, combined.body, combined.created_at
  from (
    select * from before_msgs
    union all
    select * from target_msg
    union all
    select * from after_msgs
  ) combined
  order by combined.created_at asc;
end;
$$;

-- 3. 30-day account hard-purge & expired invite cleanup (service_role only!)
create or replace function public.purge_expired_deletions()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_purged_users   int := 0;
  v_purged_invites int := 0;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'purge_expired_deletions is restricted to service_role housekeeping worker';
  end if;

  with deleted_auth as (
    delete from auth.users au
    using public.users pu
    where pu.id = au.id
      and pu.deleted_at is not null
      and pu.deleted_at <= now() - interval '30 days'
    returning au.id
  )
  select count(*)::int into v_purged_users from deleted_auth;

  with deleted_invites as (
    delete from public.room_invites
    where (revoked_at is not null and revoked_at <= now() - interval '7 days')
       or (expires_at is not null and expires_at <= now() - interval '7 days')
    returning id
  )
  select count(*)::int into v_purged_invites from deleted_invites;

  return jsonb_build_object(
    'purged_users', v_purged_users,
    'purged_invites', v_purged_invites,
    'ran_at', now()
  );
end;
$$;

revoke all on function public.get_report_context(uuid) from anon;
grant execute on function public.get_report_context(uuid) to authenticated;

revoke all on function public.purge_expired_deletions() from anon, authenticated;
grant execute on function public.purge_expired_deletions() to service_role;
