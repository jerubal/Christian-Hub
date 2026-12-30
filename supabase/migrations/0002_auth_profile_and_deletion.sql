-- ============================================================================
-- Christian Society Hub — Migration 0002: Auth Profile Trigger, Data Export,
-- Terms Acceptance & Self-Service Account Deletion (FR-AUTH-01, 04, 06, 07)
-- ============================================================================

-- 1. Auto-create public.users & public.user_preferences on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name  text;
  v_terms_version text;
  v_terms_at      timestamptz;
begin
  v_display_name := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Member'
    ),
    80
  );

  v_terms_version := nullif(trim(coalesce(new.raw_user_meta_data ->> 'terms_version', '')), '');
  if v_terms_version is not null then
    v_terms_at := now();
  end if;

  insert into public.users (id, display_name, avatar_url, role, terms_version, terms_accepted_at)
  values (
    new.id,
    v_display_name,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'avatar_url', '')), ''),
    'member',
    v_terms_version,
    v_terms_at
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id, default_translation, timezone, locale)
  values (
    new.id,
    'WEB',
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'timezone'), ''), 'UTC'),
    'en'
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Explicit ToS / Privacy / Age-Gate acceptance (useful for Google OAuth signups)
create or replace function public.accept_terms(p_version text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if char_length(trim(coalesce(p_version, ''))) = 0 then
    raise exception 'Terms version is required';
  end if;

  update public.users
  set terms_version = trim(p_version),
      terms_accepted_at = v_now
  where id = v_uid;

  return v_now;
end;
$$;

-- 3. Self-service personal data export (FR-AUTH-06)
create or replace function public.export_my_data()
returns jsonb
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

  return jsonb_build_object(
    'exported_at', now(),
    'profile', (
      select to_jsonb(u) from (
        select id, display_name, avatar_url, role, terms_version, terms_accepted_at, created_at
        from public.users where id = v_uid
      ) u
    ),
    'preferences', (
      select to_jsonb(p) from public.user_preferences p where p.user_id = v_uid
    ),
    'notes', coalesce((
      select jsonb_agg(to_jsonb(n)) from public.notes n where n.owner_id = v_uid
    ), '[]'::jsonb),
    'note_references', coalesce((
      select jsonb_agg(to_jsonb(r)) from public.note_references r where r.owner_id = v_uid
    ), '[]'::jsonb),
    'bible_highlights', coalesce((
      select jsonb_agg(to_jsonb(h)) from public.bible_highlights h where h.owner_id = v_uid
    ), '[]'::jsonb),
    'bible_bookmarks', coalesce((
      select jsonb_agg(to_jsonb(b)) from public.bible_bookmarks b where b.owner_id = v_uid
    ), '[]'::jsonb),
    'bible_tags', coalesce((
      select jsonb_agg(to_jsonb(t)) from public.bible_tags t where t.owner_id = v_uid
    ), '[]'::jsonb),
    'reading_plan_progress', coalesce((
      select jsonb_agg(to_jsonb(pp)) from public.user_plan_progress pp where pp.owner_id = v_uid
    ), '[]'::jsonb),
    'playback_progress', coalesce((
      select jsonb_agg(to_jsonb(ap)) from public.playback_progress ap where ap.user_id = v_uid
    ), '[]'::jsonb),
    'reading_progress', coalesce((
      select jsonb_agg(to_jsonb(rp)) from public.reading_progress rp where rp.user_id = v_uid
    ), '[]'::jsonb),
    'library', coalesce((
      select jsonb_agg(to_jsonb(ul)) from public.user_library ul where ul.user_id = v_uid
    ), '[]'::jsonb)
  );
end;
$$;

-- 4. Self-service account deletion request (FR-AUTH-06)
-- Immediately wipes private content & de-identifies profile; scheduled worker
-- completes hard removal of auth.users within 30 days.
create or replace function public.request_account_deletion()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  delete from public.note_references where owner_id = v_uid;
  delete from public.notes where owner_id = v_uid;
  delete from public.highlight_tags where owner_id = v_uid;
  delete from public.bible_highlights where owner_id = v_uid;
  delete from public.bible_bookmarks where owner_id = v_uid;
  delete from public.bible_tags where owner_id = v_uid;
  delete from public.user_plan_progress where owner_id = v_uid;
  delete from public.playback_progress where user_id = v_uid;
  delete from public.reading_progress where user_id = v_uid;
  delete from public.push_subscriptions where user_id = v_uid;
  delete from public.notifications where user_id = v_uid;
  delete from public.chat_room_members where user_id = v_uid;

  update public.user_preferences
  set preferred_topics = '{}',
      daily_reminder_time = null,
      notification_settings = '{}'::jsonb
  where user_id = v_uid;

  update public.users
  set display_name = 'Deleted User',
      avatar_url = null,
      deleted_at = v_now
  where id = v_uid;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    null,
    'account.self_delete_requested',
    'account_deletion',
    null,
    jsonb_build_object('requested_at', v_now)
  );

  return v_now;
end;
$$;

revoke all on function public.accept_terms(text) from anon;
revoke all on function public.export_my_data() from anon;
revoke all on function public.request_account_deletion() from anon;

grant execute on function public.accept_terms(text) to authenticated;
grant execute on function public.export_my_data() to authenticated;
grant execute on function public.request_account_deletion() to authenticated;
