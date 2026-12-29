# Testing & Quality Assurance Plan

**Related:** [SRS.md](../SRS.md) · [security-and-compliance.md](./security-and-compliance.md) · [operations-runbook.md](./operations-runbook.md)

---

## 1. Test Pyramid

| Layer | Scope | Tooling (Recommended) | Gate |
| :--- | :--- | :--- | :--- |
| **Unit Tests** | OSIS parser, streak timezone math, quote truncation (≤ 500 chars), audio-focus reducer, E2EE crypto helpers, profanity/rate-limit rules | Vitest / Jest | Every PR |
| **DB & RLS Integration** | Every policy in `docs/schema.sql`, triggers (`prevent_role_escalation`, `sync_prayer_count`, immutable audit logs), `chat_messages_public` masking | pgTAP or Supabase Test Runner | Every PR touching `sql/` |
| **API Integration** | `/api/v1` contracts, auth/role guards, `Idempotency-Key`, `If-Match` `409` conflicts, webhook signature verification, error envelopes | Supertest / Playwright API | Every PR |
| **End-to-End (E2E)** | Critical devotion flows (read → highlight → note → chat card → deep link), offline draft + reconnect conflict, YouTube/audio handoff | Playwright (Desktop + Mobile viewports) | Pre-merge to `main` / Release |
| **Security & Static** | Dependency audit, secret scanning, XSS corpus, static check forbidding YouTube `search.list` | Semgrep / ESLint / OWASP ZAP baseline | CI + Release |
| **Load & Accessibility** | WebSocket Broadcast concurrency (3k+), API p95 latency, WCAG 2.1 AA automated + screen-reader pass | k6 / Artillery, axe-core + VoiceOver/NVDA/TalkBack | Before P1 & P3 launch |

---

## 2. Mandatory Release Verification Gates

### 2.1 RLS & Anonymous Identity Leak Suite
- [ ] User A **cannot** `SELECT`, `INSERT`, `UPDATE`, or `DELETE` User B's `notes`, `note_references`, `bible_highlights`, `bible_bookmarks`, `bible_tags`, `user_plan_progress`, `playback_progress`, `reading_progress`, `user_library`, `orders`, `entitlements`, or `notifications`.
- [ ] `admin` and `moderator` **cannot** `SELECT` another user's `notes` or `note_references`.
- [ ] Regular `member` calling `UPDATE public.users SET role = 'admin'` raises an error.
- [ ] Direct client `SELECT * FROM public.chat_messages` is denied (`permission denied`).
- [ ] Anonymous `#prayer-requests` message fetched via `GET /chat/rooms/:id/messages`, `chat_messages_public`, and received over WebSocket Broadcast contains `author_id: null`, `author_display: "Anonymous"`, and `author_avatar: null` for all other callers.
- [ ] Attempting to infer anonymous author via query filters (`author_id=eq.<uuid>`) fails or returns zero rows.
- [ ] Non-member cannot read messages or join Broadcast channel of a private fellowship group.

### 2.2 YouTube Policy & Quota Audit
- [ ] Automated grep/lint confirms zero usage of `search.list` anywhere in `workers/`.
- [ ] Simulated 50-channel sync × 4 runs/day consumes < 1,000 quota units/day (target: 240–600).
- [ ] Video player renders with zero custom overlays hiding YouTube controls or branding.
- [ ] Unavailable/deleted/unembeddable videos transition to `is_active = false` or display the fallback UI with "Open on YouTube".

### 2.3 PWA, Audio-Focus & Browser Matrix
Test every release across **Chrome (Android)**, **Safari (iOS 16+)**, **Chrome (Desktop)**, **Firefox (Desktop)**, and **Safari (macOS)**:
- [ ] Hosted audio mini-player keeps playing uninterrupted across route switches (`Home` → `Bible` → `Library` → `Notebook` → `Community`).
- [ ] Lock-screen metadata and Play/Pause/±15s controls work via Media Session API where OS supports it.
- [ ] Playing a YouTube video pauses hosted audio; resuming hosted audio pauses the YouTube video.
- [ ] Screen-off expectation notice appears on video detail screens.

### 2.4 Offline Sync & Conflict Resolution
- [ ] Airplane mode: bundled KJV & WEB load, search completes `< 200ms`, notes draft locally.
- [ ] Edit Note X offline on Device A **and** online on Device B; reconnect Device A → verify server keeps latest version **and** Device A's losing draft is saved as `"(Offline Copy)"` with zero lost text.
- [ ] Retry storm: flaky network does not duplicate `bible_highlights`, `prayer_actions`, or new `notes` (client UUID idempotency verified).

### 2.5 Paid PDF & Payment Tests (Phase 3)
- [ ] Unentitled user calling `POST /library/books/:paidId/read-session` returns `403 ENTITLEMENT_REQUIRED`.
- [ ] Signed R2 URL supports `Range: bytes=0-65535` returning `206 Partial Content`.
- [ ] Expired signed URL (simulated TTL) triggers transparent client token refresh without dropping reading page.
- [ ] Duplicate webhook delivery (`provider_tx_id`) creates exactly one `payments` row and one `entitlements` row.
- [ ] Refund webhook flips entitlement to `refunded` and blocks subsequent `read-session` calls.
- [ ] Paid PDF quote shared to Chat exceeding 500 characters is rejected or truncated per policy.

### 2.6 Performance, Load & Accessibility Targets
- [ ] Standard API p95 `< 300ms` (server-side) under sustained target load.
- [ ] Broadcast chat propagation p95 `< 500ms` with **3,000+ concurrent room connections** and **10,000 active sessions**.
- [ ] Simulated 4G audio startup p95 `< 1.5s` (warm cache), PDF first page `< 2.0s`.
- [ ] `axe-core` reports zero critical/serious violations; full keyboard traversal & screen-reader check pass for Light, High-Contrast Dark, and Sepia themes (`WCAG 2.1 AA`).
