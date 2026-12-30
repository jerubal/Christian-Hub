-- ============================================================================
-- Christian Society Hub — Reference PostgreSQL 15+ / Supabase Schema (v1.1)
-- Aligns with SRS.md v1.1 and docs/database-schema.md
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Custom Enums
-- ----------------------------------------------------------------------------
create type public.user_role as enum ('member', 'moderator', 'admin');
create type public.sanction_type as enum ('mute', 'ban');
create type public.license_type as enum ('public_domain', 'creative_commons', 'publisher_licensed');
create type public.room_type as enum ('public', 'private_group');
create type public.note_template as enum ('sermon', 'prayer', 'soap', 'free');
create type public.prayer_status as enum ('active', 'answered');
create type public.note_ref_type as enum ('bible_verse', 'audio_ts', 'youtube_ts', 'book_quote');
create type public.chat_card_type as enum ('bible_verse', 'audio_ts', 'youtube_video', 'book_quote');
create type public.library_source as enum ('free_add', 'purchase', 'admin_grant');
create type public.order_status as enum ('pending', 'paid', 'failed', 'refunded', 'cancelled');
create type public.entitlement_status as enum ('active', 'revoked', 'refunded');
create type public.report_status as enum ('open', 'resolved', 'dismissed');
create type public.push_platform as enum ('web', 'ios', 'android');

-- ----------------------------------------------------------------------------
-- 2. Utility Triggers
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.prevent_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Table % is append-only; % is not allowed', tg_table_name, tg_op;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Identity, Preferences, Sanctions & Audit
-- ----------------------------------------------------------------------------
create table public.users (
  id                uuid primary key references auth.users (id) on delete cascade,
  display_name      text not null check (char_length(display_name) between 1 and 80),
  avatar_url        text,
  role              public.user_role not null default 'member',
  terms_version     text,
  terms_accepted_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);

create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

create table public.bible_translations (
  code           text primary key,
  name           text not null,
  language       text not null default 'en',
  license_type   public.license_type not null,
  bundle_version text not null,
  bundle_url     text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);

create table public.user_preferences (
  user_id               uuid primary key references public.users (id) on delete cascade,
  default_translation   text references public.bible_translations (code),
  preferred_topics      text[] not null default '{}',
  timezone              text not null default 'UTC',
  daily_reminder_time   time,
  locale                text not null default 'en',
  notification_settings jsonb not null default '{}'::jsonb,
  updated_at            timestamptz not null default now()
);

create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

create table public.admin_audit_logs (
  id          bigserial primary key,
  actor_id    uuid references public.users (id) on delete set null,
  action      text not null,
  target_type text not null,
  target_id   text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create trigger trg_audit_logs_immutable
  before update or delete on public.admin_audit_logs
  for each row execute function public.prevent_mutation();

-- ----------------------------------------------------------------------------
-- 4. Bible & Reading Plans
-- ----------------------------------------------------------------------------
create table public.bible_verses (
  translation_code text not null references public.bible_translations (code) on delete cascade,
  osis_id          text not null,
  book             text not null,
  chapter          int not null check (chapter > 0),
  verse            int not null check (verse > 0),
  text             text not null,
  search_tsv       tsvector generated always as (to_tsvector('english', text)) stored,
  primary key (translation_code, osis_id)
);

create index idx_bible_verses_tsv on public.bible_verses using gin (search_tsv);
create index idx_bible_verses_lookup on public.bible_verses (translation_code, book, chapter, verse);

create table public.bible_highlights (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.users (id) on delete cascade,
  osis_range       text not null,
  translation_code text not null references public.bible_translations (code),
  color            text not null check (color in ('yellow', 'green', 'blue', 'pink', 'purple')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index idx_highlights_owner on public.bible_highlights (owner_id, osis_range);
create trigger trg_highlights_updated_at
  before update on public.bible_highlights
  for each row execute function public.set_updated_at();

create table public.bible_bookmarks (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.users (id) on delete cascade,
  osis_id          text not null,
  translation_code text not null references public.bible_translations (code),
  label            text,
  created_at       timestamptz not null default now()
);

create index idx_bookmarks_owner on public.bible_bookmarks (owner_id, created_at desc);

create table public.bible_tags (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

create unique index idx_bible_tags_unique_name on public.bible_tags (owner_id, lower(name));

create table public.highlight_tags (
  highlight_id uuid not null references public.bible_highlights (id) on delete cascade,
  tag_id       uuid not null references public.bible_tags (id) on delete cascade,
  owner_id     uuid not null references public.users (id) on delete cascade,
  primary key (highlight_id, tag_id)
);

create table public.reading_plans (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  description   text,
  duration_days int not null check (duration_days > 0),
  cover_key     text,
  is_published  boolean not null default false,
  created_at    timestamptz not null default now()
);

create table public.reading_plan_days (
  plan_id     uuid not null references public.reading_plans (id) on delete cascade,
  day_number  int not null check (day_number > 0),
  title       text,
  osis_ranges text[] not null default '{}',
  primary key (plan_id, day_number)
);

create table public.user_plan_progress (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null references public.users (id) on delete cascade,
  plan_id             uuid not null references public.reading_plans (id) on delete cascade,
  completed_days      int[] not null default '{}',
  current_streak      int not null default 0 check (current_streak >= 0),
  last_completed_date date,
  updated_at          timestamptz not null default now(),
  unique (owner_id, plan_id)
);

create trigger trg_plan_progress_updated_at
  before update on public.user_plan_progress
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Hosted Audio Media
-- ----------------------------------------------------------------------------
create table public.audio_tracks (
  id                uuid primary key default gen_random_uuid(),
  title             text not null,
  speaker_or_artist text not null,
  category          text not null,
  duration_sec      int not null check (duration_sec > 0),
  r2_object_key     text not null unique,
  artwork_key       text,
  mime_type         text not null,
  bitrate_kbps      int,
  license_type      public.license_type not null,
  attribution       text not null,
  is_published      boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index idx_audio_published on public.audio_tracks (category, created_at desc) where is_published;
create trigger trg_audio_updated_at
  before update on public.audio_tracks
  for each row execute function public.set_updated_at();

create table public.playlists (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid references public.users (id) on delete cascade,
  is_curated  boolean not null default false,
  title       text not null check (char_length(title) between 1 and 120),
  description text,
  cover_key   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((is_curated and owner_id is null) or (not is_curated and owner_id is not null))
);

create trigger trg_playlists_updated_at
  before update on public.playlists
  for each row execute function public.set_updated_at();

create table public.playlist_tracks (
  playlist_id uuid not null references public.playlists (id) on delete cascade,
  track_id    uuid not null references public.audio_tracks (id) on delete cascade,
  position    int not null check (position >= 0),
  added_at    timestamptz not null default now(),
  primary key (playlist_id, track_id)
);

create table public.playback_progress (
  user_id       uuid not null references public.users (id) on delete cascade,
  track_id      uuid not null references public.audio_tracks (id) on delete cascade,
  position_sec  numeric(10, 2) not null default 0 check (position_sec >= 0),
  playback_rate numeric(3, 2) not null default 1.00 check (playback_rate between 0.75 and 2.00),
  completed     boolean not null default false,
  updated_at    timestamptz not null default now(),
  primary key (user_id, track_id)
);

create trigger trg_playback_progress_updated_at
  before update on public.playback_progress
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. YouTube Preaching & Worship Layer
-- ----------------------------------------------------------------------------
create table public.youtube_channels (
  id                  uuid primary key default gen_random_uuid(),
  youtube_channel_id  text not null unique,
  name                text not null,
  uploads_playlist_id text,
  default_category    text not null default 'daily_fresh',
  is_active           boolean not null default true,
  last_synced_at      timestamptz,
  sync_error_count    int not null default 0,
  created_at          timestamptz not null default now()
);

create table public.youtube_videos (
  id                 uuid primary key default gen_random_uuid(),
  youtube_video_id   text not null unique,
  channel_id         uuid not null references public.youtube_channels (id) on delete cascade,
  title              text not null,
  description        text,
  thumbnail_url      text,
  duration_sec       int not null default 0 check (duration_sec >= 0),
  view_count         bigint not null default 0 check (view_count >= 0),
  category           text not null,
  topics             text[] not null default '{}',
  published_at       timestamptz not null,
  stats_refreshed_at timestamptz,
  is_active          boolean not null default true,
  is_embeddable      boolean not null default true,
  embed_error_count  int not null default 0,
  hidden_by_admin    boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index idx_yt_feed_recent
  on public.youtube_videos (category, published_at desc)
  where is_active and not hidden_by_admin;
create index idx_yt_feed_views
  on public.youtube_videos (view_count desc)
  where is_active and not hidden_by_admin;

create trigger trg_yt_videos_updated_at
  before update on public.youtube_videos
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Library & Paid Bookstore
-- ----------------------------------------------------------------------------
create table public.books (
  id                uuid primary key default gen_random_uuid(),
  title             text not null,
  author            text not null,
  category          text not null,
  language          text not null default 'en',
  description       text,
  cover_key         text,
  r2_object_key     text not null unique,
  sample_object_key text,
  page_count        int check (page_count is null or page_count > 0),
  has_text_layer    boolean not null default true,
  is_free           boolean not null default true,
  price_cents       int not null default 0 check (price_cents >= 0),
  currency          char(3) not null default 'USD',
  license_type      public.license_type not null,
  attribution       text not null,
  is_published      boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((is_free and price_cents = 0) or (not is_free and price_cents > 0))
);

create index idx_books_catalog on public.books (is_free, category, language) where is_published;
create trigger trg_books_updated_at
  before update on public.books
  for each row execute function public.set_updated_at();

create table public.user_library (
  user_id  uuid not null references public.users (id) on delete cascade,
  book_id  uuid not null references public.books (id) on delete cascade,
  source   public.library_source not null,
  added_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create table public.reading_progress (
  user_id        uuid not null references public.users (id) on delete cascade,
  book_id        uuid not null references public.books (id) on delete cascade,
  last_read_page int not null default 1 check (last_read_page >= 1),
  bookmarks      jsonb not null default '[]'::jsonb,
  updated_at     timestamptz not null default now(),
  primary key (user_id, book_id)
);

create trigger trg_reading_progress_updated_at
  before update on public.reading_progress
  for each row execute function public.set_updated_at();

create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users (id) on delete restrict,
  total_cents     int not null check (total_cents >= 0),
  currency        char(3) not null,
  status          public.order_status not null default 'pending',
  idempotency_key text not null unique,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

create table public.payments (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete restrict,
  provider         text not null,
  provider_tx_id   text not null unique,
  status           text not null,
  raw_webhook_hash text,
  created_at       timestamptz not null default now()
);

create table public.entitlements (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users (id) on delete restrict,
  book_id    uuid not null references public.books (id) on delete restrict,
  order_id   uuid references public.orders (id) on delete set null,
  status     public.entitlement_status not null default 'active',
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, book_id)
);

-- ----------------------------------------------------------------------------
-- 8. Community Chat, Sanctions, Prayer & Reports
-- ----------------------------------------------------------------------------
create table public.chat_rooms (
  id             uuid primary key default gen_random_uuid(),
  slug           text unique,
  name           text not null check (char_length(name) between 1 and 80),
  description    text,
  type           public.room_type not null,
  is_prayer_room boolean not null default false,
  owner_id       uuid references public.users (id) on delete set null,
  max_members    int not null default 200 check (max_members > 0),
  created_at     timestamptz not null default now()
);

create table public.user_sanctions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users (id) on delete cascade,
  room_id    uuid references public.chat_rooms (id) on delete cascade,
  type       public.sanction_type not null,
  reason     text not null,
  expires_at timestamptz,
  issued_by  uuid references public.users (id) on delete set null,
  lifted_at  timestamptz,
  created_at timestamptz not null default now()
);

create index idx_sanctions_active
  on public.user_sanctions (user_id, room_id, expires_at)
  where lifted_at is null;

create table public.chat_room_members (
  room_id      uuid not null references public.chat_rooms (id) on delete cascade,
  user_id      uuid not null references public.users (id) on delete cascade,
  role         text not null default 'member' check (role in ('member', 'owner', 'mod')),
  last_read_at timestamptz,
  joined_at    timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table public.room_invites (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.chat_rooms (id) on delete cascade,
  code_hash  text not null unique,
  created_by uuid not null references public.users (id) on delete cascade,
  max_uses   int check (max_uses is null or max_uses > 0),
  uses_count int not null default 0,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.chat_messages (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.chat_rooms (id) on delete cascade,
  author_id    uuid not null references public.users (id) on delete cascade,
  is_anonymous boolean not null default false,
  body         text not null check (char_length(body) between 1 and 2000),
  card_type    public.chat_card_type,
  card_payload jsonb,
  prayer_count int not null default 0 check (prayer_count >= 0),
  edited_at    timestamptz,
  deleted_at   timestamptz,
  deleted_by   uuid references public.users (id) on delete set null,
  created_at   timestamptz not null default now()
);

create index idx_chat_messages_room_cursor
  on public.chat_messages (room_id, created_at desc, id desc)
  where deleted_at is null;

create table public.prayer_actions (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  user_id    uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create or replace function public.sync_prayer_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.chat_messages set prayer_count = prayer_count + 1 where id = new.message_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.chat_messages set prayer_count = greatest(prayer_count - 1, 0) where id = old.message_id;
    return old;
  end if;
  return null;
end;
$$;

create trigger trg_prayer_actions_count
  after insert or delete on public.prayer_actions
  for each row execute function public.sync_prayer_count();

create table public.message_reports (
  id              uuid primary key default gen_random_uuid(),
  message_id      uuid not null references public.chat_messages (id) on delete cascade,
  reporter_id     uuid not null references public.users (id) on delete cascade,
  reason_code     text not null check (reason_code in ('spam', 'harassment', 'inappropriate', 'false_info', 'other')),
  notes           text,
  status          public.report_status not null default 'open',
  resolved_by     uuid references public.users (id) on delete set null,
  resolved_at     timestamptz,
  resolution_note text,
  created_at      timestamptz not null default now()
);

create index idx_reports_open on public.message_reports (status, created_at asc);

-- ----------------------------------------------------------------------------
-- 9. Spiritual Notebook & References
-- ----------------------------------------------------------------------------
create table public.notes (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.users (id) on delete cascade,
  template        public.note_template not null default 'free',
  title           text not null default '' check (char_length(title) <= 200),
  content         jsonb not null default '{}'::jsonb,
  content_text    text,
  is_encrypted    boolean not null default false,
  encryption_meta jsonb,
  prayer_status   public.prayer_status,
  answered_at     timestamptz,
  search_tsv      tsvector generated always as (
    case
      when is_encrypted then ''::tsvector
      else to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content_text, ''))
    end
  ) stored,
  version         int not null default 1 check (version >= 1),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  check (not is_encrypted or content_text is null)
);

create index idx_notes_owner_updated on public.notes (owner_id, updated_at desc) where deleted_at is null;
create index idx_notes_tsv on public.notes using gin (search_tsv);

create trigger trg_notes_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();

create table public.note_references (
  id           uuid primary key default gen_random_uuid(),
  note_id      uuid not null references public.notes (id) on delete cascade,
  owner_id     uuid not null references public.users (id) on delete cascade,
  ref_type     public.note_ref_type not null,
  target_id    text not null,
  position_sec numeric(10, 2) check (position_sec is null or position_sec >= 0),
  page_number  int check (page_number is null or page_number >= 1),
  excerpt_text text check (excerpt_text is null or char_length(excerpt_text) <= 1000),
  created_at   timestamptz not null default now()
);

create index idx_note_refs_note on public.note_references (note_id);
create index idx_note_refs_reverse on public.note_references (owner_id, ref_type, target_id);

-- ----------------------------------------------------------------------------
-- 10. Notifications & Push Subscriptions
-- ----------------------------------------------------------------------------
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users (id) on delete cascade,
  type       text not null,
  payload    jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

create index idx_notifications_unread on public.notifications (user_id, created_at desc) where read_at is null;

create table public.push_subscriptions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.users (id) on delete cascade,
  platform          public.push_platform not null,
  endpoint_or_token text not null unique,
  keys_encrypted    jsonb,
  last_seen_at      timestamptz not null default now(),
  created_at        timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 11. Security Helper Functions & Role Guard Trigger
-- ----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.users where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'admin', false);
$$;

create or replace function public.is_moderator_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('moderator', 'admin'), false);
$$;

create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.chat_room_members
    where room_id = p_room_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_user_sanctioned(p_user_id uuid, p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_sanctions
    where user_id = p_user_id
      and (room_id is null or room_id = p_room_id)
      and lifted_at is null
      and (expires_at is null or expires_at > now())
  );
$$;

create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and not public.is_admin() then
    raise exception 'Only administrators may change user roles';
  end if;
  return new;
end;
$$;

create trigger trg_users_role_guard
  before update on public.users
  for each row execute function public.prevent_role_escalation();

-- Safe public chat view (masks author identity on anonymous prayer posts)
create or replace view public.chat_messages_public
with (security_barrier = true) as
select
  cm.id,
  cm.room_id,
  case when cm.is_anonymous then null else cm.author_id end as author_id,
  case when cm.is_anonymous then 'Anonymous' else u.display_name end as author_display,
  case when cm.is_anonymous then null else u.avatar_url end as author_avatar,
  cm.is_anonymous,
  (cm.author_id = auth.uid()) as is_mine,
  cm.body,
  cm.card_type,
  cm.card_payload,
  cm.prayer_count,
  exists (
    select 1 from public.prayer_actions pa
    where pa.message_id = cm.id and pa.user_id = auth.uid()
  ) as has_prayed,
  cm.edited_at,
  cm.created_at
from public.chat_messages cm
join public.chat_rooms cr on cr.id = cm.room_id
join public.users u on u.id = cm.author_id
where cm.deleted_at is null
  and (
    cr.type = 'public'
    or public.is_room_member(cm.room_id)
    or public.is_admin()
  );

-- Block direct client reads of raw author_id in chat_messages
revoke all on table public.chat_messages from anon, authenticated;
grant select on public.chat_messages_public to authenticated;

-- ----------------------------------------------------------------------------
-- 12. Row-Level Security (Default Deny)
-- ----------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.user_preferences enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.bible_translations enable row level security;
alter table public.bible_verses enable row level security;
alter table public.bible_highlights enable row level security;
alter table public.bible_bookmarks enable row level security;
alter table public.bible_tags enable row level security;
alter table public.highlight_tags enable row level security;
alter table public.reading_plans enable row level security;
alter table public.reading_plan_days enable row level security;
alter table public.user_plan_progress enable row level security;
alter table public.audio_tracks enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;
alter table public.playback_progress enable row level security;
alter table public.youtube_channels enable row level security;
alter table public.youtube_videos enable row level security;
alter table public.books enable row level security;
alter table public.user_library enable row level security;
alter table public.reading_progress enable row level security;
alter table public.orders enable row level security;
alter table public.payments enable row level security;
alter table public.entitlements enable row level security;
alter table public.chat_rooms enable row level security;
alter table public.user_sanctions enable row level security;
alter table public.chat_room_members enable row level security;
alter table public.room_invites enable row level security;
alter table public.chat_messages enable row level security;
alter table public.prayer_actions enable row level security;
alter table public.message_reports enable row level security;
alter table public.notes enable row level security;
alter table public.note_references enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;

-- Users & preferences
create policy users_select_self_or_admin on public.users
  for select using (id = auth.uid() or public.is_admin());
create policy users_update_self_or_admin on public.users
  for update using (id = auth.uid() or public.is_admin());

create policy user_prefs_owner_all on public.user_preferences
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy audit_logs_admin_select on public.admin_audit_logs
  for select using (public.is_admin());

-- Public catalog tables (read published/active; admin write)
create policy bible_translations_read on public.bible_translations
  for select using (is_active or public.is_admin());
create policy bible_translations_admin on public.bible_translations
  for all using (public.is_admin()) with check (public.is_admin());

create policy bible_verses_read on public.bible_verses
  for select using (true);
create policy bible_verses_admin on public.bible_verses
  for all using (public.is_admin()) with check (public.is_admin());

create policy reading_plans_read on public.reading_plans
  for select using (is_published or public.is_admin());
create policy reading_plans_admin on public.reading_plans
  for all using (public.is_admin()) with check (public.is_admin());

create policy reading_plan_days_read on public.reading_plan_days
  for select using (
    exists (
      select 1 from public.reading_plans rp
      where rp.id = plan_id and (rp.is_published or public.is_admin())
    )
  );
create policy reading_plan_days_admin on public.reading_plan_days
  for all using (public.is_admin()) with check (public.is_admin());

create policy audio_tracks_read on public.audio_tracks
  for select using (is_published or public.is_admin());
create policy audio_tracks_admin on public.audio_tracks
  for all using (public.is_admin()) with check (public.is_admin());

create policy youtube_channels_read on public.youtube_channels
  for select using (is_active or public.is_admin());
create policy youtube_channels_admin on public.youtube_channels
  for all using (public.is_admin()) with check (public.is_admin());

create policy youtube_videos_read on public.youtube_videos
  for select using ((is_active and not hidden_by_admin) or public.is_admin());
create policy youtube_videos_admin on public.youtube_videos
  for all using (public.is_admin()) with check (public.is_admin());

create policy books_read on public.books
  for select using (is_published or public.is_admin());
create policy books_admin on public.books
  for all using (public.is_admin()) with check (public.is_admin());

-- Strict owner-only personal data
create policy highlights_owner_all on public.bible_highlights
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy bookmarks_owner_all on public.bible_bookmarks
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy tags_owner_all on public.bible_tags
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy highlight_tags_owner_all on public.highlight_tags
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy plan_progress_owner_all on public.user_plan_progress
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy playback_progress_owner_all on public.playback_progress
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reading_progress_owner_all on public.reading_progress
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notes_owner_all on public.notes
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy note_refs_owner_all on public.note_references
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy push_subs_owner_all on public.push_subscriptions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Playlists
create policy playlists_select on public.playlists
  for select using (is_curated or owner_id = auth.uid() or public.is_admin());
create policy playlists_write_own on public.playlists
  for insert with check ((not is_curated and owner_id = auth.uid()) or public.is_admin());
create policy playlists_update_own on public.playlists
  for update using ((not is_curated and owner_id = auth.uid()) or public.is_admin());
create policy playlists_delete_own on public.playlists
  for delete using ((not is_curated and owner_id = auth.uid()) or public.is_admin());

create policy playlist_tracks_select on public.playlist_tracks
  for select using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and (p.is_curated or p.owner_id = auth.uid() or public.is_admin())
    )
  );
create policy playlist_tracks_write on public.playlist_tracks
  for all using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and ((not p.is_curated and p.owner_id = auth.uid()) or public.is_admin())
    )
  );

-- Library & commerce (paid inserts/entitlements strictly server/service_role)
create policy user_library_select on public.user_library
  for select using (user_id = auth.uid() or public.is_admin());
create policy user_library_insert_free on public.user_library
  for insert with check (
    user_id = auth.uid()
    and source = 'free_add'
    and exists (select 1 from public.books b where b.id = book_id and b.is_free and b.is_published)
  );
create policy user_library_delete_own on public.user_library
  for delete using (user_id = auth.uid());

create policy orders_select on public.orders
  for select using (user_id = auth.uid() or public.is_admin());
create policy payments_select on public.payments
  for select using (
    public.is_admin() or exists (
      select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()
    )
  );
create policy entitlements_select on public.entitlements
  for select using (user_id = auth.uid() or public.is_admin());

-- Chat rooms, invites, prayers, reports & sanctions
create policy chat_rooms_select on public.chat_rooms
  for select using (type = 'public' or public.is_room_member(id) or public.is_admin());
create policy chat_rooms_insert on public.chat_rooms
  for insert with check (
    (type = 'private_group' and owner_id = auth.uid()) or public.is_admin()
  );
create policy chat_rooms_update on public.chat_rooms
  for update using (owner_id = auth.uid() or public.is_admin());

create policy room_members_select on public.chat_room_members
  for select using (public.is_room_member(room_id) or public.is_admin());
create policy room_members_delete on public.chat_room_members
  for delete using (user_id = auth.uid() or public.is_admin());

create policy room_invites_select on public.room_invites
  for select using (created_by = auth.uid() or public.is_admin());

create policy prayer_actions_self_all on public.prayer_actions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy message_reports_select on public.message_reports
  for select using (reporter_id = auth.uid() or public.is_moderator_or_admin());
create policy message_reports_insert on public.message_reports
  for insert with check (reporter_id = auth.uid());
create policy message_reports_update_mod on public.message_reports
  for update using (public.is_moderator_or_admin());

create policy sanctions_select on public.user_sanctions
  for select using (user_id = auth.uid() or public.is_moderator_or_admin());
create policy sanctions_mod_insert on public.user_sanctions
  for insert with check (public.is_moderator_or_admin());

-- Notifications
create policy notifications_select_own on public.notifications
  for select using (user_id = auth.uid());
create policy notifications_update_own on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete_own on public.notifications
  for delete using (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 14. OD-05 Moderation RPCs (Opaque Sanction & Audited Break-Glass Reveal)
-- ----------------------------------------------------------------------------
create or replace function public.sanction_message_author(
  p_message_id uuid,
  p_type       public.sanction_type,
  p_reason     text,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_author_id uuid;
  v_room_id   uuid;
  v_sanction  uuid;
begin
  if not public.is_moderator_or_admin() then
    raise exception 'Moderator or administrator role required';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A moderation reason is required';
  end if;

  select author_id, room_id into v_author_id, v_room_id
  from public.chat_messages
  where id = p_message_id;

  if v_author_id is null then
    raise exception 'Message not found';
  end if;

  insert into public.user_sanctions (user_id, room_id, type, reason, expires_at, issued_by)
  values (v_author_id, v_room_id, p_type, trim(p_reason), p_expires_at, auth.uid())
  returning id into v_sanction;

  -- Audit log records sanction ID and message ID without leaking author identity to caller
  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    auth.uid(),
    'sanction.issue_via_message',
    'user_sanction',
    v_sanction::text,
    jsonb_build_object('message_id', p_message_id, 'room_id', v_room_id, 'type', p_type, 'expires_at', p_expires_at)
  );

  return v_sanction;
end;
$$;

create or replace function public.reveal_anonymous_author(
  p_message_id uuid,
  p_reason     text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_author_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Administrator role required for break-glass identity reveal';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'A detailed written justification (at least 10 characters) is required';
  end if;

  select author_id into v_author_id
  from public.chat_messages
  where id = p_message_id;

  if v_author_id is null then
    raise exception 'Message not found';
  end if;

  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, metadata)
  values (
    auth.uid(),
    'anonymous_author.break_glass_reveal',
    'chat_message',
    p_message_id::text,
    jsonb_build_object('reason', trim(p_reason))
  );

  return v_author_id;
end;
$$;

revoke all on function public.sanction_message_author(uuid, public.sanction_type, text, timestamptz) from anon;
revoke all on function public.reveal_anonymous_author(uuid, text) from anon;
grant execute on function public.sanction_message_author(uuid, public.sanction_type, text, timestamptz) to authenticated;
grant execute on function public.reveal_anonymous_author(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 15. Seed Reference Data (Phase 1 Public Rooms & Translations)
-- ----------------------------------------------------------------------------
insert into public.bible_translations (code, name, language, license_type, bundle_version) values
  ('KJV', 'King James Version', 'en', 'public_domain', '1.0.0'),
  ('WEB', 'World English Bible', 'en', 'public_domain', '1.0.0')
on conflict (code) do nothing;

insert into public.chat_rooms (slug, name, description, type, is_prayer_room) values
  ('prayer-requests', 'Prayer Requests', 'Share prayer needs and stand with others in prayer.', 'public', true),
  ('bible-study', 'Bible Study', 'Discuss chapters, verses, and reading plans together.', 'public', false),
  ('testimonies', 'Testimonies', 'Celebrate answered prayers and God''s faithfulness.', 'public', false),
  ('worship-shares', 'Worship Shares', 'Share songs, sermons, and worship moments.', 'public', false)
on conflict (slug) do nothing;
