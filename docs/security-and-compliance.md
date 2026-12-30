# Security, Privacy & Compliance Specification

**Related:** [SRS.md](../SRS.md) · [database-schema.md](./database-schema.md) · [schema.sql](./schema.sql) · [api-spec.md](./api-spec.md)

---

## 1. Security Posture & Defense-in-Depth

Christian Society Hub handles deeply sensitive personal data (private prayers, spiritual diaries, anonymous vulnerability posts, and Phase 3 purchases). Security operates across **five layers**:
1. **Transport & Edge:** TLS 1.3 only, HSTS, strict CSP, CORS allowlists, edge rate limiting.
2. **Application API:** JWT verification, role/sanction checks, input schema validation, XSS sanitization, idempotency keys.
3. **Database (Supabase PostgreSQL):** Default-deny RLS on all client-facing tables, `security_barrier` views, append-only audit triggers, column/role guards.
4. **Storage (Cloudflare R2):** Private prefix isolation (`private/books-paid/`), malware scanning via `quarantine/`, short-lived presigned URLs (≤ 15 min TTL).
5. **Client Cryptography (Phase 2 opt-in):** True passphrase-derived E2EE for sensitive diary entries, clearly separated from device-only PIN lock.

---

## 2. STRIDE Threat Model (Key Risks & Mitigations)

| Threat | Category | Risk / Impact | Mitigation |
| :--- | :--- | :--- | :--- |
| **Anonymous prayer identity leak** | Information Disclosure | Severe trust harm if API/WebSocket/RLS leaks `author_id` | Revoke direct `SELECT` on `chat_messages`; enforce `chat_messages_public` (`WITH (security_barrier = true)`); strip `author_id` before Realtime Broadcast; mask payloads in automated integration tests. |
| **Cross-user access to private notes/library** | Elevation / Info Disclosure | Diary/highlights exposure or unpaid PDF theft | Strict `owner_id = auth.uid()` RLS policies (no Admin/Mod `SELECT` on `notes`); automated RLS isolation tests for every table. |
| **Self role escalation to `moderator`/`admin`** | Elevation of Privilege | Full platform takeover | `prevent_role_escalation()` trigger blocks `users.role` edits outside `service_role` / `admin`; every role change writes `admin_audit_logs`. |
| **XSS in chat messages or rich-text notes** | Tampering / Info Disclosure | Session hijack / defacement | Structured JSON editor AST or allowlist HTML sanitization (DOMPurify) on both client render and server ingestion; strict CSP forbidding inline scripts. |
| **Paid PDF link sharing / scraping** | Info Disclosure | Revenue/publisher license loss | Signed R2 URLs expire in ≤ 15m, scoped to single key, generated only after active `entitlements` check; `Cache-Control: private, no-store`; log anomalous signing volume per user. |
| **Offline brute-force of PIN-encrypted diary** | Spoofing / Info Disclosure | 4–6 digit PINs cracked in milliseconds | **Never** encrypt cloud ciphertext directly with a raw PIN. Local PIN is UI-gate only; true E2EE requires passphrase + Argon2id/scrypt wrapping a random 256-bit data key (`ADR-0005`). |
| **Duplicate payment webhook / forged callback** | Repudiation / Tampering | Free paid books or double charges | HMAC webhook signature check, `payments.provider_tx_id` UNIQUE, `orders.idempotency_key` UNIQUE, server-side fulfillment only. |
| **Spam/abuse via anonymous prayer posts** | DoS / Tampering | Room flooding or harassment | Stricter anonymous rate limit (`3 / 10m`), automated profanity/spam checks, opaque internal sanctioning RPC for Moderators (`user_sanctions`) without exposing identity; Admin-only break-glass identity reveal logged immutably in `admin_audit_logs` (`OD-05`). |
| **Malicious PDF / audio upload by compromised admin** | Tampering | Malware distributed via CDN | Uploads land in `quarantine/` first; MIME/magic-byte check + checksum + malware scan required before promoting to `public/` or `private/`. |

---

## 3. Cryptography: Local App-Lock vs. Optional E2EE

| Aspect | Local App-Lock (`FR-AUTH-05`, P2) | Optional E2EE Diary (`FR-NOT-06`, P2) |
| :--- | :--- | :--- |
| **Purpose** | Prevent casual shoulder-surfing / unlocked-phone snooping | Prevent backend/DB administrators from reading plaintext |
| **Mechanism** | OS/WebAuthn biometric prompt or local salted PIN gate | Random 256-bit DEK wrapped by KEK derived from user passphrase via Argon2id (or scrypt fallback) |
| **Cipher** | N/A (UI gate over normal TLS/AES-256-at-rest storage) | AES-256-GCM (or XChaCha20-Poly1305) with unique nonce per record |
| **Server-Side Search (FTS)** | **Supported** | **Disabled** (`content_text = NULL`, `search_tsv = ''`); client searches decrypted cache only |
| **Password/PIN Reset** | Re-authenticate with main account to reset local lock | **Unrecoverable** without user's recovery key (explicit setup consent required) |

---

## 4. External Policy & Legal Compliance

### 4.1 YouTube ToS & Developer Policies
- No audio extraction, stream proxying, downloading, or background screen-off YouTube playback.
- Official YouTube IFrame Player API / Mobile SDK only; zero overlays concealing player branding or controls.
- Non-authorized API data (view counts, video availability) refreshed periodically; deleted, private, or unembeddable videos marked inactive/pruned within 30 days.
- No `search.list` calls in automated sync workers; quota telemetry monitored continuously.

### 4.2 Content Licensing & Copyright
- **Bible Translations:** Only public-domain translations (`KJV`, `WEB`) bundled until signed commercial API/licensing contracts exist for modern translations.
- **Audio & PDFs:** Publishing blocked unless `license_type` (`public_domain`, `creative_commons`, `publisher_licensed`) and `attribution` are populated.
- **Paid Quote Sharing:** Public chat preview cards from paid books capped at **500 characters** (`FR-INT-03`).

### 4.3 Privacy, Data Lifecycle & Account Deletion
- **Minimal Collection:** Email resides solely in `auth.users`; analytics exclude diary contents, prayer bodies, and full signed URL query strings.
- **Export (`FR-AUTH-06`):** Users can export notes, highlights, bookmarks, plan progress, and library metadata as JSON/Markdown.
- **Deletion (`FR-AUTH-06`):** Self-service deletion triggers:
  1. Immediate session revocation and sign-out.
  2. Deletion of `users` (cascading to `notes`, `note_references`, `bible_highlights`, `user_preferences`, `push_subscriptions`, `notifications`).
  3. Anonymization of retained financial/audit records where legally required (`orders.user_id` retained minimally or detached per tax law; `admin_audit_logs.actor_id SET NULL`).
  4. Hard purge within 30 days from active DB and scheduled rotation out of backups.

### 4.4 App Store & Google Play Compliance (If Native Mobile Adopted per `OD-01`)
- Paid digital books sold inside native iOS/Android builds must use platform **IAP** (or legally permitted external link rules in applicable regions).
- In-app account deletion (`FR-AUTH-06`) satisfies App Store §5.1.1(v) and Google Play Data Safety rules.
- Public community chat requires visible reporting (`FR-CHT-04`), blocking/muting controls, Terms acceptance (`FR-AUTH-07`), and documented moderation SLA.

---

## 5. Secrets Management & Incident Hygiene
- Zero secrets committed to Git (`.gitignore` excludes `.env*`; CI runs secret scanning).
- Production keys rotated at least every 6–12 months and immediately on suspected exposure.
- Distinct API keys and R2 buckets between Staging and Production.
- Security contact / vulnerability disclosure email published before public launch.
