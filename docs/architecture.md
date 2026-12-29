# System Architecture

**Related:** [SRS.md](../SRS.md) · [database-schema.md](./database-schema.md) · [api-spec.md](./api-spec.md) · [security-and-compliance.md](./security-and-compliance.md) · [ADRs](./adr/README.md)

---

## 1. Architectural Style

Christian Society Hub uses a **modular monolith** architecture: one cohesive backend codebase organized into strictly bounded domain modules, deployed alongside a scheduled background worker, backed by a single PostgreSQL 15+ database (Supabase) and Cloudflare R2 object storage.

This avoids premature microservice overhead while preserving clear module seams so high-load subsystems (such as real-time chat or media ingestion) can be extracted later if metrics warrant it (see [ADR-0001](./adr/0001-modular-monolith-supabase-r2.md)).

```mermaid
flowchart TB
    subgraph Clients["Client Layer"]
        PWA["Web PWA (Shell + Service Worker)"]
        IDB["IndexedDB (Bible Bundles, Notes Cache, Outbox, Offline Audio)"]
        YT["YouTube IFrame Player SDK"]
        PWA <--> IDB
        PWA <-->|"State & getCurrentTime()"| YT
    end

    subgraph Edge["Edge & Media Layer"]
        CDN["Edge CDN (TLS 1.3, Range Requests)"]
        R2["Cloudflare R2 (Audio, PDFs, Artwork, Quarantine)"]
        CDN --> R2
    end

    subgraph Core["Backend Modular Monolith"]
        API["REST / Edge API (/api/v1)"]
        RT["Supabase Realtime (Broadcast Channels)"]
        subgraph Modules["Domain Modules"]
            MAuth["auth & account"]
            MBible["bible & plans"]
            MAudio["audio & playlists"]
            MYT["youtube catalog"]
            MChat["chat & prayer"]
            MLib["library & bookstore"]
            MNote["notebook & refs"]
            MNtf["notifications"]
            MAdm["admin & moderation"]
        end
        API --> Modules
    end

    subgraph Async["Scheduled Worker (Node.js LTS)"]
        WYTSync["YouTube Sync & Pruner (6-12h)"]
        WNotif["Reminder & Notification Dispatcher"]
        WMedia["Media Validation / Malware Scan"]
        WClean["Session, Deletion & Expiry Sweep"]
    end

    DB[("PostgreSQL 15+ (RLS, FTS, Audit)")]
    YTAPI["YouTube Data API v3"]
    Push["Web Push / FCM / APNs"]
    Pay["Stripe / Chapa (Phase 3)"]

    PWA -->|"HTTPS"| API
    PWA -->|"WSS Broadcast"| RT
    PWA -->|"Public / Signed URL"| CDN
    Modules --> DB
    Modules --> R2
    RT -.->|"Persist via API first"| MChat
    WYTSync --> YTAPI
    WYTSync --> DB
    WNotif --> Push
    WNotif --> DB
    WMedia --> R2
    WMedia --> DB
    WClean --> DB
    MLib --> Pay
    Pay -->|"Signed Webhook"| API
```

---

## 2. Domain Module Boundaries

Each module owns its service layer, validation schemas, API routes, and DB write paths. Cross-module calls occur through explicit module interfaces (never by mutating another module's internal tables directly).

| Module | Owned Tables | Public Interfaces / Exports |
| :--- | :--- | :--- |
| `auth` | `users`, `user_preferences`, `user_sanctions` | `getSession()`, `requireRole()`, `isSanctioned(userId, roomId)`, `exportUserData()`, `scheduleDeletion()` |
| `bible` | `bible_translations`, `bible_verses`, `bible_highlights`, `bible_bookmarks`, `bible_tags`, `highlight_tags`, `reading_plans`, `reading_plan_days`, `user_plan_progress` | `validateOsisRange()`, `searchVerses()`, `getDailyVerse()`, `recordPlanDay()` |
| `audio` | `audio_tracks`, `playlists`, `playlist_tracks`, `playback_progress` | `getTrackSummary()`, `listCuratedPlaylists()`, `saveProgress()`, `resolveStreamUrl()` |
| `youtube` | `youtube_channels`, `youtube_videos` | `getFeed()`, `getVideoDetail()`, `runChannelSync()`, `pruneUnavailableVideos()` |
| `chat` | `chat_rooms`, `chat_room_members`, `room_invites`, `chat_messages`, `prayer_actions`, `message_reports` | `postMessage()`, `togglePrayer()`, `broadcastEvent()`, `resolveReport()` |
| `library` | `books`, `user_library`, `reading_progress`, `orders`, `payments`, `entitlements` | `getCatalog()`, `hasEntitlement()`, `issueSignedPdfUrl()`, `processPaymentWebhook()` |
| `notebook` | `notes`, `note_references` | `upsertNote()`, `attachReference()`, `searchNotes()` |
| `notifications` | `notifications`, `push_subscriptions` | `enqueue()`, `dispatchReminders()`, `sendMentionAlert()` |
| `admin` | `admin_audit_logs` | `logAction()`, `promoteMediaObject()`, `getQuotaSnapshot()` |

**Cross-Module Deep Links (`FR-INT-04`):** Shared canonical reference helper resolves `bible_verse`, `audio_ts`, `youtube_ts`, and `book_quote` pointers into validated internal routes (`/bible/{translation}/{osis}`, `/audio/{id}?t={sec}`, `/video/{id}?t={sec}`, `/library/{bookId}?page={page}`).

---

## 3. Client PWA Architecture

### 3.1 Shell & Routing
- Single-page responsive app with route-level code splitting per top-level tab (`Home`, `Bible`, `Media`, `Library`, `Community`, `Notebook`, `Settings`, `Admin`).
- Global layout mounts the **Hosted Audio Mini-Player** outside the route outlet so navigation never unmounts the `<audio>` element or drops playback.
- Service Worker (`Workbox`-style strategy):
  - **App Shell (JS/CSS/Icons):** `StaleWhileRevalidate` / precached per build hash.
  - **Bundled Bible JSON (`KJV`, `WEB`):** Versioned precache / IndexedDB import on first visit (`bible_translations.bundle_version`).
  - **API Reads (feeds, catalog, dashboard):** `NetworkFirst` with short timeout fallback to IndexedDB cache.
  - **Signed Paid PDF URLs & Auth Tokens:** `NetworkOnly` in Service Worker (never placed in shared HTTP cache).

### 3.2 IndexedDB Local Store Schema
| Object Store | Key | Contents | Eviction Policy |
| :--- | :--- | :--- | :--- |
| `bible_verses` | `[translation, osis_id]` | Offline public-domain verses + lightweight inverted search index | Pinned (update on version bump) |
| `notes_cache` | `id` | Mirror of user's notes (plaintext for standard; ciphertext for E2EE) + `note_references` | Cleared on sign-out |
| `reading_cache` | `book_id` | Cached free PDFs (Blob); paid PDFs stored encrypted in P3 | LRU with user-visible storage meter |
| `audio_offline` | `track_id` | Downloaded hosted audio Blobs (P2) | Explicit user management; wiped on license revocation |
| `outbox` | `client_mutation_id` | Queued offline writes (`upsert_note`, `toggle_highlight`, `save_progress`, `complete_plan_day`) | Drained FIFO with exponential backoff |
| `meta` | `key` | Sync cursors, last successful timestamps, local lock salt/flag | Cleared on sign-out |

---

## 4. Audio Focus & Media State Machine (`FR-AUD-03`)

To prevent overlapping audio and keep YouTube ToS behavior crystal clear, a single client-side **MediaFocusCoordinator** governs playback between the hosted `<audio>` element and any active YouTube IFrame player instance.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> HostedPlaying: User plays hosted audio
    Idle --> YouTubePlaying: User plays YouTube video
    HostedPlaying --> HostedPaused: User pause / sleep timer / end
    HostedPlaying --> YouTubePlaying: User plays YouTube (auto-pause hosted audio)
    YouTubePlaying --> YouTubePaused: User pause / end / navigate away
    YouTubePlaying --> HostedPlaying: User resumes mini-player (auto-pause YT)
    HostedPaused --> HostedPlaying: User resumes
    YouTubePaused --> YouTubePlaying: User resumes
```

**UX Invariants:**
- Switching from `HostedPlaying` to `YouTubePlaying` pauses the `<audio>` element, flushes `playback_progress`, and keeps the mini-player visible in a paused state so users can resume in one tap.
- Switching from `YouTubePlaying` to `HostedPlaying` invokes `player.pauseVideo()` on the active IFrame instance.
- Screen-off behavior: Hosted audio continues via browser/OS Media Session controls; YouTube playback naturally pauses when backgrounded (per YouTube policy), accompanied by a non-intrusive caption on video detail screens.

---

## 5. YouTube Sync & Quota Pipeline (`FR-YT-01`)

All YouTube Data API v3 calls execute exclusively inside the scheduled background worker (`workers/youtube-sync`). Clients never receive or send YouTube Data API keys.

```mermaid
sequenceDiagram
    participant Cron as Scheduler (Every 6-12h)
    participant Worker as YouTube Sync Worker
    participant DB as PostgreSQL
    participant YT as YouTube Data API v3

    Cron->>Worker: Trigger sync run
    Worker->>DB: Load active youtube_channels (uploads_playlist_id)
    loop Per active channel
        opt uploads_playlist_id missing
            Worker->>YT: channels.list(part=contentDetails) [1 unit]
            Worker->>DB: Cache uploads_playlist_id
        end
        Worker->>YT: playlistItems.list(maxResults=50) [1 unit]
        Note over Worker: Stop paginating at last seen video ID
        Worker->>Worker: Collect new + refresh-due video IDs
    end
    loop Batches of 50 video IDs
        Worker->>YT: videos.list(part=snippet,contentDetails,statistics,status) [1 unit]
        Worker->>DB: Upsert youtube_videos + stats_refreshed_at
        Worker->>DB: Mark missing/private/non-embeddable videos is_active=false
    end
    Worker->>DB: Update channel last_synced_at & daily quota telemetry
```

**Quota Math (50 active channels, 4 runs/day):**
- Steady-state `playlistItems.list` (1 page × 50 channels × 4 runs) = **200 units/day**
- Batched `videos.list` for new uploads + rolling 30-day active catalog stats refresh (assume ~2,000 videos refreshed once/day = 40 batches) = **40 units/day**
- Worst-case spikes/manual backfills buffer = **~360 units/day**
- **Total estimate:** **~240–600 units/day** vs. **10,000 units/day** limit (< 6%).
- **Strict guard:** Code review and static checks reject any import/call to `search.list` (100 units/call).

---

## 6. Cloudflare R2 Storage Layout & Signed Delivery

Single private R2 bucket (or public + private bucket pair) with clear prefix isolation:

```text
christian-hub-media/
├── quarantine/                     # Fresh admin uploads awaiting validation & scan
│   ├── audio/{upload_uuid}
│   └── pdf/{upload_uuid}
├── public/                         # Served directly via Edge CDN (immutable cache headers)
│   ├── artwork/{asset_id}.webp
│   ├── bible/{code}-v{n}.json.br
│   ├── audio/{track_id}.m4a        # Or .mp3 (progressive, byte-range enabled)
│   ├── books-free/{book_id}.pdf    # Linearized PDFs
│   └── books-sample/{book_id}.pdf  # Paid book preview excerpts
└── private/                        # Zero public access; signed URLs only (<= 15m TTL)
    └── books-paid/{book_id}.pdf
```

**Paid PDF Delivery Sequence (`FR-LIB-03`):**
1. Client opens paid book → calls `POST /api/v1/library/{bookId}/read-session`.
2. Backend checks active `entitlements` row (`status = 'active'`).
3. Backend generates an S3-compatible R2 presigned `GET` URL for `private/books-paid/{bookId}.pdf` with `expiresIn = 900` seconds (15 min).
4. PDF viewer streams pages using `Range: bytes=start-end` requests against the signed URL.
5. On HTTP `403` (expiry during a long reading session), the client transparently calls `read-session` again, swaps the URL, and resumes from the current page without losing scroll state.

---

## 7. Real-Time Chat Architecture (`FR-CHT-01`–`05`)

Rather than subscribing thousands of clients to `postgres_changes` (which evaluates RLS per row per subscriber on a single thread), Christian Society Hub uses a **Write-to-API → Persist → Broadcast** flow (see [ADR-0004](./adr/0004-broadcast-over-postgres-changes.md)):

```mermaid
sequenceDiagram
    participant A as Sender Client
    participant API as Backend API (/api/v1)
    participant DB as PostgreSQL
    participant RT as Realtime Broadcast Channel
    participant B as Room Subscribers

    A->>API: POST /chat/rooms/{id}/messages (body, is_anonymous, card?)
    API->>DB: Verify membership, not sanctioned, rate limit
    API->>API: Sanitize XSS, cap paid quote <= 500 chars, spam/profanity check
    API->>DB: INSERT into chat_messages (stores internal author_id)
    API->>DB: SELECT safe payload from chat_messages_public
    Note over API: If is_anonymous=true, author_id=null & author_display="Anonymous"
    API->>RT: Broadcast "message.created" to room:{id}
    RT-->>B: Deliver sanitized payload (< 500ms p95)
    API-->>A: 201 Created (echo safe payload + client_temp_id)
```

- **Reconnect & Catch-up:** When WebSocket disconnects and reconnects, clients call `GET /api/v1/chat/rooms/{id}/messages?after={last_cursor}` to fill missed messages cleanly.
- **Prayer Counter:** `POST /api/v1/chat/messages/{id}/pray` toggles `prayer_actions (message_id, user_id)` atomically and broadcasts `prayer.updated` with `{ message_id, prayer_count }` (no user IDs broadcast).

---

## 8. Offline Sync & Conflict Resolution

Every client write to syncable personal entities (`notes`, `bible_highlights`, `reading_progress`, `playback_progress`, `user_plan_progress`) writes to IndexedDB **first**, updates the UI optimistically, and enqueues an idempotent mutation in `outbox`.

```mermaid
sequenceDiagram
    participant UI as Client UI
    participant IDB as IndexedDB + Outbox
    participant API as Backend API
    participant DB as PostgreSQL

    UI->>IDB: Save note edit (base_version=3, uuid)
    IDB-->>UI: Immediate optimistic save ("Pending sync")
    Note over IDB,API: When navigator.onLine / reconnect event fires
    IDB->>API: PUT /notes/{id} (If-Match: version=3, client_mutation_id)
    alt No conflict (server version == 3)
        API->>DB: Update note, bump version=4
        API-->>IDB: 200 OK (version=4)
        IDB->>IDB: Mark synced, dequeue mutation
    else Conflict (server version == 4)
        API-->>IDB: 409 Conflict (returns latest server version=4)
        IDB->>API: POST /notes (save local draft as "Title (Offline Copy)")
        IDB->>IDB: Replace primary note with server version=4 + notify user
    end
```

**Strategy Summary by Entity Type:**
- **New records (`POST`):** Client-generated UUID guarantees idempotency on retries.
- **Editable notes (`PUT`):** Optimistic locking (`version` integer). Conflicts **never** silently discard user reflections; the losing edit becomes a recoverable copy.
- **Reading / playback progress:** Last-write-wins by `updated_at` (or furthest page/timestamp when timestamps are within 60s).
- **Retried failures:** Exponential backoff (`2s, 4s, 8s, ... 5m cap`) plus manual "Retry Sync" button in Settings.

---

## 9. Deployment Topology & Environments

| Environment | Purpose | Data | External APIs |
| :--- | :--- | :--- | :--- |
| **Local** | Developer machines | Local Supabase CLI + MinIO/R2 dev bucket | Mocked YouTube/Payments |
| **Staging** | PR integration, QA, RLS & load tests | Dedicated Supabase project + staging R2 | Dedicated test YouTube key, Stripe/Chapa test mode |
| **Production** | Live user traffic | HA PostgreSQL w/ daily snapshots + PITR, prod R2 + CDN | Production keys in secret vault |

*(See [operations-runbook.md](./operations-runbook.md) for deployment pipelines, env vars, alerts, and recovery procedures.)*
