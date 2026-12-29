# UI/UX & Accessibility Specification

**Related:** [SRS.md](../SRS.md) · [architecture.md](./architecture.md) · [api-spec.md](./api-spec.md)

---

## 1. Information Architecture & Navigation Shell

### 1.1 Global Shell
- **Mobile (< 1024px):**
  - Top header: Screen title, optional context search icon, **global quick-access Notebook icon**, and Profile/Settings avatar.
  - Persistent **Hosted Audio Mini-Player** docked directly above the bottom navigation bar whenever a hosted track is active or paused-with-queue.
  - 5-tab bottom navigation bar: **`Home`**, **`Bible`**, **`Media`**, **`Library`**, **`Community`**.
- **Tablet & Desktop (≥ 1024px):**
  - Collapsible left navigation rail (`Home`, `Bible`, `Media`, `Library`, `Community`, `Notebook`, `Settings`, plus `Admin` for authorized roles).
  - Persistent bottom playback bar with scrub control, ±15s skip, speed, sleep timer, and "Save Timestamp to Notebook".

### 1.2 Screen Map & Deep-Link Registry (`FR-INT-04`)

| Route Pattern | Screen | Key Capabilities |
| :--- | :--- | :--- |
| `/` | Home ("Today") | Verse of the Day, Featured Preaching, Continue Reading/Listening, active Reading Plan card, **Quick Prayer** button |
| `/bible/:translation/:osis` | Bible Reader | Book/chapter picker, verse actions (Highlight, Bookmark, Tag, Save to Notebook, Share Card), offline search, parallel toggle (P2), Reading Plans tab (P2) |
| `/media` | Media Hub | Segmented toggle: **Preaching & Worship (YouTube)** vs. **Audio & Playlists** |
| `/video/:id?t=:sec` | Video Detail | Official YouTube embed, Community Discussion tab, Sermon Notes tab (side-by-side ≥ 1024px; collapsible sheet < 1024px), timestamp capture |
| `/audio/:id?t=:sec` | Audio / Playlist Detail | Full-screen player expand view, queue, ±15s, speed, sleep timer, offline download toggle (P2) |
| `/library` | Bookstore & Library | **Free Classics**, **Paid Bookstore** (P3), **My Library**; filters by category/author/language |
| `/library/:bookId?page=:n` | PDF Reader | Byte-range page scrubber, TOC/bookmarks, Light/Sepia/Dark themes, zoom, quote-selection → Notebook action |
| `/community` | Rooms List | Public rooms (`#prayer-requests`, `#bible-study`, `#testimonies`, `#worship-shares`) + private fellowship groups (P2) |
| `/community/:roomId` | Room Stream | Live Broadcast feed, anonymous toggle + `"I Prayed"` button in prayer rooms, interactive card rendering, report action |
| `/notebook` & `/notebook/:id` | Spiritual Notebook | 4 templates (Sermon, Prayer, SOAP, Free), Prayer `Active`/`Answered` filter, multi-reference chips, search, optional local PIN lock / E2EE indicator |
| `/settings` | Account & Preferences | Translation, topics, timezone, reminders, notifications, offline storage meter + retry sync, sessions, data export, delete account |
| `/admin/*` | Admin & Moderation Console | Report queue, sanctions, YouTube channel whitelist & quota meter, catalog & rights CRUD, audit logs |

---

## 2. Key Interaction Flows

### 2.1 Quick Prayer Sheet (`FR-INT-01`)
Tapping **Quick Prayer** on Home opens a lightweight bottom sheet with two clear actions:
1. **Private Prayer Journal:** Creates a new `prayer` template note (`status = active`) without leaving context.
2. **Share to `#prayer-requests`:** Inline composer with `"Post Anonymously"` toggle clearly explained (*"Hidden from other members; stored internally only for safety & moderation"*).

### 2.2 YouTube Detail & Split Sermon Notes (`FR-YT-04`)
- **Desktop / Landscape Tablet (≥ 1024px):** 60% official YouTube embed + metadata on left; 40% tabbed panel (`Sermon Notes` / `Discussion`) on right.
- **Mobile (< 1024px):** Sticky 16:9 YouTube player at top; scrollable tabbed sheet (`Sermon Notes` / `Discussion`) below so the video stays visible while typing.
- **Timestamp Capture:** Tapping **`+ Timestamp`** reads `player.getCurrentTime()`, formats `[MM:SS]` (or `[HH:MM:SS]`), inserts an inline clickable link inside the editor, and attaches a `youtube_ts` row to `note_references`.
- **Policy Guard:** Never overlay buttons, watermarks, or custom skip controls on top of the YouTube player iframe.

### 2.3 Persistent Mini-Player & Audio-Focus UX (`FR-AUD-01`, `FR-AUD-03`)
- Mini-player height: `64px` (mobile), showing artwork thumbnail, title/speaker, compact progress hairline, Play/Pause, and Expand chevron.
- Starting a YouTube video automatically pauses the mini-player and shows a subtle toast: *"Paused audio sermon to play video."*
- On YouTube detail pages, a concise caption notes: *"Screen-off background listening is available for hosted audio sermons."*

### 2.4 Paid PDF Quote Selection & Excerpt Cap (`FR-LIB-04`, `FR-INT-03`)
- Selecting text in a text-based PDF opens a floating popover: **`Save to Notebook`** (stores full excerpt up to 1,000 chars privately) and **`Share to Chat`** (P2, enforces ≤ 500-char excerpt cap with live character indicator).
- Image-only/scanned PDFs disable text selection cleanly with an inline hint.

### 2.5 Notebook Lock vs. E2EE Clarity (`FR-AUTH-05`, `FR-NOT-06`)
- Setup UI visibly separates:
  - **Quick Device Lock (PIN / Biometric):** Protects the Notebook screen against casual device snooping; server search still works.
  - **End-to-End Encrypted Entry (Passphrase):** True client-side encryption; explicitly displays irreversible data-loss warning without recovery key and notes exclusion from server search.

---

## 3. Visual Themes & Readability Tokens

Three cohesive themes support long devotional reading sessions without eye strain:

| Token | Light | Dark (High-Contrast) | Sepia |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#FAF9F6` | `#0F1115` | `#F4ECD8` |
| `--bg-surface` | `#FFFFFF` | `#181C23` | `#EFE4CA` |
| `--text-primary` | `#1A1D21` | `#F3F4F6` | `#3B2F20` |
| `--text-secondary` | `#525B66` | `#B0B8C4` | `#6B5840` |
| `--accent-primary` | `#2B5B84` | `#6BA8DC` | `#7A4E2D` |
| `--status-answered` | `#1F7A4C` | `#4CD08A` | `#2B6E43` |
| `--status-warning` | `#B45309` | `#F59E0B` | `#92400E` |
| `--status-danger` | `#B91C1C` | `#F87171` | `#991B1B` |

*(Contrast ratios must be validated against WCAG 2.1 AA — minimum `4.5:1` for body text and `3:1` for large headings/UI borders.)*

**Typography:**
- UI Sans: System UI stack (or clean humanist sans subset) with tabular numerals for timestamps and counters.
- Scripture / Long-form Reading: Optional serif toggle; dynamic font scaling from `0.875rem` up to `2.0rem` (200%) with comfortable line-height (`1.6–1.8`) and max measure `65–72ch`.
- Multi-script readiness: Lazy-loaded Unicode fallback font definitions for non-Latin scripts (e.g., Ethiopic/Ge'ez) when enabled per `OD-02`.

---

## 4. Accessibility Baseline (WCAG 2.1 Level AA)

1. **Keyboard Navigation:** Complete tab order, skip-to-content link, modal focus trapping, `Escape` dismissal, and visible `2px` focus rings.
2. **Screen Readers:** Semantic landmarks (`header`, `nav`, `main`), ARIA labels on icon-only controls (`Play sermon`, `Skip forward 15 seconds`, `Open Notebook`), `aria-live="polite"` announcements for prayer-counter updates (throttled), sync state changes, and rate-limit errors.
3. **Motion Sensitivity:** Respect `prefers-reduced-motion: reduce` (disable slide/bounce transitions).
4. **Touch Targets:** Minimum `44 × 44 px` interactive target size across mobile controls.

---

## 5. Required System States

Every data-driven screen explicitly implements:
- **Loading Skeleton** (layout-matched, no jarring jumps)
- **Empty State** (friendly copy + single primary CTA, e.g., *"No highlights yet — tap any verse to highlight"*)
- **Offline State** (non-blocking slim banner indicating offline availability and queued sync count)
- **Error State** (human-readable reason, `Retry` button, and optional `request_id` for support)
