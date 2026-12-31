-- ============================================================================
-- Christian Society Hub — Migration 0009: Library Page Rebuild (SRS Draft 1.0)
-- Extends books & user_library, adds collections, collection_books,
-- book_highlights, book_reviews, group_reading, publish license guard trigger,
-- audit helper RPC, and privacy-safe aggregate stats RPC.
-- ============================================================================

-- 1. Extend public.books (SRS §7 & LIB-DIS-04/09, LIB-DET-01/04, LIB-ADM-02)
alter table public.books
  add column if not exists file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  add column if not exists publish_year text,
  add column if not exists toc_json jsonb not null default '[]'::jsonb,
  add column if not exists topics text[] not null default '{}',
  add column if not exists related_bible_books text[] not null default '{}',
  add column if not exists search_tsv tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(title, '') || ' ' || coalesce(author, '') || ' ' || coalesce(category, '') || ' ' || coalesce(description, '')
    )
  ) stored;

create index if not exists idx_books_tsv on public.books using gin (search_tsv);
create index if not exists idx_books_bible_books on public.books using gin (related_bible_books);

-- DB-level enforcement: no book can be published without license attribution (LIB-ADM-02)
create or replace function public.enforce_book_publish_license()
returns trigger
language plpgsql
as $$
begin
  if new.is_published then
    if new.license_type is null or char_length(btrim(coalesce(new.attribution, ''))) < 3 then
      raise exception 'Books cannot be published without a valid license_type and attribution.';
    end if;
    if not new.is_free and new.price_cents <= 0 then
      raise exception 'Paid books must have price_cents greater than zero.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_books_publish_license on public.books;
create trigger trg_books_publish_license
  before insert or update on public.books
  for each row execute function public.enforce_book_publish_license();

-- 2. Extend user_library with shelf status (LIB-PER-01)
alter table public.user_library
  add column if not exists shelf_status text not null default 'want_to_read'
    check (shelf_status in ('want_to_read', 'reading', 'finished', 'purchased'));

-- 3. Admin-curated collections / shelves (LIB-DIS-02, LIB-ADM-04)
create table if not exists public.collections (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,
  title         text not null check (char_length(title) between 1 and 120),
  description   text not null default '',
  display_order int not null default 0,
  is_published  boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger trg_collections_updated_at
  before update on public.collections
  for each row execute function public.set_updated_at();

create table if not exists public.collection_books (
  collection_id uuid not null references public.collections (id) on delete cascade,
  book_id       uuid not null references public.books (id) on delete cascade,
  position      int not null default 0,
  primary key (collection_id, book_id)
);

-- 4. Personal book highlights & private notes (LIB-PER-05, owner-only RLS)
create table if not exists public.book_highlights (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users (id) on delete cascade,
  book_id     uuid not null references public.books (id) on delete cascade,
  page_number int not null check (page_number >= 1),
  quote_text  text not null check (char_length(quote_text) between 1 and 2000),
  color       text not null default 'yellow' check (color in ('yellow', 'sky', 'green', 'rose')),
  note_text   text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_book_highlights_owner on public.book_highlights (user_id, book_id, page_number);

create trigger trg_book_highlights_updated_at
  before update on public.book_highlights
  for each row execute function public.set_updated_at();

-- 5. Book ratings & reviews — one per user per book (LIB-COM-01, LIB-COM-02)
create table if not exists public.book_reviews (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users (id) on delete cascade,
  book_id    uuid not null references public.books (id) on delete cascade,
  rating     int not null check (rating between 1 and 5),
  body       text not null default '' check (char_length(body) <= 2000),
  is_hidden  boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, book_id)
);

create index if not exists idx_book_reviews_book on public.book_reviews (book_id) where not is_hidden;

create trigger trg_book_reviews_updated_at
  before update on public.book_reviews
  for each row execute function public.set_updated_at();

-- 6. Group reading schedules (LIB-COM-03)
create table if not exists public.group_reading (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.chat_rooms (id) on delete cascade,
  book_id       uuid not null references public.books (id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 160),
  start_date    date not null default current_date,
  target_date   date not null,
  schedule_json jsonb not null default '[]'::jsonb,
  created_by    uuid references public.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (target_date >= start_date)
);

-- 7. Row-Level Security on every new table (SRS §2.3 & §7)
alter table public.collections enable row level security;
alter table public.collection_books enable row level security;
alter table public.book_highlights enable row level security;
alter table public.book_reviews enable row level security;
alter table public.group_reading enable row level security;

create policy collections_public_read on public.collections
  for select using (is_published or public.is_admin());

create policy collections_admin_write on public.collections
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy collection_books_public_read on public.collection_books
  for select using (
    exists (
      select 1 from public.collections c
      where c.id = collection_id and (c.is_published or public.is_admin())
    )
  );

create policy collection_books_admin_write on public.collection_books
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Highlights are strictly private to their owner (LIB-COM-04)
create policy book_highlights_owner_all on public.book_highlights
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Reviews: public read of visible reviews; owner write/delete; moderators/admins may hide
create policy book_reviews_read on public.book_reviews
  for select using (not is_hidden or user_id = auth.uid() or public.is_moderator_or_admin());

create policy book_reviews_owner_write on public.book_reviews
  for insert to authenticated with check (user_id = auth.uid());

create policy book_reviews_owner_update on public.book_reviews
  for update to authenticated
  using (user_id = auth.uid() or public.is_moderator_or_admin())
  with check (user_id = auth.uid() or public.is_moderator_or_admin());

create policy book_reviews_owner_delete on public.book_reviews
  for delete to authenticated using (user_id = auth.uid() or public.is_admin());

-- Group reading visible to group members or admins
create policy group_reading_member_read on public.group_reading
  for select to authenticated using (
    public.is_admin()
    or exists (
      select 1 from public.room_members rm
      where rm.room_id = group_id and rm.user_id = auth.uid()
    )
  );

create policy group_reading_leader_write on public.group_reading
  for all to authenticated using (
    public.is_admin()
    or created_by = auth.uid()
    or exists (
      select 1 from public.chat_rooms cr
      where cr.id = group_id and cr.owner_id = auth.uid()
    )
  ) with check (
    public.is_admin()
    or created_by = auth.uid()
    or exists (
      select 1 from public.chat_rooms cr
      where cr.id = group_id and cr.owner_id = auth.uid()
    )
  );

-- 8. Admin RPC: aggregate library stats WITHOUT exposing private reading history (LIB-ADM-06)
create or replace function public.get_library_aggregate_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total_books', (select count(*) from public.books),
    'published_books', (select count(*) from public.books where is_published),
    'free_books', (select count(*) from public.books where is_free and is_published),
    'paid_books', (select count(*) from public.books where not is_free and is_published),
    'total_reviews', (select count(*) from public.book_reviews where not is_hidden),
    'total_collections', (select count(*) from public.collections)
  );
end;
$$;

revoke all on function public.get_library_aggregate_stats() from public, anon;
grant execute on function public.get_library_aggregate_stats() to authenticated;

-- 9. Admin audit helper for book mutations (LIB-ADM-05)
create or replace function public.log_book_admin_change(
  p_book_id uuid,
  p_action text,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.admin_audit_logs (actor_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, 'book', p_book_id::text, coalesce(p_details, '{}'::jsonb));
end;
$$;

revoke all on function public.log_book_admin_change(uuid, text, jsonb) from public, anon;
grant execute on function public.log_book_admin_change(uuid, text, jsonb) to authenticated;
