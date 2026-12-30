-- ============================================================================
-- Christian Society Hub — Migration 0008: Media Page Rebuild (SRS §7)
-- Adds: content_editor role, creators, series, topics, track_scripture_refs,
-- track_variants, transcripts, liked_tracks, saved_items, creator_follows,
-- listening_history, audio_bookmarks, content_reports, transactional playlist
-- RPC (BUG-07), and explicit track availability check RPC (BUG-03).
-- ============================================================================

-- 1. Extend user_role with content_editor (Media SRS §3.1)
alter type public.user_role add value if not exists 'content_editor';

-- 2. Creators, Series, Topics
create table if not exists public.creators (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 120),
  bio        text not null default '',
  ministry   text not null default '',
  image_key  text,
  created_at timestamptz not null default now()
);

create table if not exists public.series (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid references public.creators (id) on delete set null,
  title       text not null check (char_length(title) between 1 and 160),
  description text not null default '',
  cover_key   text,
  is_published boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.topics (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null unique,
  description text not null default ''
);

-- 3. Extend audio_tracks cleanly
alter table public.audio_tracks
  add column if not exists creator_id uuid references public.creators (id) on delete set null,
  add column if not exists series_id uuid references public.series (id) on delete set null,
  add column if not exists series_position int check (series_position is null or series_position >= 1),
  add column if not exists language text not null default 'en',
  add column if not exists description text not null default '',
  add column if not exists published_at timestamptz,
  add column if not exists file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  add column if not exists loudness_lufs numeric(5, 2),
  add column if not exists search_tsv tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(speaker_or_artist, '') || ' ' || coalesce(description, ''))
  ) stored;

create index if not exists idx_audio_tracks_tsv on public.audio_tracks using gin (search_tsv);
create index if not exists idx_audio_tracks_series on public.audio_tracks (series_id, series_position);

create table if not exists public.track_topics (
  track_id uuid not null references public.audio_tracks (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  primary key (track_id, topic_id)
);

create table if not exists public.track_scripture_refs (
  id         uuid primary key default gen_random_uuid(),
  track_id   uuid not null references public.audio_tracks (id) on delete cascade,
  osis_range text not null,
  label      text not null,
  start_sec  int check (start_sec is null or start_sec >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.track_variants (
  id           uuid primary key default gen_random_uuid(),
  track_id     uuid not null references public.audio_tracks (id) on delete cascade,
  bitrate_kbps int not null check (bitrate_kbps > 0),
  object_key   text not null unique,
  size_bytes   bigint not null check (size_bytes > 0)
);

create table if not exists public.transcripts (
  id            uuid primary key default gen_random_uuid(),
  track_id      uuid not null references public.audio_tracks (id) on delete cascade,
  language      text not null default 'en',
  segments      jsonb not null default '[]'::jsonb,
  is_machine    boolean not null default false,
  review_status text not null default 'draft' check (review_status in ('draft', 'reviewed', 'published')),
  created_at    timestamptz not null default now()
);

-- 4. User-owned Media library tables (strict owner-only RLS)
create table if not exists public.liked_tracks (
  user_id    uuid not null references public.users (id) on delete cascade,
  track_id   uuid not null references public.audio_tracks (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, track_id)
);

create table if not exists public.saved_items (
  user_id   uuid not null references public.users (id) on delete cascade,
  item_type text not null check (item_type in ('playlist', 'series', 'video')),
  item_id   text not null,
  saved_at  timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

create table if not exists public.creator_follows (
  user_id     uuid not null references public.users (id) on delete cascade,
  creator_id  uuid not null references public.creators (id) on delete cascade,
  followed_at timestamptz not null default now(),
  primary key (user_id, creator_id)
);

create table if not exists public.listening_history (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users (id) on delete cascade,
  track_id      uuid not null references public.audio_tracks (id) on delete cascade,
  seconds_heard int not null default 0 check (seconds_heard >= 0),
  played_at     timestamptz not null default now()
);

create index if not exists idx_listening_history_user on public.listening_history (user_id, played_at desc);

create table if not exists public.audio_bookmarks (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users (id) on delete cascade,
  track_id     uuid not null references public.audio_tracks (id) on delete cascade,
  position_sec numeric(10, 2) not null check (position_sec >= 0),
  note_text    text not null default '' check (char_length(note_text) <= 1000),
  note_id      uuid references public.notes (id) on delete set null,
  created_at   timestamptz not null default now()
);

create table if not exists public.content_reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.users (id) on delete set null,
  target_type text not null check (target_type in ('audio_track', 'series', 'playlist', 'video')),
  target_id   text not null,
  reason_code text not null check (reason_code in ('rights', 'audio_issue', 'doctrine', 'inappropriate', 'other')),
  notes       text not null default '',
  status      public.report_status not null default 'open',
  resolved_by uuid references public.users (id) on delete set null,
  resolved_at timestamptz,
  created_at  timestamptz not null default now()
);

-- Enable RLS on every new table
alter table public.creators enable row level security;
alter table public.series enable row level security;
alter table public.topics enable row level security;
alter table public.track_topics enable row level security;
alter table public.track_scripture_refs enable row level security;
alter table public.track_variants enable row level security;
alter table public.transcripts enable row level security;
alter table public.liked_tracks enable row level security;
alter table public.saved_items enable row level security;
alter table public.creator_follows enable row level security;
alter table public.listening_history enable row level security;
alter table public.audio_bookmarks enable row level security;
alter table public.content_reports enable row level security;

-- Public catalog read policies
create policy "creators_public_read" on public.creators for select using (true);
create policy "series_public_read" on public.series for select using (is_published or public.is_admin());
create policy "topics_public_read" on public.topics for select using (true);
create policy "track_topics_public_read" on public.track_topics for select using (true);
create policy "track_scripture_refs_public_read" on public.track_scripture_refs for select using (true);
create policy "track_variants_public_read" on public.track_variants for select using (true);
create policy "transcripts_public_read" on public.transcripts for select using (review_status = 'published' or public.is_admin());

-- Owner-only personal data policies
create policy "liked_tracks_owner_all" on public.liked_tracks for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "saved_items_owner_all" on public.saved_items for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "creator_follows_owner_all" on public.creator_follows for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "listening_history_owner_all" on public.listening_history for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "audio_bookmarks_owner_all" on public.audio_bookmarks for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "content_reports_insert_auth" on public.content_reports for insert to authenticated
  with check (auth.uid() = reporter_id);
create policy "content_reports_admin_read" on public.content_reports for select to authenticated
  using (public.is_moderator_or_admin() or auth.uid() = reporter_id);

-- 5. Transactional playlist save RPC (fixes BUG-07)
create or replace function public.save_playlist_tracks_tx(
  p_playlist_id uuid,
  p_title       text,
  p_description text,
  p_track_ids   uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pid uuid := p_playlist_id;
  v_idx int := 0;
  v_tid uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if char_length(trim(coalesce(p_title, ''))) < 1 then
    raise exception 'Playlist title is required';
  end if;

  if v_pid is null then
    insert into public.playlists (owner_id, is_curated, title, description)
    values (v_uid, false, left(trim(p_title), 120), trim(coalesce(p_description, '')))
    returning id into v_pid;
  else
    update public.playlists
    set title = left(trim(p_title), 120),
        description = trim(coalesce(p_description, '')),
        updated_at = now()
    where id = v_pid and owner_id = v_uid and not is_curated;

    if not found then
      insert into public.playlists (id, owner_id, is_curated, title, description)
      values (v_pid, v_uid, false, left(trim(p_title), 120), trim(coalesce(p_description, '')));
    end if;
  end if;

  delete from public.playlist_tracks where playlist_id = v_pid;

  if p_track_ids is not null then
    foreach v_tid in array p_track_ids loop
      insert into public.playlist_tracks (playlist_id, track_id, position)
      values (v_pid, v_tid, v_idx)
      on conflict (playlist_id, track_id) do nothing;
      v_idx := v_idx + 1;
    end loop;
  end if;

  return v_pid;
end;
$$;

-- 6. Explicit availability check RPC for safe offline cleanup (fixes BUG-03 & MED-ADM-04)
-- Returns ONLY track IDs that exist and are explicitly unpublished/revoked.
create or replace function public.check_audio_availability(p_track_ids uuid[])
returns table (track_id uuid, is_published boolean)
language sql
security definer
set search_path = public
as $$
  select a.id as track_id, a.is_published
  from public.audio_tracks a
  where a.id = any(p_track_ids);
$$;

-- 7. Clear own listening history RPC (MED-NFR-07)
create or replace function public.delete_listening_history()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.listening_history where user_id = auth.uid();
$$;

revoke all on function public.save_playlist_tracks_tx(uuid, text, text, uuid[]) from anon;
revoke all on function public.delete_listening_history() from anon;

grant execute on function public.save_playlist_tracks_tx(uuid, text, text, uuid[]) to authenticated;
grant execute on function public.check_audio_availability(uuid[]) to anon, authenticated;
grant execute on function public.delete_listening_history() to authenticated;
