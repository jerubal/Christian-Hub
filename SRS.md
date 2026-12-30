# Software Requirements Specification (SRS)

| Field | Value |
| :--- | :--- |
| **Project Title** | Christian Society Hub |
| **Version** | 1.1 |
| **Date** | December 29, 2026 |
| **Status** | Approved Baseline (`OD-01`–`OD-05` Ratified) |
| **Standard Reference** | ISO/IEC/IEEE 29148:2018 (supersedes IEEE Std 830-1998) |
| **Primary Platform** | Web PWA-first (Phase 1); Capacitor native wrapper evaluated for Phase 2–3 (`OD-01`) |

---

## Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| 1.0 | December 29, 2026 | Initial Draft | Baseline SRS covering Bible, Audio, YouTube, Chat, Library, Notebook, and Cross-Module integration. |
| 1.1 | December 29, 2026 | Review Revision | Aligned to ISO/IEC/IEEE 29148:2018. Added Out-of-Scope, Release Phasing (Phase 1–3), Admin/Moderation/Notifications/Account Lifecycle requirements, YouTube quota math and ToS-accurate embed rules, E2EE vs. local PIN lock separation, anonymous prayer identity-masking design, audio-focus mutual exclusion, App Store/Play Store IAP notes, offline conflict resolution, WCAG 2.1 AA target, observability/RPO/RTO targets, complete entity catalog, RLS policy matrix, ER/architecture diagrams, and verification gates. |

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the functional, non-functional, security, compliance, data, and interface requirements for the **Christian Society Hub**—an integrated digital platform combining a Bible reader, a hosted sermon/worship audio player, a curated YouTube preaching and worship video feed, real-time community fellowship chat, a PDF bookstore/library, and a private spiritual notebook/diary.

This document serves as the technical blueprint and acceptance baseline for product stakeholders, designers, developers, and QA engineers throughout design, implementation, and verification.

### 1.2 Scope
The Christian Society Hub centralizes daily Christian devotion, curated media consumption, reading, note-taking, and community fellowship inside a single cross-linked application.

Unlike standalone single-purpose apps, the platform prioritizes **cross-module integration**: users can link canonical Bible verses, audio/video sermon timestamps, and book quotes directly into private notes or structured chat cards while maintaining persistent background playback for hosted audio.

**Delivery Strategy (v1.1 Default):** Phase 1 targets a **responsive Web Progressive Web Application (PWA)** for rapid cross-device reach and direct payment flexibility. Native iOS/Android apps (or wrapper builds) remain an explicit decision gate prior to Phase 2/3 ([Section 2.5](#25-assumptions-dependencies-and-open-decisions)).

### 1.3 Out of Scope (v1.x)
The following capabilities are explicitly **excluded** from v1.x:
- Live video/audio streaming infrastructure (broadcasting sermons live from the platform).
- Direct one-to-one private messaging (DMs) between arbitrary users.
- Downloading, caching, or extracting audio from YouTube streams for offline or screen-off playback.
- User-generated public sermon, audio, video, or book uploads (all catalog media is admin-curated).
- Public social follower graphs, algorithmic feeds, or reaction/like counts outside `#prayer-requests`.
- AI-generated theological commentary or automated pastoral counseling.

### 1.4 Definitions, Acronyms, and Abbreviations

| Term / Acronym | Definition |
| :--- | :--- |
| **API** | Application Programming Interface |
| **CDN** | Content Delivery Network |
| **E2EE** | End-to-End (Client-Side) Encryption, where plaintext is never accessible to backend servers |
| **FTS** | Full-Text Search |
| **HLS** | HTTP Live Streaming (adaptive bitrate audio/video streaming protocol) |
| **IAP** | In-App Purchase (Apple App Store / Google Play billing system) |
| **i18n** | Internationalization (multi-language and locale adaptation readiness) |
| **MVP** | Minimum Viable Product (Phase 1 release) |
| **OAuth** | Open Authorization (delegated login protocol, e.g., Google OAuth 2.0) |
| **OSIS / USFM** | Standardized Bible verse identifier schemes (e.g., `JHN.3.16`), independent of translation |
| **PII** | Personally Identifiable Information (e.g., email address, full name, IP metadata) |
| **PWA** | Progressive Web Application |
| **R2** | Cloudflare R2 (S3-compatible object storage with zero egress fees) |
| **RBAC** | Role-Based Access Control |
| **RLS** | Row-Level Security (PostgreSQL database-level per-row access control) |
| **RPO / RTO** | Recovery Point Objective (max data loss window) / Recovery Time Objective (max outage recovery time) |
| **SOAP** | Scripture, Observation, Application, Prayer (a structured devotional study method) |
| **TLS** | Transport Layer Security (TLS 1.3 required in transit) |
| **ToS** | Terms of Service |
| **WCAG** | Web Content Accessibility Guidelines (target: WCAG 2.1 Level AA) |
| **XSS** | Cross-Site Scripting |

### 1.5 References
- ISO/IEC/IEEE 29148:2018 — *Systems and Software Engineering — Life Cycle Processes — Requirements Engineering*
- YouTube Data API v3 Documentation & YouTube API Services Developer Policies (Section III.E.4 data storage/refresh rules)
- YouTube IFrame Player API Reference
- W3C Web Content Accessibility Guidelines (WCAG) 2.1 Level AA
- OWASP Application Security Verification Standard (ASVS) v4.0 (baseline Level 1–2)
- Apple App Store Review Guidelines (§3.1.1 IAP, §5.1.1 Account Deletion) & Google Play Developer Policies

---

## 2. Overall Description

### 2.1 Product Perspective
The system follows a **modular monolith** architecture backed by **Supabase (PostgreSQL 15+)** for authentication, relational data, RLS enforcement, and real-time WebSocket Broadcast messaging; **Cloudflare R2 + CDN** for audio/PDF/artwork storage and range-request streaming; and a **scheduled background worker** for YouTube synchronization, notification dispatch, and housekeeping jobs.

```mermaid
flowchart LR
    Client["Client App (Web PWA / Future Mobile)"]
    CDN["Edge CDN"]
    R2["Cloudflare R2 (Audio, PDF, Artwork)"]
    API["Backend API / Edge Functions"]
    DB["PostgreSQL 15+ (Auth, RLS, FTS)"]
    WS["Realtime WebSocket (Broadcast Channels)"]
    Worker["Scheduled Background Worker"]
    YTAPI["YouTube Data API v3"]
    YTSDK["YouTube IFrame Player SDK"]
    Push["Push Service (Web Push / FCM / APNs)"]
    Pay["Payment Gateway (Phase 3)"]

    Client -->|"HTTPS (TLS 1.3)"| API
    Client -->|"WSS"| WS
    Client -->|"Signed URL / Byte-Range"| CDN
    CDN --> R2
    Client -->|"Official Embed Stream"| YTSDK
    API --> DB
    API --> R2
    API --> Pay
    Worker --> DB
    Worker --> YTAPI
    Worker --> Push
    Pay -->|"Signed Webhook"| API
```

### 2.2 User Classes and Characteristics

| User Class | Description | Access Level |
| :--- | :--- | :--- |
| **Guest** | Unauthenticated visitor browsing public devotion content. | Read-only access to bundled Bible translations, Daily Dashboard (public widgets), public YouTube feeds, and public catalog metadata. Cannot post, save, highlight, or access private/audio-download features. |
| **Member** | Registered, email-verified (or OAuth-verified) community user. | Full access to personal highlights/bookmarks/tags, reading plans, playlists, offline hosted audio, free PDFs, purchased paid PDFs, private notebook/diary, public chat rooms, and invite-only fellowship groups they join. |
| **Moderator** | Trusted community leader assigned globally or to specific chat rooms. | All Member privileges plus viewing reported message queue, deleting offending messages, issuing timed mutes/bans, and resolving reports within assigned scope. All actions are audit-logged. |
| **Administrator** | Platform operator / technical steward. | Full system control: YouTube channel whitelist management, curated audio/playlist/bookstore CRUD, user role assignments, global bans, payment reconciliation/refund triggers, quota monitoring, and audit log inspection. |

### 2.3 Operating Environment
- **Client Platforms (Phase 1 PWA):** Latest two major versions of Chrome, Edge, Firefox, and Safari (desktop and mobile, including iOS 16+ Safari and Android 10+ Chrome).
- **Future Native Mobile (if ratified):** Android 10+ and iOS 15+.
- **Backend Environment:** Node.js (LTS) worker/API layer + Supabase (PostgreSQL 15+, GoTrue Auth, Edge Functions, Realtime Broadcast).
- **Storage & Delivery:** Cloudflare R2 object storage fronted by CDN with HTTP `Accept-Ranges: bytes` support.
- **Encoding & Localization:** Full UTF-8 throughout database, APIs, search, and clients. English is the default v1.1 launch language; all UI copy must be externalized into i18n resource bundles to support additional scripts (e.g., Ge'ez/Amharic) without architectural rework.

### 2.4 Design and Implementation Constraints

1. **YouTube ToS & Developer Policy Compliance:**
   - The system **shall not** extract, proxy, cache, or strip audio/video streams from YouTube for offline or screen-off playback.
   - YouTube videos **shall** render strictly via the official YouTube IFrame Player API / Mobile SDK without obscuring, cropping, or overlaying custom UI on top of YouTube player controls or branding.
   - Under YouTube Developer Policies, cached non-authorized video metadata and statistics (such as view counts) must be periodically refreshed or deleted/tombstoned (target: refresh active catalog regularly and prune/flag deleted, private, or region-unavailable videos at least once every 30 days).
2. **YouTube Data API v3 Quota Budget (10,000 units/day free tier):**
   - Scheduled sync jobs **shall not** use `search.list` (100 units per request).
   - Sync jobs **shall** use `channels.list` (1 unit, cached `uploads` playlist ID), `playlistItems.list` (1 unit/page of 50), and batched `videos.list` (1 unit per 50 video IDs).
   - Example budget for 50 whitelisted channels synced 4 times/day (200 channel checks + ~40 batched video stat refreshes): **~240–600 units/day** (< 6% of free quota), reserving headroom for manual refreshes and backfill.
3. **Content Licensing & Copyright:**
   - Phase 1 bundles only public-domain Bible translations (**KJV** and **WEB**). Commercial translations (e.g., NIV, ESV) are gated behind signed publisher API/licensing agreements.
   - Every hosted audio track and PDF book requires documented rights metadata (`public_domain`, `creative_commons`, or `publisher_licensed`) before publication.
   - Quotes shared from paid PDFs into public chat rooms are capped at a configurable excerpt limit (default: 500 characters).
4. **App Store / Play Store Billing & Deletion Rules:**
   - If distributed as a native iOS/Android app, digital ebooks sold inside the app **must** comply with Apple IAP / Google Play Billing policies (or follow platform-permitted external checkout rules in applicable jurisdictions).
   - Native store distribution requires an **in-app account deletion** flow (`FR-AUTH-06`).
5. **Web PWA Platform Limits:**
   - Browser storage (IndexedDB / Cache Storage) is subject to OS eviction policies, particularly on iOS Safari; offline audio/PDF storage cannot be guaranteed permanent until wrapped in a native container.
   - Web biometric lock uses WebAuthn/passkey user verification where supported, with PIN fallback; native OS keystores apply only to native builds.
6. **Realtime Scaling Architecture:**
   - Public chat rooms targeting thousands of concurrent listeners **shall** use **Supabase Realtime Broadcast channels** (or an equivalent pub/sub channel) rather than per-row `postgres_changes` subscriptions, avoiding single-threaded RLS fan-out bottlenecks.

### 2.5 Assumptions, Dependencies, and Open Decisions

**Assumptions & Dependencies**
- Users may operate on intermittent, high-latency, or metered mobile connections; core devotion (bundled Bible, cached notes, downloaded audio) must remain usable offline.
- Third-party providers (Supabase, Cloudflare R2, YouTube APIs, OAuth providers, Push services, Payment Gateway) maintain their published SLAs.

**Ratified Decisions (`OD-01`–`OD-05` Locked in v1.1)**

| ID | Decision Topic | Ratified Decision | Impacted Areas |
| :--- | :--- | :--- | :--- |
| **OD-01** | Primary client platform | **Web PWA-first (Phase 1)** using React + TypeScript + Vite + `vite-plugin-pwa`, keeping domain logic decoupled in `packages/shared` so Capacitor can wrap it in Phase 2–3 if iOS audio/storage metrics warrant it. | Offline storage, background audio, biometrics, IAP |
| **OD-02** | Launch region & languages | **English-first UI + bundled KJV/WEB**, built i18n-ready (`react-i18next`, UTF-8, lazy non-Latin/Ethiopic font support) for clean Phase 2 localization (e.g., Amharic). | Fonts, FTS dictionaries, latency baseline |
| **OD-03** | Payment provider priority | **Dual-rail adapter (`PaymentProvider`):** **Chapa** (local ETB / mobile money) + **Stripe** (global cards) implemented in Phase 3; MVP remains free-only. | Checkout UX, webhooks, currency/tax |
| **OD-04** | Minimum user age | **13+ globally (`16+` in EEA/UK)** with explicit Terms/Privacy acceptance checkbox at registration. | Registration, moderation, child-safety policy |
| **OD-05** | Anonymous post visibility to Mods | **Hidden from regular Moderators by default; Admin-only audited break-glass reveal** solely for severe reported abuse/self-harm risk (logged immutably in `admin_audit_logs`). Mods delete/mute/ban via opaque internal RPC without seeing identity. | Moderation workflow, trust/privacy |

---

## 3. Release Phasing & MVP Roadmap

To keep delivery achievable, requirements are assigned to three release phases. Priority indicates importance *within its phase*.

| Phase | Goal | Included Modules & Capabilities |
| :--- | :--- | :--- |
| **Phase 1 — MVP** | Core daily devotion & personal utility | Auth/lifecycle/RBAC/preferences (`FR-AUTH-01..04, 06, 07`), Offline Bible reader + highlights/search (`FR-BIB-01..04`), Persistent hosted audio player + curated playlists (`FR-AUD-01..05, 07`), YouTube cached feeds + compliant player + notes sheet (`FR-YT-01..05`), Private Notebook with 4 templates + multi-reference linking (`FR-NOT-01..05`), Basic public chat + `#prayer-requests` + reporting/moderation (`FR-CHT-01, 03..05`), Free Classics PDF reader (`FR-LIB-01, 02, 04`), Today Dashboard + Save-to-Notebook + deep links (`FR-INT-01, 02, 04`), Core Admin tools (`FR-ADM-01..05`). |
| **Phase 2 — Growth & Community** | Deeper engagement, retention & security | Local PIN/biometric UI lock & optional E2EE (`FR-AUTH-05`, `FR-NOT-06`), Parallel translations & Reading Plans/streaks (`FR-BIB-05, 06`), Offline audio downloads (`FR-AUD-06`), Invite-only private fellowship groups & mentions (`FR-CHT-02, 06`), Shareable chat preview cards (`FR-INT-03`), Push notifications & daily reminders (`FR-NTF-01..03`). |
| **Phase 3 — Bookstore & Scale** | Monetization & expanded ecosystem | Paid PDF bookstore, signed URLs/offline encrypted cache, checkout/entitlements/refunds, sample previews (`FR-LIB-03, 05, 06`), HLS adaptive audio streaming, commercial Bible translation licenses (subject to publisher contracts), native mobile apps (if OD-01 approved). |

---

## 4. System Features and Functional Requirements

### 4.1 User Authentication, Account Lifecycle & Preferences

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-AUTH-01** | The system shall allow users to register and log in using Email/Password (with mandatory email verification) or Google OAuth 2.0. | High | P1 | Unverified email accounts remain at Guest-equivalent write restrictions until verified. Passwords enforce OWASP minimum length (≥ 8 chars, breach check recommended). |
| **FR-AUTH-02** | The system shall support password reset via time-limited email link and session management allowing users to view and revoke active sessions/devices. | High | P1 | Reset tokens expire in ≤ 60 minutes and are single-use. |
| **FR-AUTH-03** | The system shall enforce RBAC with four roles: `guest`, `member`, `moderator`, and `admin`. | High | P1 | Role elevation/demotion requires `admin` role and writes an audit log entry. |
| **FR-AUTH-04** | During onboarding and in Settings, users shall be able to configure default Bible translation, preferred devotional topics, IANA timezone, and daily reminder time. | Medium | P1 | Preferences persist in `user_preferences` and sync across devices. Reminder delivery activates in P2 (`FR-NTF-01`). |
| **FR-AUTH-05** | Users shall be able to configure an optional **local app-lock** (4–6 digit PIN or device biometric/WebAuthn prompt) gating access to the Notebook/Diary module on that device. | Medium | P2 | Distinct from cryptographic E2EE (`FR-NOT-06`). UI clearly explains whether lock is device-only or encrypted. |
| **FR-AUTH-06** | Users shall be able to export their personal data (notes, highlights, reading progress, library metadata as JSON/Markdown) and initiate self-service account deletion from Settings. | High | P1 | Deletion revokes sessions, removes PII/private content within 30 days (anonymizing retained public chat messages if needed for thread integrity), and complies with store policies. |
| **FR-AUTH-07** | Registration shall require explicit acceptance of Terms of Service, Privacy Policy, and minimum age confirmation (see OD-04). | High | P1 | Records policy version and acceptance timestamp per user. |

### 4.2 Bible Reader & Study Module

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-BIB-01** | The system shall provide a full-text Bible reader with Book, Chapter, and Verse navigation addressed by canonical OSIS/USFM identifiers (e.g., `JHN.3.16`, `PSA.23.1-6`). | High | P1 | Canonical IDs ensure highlights, links, and notes remain valid when switching translations. |
| **FR-BIB-02** | The system shall bundle at least two public-domain translations (KJV and WEB) for full offline reading without network access. | High | P1 | Translations stored locally via IndexedDB/app bundle with version hash for incremental updates. |
| **FR-BIB-03** | Authenticated users shall be able to highlight verses in at least 5 colors, bookmark passages, and attach custom topical tags (e.g., Anxiety, Faith). | High | P1 | Syncs across devices when online; editable offline. |
| **FR-BIB-04** | The system shall provide full-text keyword and exact-phrase search across the active translation with match highlighting and book/testament filters. | High | P1 | Works offline on bundled translations (local index) and online via Postgres FTS. Query completes in < 300ms (p95). |
| **FR-BIB-05** | The system shall support side-by-side (or stacked on narrow mobile viewports < 640px) parallel viewing of two translations. | Medium | P2 | Scroll/verse alignment remains synchronized by canonical verse ID. |
| **FR-BIB-06** | Users shall be able to enroll in structured Reading Plans (e.g., Psalms in 30 Days), mark daily readings complete, and track completion streaks. | Medium | P2 | Daily boundary is evaluated in the user's configured IANA timezone (`FR-AUTH-04`) with a configurable 24-hour freeze/grace option (Low priority). |

### 4.3 Hosted Audio Player

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-AUD-01** | The system shall provide a persistent bottom mini-player docked above the navigation bar that remains mounted and playing while navigating all non-video modules. | High | P1 | Expanding the mini-player reveals full artwork, scrubber, queue, speed, sleep timer, and "Save Timestamp to Notebook". |
| **FR-AUD-02** | The player shall support Play, Pause, Next, Previous, Seek/Scrubber, queue reordering, and OS lock-screen/media-key controls via Media Session API (or native equivalent). | High | P1 | Displays track title, speaker/artist, artwork, and live playback position on supported lock screens. |
| **FR-AUD-03** | The system shall enforce audio-focus mutual exclusion: starting playback of a YouTube video pauses the hosted audio mini-player, and resuming hosted audio pauses the active YouTube player. | High | P1 | Prevents overlapping audio streams; displays concise UI hint when users lock screen during YouTube playback noting screen-off audio is supported only for hosted tracks. |
| **FR-AUD-04** | The player shall include sermon controls: ±15-second skip, playback speed (0.75x, 1.0x, 1.25x, 1.5x, 1.75x, 2.0x), sleep timer (15m, 30m, 60m, end of track), and automatic playback-position persistence. | High | P1 | Saves `playback_progress` throttled every 10s, on pause, and on page unload for "Continue Listening". |
| **FR-AUD-05** | Users shall be able to browse admin-curated playlists (e.g., Morning Devotion, Worship) and create, rename, reorder, and delete personal playlists. | Medium | P1 | Personal playlists are private to the creating user unless future sharing is approved. |
| **FR-AUD-06** | Authenticated users shall be able to download hosted audio tracks for offline playback, view storage consumed, and remove downloads individually or globally. | Medium | P2 | Enforces browser/device quota checks prior to download; removes local files if a track's license is revoked on next sync. |
| **FR-AUD-07** | Hosted audio shall stream via R2/CDN using progressive MP3/AAC (64–128 kbps speech, 128–192 kbps music) with HTTP Range request support; architecture shall allow upgrading to HLS adaptive streaming in Phase 3. | High | P1 | Enables instant scrubbing without downloading full audio files. |

### 4.4 YouTube Preaching & Worship Layer

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-YT-01** | A scheduled backend job shall fetch new uploads and refresh statistics from admin-whitelisted Christian channels every 6–12 hours without using `search.list`. | High | P1 | Uses `channels.list` (cached uploads playlist ID), `playlistItems.list`, and batched `videos.list`. Prunes or marks deleted/private/unembeddable videos as inactive per YouTube Developer Policies (at least every 30 days). |
| **FR-YT-02** | The system shall organize active cached videos into filterable feeds: Daily Fresh, Most Watched (rolling 7d/30d and overall), Worship Songs, and Short Clips (≤ 90s). | High | P1 | Supports topic tags, speaker/channel filters, and paginated cursor loading. |
| **FR-YT-03** | Videos shall play inside the official YouTube IFrame Player API / Mobile SDK configured to minimize external distractions within YouTube policies (e.g., `rel=0` limiting pause/end suggestions to the same channel, `playsinline=1`). | High | P1 | No audio stripping, no custom overlays obstructing YouTube controls or branding. External comments are not rendered. |
| **FR-YT-04** | Each video detail page shall provide an app-native Community Discussion tab and a Sermon Notes tab. | Medium | P1 | On tablet/desktop (≥ 1024px), renders side-by-side split view; on mobile (< 1024px), renders stacked player with collapsible tabs/sheet so the video remains visible while typing. Timestamp button reads `player.getCurrentTime()`. |
| **FR-YT-05** | If an embedded video fails to load (deleted, region-blocked, or embedding disabled by owner), the player shall display a clear unavailable state with an optional "Open on YouTube" link. | Medium | P1 | Logs error count so Admins can review/hide broken entries. |

### 4.5 Community Chat & Fellowship Spaces

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-CHT-01** | The system shall provide real-time public chat rooms (e.g., `#prayer-requests`, `#bible-study`, `#testimonies`, `#worship-shares`) using WebSocket Broadcast channels with persistent PostgreSQL history and cursor pagination. | High | P1 | Max message length: 2,000 characters. Authors may edit within 15 minutes (showing `(edited)` label) and delete their own messages. |
| **FR-CHT-02** | Users shall be able to create and join invite-only private fellowship groups (e.g., campus or local church groups) using time-limited or revocable invite codes/links. | Medium | P2 | Group creator serves as Group Owner (can remove members, rotate/revoke invite links, and delete messages inside the group). Maximum members per group configurable (default: 200). |
| **FR-CHT-03** | In `#prayer-requests`, messages shall support a one-count-per-user `"I Prayed"` toggle counter and an optional `"Post Anonymously"` toggle. | High | P1 | **Identity Masking:** Anonymous posts are anonymous *to other users*. Internal `author_id` is stored strictly for rate limiting, author edit/delete, and moderation enforcement, and **must never** be returned by public client queries/views or Broadcast payloads (enforced via `chat_messages_public` view/RPC). |
| **FR-CHT-04** | Users shall be able to report inappropriate messages with a reason category; Moderators and Admins shall be able to delete messages, resolve reports, and issue timed mutes or permanent bans—including against anonymous posters via internal sanction references without exposing identity publicly. | High | P1 | Every moderation action creates an immutable `admin_audit_logs` record. |
| **FR-CHT-05** | Chat endpoints shall enforce rate limiting (default: 10 messages / 30s per user; 3 anonymous prayers / 10m), XSS sanitization, URL/spam heuristics, and configurable profanity filtering (warn/mask/block modes). | High | P1 | Rate-limit violations return HTTP 429 with `Retry-After` header. |
| **FR-CHT-06** | Rooms shall track unread message indicators and support `@mention` tagging of visible (non-anonymous) room participants. | Low | P2 | Triggers optional notifications (`FR-NTF-02`). |

### 4.6 PDF Bookstore & Digital Library

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-LIB-01** | The system shall provide a browsable catalog separated into **Free Classics** and **Paid Bookstore** items, filterable by category, author, and language, with keyword search. | High | P1 | Paid Bookstore tab/checkout unlocks in Phase 3; catalog schema supports both from Day 1. |
| **FR-LIB-02** | The system shall include an in-app PDF reader supporting page scrubbing, thumbnails/TOC (when present), bookmarks, Light/Sepia/Dark themes, dynamic zoom/reflow hint, and automatic `last_read_page` sync. | High | P1 | Streams pages via HTTP Range requests so first page renders before full PDF download completes. |
| **FR-LIB-03** | Paid PDF files shall be delivered exclusively through short-lived, authenticated Cloudflare R2 signed URLs (default TTL: 15 minutes) supporting byte-range requests and transparent client token refresh on HTTP 403/expiry. | High | P3 | Verifies active `entitlements` record server-side before signing. Offline viewing stores encrypted app-scoped cache (best-effort on PWA; hardened in native builds), disables built-in download/print buttons, and re-validates entitlements upon reconnection. |
| **FR-LIB-04** | Users shall be able to select text quotes from text-based PDFs and save them directly to their Notebook with book ID, title, author, and page reference. | Medium | P1 | Shows graceful notice on scanned/image-only PDFs where selectable text layer is absent. |
| **FR-LIB-05** | The system shall support end-to-end Paid Bookstore checkout, server-verified webhook fulfillment, idempotent order creation, digital receipts, and refund/chargeback entitlement revocation. | High | P3 | Payment provider(s) per OD-03; native mobile builds comply with IAP rules (§2.4). |
| **FR-LIB-06** | Paid books may optionally expose a free preview/sample PDF (e.g., first chapter or 10% excerpt) accessible before purchase. | Low | P3 | Delivered from a separate public/sample object key, never the full paid PDF key. |

### 4.7 Spiritual Notebook & Private Diary

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-NOT-01** | The system shall provide a sanitized rich-text editor (structured JSON or sanitized HTML) supporting four templates: **Sermon Notes**, **Prayer Journal**, **SOAP Devotion**, and **Free Diary**. | High | P1 | Auto-saves drafts locally within 2 seconds of typing pause; syncs when online. |
| **FR-NOT-02** | Prayer Journal entries shall include a status toggle (`Active` / `Answered`), creation date, optional answered date, and answered reflection note. | Medium | P1 | Filterable view for reviewing answered prayers over time. |
| **FR-NOT-03** | All notebook and diary entries shall be strictly private to the creating user (`owner_id`) by default, enforced at the database layer via RLS. | High | P1 | No Moderator or Admin UI grants access to users' private notes. |
| **FR-NOT-04** | Notes shall support **multiple** structured references via a normalized join table (`note_references`), allowing one note to link to multiple canonical Bible verses/ranges, audio timestamps, YouTube timestamps, and PDF quotes. | High | P1 | Tapping any attached reference deep-links directly to its source item/timestamp/page. |
| **FR-NOT-05** | Users shall be able to search and filter notes by template type, date range, prayer status, linked book/video/verse, and keyword. | High | P1 | Standard (non-E2EE) notes use PostgreSQL FTS; E2EE notes (`FR-NOT-06`) are searched strictly on decrypted client-side cache. |
| **FR-NOT-06** | Users shall be able to opt into **true client-side encryption (E2EE)** for sensitive diary entries using a user-chosen passphrase (Argon2id/scrypt key derivation) wrapping a random data key—distinct from the local PIN UI lock (`FR-AUTH-05`). | Low | P2 | Displays explicit warning during setup that lost passphrases/recovery keys result in permanent, unrecoverable data loss and that server-side search is disabled for encrypted entries. Supports printable/copyable recovery key. |

### 4.8 Cross-Module Integration & Daily Dashboard

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-INT-01** | The Home (**"Today"**) screen shall aggregate the Verse of the Day, Today's Featured Preaching, Continue Reading/Listening cards (driven by `reading_progress` and `playback_progress`), active Reading Plan card, and a **Quick Prayer** button. | High | P1 | Tapping **Quick Prayer** opens a fast action sheet letting the user either log a private Prayer Journal entry or post (optionally anonymously) to `#prayer-requests`. Guest users see public widgets + sign-in prompt for personal actions. |
| **FR-INT-02** | Users shall be able to tap **"Save to Notebook"** from any Bible verse/selection, hosted audio player timestamp, YouTube video timestamp, or PDF quote, pre-filling the structured reference (`note_references`). | High | P1 | Users choose to append to an existing note (e.g., current Sermon Note) or create a new note from a matching template. |
| **FR-INT-03** | Users shall be able to share a Bible verse, book quote, hosted audio track timestamp, or YouTube preaching into any accessible Chat Room as an interactive preview card. | Medium | P2 | Quotes originating from paid PDFs are truncated/enforced to ≤ 500 characters (`§2.4`) with attribution metadata. |
| **FR-INT-04** | The application shall support canonical internal deep links (e.g., `/bible/WEB/JHN.3.16`, `/video/{id}?t=862`, `/audio/{id}?t=420`, `/library/{bookId}?page=42`) usable from notes, chat cards, notifications, and bookmarks. | High | P1 | Navigating to a media deep link loads and seeks to the saved second automatically (subject to user gesture autoplay rules). |

### 4.9 Notifications & Reminders

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-NTF-01** | Users shall be able to opt into daily devotional and Reading Plan reminders delivered at their configured local time (`FR-AUTH-04`) via Web Push / mobile push or email. | Medium | P2 | Respects OS permissions and configurable quiet hours. |
| **FR-NTF-02** | The system shall generate in-app (and optional push) notifications for `"I Prayed"` summaries (batched to avoid spam), `@mentions`, private fellowship group invites, and moderation report outcomes. | Medium | P2 | Does not leak private or anonymous author identity in notification payloads. |
| **FR-NTF-03** | Users shall have granular per-category and per-channel notification toggles, plus one-click disable/unsubscribe support. | Medium | P2 | Stored in `user_preferences`. |

### 4.10 Administration, Moderation & Content Operations

| ID | Requirement | Priority | Phase | Notes / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **FR-ADM-01** | Admins shall have a management console to add/edit/disable whitelisted YouTube channels, assign feed categories/tags, trigger manual channel syncs, hide individual videos, and monitor daily API quota usage. | High | P1 | Displays last sync timestamp, consecutive failure count, and estimated units consumed today. |
| **FR-ADM-02** | Admins shall be able to create, edit, order, publish, and unpublish hosted audio tracks, curated playlists, reading plans, and library books. | High | P1 | Publishing requires selecting rights/licensing status (`public_domain`, `creative_commons`, or `publisher_licensed`) and source/attribution metadata. |
| **FR-ADM-03** | Media ingestion for audio and PDFs shall validate MIME types, file sizes, SHA-256 checksums, and invoke malware scanning before promoting objects from quarantine to public/protected R2 prefixes; PDF ingestion extracts page count and text-layer availability. | High | P1 | Rejects executable or corrupted files; logs ingestion status. |
| **FR-ADM-04** | Moderators and Admins shall have a Report Queue showing flagged messages, context snippet (3 prior/subsequent messages), reason, status (`open`, `resolved`, `dismissed`), and quick actions (delete, mute 1h/24h/7d, permanent ban, appeal note). | High | P1 | Regular Moderators do not see anonymous poster identities unless permitted by OD-05; every action records a justification. |
| **FR-ADM-05** | The system shall maintain an append-only `admin_audit_logs` table recording all role changes, catalog publications/removals, payment overrides/refunds, sanction issuances, and anonymous-identity lookups. | High | P1 | Non-deletable via application API roles; filterable by actor, target, action type, and date. |

---

## 5. External Interface Requirements

### 5.1 User Interfaces
- **Navigation Shell:** 5-tab bottom navigation bar on mobile (`Home`, `Bible`, `Media`, `Library`, `Community`), responsive left sidebar rail on desktop (≥ 1024px), persistent hosted-audio mini-player docked directly above the mobile nav bar (or bottom bar on desktop), and global quick-access **Notebook** icon in the top header.
- **Accessibility:** Target **WCAG 2.1 Level AA** compliance—minimum 4.5:1 contrast for normal text (3:1 for large text/UI components), full keyboard navigation with visible focus indicators, dynamic font scaling (up to 200% without layout breakage in Bible/PDF readers), Light/High-Contrast Dark/Sepia themes, and ARIA/screen-reader labels on player and navigation controls.
- **System States:** Every async screen must define explicit loading skeletons, empty states, offline-mode banners, and recoverable error states.

### 5.2 Software & API Interfaces

| External System | Direction | Purpose & Constraints |
| :--- | :--- | :--- |
| **YouTube Data API v3** | Worker → YouTube | Channel uploads playlist sync, video metadata, and statistics refresh. Backend worker only; never called directly by clients. `search.list` prohibited. |
| **YouTube IFrame Player API / SDK** | Client ↔ YouTube | Compliant video streaming, `getCurrentTime()` capture, playback state events for audio-focus coordination (`FR-AUD-03`). |
| **Cloudflare R2 (S3-Compatible)** | Backend/Client ↔ R2 | Object storage for hosted audio, PDFs, sample chapters, and artwork. Strict CORS allowlist, HTTP `Accept-Ranges: bytes`, short-lived presigned GET URLs for paid PDFs. |
| **Push Notification Service** | Worker → Web Push / FCM / APNs | Phase 2 reminders and activity notifications using encrypted `push_subscriptions` endpoints. |
| **Payment Gateway (Phase 3)** | Client/API ↔ Stripe / Chapa / IAP | Paid bookstore transactions. Server-side signature-verified webhooks with idempotency keys drive `entitlements` fulfillment and revocation. |

### 5.3 Communications Interfaces
- **HTTPS (TLS 1.3):** Mandatory for all REST/RPC API traffic, auth flows, webhooks, and media/signed-URL transfers (HSTS enabled; TLS < 1.2 rejected).
- **WSS (Secure WebSockets):** Authenticated real-time Broadcast messaging for chat rooms, live `"I Prayed"` counters, and presence hints; implements heartbeat keepalive and exponential-backoff reconnection (1s → 30s max) with missed-message catch-up via cursor query.
- **API Conventions:** Versioned JSON REST/RPC (`/api/v1/...`), cursor-based pagination for lists/messages, consistent error envelope (`code`, `message`, `request_id`), and `Idempotency-Key` support for financial and retryable offline writes.

---

## 6. Non-Functional Requirements

### 6.1 Performance

| Metric | Target | Measurement Basis |
| :--- | :--- | :--- |
| **Standard API Latency** | p95 < 300ms, p99 < 750ms | Server-side execution time for cached feed, notes list, or catalog metadata queries (excluding variable client last-mile RTT). |
| **Bible Search** | p95 < 300ms (online), < 200ms (offline local) | Full-text query over a single translation (~31,100 verses). |
| **Chat Message Propagation** | p95 < 500ms | Sender ack to connected room subscribers within the same region under normal load. |
| **Hosted Audio Startup** | p95 < 1.5s (warm CDN cache), < 3.0s (cold) | Time from tapping Play to first audio frame on simulated 4G (10 Mbps down, 70ms RTT). |
| **PDF First-Page Render** | p95 < 2.0s (warm CDN cache) | Byte-range load of first page of a linearized 10 MB PDF on simulated 4G. |
| **Web PWA Initial Load (LCP)** | < 2.5s | Largest Contentful Paint on cached-shell repeat visits; JS bundle budget kept lean via code splitting per tab. |

### 6.2 Security & Privacy
- **Row-Level Security (RLS):** Strictly enabled on **every** public-schema table exposed to client roles (see [Section 7.3](#73-rls-policy-summary-matrix)). Default-deny posture; no table left unprotected.
- **Encryption:** TLS 1.3 in transit; AES-256 encryption at rest (managed Postgres disk + R2 server-side encryption). Optional client-side E2EE (`FR-NOT-06`) uses Argon2id/scrypt + authenticated encryption (AES-256-GCM or XChaCha20-Poly1305).
- **Input Safety & Abuse Prevention:** Server- and client-side HTML sanitization (allowlist, e.g., DOMPurify) to prevent XSS; strict Content Security Policy (CSP) allowing only approved YouTube/CDN origins; parameterized queries only; CSRF protection for cookie-backed endpoints; API & WebSocket rate limiting.
- **Signed URL & Download Security:** Paid PDF signed URLs are scoped to a single object key, expire in ≤ 15 minutes, are never logged in full query strings in analytics, and require fresh entitlement checks on renewal.
- **PII Minimization & Anonymous Masking:** Public queries never return user emails, IP addresses, or `author_id` of anonymous prayers. Logs redact tokens, passwords, payment secrets, and diary contents.
- **Secrets Management:** API keys (YouTube, R2, Payment, Webhook secrets) live solely in server/worker environment vaults—never bundled in client JS/mobile binaries.

### 6.3 Reliability, Backup & Offline Resilience
- **Availability Target:** **99.5%** monthly uptime (~3.6 hours max unplanned downtime/month) for core backend services (Auth, DB, API, Chat). Planned maintenance is announced ≥ 24 hours ahead; outages solely caused by YouTube, third-party payment networks, or ISP failures are tracked separately.
- **Backup & Disaster Recovery:** Automated daily PostgreSQL snapshots plus Point-in-Time Recovery (PITR) where supported; **RPO ≤ 24 hours** (≤ 15 minutes once PITR enabled in production) and **RTO ≤ 4 hours**. Restores tested quarterly. R2 versioning/object-lifecycle policy protects curated catalog media.
- **Offline Capability & Sync Conflict Resolution:**
  - Bundled Bibles, downloaded audio (P2), previously cached free PDFs, and local diary drafts remain accessible offline.
  - Offline mutations queue in an IndexedDB outbox with client UUIDs and retry with exponential backoff on reconnect.
  - **Conflict Resolution:**
    - *Append-only records* (highlights, prayer actions, new notes): idempotent upsert by client UUID.
    - *Editable notes & preferences*: optimistic concurrency using `version` / `updated_at`; if a remote edit conflicts with an offline edit on the same note, the server keeps the newer write **and saves the losing edit as a recoverable conflict copy** (e.g., `"Note Title (Offline Copy)"`) so personal reflections are never silently overwritten.
    - *Reading/playback progress*: keep furthest/latest timestamp by `updated_at`.
  - Users can inspect pending sync status and clear offline media caches manually.

### 6.4 Scalability & Maintainability
- **Capacity Target:** Support **100,000 registered accounts** and **10,000 concurrent active users** (including ≥ 3,000 concurrent WebSocket chat connections distributed across Broadcast channels) without architectural rewrites.
- **Indexing Strategy:** Composite/partial indexes on high-traffic tables (`chat_messages (room_id, created_at DESC)`, `youtube_videos (is_active, category, published_at DESC)`, `youtube_videos (view_count DESC)`, `notes (owner_id, updated_at DESC)`, GIN indexes for FTS columns).
- **Observability:** Structured JSON logging with correlation/request IDs, error tracking (e.g., Sentry), latency/error-rate/quota dashboards, and automated alerting on > 80% YouTube quota usage, cron failures, webhook errors, or elevated HTTP 5xx rates.
- **CI/CD & Schema Governance:** Version-controlled database migrations, automated unit/integration/RLS test gates before deploy, and separate staging/production environments.

### 6.5 Accessibility & Localization
- Full compliance target: **WCAG 2.1 Level AA** (§5.1).
- UTF-8 / Unicode NFC normalization on search and tags; font stacks support Latin and optional non-Latin scripts (e.g., Ethiopic/Ge'ez) via lazy-loaded subset fonts to protect bundle size.
- Dates, numbers, and streak boundaries respect the user's locale and IANA timezone.

---

## 7. Core Data Model (PostgreSQL + Supabase RLS Summary)

### 7.1 Key Relationships (ER Overview)

```mermaid
erDiagram
    users ||--|| user_preferences : configures
    users ||--o{ notes : owns
    notes ||--o{ note_references : links
    users ||--o{ bible_highlights : creates
    bible_highlights ||--o{ highlight_tags : tagged_with
    bible_tags ||--o{ highlight_tags : categorizes
    users ||--o{ user_plan_progress : tracks
    reading_plans ||--o{ reading_plan_days : contains
    reading_plans ||--o{ user_plan_progress : enrolled_in
    users ||--o{ playlists : owns
    playlists ||--o{ playlist_tracks : contains
    audio_tracks ||--o{ playlist_tracks : included_in
    users ||--o{ playback_progress : saves
    audio_tracks ||--o{ playback_progress : tracked_for
    youtube_channels ||--o{ youtube_videos : supplies
    users ||--o{ chat_room_members : joins
    chat_rooms ||--o{ chat_room_members : has
    chat_rooms ||--o{ chat_messages : hosts
    chat_messages ||--o{ prayer_actions : receives
    chat_messages ||--o{ message_reports : flagged_by
    users ||--o{ orders : places
    orders ||--o{ payments : paid_by
    orders ||--o{ entitlements : grants
    books ||--o{ entitlements : unlocks
    users ||--o{ user_library : owns
    books ||--o{ user_library : referenced_in
    users ||--o{ reading_progress : tracks
    books ||--o{ reading_progress : tracked_for
```

### 7.2 Core Entity Catalog

| Domain | Table / View | Key Fields & Notes |
| :--- | :--- | :--- |
| **Identity & Safety** | `users` | `id` (UUID, PK synced from Auth), `display_name`, `avatar_url`, `role` (`member`/`moderator`/`admin`), `terms_version`, `terms_accepted_at`, `created_at`, `deleted_at`. Private email remains in Auth schema, not publicly exposed. |
| | `user_preferences` | `user_id` (PK/FK), `default_translation`, `preferred_topics[]`, `timezone` (IANA), `daily_reminder_time`, `notification_settings` (JSONB), `locale`, `updated_at`. |
| | `user_sanctions` | `id`, `user_id`, `room_id` (nullable = global), `type` (`mute`/`ban`), `reason`, `expires_at`, `issued_by`, `created_at`. |
| | `admin_audit_logs` | Append-only: `id`, `actor_id`, `action`, `target_type`, `target_id`, `metadata` (JSONB), `created_at`. |
| **Bible & Plans** | `bible_translations` | `code` (PK: `KJV`, `WEB`, etc.), `name`, `language`, `license_type`, `bundle_version`, `bundle_url`, `is_active`. |
| | `bible_verses` | Optional server-side FTS table (`translation_code`, `osis_id`, `book`, `chapter`, `verse`, `text`, `search_tsv` GIN). |
| | `bible_highlights` | `id`, `owner_id`, `osis_range` (e.g., `JHN.3.16-17`), `translation_code`, `color`, `created_at`, `updated_at`. |
| | `bible_bookmarks` | `id`, `owner_id`, `osis_id`, `translation_code`, `label`, `created_at`. |
| | `bible_tags` / `highlight_tags` | User-scoped tag taxonomy (`owner_id`, `name`) and join table (`highlight_id`, `tag_id`). |
| | `reading_plans` / `reading_plan_days` | Curated plan metadata (`id`, `title`, `duration_days`, `is_published`) and ordered daily canonical passages (`plan_id`, `day_number`, `osis_ranges[]`). |
| | `user_plan_progress` | `id`, `user_id`, `plan_id`, `completed_days[]`, `current_streak`, `last_completed_date` (local date), `updated_at`. |
| **Audio Media** | `audio_tracks` | `id`, `title`, `speaker_or_artist`, `category`, `duration_sec`, `r2_object_key`, `artwork_key`, `mime_type`, `license_type`, `attribution`, `is_published`, `created_at`. |
| | `playlists` / `playlist_tracks` | `id`, `owner_id` (nullable if curated), `is_curated`, `title`, `description`; join with `position`. |
| | `playback_progress` | `user_id`, `track_id` (PK composite), `position_sec`, `playback_rate`, `completed`, `updated_at`. |
| **YouTube Layer** | `youtube_channels` | `id`, `youtube_channel_id` (UNIQUE), `name`, `uploads_playlist_id`, `default_category`, `is_active`, `last_synced_at`, `sync_error_count`. |
| | `youtube_videos` | `id`, `youtube_video_id` (UNIQUE), `channel_id`, `title`, `description`, `thumbnail_url`, `duration_sec`, `view_count`, `category` (`daily_fresh`/`worship`/`short_clip`/etc.), `published_at`, `stats_refreshed_at`, `is_active`, `is_embeddable`, `hidden_by_admin`. |
| **Library & Bookstore** | `books` | `id`, `title`, `author`, `category`, `language`, `description`, `cover_key`, `r2_object_key` (protected for paid), `sample_object_key` (optional), `page_count`, `has_text_layer`, `is_free`, `price_cents`, `currency`, `license_type`, `attribution`, `is_published`. |
| | `user_library` | `user_id`, `book_id` (PK composite), `source` (`free_add`/`purchase`/`admin_grant`), `added_at`. |
| | `reading_progress` | `user_id`, `book_id` (PK composite), `last_read_page`, `bookmarks` (JSONB), `updated_at`. |
| | `orders` / `payments` | Phase 3: `orders` (`id`, `user_id`, `total_cents`, `currency`, `status`, `idempotency_key`); `payments` (`id`, `order_id`, `provider`, `provider_tx_id`, `status`, `raw_webhook_hash`, `created_at`). |
| | `entitlements` | Phase 3: `id`, `user_id`, `book_id`, `order_id`, `status` (`active`/`revoked`/`refunded`), `granted_at`, `revoked_at`. |
| **Chat & Prayer** | `chat_rooms` | `id`, `slug` (nullable for private), `name`, `type` (`public`/`private_group`), `is_prayer_room`, `owner_id`, `max_members`, `created_at`. |
| | `chat_room_members` | `room_id`, `user_id` (PK composite), `role` (`member`/`owner`/`mod`), `last_read_at`, `joined_at`. |
| | `room_invites` | `id`, `room_id`, `code_hash` (UNIQUE), `created_by`, `max_uses`, `uses_count`, `expires_at`, `revoked_at`. |
| | `chat_messages` | Base table (restricted): `id`, `room_id`, `author_id` (internal FK), `is_anonymous`, `body`, `card_type` (nullable), `card_payload` (JSONB, quote capped ≤ 500 chars), `edited_at`, `deleted_at`, `deleted_by`, `created_at`. |
| | `chat_messages_public` | **Security-barrier View / RPC:** Exposes messages to clients while setting `author_id = NULL` and `author_display = 'Anonymous'` whenever `is_anonymous = true`. |
| | `prayer_actions` | `message_id`, `user_id` (PK composite — enforces one count per user), `created_at`. |
| | `message_reports` | `id`, `message_id`, `reporter_id`, `reason_code`, `notes`, `status`, `resolved_by`, `resolved_at`, `created_at`. |
| **Notebook** | `notes` | `id`, `owner_id`, `template` (`sermon`/`prayer`/`soap`/`free`), `title`, `content` (JSONB/sanitized HTML or ciphertext if E2EE), `is_encrypted`, `encryption_meta` (JSONB: salt/KDF/nonce, nullable), `prayer_status` (`active`/`answered`, nullable), `answered_at`, `search_tsv` (GIN, null if encrypted), `version`, `created_at`, `updated_at`, `deleted_at`. |
| | `note_references` | `id`, `note_id`, `owner_id`, `ref_type` (`bible_verse`/`audio_ts`/`youtube_ts`/`book_quote`), `target_id` (OSIS range, track UUID, video ID, or book UUID), `position_sec` (nullable), `page_number` (nullable), `excerpt_text` (nullable), `created_at`. |
| **Notifications** | `notifications` | `id`, `user_id`, `type`, `payload` (JSONB — no PII/anonymous leaks), `read_at`, `created_at`. |
| | `push_subscriptions` | `id`, `user_id`, `platform` (`web`/`ios`/`android`), `endpoint_or_token`, `keys_encrypted`, `last_seen_at`. |

### 7.3 RLS Policy Summary Matrix

All client-facing roles operate under default-deny RLS policies. Background workers/webhooks use tightly scoped service roles inside backend-only contexts.

| Table / View | SELECT | INSERT | UPDATE | DELETE |
| :--- | :--- | :--- | :--- | :--- |
| `users` | Authenticated: public profile columns only (via safe view or column grants); self sees full own row; Admin sees all | Via Auth trigger only | Self (non-role fields only); Admin (incl. role) | Self (triggers deletion workflow); Admin |
| `user_preferences`, `push_subscriptions` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` |
| `notes`, `note_references` | `owner_id = auth.uid()` | `owner_id = auth.uid()` | `owner_id = auth.uid()` | `owner_id = auth.uid()` |
| `bible_highlights`, `bible_bookmarks`, `bible_tags`, `highlight_tags`, `user_plan_progress` | `owner_id = auth.uid()` | `owner_id = auth.uid()` | `owner_id = auth.uid()` | `owner_id = auth.uid()` |
| `playlists` / `playlist_tracks` | Curated (`is_curated = true`) or `owner_id = auth.uid()` | `owner_id = auth.uid()` (non-curated); Admin (curated) | Same as INSERT | Same as INSERT |
| `playback_progress`, `reading_progress`, `user_library` | `user_id = auth.uid()` | `user_id = auth.uid()` (verified free/entitled for paid books) | `user_id = auth.uid()` | `user_id = auth.uid()` |
| `orders`, `payments`, `entitlements` | `user_id = auth.uid()` or Admin | Service role / webhook only (verified server-side) | Service role / Admin only | Disallowed (audit retained) |
| `chat_rooms` | `type = 'public'` or member in `chat_room_members` | Authenticated (creates private group) or Admin (public) | Room Owner or Admin | Room Owner or Admin |
| `chat_room_members` | Member of room or Admin | Via valid invite RPC or public join | Room Owner / Admin | Self (leave) or Room Owner / Admin |
| `chat_messages` (base) | **No direct client SELECT** (forces `chat_messages_public` view/RPC) | Authenticated, not sanctioned (`user_sanctions`), member of room | Author within 15m (body only) or Mod/Admin (soft delete) | Soft-delete preferred |
| `chat_messages_public` (view) | Public room (authenticated; optional guest read TBD) or private room member; masks `author_id` when `is_anonymous = true` | N/A | N/A | N/A |
| `prayer_actions` | Aggregate count publicly visible; individual rows restricted to `user_id = auth.uid()` | `user_id = auth.uid()` (if room accessible) | N/A | `user_id = auth.uid()` |
| `message_reports` | Reporter (own) or Mod/Admin | Authenticated (room accessible) | Mod/Admin only | Disallowed (status-tracked) |
| `notifications` | `user_id = auth.uid()` | Service role / worker only | `user_id = auth.uid()` (`read_at` only) | `user_id = auth.uid()` |
| `youtube_channels`, `youtube_videos`, `audio_tracks`, `books`, `reading_plans`, `bible_translations` | Published/active rows (all users incl. Guest); drafts Admin only | Admin only | Admin only | Admin only |
| `user_sanctions`, `admin_audit_logs` | Mod (scoped) / Admin; `admin_audit_logs` Admin read-only | Mod/Admin via RPC (audit log append-only via trigger/service role) | Disallowed on `admin_audit_logs` | Disallowed |

---

## 8. Verification & Acceptance Strategy

Before each phase sign-off, QA and Engineering shall verify the following critical gates:
1. **RLS & Anonymous Identity Audit:** Automated integration tests prove User A cannot read/mutate User B's notes, highlights, progress, private groups, or paid library entitlements—and that API/WebSocket payloads for anonymous `#prayer-requests` **never** leak `author_id`.
2. **YouTube Policy & Quota Verification:** Confirm zero `search.list` calls, zero player-overlay violations, `rel=0` behavior, graceful handling of unavailable videos, and simulated 50-channel sync staying well below 10% of the 10,000 daily unit quota.
3. **Audio Focus & PWA Device Matrix:** Test hosted audio background/lock-screen controls and YouTube ↔ Audio mutual exclusion on Chrome Android, Safari iOS, Chrome Desktop, and Firefox Desktop.
4. **Offline Sync & Conflict Test:** Simulate editing the same note on two offline clients, reconnecting both, and verifying conflict copy creation with zero data loss.
5. **Security & E2EE Test (P2):** OWASP XSS payloads against chat and rich-text notes, rate-limit enforcement, signed-URL expiry/refresh under PDF byte-range scrubbing, and verification that Postgres stores only ciphertext for E2EE notes.
6. **Load & Accessibility Audits:** Load-test WebSocket Broadcast rooms to target concurrency (3,000+ simultaneous connections, 10,000 active sessions) and run automated + manual screen-reader checks against **WCAG 2.1 AA**.
