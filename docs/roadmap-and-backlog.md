# Roadmap, Backlog & Decision Tracker

**Related:** [SRS.md](../SRS.md) · [testing-and-qa.md](./testing-and-qa.md)

---

## 1. Decision Gate (`OD-01`–`OD-05` — Ratified December 29, 2026)

| ID | Decision | Ratified Choice | Owner | Status |
| :--- | :--- | :--- | :--- | :--- |
| **OD-01** | Primary client platform | Web PWA-first (React + Vite + TS + Capacitor-ready `packages/shared`) | Product / Tech Lead | Accepted |
| **OD-02** | Launch region & languages | English-first, UTF-8 / `react-i18next` + lazy Ethiopic/non-Latin font ready | Product | Accepted |
| **OD-03** | Phase 3 payment provider priority | Dual-rail `PaymentProvider` adapter: Chapa (local ETB/mobile money) + Stripe (global) | Product / Finance | Accepted |
| **OD-04** | Minimum user age | 13+ globally (16+ in EEA/UK) with Terms checkbox | Legal / Product | Accepted |
| **OD-05** | Anonymous identity visibility to Moderators | Hidden from regular Mods (opaque RPC sanctioning); Admin-only audited break-glass reveal | Product / Trust | Accepted |

---

## 2. Phase 1 — MVP (Target: ~10–12 Weeks, 5–6 Two-Week Sprints)

**Goal:** Deliver a reliable, offline-capable daily devotion, preaching, free library, private notebook, and prayer community platform.

| Epic | Included FR IDs | Deliverables | Milestone |
| :--- | :--- | :--- | :--- |
| **E1: Foundation, Auth & DB** | `FR-AUTH-01..04, 06, 07` | Repo setup, CI/CD, Supabase schema + RLS (`docs/schema.sql`), Email/Google OAuth, verification, reset, sessions, onboarding prefs, ToS/age gate, export/deletion API | Sprint 1 |
| **E2: Bible Reader & Study** | `FR-BIB-01..04` | Bundled KJV/WEB offline JSON + IndexedDB import, OSIS reader, 5-color highlights, bookmarks, topical tags, local + Postgres FTS search | Sprint 2 |
| **E3: Hosted Audio & Focus** | `FR-AUD-01..05, 07` | R2 byte-range audio streaming, persistent mini-player, Media Session lock-screen controls, ±15s/speed/sleep timer, progress sync, curated & personal playlists, `MediaFocusCoordinator` | Sprint 3 |
| **E4: YouTube Curated Layer** | `FR-YT-01..05` | Scheduled sync worker (no `search.list`), quota telemetry, 30-day pruning, feed tabs, policy-compliant IFrame embed, split/sheet Sermon Notes + timestamp capture, fallback UI | Sprint 3–4 |
| **E5: Notebook & Cross-Module Glue** | `FR-NOT-01..05`, `FR-INT-01, 02, 04` | Sanitized rich-text editor (4 templates), Prayer Active/Answered tracking, `note_references` multi-linking, FTS search, offline outbox + conflict copies, Today dashboard, Quick Prayer sheet, deep-link routing | Sprint 4–5 |
| **E6: Chat, Prayer & Admin Ops** | `FR-CHT-01, 03..05`, `FR-LIB-01, 02, 04`, `FR-ADM-01..05` | Realtime Broadcast rooms, `chat_messages_public` masking, `"I Prayed"` toggle, rate-limit/XSS/profanity filters, Free Classics PDF reader + quote selection, Admin console (channels, media quarantine upload, catalog/rights CRUD, report queue, audit logs) | Sprint 5–6 |
| **E7: Launch Hardening** | NFRs §6 | RLS & anonymous-leak audit, PWA device matrix, WCAG 2.1 AA audit, staging load test, backups/alerts verification | End of Sprint 6 |

---

## 3. Phase 2 — Growth, Fellowship & Privacy

| Epic | Included FR IDs | Deliverables |
| :--- | :--- | :--- |
| **E8: Study Depth & Retention** | `FR-BIB-05, 06` | Parallel dual-translation reader (synced scroll), Reading Plans catalog, enrollment, timezone-aware streaks |
| **E9: Offline Audio** | `FR-AUD-06` | Track download manager, quota bar, cleanup tools, revocation check on reconnect |
| **E10: Private Groups & Cards** | `FR-CHT-02, 06`, `FR-INT-03` | Invite-only fellowship groups (hashed revocable invites), `@mentions`, unread badges, interactive chat cards (≤ 500-char paid quote cap) |
| **E11: Notifications** | `FR-NTF-01..03` | Web Push / FCM / APNs dispatch worker, daily reminder scheduling by IANA timezone, batched prayer summaries, per-type opt-outs |
| **E12: Privacy Hardening** | `FR-AUTH-05`, `FR-NOT-06` | Device-only PIN/WebAuthn Notebook lock + optional passphrase Argon2id E2EE mode with recovery key |

---

## 4. Phase 3 — Bookstore & Scale

| Epic | Included FR IDs | Deliverables |
| :--- | :--- | :--- |
| **E13: Paid Bookstore & Payments** | `FR-LIB-03, 05, 06` | Paid checkout (`Stripe` / `Chapa` / IAP per `OD-01`/`OD-03`), idempotent webhooks, receipts, refund revocation, 15-min R2 presigned URLs + encrypted offline cache, sample preview PDFs |
| **E14: Media & Catalog Expansion** | — | HLS adaptive audio streaming, commercial Bible translation API integration (once publisher licenses are signed) |
| **E15: Native Mobile Evaluation** | — | Capacitor/React Native/Flutter decision gate based on Phase 1–2 PWA metrics (especially iOS Safari audio/storage limits) |

---

## 5. Definition of Done (Every Story / PR)

- [ ] Traces to at least one FR ID or NFR in [SRS.md](../SRS.md).
- [ ] Unit + integration tests pass in CI (including RLS isolation tests for any schema change).
- [ ] Database migrations are versioned, reversible (or forward-safe), and match `docs/database-schema.md`.
- [ ] Zero new secrets or PII leaks in logs/responses; anonymous prayer masking verified if chat-related.
- [ ] Loading, empty, error, and offline states implemented; keyboard + contrast checked (`WCAG 2.1 AA`).
- [ ] Relevant documentation updated (`api-spec.md`, `database-schema.md`, or ADR if architectural).
