# Christian Society Hub

> An integrated digital platform combining a Bible reader, hosted sermon & worship audio player, curated YouTube preaching feed, real-time community fellowship chat, PDF bookstore/library, and private spiritual notebook/diary.

**Current Status:** **Wave 1–3 SRS Gap-Closure Complete (Migrations `0001`–`0007`, 20 pgTAP checks, PWA + 3 Workers + CI/CD + E2E spec)** — ready for live Supabase, Cloudflare R2, YouTube & payment provider credentials  
**Repository:** [github.com/jerubal/Christian-Hub](https://github.com/jerubal/Christian-Hub)  
**Default Delivery Target:** Web PWA-first (Phase 1); native mobile wrapper/apps evaluated for Phase 2–3

---

## Core Vision & Differentiator

Instead of forcing believers to juggle five disconnected apps, Christian Society Hub focuses on **cross-module integration**:
- **Save to Notebook** from any canonical Bible verse (`OSIS/USFM`), hosted audio timestamp, YouTube video timestamp, or PDF book quote.
- **Persistent Background Audio** across all non-video modules with automatic audio-focus handoff when playing YouTube videos.
- **Interactive Fellowship Cards** shared directly into community rooms (with paid-PDF excerpt caps) and anonymous prayer requests protected at the database view layer.
- **Offline-First Core Devotion** covering bundled public-domain Bibles (KJV, WEB), cached free PDFs, downloaded hosted audio (Phase 2), and conflict-safe diary drafting.

---

## High-Level Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Client** | Responsive Web PWA (TS / React or equivalent) + IndexedDB | Cross-platform reach, fast iteration, direct Phase 3 checkout flexibility |
| **Database & Auth** | Supabase (PostgreSQL 15+, GoTrue Auth, RLS, FTS) | Strong relational modeling, database-enforced privacy, turnkey OAuth/email auth |
| **Realtime Chat** | Supabase Realtime **Broadcast Channels** | Scales to 3,000+ concurrent room connections without `postgres_changes` RLS fan-out bottlenecks |
| **Object Storage & CDN** | Cloudflare R2 + Edge CDN | Zero egress fees, S3-compatible presigned URLs, HTTP `Accept-Ranges: bytes` streaming |
| **Video Layer** | YouTube Data API v3 (backend cron only) + IFrame Player SDK | Strict YouTube ToS compliance and < 6% daily free quota usage |
| **Background Worker** | Node.js (LTS) scheduled worker | YouTube sync/pruning, notifications, media validation, housekeeping |
| **Payments (Phase 3)** | Stripe / Chapa / Platform IAP (per `OD-03`) | Idempotent webhook-verified entitlement fulfillment |

---

## Release Roadmap Summary

| Phase | Focus | Highlights |
| :--- | :--- | :--- |
| **Phase 1 — MVP** | Core daily devotion & personal utility | Auth/lifecycle/RBAC, offline Bible (KJV/WEB) + highlights/search, hosted audio mini-player + curated playlists, YouTube feeds + notes sheet, Notebook (4 templates + multi-ref linking), public chat + `#prayer-requests` + moderation, Free Classics PDF reader, Today dashboard, Admin console |
| **Phase 2 — Growth & Community** | Retention, fellowship & privacy | Local PIN/biometric UI lock, optional passphrase E2EE, parallel translations, Reading Plans + timezone-aware streaks, offline audio downloads, private invite-only fellowship groups, shareable chat cards, push reminders |
| **Phase 3 — Bookstore & Scale** | Monetization & ecosystem expansion | Paid PDF bookstore, short-lived signed URLs + encrypted offline cache, orders/webhooks/refunds, previews, HLS adaptive audio, commercial Bible licensing, optional native mobile apps |

---

## Documentation Index

| Document | Purpose |
| :--- | :--- |
| [SRS.md](./SRS.md) | Complete **v1.1 Software Requirements Specification** (ISO/IEC/IEEE 29148:2018), all 55 FRs, NFRs, constraints, phasing, and Open Decisions (`OD-01`–`OD-05`) |
| [docs/architecture.md](./docs/architecture.md) | System architecture, modular monolith boundaries, audio-focus state machine, YouTube sync & quota pipeline, R2 storage layout, Broadcast chat, and offline sync conflict resolution |
| [docs/database-schema.md](./docs/database-schema.md) | Full PostgreSQL 15+ data dictionary, indexing/FTS strategy, `chat_messages_public` anonymous masking view, and RLS policy design |
| [docs/schema.sql](./docs/schema.sql) | Executable reference PostgreSQL / Supabase migration SQL matching `database-schema.md` |
| [docs/api-spec.md](./docs/api-spec.md) | Versioned `/api/v1` REST/RPC contract, auth/rate limits, error envelopes, WebSocket Broadcast protocol, and webhook specifications |
| [docs/ui-ux-spec.md](./docs/ui-ux-spec.md) | Navigation shell, screen-by-screen specs, mini-player & YouTube split/sheet UX, Light/Dark/Sepia themes, deep-link registry, and WCAG 2.1 AA rules |
| [docs/security-and-compliance.md](./docs/security-and-compliance.md) | STRIDE threat model, RLS defense-in-depth, E2EE vs. PIN lock cryptography, anonymous prayer guarantees, YouTube ToS & copyright rules, IAP & account deletion compliance |
| [docs/roadmap-and-backlog.md](./docs/roadmap-and-backlog.md) | Phase 1–3 epics, user stories mapped to FR IDs, milestones, Definition of Done, and Open Decision tracker |
| [docs/testing-and-qa.md](./docs/testing-and-qa.md) | Test pyramid, RLS & anonymous-leak tests, YouTube quota audit, PWA/iOS device matrix, offline conflict tests, load tests, and accessibility checks |
| [docs/operations-runbook.md](./docs/operations-runbook.md) | Environments, required env vars, CI/CD, observability & alerting, incident playbooks, DB/R2 backup & PITR restore (RPO/RTO), and moderation SOP |
| [docs/adr/README.md](./docs/adr/README.md) | Architecture Decision Records (`ADR-0001` through `ADR-0005`) |

---

## Repository Structure (Target)

```text
Christian-Hub/
├── README.md
├── SRS.md
├── docs/
│   ├── architecture.md
│   ├── database-schema.md
│   ├── schema.sql
│   ├── api-spec.md
│   ├── ui-ux-spec.md
│   ├── security-and-compliance.md
│   ├── roadmap-and-backlog.md
│   ├── testing-and-qa.md
│   ├── operations-runbook.md
│   └── adr/
│       ├── README.md
│       ├── 0001-modular-monolith-supabase-r2.md
│       ├── 0002-pwa-first-delivery.md
│       ├── 0003-youtube-caching-and-tos-compliance.md
│       ├── 0004-broadcast-over-postgres-changes.md
│       └── 0005-separate-local-pin-lock-and-e2ee.md
├── apps/            # (Planned) web PWA & optional mobile shell
├── workers/         # (Planned) YouTube sync, notifications, media jobs
└── supabase/        # (Planned) CLI config & versioned SQL migrations
```

---

## Ratified Architecture Decisions (`OD-01`–`OD-05`)

All five pre-kickoff decisions are locked in [SRS.md §2.5](./SRS.md#25-assumptions-dependencies-and-open-decisions) and [docs/roadmap-and-backlog.md](./docs/roadmap-and-backlog.md):
1. **OD-01 (Platform):** Web PWA-first (React + TypeScript + Vite + `vite-plugin-pwa`); Capacitor native wrapper evaluated for Phase 2–3
2. **OD-02 (Region & Languages):** English-first UI + KJV/WEB, UTF-8 / `react-i18next` + lazy non-Latin/Ethiopic font ready
3. **OD-03 (Payments, Phase 3):** Dual-rail `PaymentProvider` adapter — Chapa (local ETB / mobile money) + Stripe (global cards)
4. **OD-04 (Age Policy):** `13+` globally (`16+` in EEA/UK) with explicit Terms/Privacy acceptance checkbox
5. **OD-05 (Anonymous Mod Visibility):** Hidden from regular Moderators (opaque RPC sanctioning); Admin-only audited break-glass reveal

---

## Verification & Remaining External / Infra Steps

### Implemented & Verified Locally
- **Monorepo (`apps/web`, `packages/shared`, `workers/commerce-api`, `workers/housekeeping`, `workers/youtube-sync`)**: typechecks, unit tests, production builds, and worker dry runs.
- **Database (`supabase/migrations/0001`–`0007` + `supabase/tests/rls_smoke.sql` with 20 pgTAP checks)**: full RLS, anonymous identity masking (`chat_messages_public`), server-side spam/profanity/rate-limits, cross-device `user_e2ee_vaults`, per-video rooms, private group roster/kick/delete RPCs, `youtube_sync_runs` quota telemetry, `list_my_sessions`, `lift_sanction`, and notification helpers.
- **Web App Enhancements**: accessible `RichTextEditor` (strictly allowlisted XSS sanitizer), `pdf.js` `PdfCanvasReader` (canvas + selectable text layer + TOC + Light/Sepia/Dark), encrypted offline paid PDF cache + revocation cleanup, adaptive HLS (`.m3u8`) audio playback via lazy `hls.js`, Web Push `pushManager.subscribe()` persistence, ErrorBoundary + modal focus traps/Escape, and Markdown/JSON export.
- **E2E Spec**: `playwright.config.ts` and `tests/e2e/smoke.spec.ts` (run locally after installing browsers via `npx playwright install`).

### External / Operator Actions Required for Production Launch
- **Supabase Staging/Prod**: link project, apply migrations `0001`–`0007`, run `supabase/tests/rls_smoke.sql`, enable Google OAuth & email confirmations.
- **Cloudflare R2 + Commerce API**: configure `quarantine/`, `public/`, and `private/` prefixes with Range-request CORS; deploy `workers/commerce-api` with live Stripe/Chapa keys & webhook secrets, `GITHUB_SYNC_TOKEN`/`GITHUB_REPO`, and set `VITE_COMMERCE_API_BASE_URL`.
- **GitHub Automations**: set `YOUTUBE_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, enable repo vars `ENABLE_YOUTUBE_SYNC=true` and `ENABLE_HOUSEKEEPING=true`.
- **Web Push Transport**: set `VITE_VAPID_PUBLIC_KEY` (client) and wire `VAPID_PRIVATE_KEY` + HTTP Web Push sender inside `workers/housekeeping`.
- **Argon2id Option**: schema `user_e2ee_vaults.kdf` accepts `Argon2id`; current browser build uses Web Crypto `PBKDF2-SHA256` (310,000 iterations) to stay zero-WASM.
- **Device & E2E Pass**: run Playwright browsers, iOS Safari PWA audio/storage check, and WCAG 2.1 AA screen-reader pass from `docs/testing-and-qa.md`.

## License & Content Rights Notice

Application source code licensing is TBD. All bundled Bible translations in Phase 1 (KJV, WEB) are public domain; hosted sermons, worship audio, and PDFs must carry documented licensing metadata (`public_domain`, `creative_commons`, or `publisher_licensed`) before publication.
