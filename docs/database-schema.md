# Database Schema & RLS Specification

**Related:** [SRS.md](../SRS.md) · [schema.sql](./schema.sql) · [architecture.md](./architecture.md) · [security-and-compliance.md](./security-and-compliance.md)

---

## 1. Design Principles

1. **PostgreSQL 15+ (Supabase)** is the single source of truth for relational data, RBAC, full-text search, audit logs, and authorization via **Row-Level Security (RLS)**.
2. **Default-Deny Security Posture:** Every table in `public` enables RLS. Base tables holding sensitive identity fields (`chat_messages.author_id`) revoke direct client `SELECT` and expose masked views/RPCs instead.
3. **Canonical Bible Identifiers (`OSIS/USFM`):** Highlights, bookmarks, reading plans, and `note_references` store translation-independent identifiers (e.g., `JHN.3.16`, `PSA.23.1-6`) so cross-module links survive translation switches.
4. **Normalized Cross-Module References:** `note_references` replaces flat nullable columns on `notes`, letting one note link to unlimited Bible verses, audio timestamps, YouTube timestamps, and PDF quotes.
5. **Client-Side UUIDs & Optimistic Locking:** Syncable offline entities accept client-generated UUIDs (`id`) for idempotent retries and track `version` / `updated_at` for conflict detection (`architecture.md §8`).
6. **Zero Hard-Delete on Audit & Financial Records:** `admin_audit_logs`, `orders`, `payments`, and `entitlements` are immutable/status-tracked.

---

## 2. Entity-Relationship Overview

```mermaid
erDiagram
    users ||--|| user_preferences : configures
    users ||--o{ user_sanctions : subject_of
    users ||--o{ notes : owns
    notes ||--o{ note_references : links
    users ||--o{ bible_highlights : creates
    bible_highlights ||--o{ highlight_tags : has
    bible_tags ||--o{ highlight_tags : labels
    bible_translations ||--o{ bible_verses : contains
    reading_plans ||--o{ reading_plan_days : defines
    reading_plans ||--o{ user_plan_progress : tracks
    users ||--o{ user_plan_progress : enrolls
    users ||--o{ playlists : owns
    playlists ||--o{ playlist_tracks : orders
    audio_tracks ||--o{ playlist_tracks : appears_in
    users ||--o{ playback_progress : tracks
    audio_tracks ||--o{ playback_progress : played_at
    youtube_channels ||--o{ youtube_videos : supplies
    users ||--o{ chat_room_members : joins
    chat_rooms ||--o{ chat_room_members : contains
    chat_rooms ||--o{ room_invites : issues
    chat_rooms ||--o{ chat_messages : stores
    chat_messages ||--o{ prayer_actions : counts
    chat_messages ||--o{ message_reports : flagged_by
    users ||--o{ user_library : owns
    books ||--o{ user_library : listed_in
    users ||--o{ reading_progress : tracks
    books ||--o{ reading_progress : read_at
    users ||--o{ orders : places
    orders ||--o{ payments : settled_by
    orders ||--o{ entitlements : grants
    books ||--o{ entitlements : unlocked_by
    users ||--o{ notifications : receives
    users ||--o{ push_subscriptions : registers
```

---

## 3. Custom Enums

| Enum Name | Values |
| :--- | :--- |
| `user_role` | `member`, `moderator`, `admin` |
| `sanction_type` | `mute`, `ban` |
| `license_type` | `public_domain`, `creative_commons`, `publisher_licensed` |
| `room_type` | `public`, `private_group` |
| `note_template` | `sermon`, `prayer`, `soap`, `free` |
| `prayer_status` | `active`, `answered` |
| `note_ref_type` | `bible_verse`, `audio_ts`, `youtube_ts`, `book_quote` |
| `chat_card_type` | `bible_verse`, `audio_ts`, `youtube_video`, `book_quote` |
| `library_source` | `free_add`, `purchase`, `admin_grant` |
| `order_status` | `pending`, `paid`, `failed`, `refunded`, `cancelled` |
| `entitlement_status` | `active`, `revoked`, `refunded` |
| `report_status` | `open`, `resolved`, `dismissed` |
| `push_platform` | `web`, `ios`, `android` |

---

## 4. Data Dictionary

### 4.1 Identity, Safety & Audit

- **`users`**: Public profile mirror of `auth.users` (`id` PK FK → `auth.users.id ON DELETE CASCADE`). Columns: `display_name`, `avatar_url`, `role` (`user_role`, default `'member'`), `terms_version`, `terms_accepted_at`, `created_at`, `deleted_at`. **Note:** Emails live solely in `auth.users` and are never exposed in `public.users`. Role escalation is blocked via a `BEFORE UPDATE` trigger for non-service/non-admin callers.
- **`user_preferences`**: `user_id` PK FK, `default_translation` (FK → `bible_translations.code`), `preferred_topics text[]`, `timezone text` (IANA, default `'UTC'`), `daily_reminder_time time`, `locale text` (default `'en'`), `notification_settings jsonb`, `updated_at`.
- **`user_sanctions`**: `id` PK, `user_id` FK, `room_id` nullable FK (`NULL` = global), `type` (`sanction_type`), `reason`, `expires_at` (nullable = permanent), `issued_by` FK, `lifted_at`, `created_at`.
- **`admin_audit_logs`**: Append-only table (`id` bigserial PK, `actor_id`, `action`, `target_type`, `target_id`, `metadata jsonb`, `created_at`). `UPDATE` and `DELETE` are revoked and blocked by trigger.

### 4.2 Bible & Reading Plans

- **`bible_translations`**: `code` text PK (`KJV`, `WEB`), `name`, `language`, `license_type`, `bundle_version`, `bundle_url`, `is_active`, `created_at`.
- **`bible_verses`**: `translation_code` FK, `osis_id` text (e.g., `JHN.3.16`), `book` text, `chapter` int, `verse` int, `text` text, `search_tsv` generated `tsvector` (GIN indexed). Composite PK `(translation_code, osis_id)`.
- **`bible_highlights`**: `id` UUID PK, `owner_id` FK, `osis_range` text, `translation_code` FK, `color` text (`CHECK` allowlist of colors), `created_at`, `updated_at`.
- **`bible_bookmarks`**: `id` UUID PK, `owner_id` FK, `osis_id` text, `translation_code` FK, `label` text, `created_at`.
- **`bible_tags`** & **`highlight_tags`**: User-scoped tag taxonomy (`UNIQUE (owner_id, lower(name))`) and many-to-many join.
- **`reading_plans`**, **`reading_plan_days`**, **`user_plan_progress`**: Curated multi-day plans with canonical `osis_ranges text[]` per day; user progress tracks `completed_days int[]`, `current_streak int`, `last_completed_date date` (computed in user's local timezone), `updated_at`.

### 4.3 Hosted Audio Media

- **`audio_tracks`**: `id` UUID PK, `title`, `speaker_or_artist`, `category`, `duration_sec int`, `r2_object_key`, `artwork_key`, `mime_type`, `bitrate_kbps`, `license_type`, `attribution`, `is_published`, `created_at`, `updated_at`.
- **`playlists`** & **`playlist_tracks`**: Curated (`is_curated = true`, `owner_id IS NULL`) or private user playlists (`is_curated = false`, `owner_id IS NOT NULL`), enforced via `CHECK` constraint.
- **`playback_progress`**: Composite PK `(user_id, track_id)`, `position_sec numeric(10,2)`, `playback_rate numeric(3,2)` (`0.75`–`2.00`), `completed boolean`, `updated_at`.

### 4.4 YouTube Preaching & Worship Layer

- **`youtube_channels`**: `id` UUID PK, `youtube_channel_id` UNIQUE, `name`, `uploads_playlist_id`, `default_category`, `is_active`, `last_synced_at`, `sync_error_count int`, `created_at`.
- **`youtube_videos`**: `id` UUID PK, `youtube_video_id` UNIQUE, `channel_id` FK, `title`, `description`, `thumbnail_url`, `duration_sec int`, `view_count bigint`, `category` (`daily_fresh`, `worship`, `preaching`, `short_clip`), `topics text[]`, `published_at`, `stats_refreshed_at`, `is_active boolean`, `is_embeddable boolean`, `embed_error_count int`, `hidden_by_admin boolean`.

### 4.5 Library & Paid Bookstore

- **`books`**: `id` UUID PK, `title`, `author`, `category`, `language`, `description`, `cover_key`, `r2_object_key`, `sample_object_key`, `page_count int`, `has_text_layer boolean`, `is_free boolean`, `price_cents int`, `currency char(3)`, `license_type`, `attribution`, `is_published boolean`, `created_at`, `updated_at`. `CHECK ((is_free AND price_cents = 0) OR (NOT is_free AND price_cents > 0))`.
- **`user_library`**: Composite PK `(user_id, book_id)`, `source` (`library_source`), `added_at`.
- **`reading_progress`**: Composite PK `(user_id, book_id)`, `last_read_page int`, `bookmarks jsonb` (array of `{ page, label, created_at }`), `updated_at`.
- **`orders`**, **`payments`**, **`entitlements`** (Phase 3):
  - `orders`: `idempotency_key` UNIQUE prevents double orders.
  - `payments`: `provider_tx_id` UNIQUE prevents duplicate webhook fulfillment.
  - `entitlements`: `UNIQUE (user_id, book_id)` tracks `active` / `revoked` / `refunded`.

### 4.6 Community Chat, Prayer & Moderation

- **`chat_rooms`**: `id` UUID PK, `slug` UNIQUE (for public rooms), `name`, `description`, `type` (`room_type`), `is_prayer_room boolean`, `owner_id` nullable FK, `max_members int`, `created_at`.
- **`chat_room_members`**: Composite PK `(room_id, user_id)`, `role` (`member`/`owner`/`mod`), `last_read_at`, `joined_at`.
- **`room_invites`**: Stores **SHA-256 hash** (`code_hash` UNIQUE) of invite tokens—raw tokens are returned only once at creation. Includes `max_uses`, `uses_count`, `expires_at`, `revoked_at`.
- **`chat_messages`** (Base table — **client SELECT revoked**): `id` UUID PK, `room_id` FK, `author_id` FK (internal only!), `is_anonymous boolean`, `body text` (`char_length <= 2000`), `card_type` nullable, `card_payload jsonb`, `prayer_count int` (maintained via trigger on `prayer_actions`), `edited_at`, `deleted_at`, `deleted_by`, `created_at`.
- **`chat_messages_public`** (`WITH (security_barrier = true)` view):
  - Enforces room access in its `WHERE` clause (public rooms or `chat_room_members` membership or `admin`).
  - Masks identity when `is_anonymous = true`:
    - `author_id` → `NULL`
    - `author_display` → `'Anonymous'`
    - `author_avatar` → `NULL`
  - Includes `is_mine` (`cm.author_id = auth.uid()`) so anonymous authors can still see edit/delete controls on their own prayers without exposing their ID to others.
  - Includes `has_prayed` (`EXISTS (...)` scoped strictly to `auth.uid()`).
- **`prayer_actions`**: Composite PK `(message_id, user_id)`. Insert/Delete trigger atomically increments/decrements `chat_messages.prayer_count`.
- **`message_reports`**: `id` UUID PK, `message_id` FK, `reporter_id` FK, `reason_code`, `notes`, `status` (`report_status`), `resolved_by`, `resolved_at`, `resolution_note`, `created_at`.

### 4.7 Spiritual Notebook & References

- **`notes`**: `id` UUID PK, `owner_id` FK, `template` (`note_template`), `title text`, `content jsonb` (structured rich-text AST or `{ ciphertext, iv, tag }` if E2EE), `content_text text` (plain-text projection for FTS; **`NULL` when `is_encrypted = true`**), `is_encrypted boolean`, `encryption_meta jsonb`, `prayer_status` (`prayer_status`, nullable), `answered_at`, `search_tsv` generated `tsvector` (GIN indexed), `version int` (default `1`, incremented on update for optimistic locking), `created_at`, `updated_at`, `deleted_at`.
- **`note_references`**: `id` UUID PK, `note_id` FK (`ON DELETE CASCADE`), `owner_id` FK, `ref_type` (`note_ref_type`), `target_id text`, `position_sec numeric(10,2)`, `page_number int`, `excerpt_text text` (`char_length <= 1000`), `created_at`.

### 4.8 Notifications

- **`notifications`**: `id` UUID PK, `user_id` FK, `type text`, `payload jsonb` (must never include anonymous author IDs), `read_at`, `created_at`.
- **`push_subscriptions`**: `id` UUID PK, `user_id` FK, `platform` (`push_platform`), `endpoint_or_token` UNIQUE, `keys_encrypted jsonb`, `last_seen_at`, `created_at`.

---

## 5. Key Indexes & Performance Tuning

| Table | Index | Purpose |
| :--- | :--- | :--- |
| `bible_verses` | `GIN (search_tsv)` | Sub-300ms keyword/phrase Bible search |
| `notes` | `GIN (search_tsv)` + `(owner_id, updated_at DESC) WHERE deleted_at IS NULL` | Fast owner-scoped notebook filtering & FTS |
| `note_references` | `(note_id)` + `(owner_id, ref_type, target_id)` | Reverse lookups ("notes citing John 3:16") |
| `chat_messages` | `(room_id, created_at DESC, id DESC) WHERE deleted_at IS NULL` | Cursor pagination for live rooms |
| `youtube_videos` | `(category, published_at DESC) WHERE is_active AND NOT hidden_by_admin` | Daily Fresh & category feeds |
| `youtube_videos` | `(view_count DESC) WHERE is_active AND NOT hidden_by_admin` | Most Watched feed |
| `books` | `(is_free, category, language) WHERE is_published` | Catalog filtering |
| `user_sanctions` | `(user_id, room_id, expires_at) WHERE lifted_at IS NULL` | Fast sanction checks on message POST |
| `notifications` | `(user_id, created_at DESC) WHERE read_at IS NULL` | Unread notification badge count |

---

## 6. RLS Security Highlights

1. **Helper Functions (`SECURITY DEFINER`, locked `search_path`):**
   - `public.current_user_role()` — reads `users.role` without recursive RLS evaluation.
   - `public.is_admin()` / `public.is_moderator_or_admin()` — clean policy checks.
   - `public.is_room_member(p_room_id uuid)` — verifies membership in `chat_room_members`.
   - `public.is_user_sanctioned(p_user_id uuid, p_room_id uuid)` — blocks muted/banned users.
2. **Anonymous Identity Guarantee:** Direct `SELECT` on `public.chat_messages` is revoked from `anon` and `authenticated`. Clients **only** query `chat_messages_public` (with `security_barrier = true`), guaranteeing neither direct REST queries nor filter-based inference attacks leak `author_id`.
3. **Self-Service Role Protection:** `prevent_role_escalation()` trigger blocks `UPDATE` changing `users.role` unless executed by an `admin` or `service_role`.
4. **Private Notes Isolation:** Even `admin` and `moderator` roles have **no** RLS policy granting `SELECT` on `notes` or `note_references`.
5. **Audit Log Immutability:** Trigger rejects all `UPDATE`/`DELETE` statements on `admin_audit_logs`.

*(For complete executable SQL DDL, triggers, view definitions, and RLS policies, see [schema.sql](./schema.sql), `supabase/migrations/0001_initial_schema.sql`, and `supabase/migrations/0002_auth_profile_and_deletion.sql` for the Auth signup trigger, `accept_terms`, `export_my_data`, and `request_account_deletion` RPCs.)*
