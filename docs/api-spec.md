# API & Realtime Protocol Specification

**Base URL:** `/api/v1`  
**Transport:** HTTPS (TLS 1.3) for REST/RPC; WSS for Supabase Realtime Broadcast channels.  
**Related:** [SRS.md](../SRS.md) · [architecture.md](./architecture.md) · [database-schema.md](./database-schema.md)

---

## 1. Conventions

### 1.1 Authentication
- Authenticated requests pass `Authorization: Bearer <supabase_jwt>`.
- Public (`Guest`) endpoints work without a token and return only public/published data.
- Role-restricted endpoints enforce `member` / `moderator` / `admin` checks server-side in addition to RLS.

### 1.2 Standard Response & Error Envelope
Paginated list response:
```json
{
  "data": [],
  "page": {
    "next_cursor": "eyJjcmVhdGVkX2F0IjoiMjAyNi0xMi0yOVQxODowMDowMFoifQ==",
    "has_more": true
  },
  "request_id": "req_01J..."
}
```

Error response:
```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many messages sent. Please wait before trying again.",
    "details": { "retry_after_sec": 18 }
  },
  "request_id": "req_01J..."
}
```

| HTTP Status | Common `error.code` Values |
| :--- | :--- |
| `400` | `VALIDATION_ERROR`, `INVALID_OSIS_RANGE`, `QUOTE_TOO_LONG` |
| `401` | `UNAUTHENTICATED`, `EMAIL_UNVERIFIED` |
| `403` | `FORBIDDEN`, `ENTITLEMENT_REQUIRED`, `USER_SANCTIONED` |
| `404` | `NOT_FOUND` |
| `409` | `VERSION_CONFLICT`, `DUPLICATE_IDEMPOTENCY_KEY` |
| `429` | `RATE_LIMITED` (includes `Retry-After` header) |
| `500` | `INTERNAL_ERROR` |

### 1.3 Idempotency & Concurrency
- Financial endpoints (`POST /orders`) and retryable offline writes accept `Idempotency-Key: <uuid>` (or client-generated entity `id`).
- Editable note updates (`PUT /notes/:id`) support `If-Match: "<version>"` returning `409 VERSION_CONFLICT` with the latest server row so clients preserve offline edits as conflict copies (`architecture.md §8`).

### 1.4 Rate Limits (Baseline)
| Scope | Limit |
| :--- | :--- |
| Public reads (`Guest` / `Member`) | 120 req / min per IP |
| Authenticated standard API | 180 req / min per user |
| Chat message POST | 10 msgs / 30s per user |
| Anonymous `#prayer-requests` POST | 3 posts / 10m per user |
| Password reset / auth attempts | 5 req / 15m per IP+email |

---

## 2. Endpoint Summary

### 2.1 Auth, Profile & Lifecycle (`auth`)
| Method | Path | Auth | Phase | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/me` | Member | P1 | Returns profile, role, `user_preferences`, and active sanction status |
| `PATCH` | `/me` | Member | P1 | Update `display_name`, `avatar_url` (never `role`) |
| `PUT` | `/me/preferences` | Member | P1 | Update translation, topics, IANA timezone, reminder time, notification prefs |
| `POST` | `/me/accept-terms` | Member | P1 | Record `terms_version` acceptance |
| `GET` | `/me/sessions` | Member | P1 | List active devices/sessions |
| `DELETE` | `/me/sessions/:id` | Member | P1 | Revoke a session |
| `POST` | `/me/export` | Member | P1 | Trigger downloadable JSON/Markdown export of personal data |
| `DELETE` | `/me` | Member | P1 | Self-service account deletion (requires recent auth + confirmation phrase) |

### 2.2 Dashboard (`dashboard`)
| Method | Path | Auth | Phase | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/today` | Guest/Member | P1 | Aggregated Verse of the Day, Featured Preaching, and (if authenticated) Continue Reading/Listening + active Reading Plan |

### 2.3 Bible & Reading Plans (`bible`)
| Method | Path | Auth | Phase | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/bible/translations` | Guest | P1 | Active translations with `bundle_version` & offline download URL |
| `GET` | `/bible/search?q=&translation=&book=` | Guest | P1 | Online Postgres FTS fallback with match highlights (`< 300ms` p95) |
| `GET` | `/bible/highlights` | Member | P1 | List user highlights (filterable by `osis_prefix`, `tag_id`, `color`) |
| `POST` | `/bible/highlights` | Member | P1 | Create/upsert highlight (client UUID supported) |
| `DELETE` | `/bible/highlights/:id` | Member | P1 | Delete highlight |
| `POST` | `/bible/bookmarks` / `DELETE /bible/bookmarks/:id` | Member | P1 | Manage bookmarks |
| `GET/POST/DELETE` | `/bible/tags` | Member | P1 | Manage topical tags & attach to highlights |
| `GET` | `/plans` | Guest | P2 | List published Reading Plans |
| `POST` | `/plans/:id/enroll` | Member | P2 | Enroll in plan |
| `POST` | `/plans/:id/days/:day/complete` | Member | P2 | Mark day complete; recomputes streak in user's timezone |

### 2.4 Audio Player & Playlists (`audio`)
| Method | Path | Auth | Phase | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/audio/tracks?category=&cursor=` | Guest | P1 | List published tracks with CDN stream URLs & artwork |
| `GET` | `/audio/playlists?scope=curated\|mine` | Guest/Member | P1 | Browse curated or personal playlists |
| `POST/PATCH/DELETE` | `/audio/playlists/:id?` | Member | P1 | CRUD personal playlists and track ordering |
| `PUT` | `/audio/progress/:trackId` | Member | P1 | Persist `{ position_sec, playback_rate, completed }` |
| `GET` | `/audio/tracks/:id/offline-license` | Member | P2 | Confirm active license/checksum before offline download |

### 2.5 YouTube Curated Feeds (`youtube`)
| Method | Path | Auth | Phase | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/videos?feed=daily_fresh\|most_watched\|worship\|short_clip&topic=&channel_id=&cursor=` | Guest | P1 | Paginated cached YouTube video catalog |
| `GET` | `/videos/:id` | Guest | P1 | Video detail + channel info + native discussion room ID |
| `POST` | `/videos/:id/embed-error` | Member/Guest | P1 | Report playback/embed failure (rate-limited telemetry for admin review) |

### 2.6 Community Chat & Prayer (`chat`)
| Method | Path | Auth | Phase | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/chat/rooms` | Member | P1 | List accessible public rooms + joined private groups with unread counts |
| `POST` | `/chat/rooms` | Member | P2 | Create invite-only private fellowship group |
| `POST` | `/chat/rooms/:id/invites` | Owner/Admin | P2 | Generate single-shown invite code/link (`max_uses`, `expires_at`) |
| `POST` | `/chat/invites/join` | Member | P2 | Join private group using invite code (hashed lookup) |
| `GET` | `/chat/rooms/:id/messages?before=&after=&limit=50` | Member | P1 | Read via `chat_messages_public` (masks `author_id` when anonymous) |
| `POST` | `/chat/rooms/:id/messages` | Member | P1 | Validate sanction/rate-limit/XSS/quote cap, persist, broadcast `message.created` |
| `PATCH` | `/chat/messages/:id` | Author | P1 | Edit own message within 15-minute window |
| `DELETE` | `/chat/messages/:id` | Author/Mod/Admin | P1 | Soft-delete message; broadcasts `message.deleted` |
| `POST` | `/chat/messages/:id/pray` | Member | P1 | Toggle `"I Prayed"` count atomically; broadcasts `prayer.updated` |
| `POST` | `/chat/messages/:id/report` | Member | P1 | Submit report (`reason_code`, `notes`) |

**Example `POST /chat/rooms/:id/messages` Request (Anonymous Prayer + Verse Card):**
```json
{
  "client_temp_id": "tmp_01JXYZ",
  "body": "Please pray for my family during this transition.",
  "is_anonymous": true,
  "card_type": "bible_verse",
  "card_payload": {
    "translation": "WEB",
    "osis_range": "PHP.4.6-7",
    "excerpt": "In nothing be anxious, but in everything, by prayer and petition..."
  }
}
```

### 2.7 Library & Bookstore (`library`)
| Method | Path | Auth | Phase | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/library/books?tier=free\|paid\|all&category=&q=&cursor=` | Guest | P1 | Browse Free Classics and Paid Bookstore catalog |
| `GET` | `/library/books/:id` | Guest | P1 | Book detail, text-layer flag, preview URL, user entitlement status |
| `POST` | `/library/me/books/:id` | Member | P1 | Add free book to personal library |
| `POST` | `/library/books/:id/read-session` | Member | P1/P3 | Free books: CDN URL; Paid books: verifies `entitlements`, returns 15-min R2 presigned URL (`expires_at`) |
| `PUT` | `/library/progress/:bookId` | Member | P1 | Sync `{ last_read_page, bookmarks }` |
| `POST` | `/orders` | Member | P3 | Create paid order (`Idempotency-Key` required) and return checkout session URL |
| `GET` | `/me/orders` | Member | P3 | Order history & receipts |
| `POST` | `/webhooks/payments/:provider` | Provider Sig | P3 | Signature-verified webhook (`stripe`/`chapa`) for fulfillment & refund revocation |

### 2.8 Spiritual Notebook (`notes`)
| Method | Path | Auth | Phase | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/notes?template=&prayer_status=&q=&ref_target=&cursor=` | Member | P1 | List/search owner notes (FTS ignores `is_encrypted = true` rows) |
| `GET` | `/notes/:id` | Member | P1 | Fetch note + linked `note_references[]` |
| `POST` | `/notes` | Member | P1 | Create note + optional initial `references[]` (client UUID allowed) |
| `PUT` | `/notes/:id` | Member | P1 | Update note with `If-Match: "<version>"` optimistic lock |
| `DELETE` | `/notes/:id` | Member | P1 | Soft-delete note |
| `POST` | `/notes/:id/references` | Member | P1 | Attach Bible verse, audio/video timestamp, or PDF quote |
| `DELETE` | `/notes/:id/references/:refId` | Member | P1 | Detach reference |

### 2.9 Notifications (`notifications`, Phase 2)
| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/notifications?unread_only=` | Member | Paginated inbox |
| `POST` | `/notifications/:id/read` / `/read-all` | Member | Mark notifications read |
| `POST` | `/notifications/push-subscriptions` | Member | Register Web Push / FCM / APNs token |
| `DELETE` | `/notifications/push-subscriptions/:id` | Member | Remove device push subscription |

### 2.10 Administration & Moderation (`admin`)
| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/admin/reports?status=open` | Mod/Admin | Moderation report queue (anonymous IDs masked per `OD-05`) |
| `POST` | `/admin/reports/:id/resolve` | Mod/Admin | Resolve/dismiss report + optional delete/mute/ban action |
| `POST` | `/admin/sanctions` | Mod/Admin | Issue timed mute or permanent ban |
| `DELETE` | `/admin/sanctions/:id` | Mod/Admin | Lift sanction early |
| `CRUD` | `/admin/youtube/channels` | Admin | Manage channel whitelist + `POST /:id/sync` manual sync trigger |
| `GET` | `/admin/youtube/quota` | Admin | Quota telemetry & failing channels |
| `PATCH` | `/admin/youtube/videos/:id` | Admin | Override category or `hidden_by_admin` |
| `POST` | `/admin/media/upload-url` | Admin | Issue presigned PUT URL into `quarantine/` prefix |
| `CRUD` | `/admin/audio`, `/admin/playlists`, `/admin/books`, `/admin/plans` | Admin | Publish curated content (requires rights/licensing fields) |
| `PATCH` | `/admin/users/:id/role` | Admin | Promote/demote user role (audit-logged) |
| `POST` | `/admin/orders/:id/refund` | Admin | Trigger refund & revoke book entitlement |
| `GET` | `/admin/audit-logs` | Admin | Filter immutable `admin_audit_logs` |

---

## 3. WebSocket Realtime Broadcast Protocol

**Channel naming:** `room:{room_id}` (private rooms require signed Supabase Realtime authorization token verifying `chat_room_members`).

**Server-emitted events only** (clients write via REST API, never broadcasting untrusted raw payloads directly):

| Event Name | Payload | Notes |
| :--- | :--- | :--- |
| `message.created` | Safe row from `chat_messages_public` + `client_temp_id` | Never contains `author_id` when `is_anonymous = true` |
| `message.updated` | `{ id, room_id, body, edited_at }` | Emitted on edits within 15m window |
| `message.deleted` | `{ id, room_id }` | Clients remove/replace message with tombstone |
| `prayer.updated` | `{ id, room_id, prayer_count }` | Aggregate count only; zero voter PII |
| `room.sanction_applied` | Sent on private user channel `user:{id}` | Notifies muted/banned user of duration & reason |
