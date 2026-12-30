# Operations Runbook

**Related:** [SRS.md](../SRS.md) · [architecture.md](./architecture.md) · [security-and-compliance.md](./security-and-compliance.md) · [testing-and-qa.md](./testing-and-qa.md)

---

## 1. Required Environment Variables

*(Never commit real values. Maintain `.env.example` locally and store secrets in platform vaults.)*

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `PUBLIC_SUPABASE_URL` | Client & API | Supabase project endpoint |
| `PUBLIC_SUPABASE_ANON_KEY` | Client & API | Public anon key (protected by RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Backend/Worker only** | Privileged admin/worker tasks (never expose to client!) |
| `DATABASE_URL` | Worker / Migrations | Direct Postgres connection string |
| `YOUTUBE_API_KEY` | **Worker only** | YouTube Data API v3 key (HTTP/IP restricted if supported) |
| `R2_ACCOUNT_ID` / `R2_BUCKET` | **Backend/Worker only** | Cloudflare R2 storage identifier |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | **Backend/Worker only** | S3-compatible signing credentials |
| `R2_PUBLIC_CDN_BASE_URL` | Client & API | Edge CDN domain for `public/` prefix |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Client (pub) / Worker (priv) | Phase 2 Web Push signing |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | **Backend only** | Phase 3 global payments |
| `CHAPA_SECRET_KEY` / `CHAPA_WEBHOOK_SECRET` | **Backend only** | Phase 3 regional payments (if enabled per `OD-03`) |
| `SENTRY_DSN` | All | Error tracking (configured to scrub PII/diary text) |

---

## 2. CI/CD Pipeline

1. **Pull Request Checks:** Typecheck → Lint (incl. forbid `search.list`) → Secret scan → Unit tests → Supabase local DB migrations + RLS integration suite → Build.
2. **Staging Deploy (`develop` / preview branches):** Apply migrations → Deploy API/Worker → Deploy PWA → Run Playwright smoke suite.
3. **Production Deploy (`main` tag / manual approval):**
   - Verify staging green & rollback plan noted.
   - Confirm fresh DB backup exists prior to destructive schema changes (prefer expand-and-contract migrations).
   - Apply migrations → Deploy Worker & API → Deploy PWA → Monitor error/latency dashboards for 30 min.

---

## 3. Observability & Alerting Thresholds

| Signal | Warning Alert | Critical Page | Action |
| :--- | :--- | :--- | :--- |
| **API 5xx Error Rate** | > 1% for 5m | > 5% for 5m | Check recent deploy, DB pool saturation, Supabase status |
| **API Latency (p95)** | > 300ms for 10m | > 750ms for 5m | Inspect slow queries (`pg_stat_statements`), indexes |
| **YouTube Quota Used** | > 60% daily | > 80% daily | Pause manual syncs; inspect loop/pagination bug |
| **YouTube Sync Failures** | 2 consecutive runs | 4 consecutive runs / > 24h stale | Verify API key validity, quota, channel ID changes |
| **Realtime WS Disconnect Spike** | > 5% drop / 2m | > 20% drop / 2m | Check Supabase Realtime health & connection cap |
| **Payment Webhook Failures (P3)** | Any 5xx | ≥ 3 consecutive retries failing | Check signature secret, provider outage, reconcile orders |
| **Disk / DB Connections** | > 75% | > 90% | Enable/tune PgBouncer pooling or scale instance tier |

---

## 4. Incident Playbooks

### 4.1 YouTube Sync Failure or Quota Spike
1. Check `/admin/youtube/quota` and worker logs for failing channel IDs or HTTP `403 quotaExceeded`.
2. Disable automatic retry loop if a runaway pagination bug is detected (`sync_error_count` rising rapidly).
3. Cached videos remain safely servable from PostgreSQL during the outage.
4. Once resolved (or quota resets at 00:00 Pacific Time), trigger a single controlled dry-run sync before re-enabling cron.

### 4.2 Suspect Anonymous Identity Leak or RLS Issue (SEV-1)
1. **Contain immediately:** Disable affected endpoint/view or rotate access via emergency maintenance flag.
2. Verify direct `SELECT` privileges on `public.chat_messages` remain revoked from `anon`/`authenticated`.
3. Inspect recent migrations, API responses, and Realtime Broadcast payloads.
4. Ship hotfix + regression test in `testing-and-qa.md §2.1`; notify affected stakeholders transparently.

### 4.3 Payment Webhook Outage or Chargeback (Phase 3)
1. Pause checkout creation banner if provider is fully degraded.
2. Once recovered, replay missed events via provider dashboard (safe due to `provider_tx_id` idempotency).
3. For chargebacks/refunds, confirm `entitlements.status` flipped to `refunded` and invalidate any cached offline flags on next sync.

### 4.4 Severe Chat Abuse / Raid
1. Enable temporary room slow-mode / raise rate limits or disable anonymous posting in `#prayer-requests` from Admin config.
2. Issue timed mutes/bans via `/admin/sanctions` (works against anonymous authors internally).
3. Purge raid messages via bulk soft-delete; verify `admin_audit_logs` captures every action.

---

## 5. Backup, Restore & Disaster Recovery

- **PostgreSQL:** Automated daily snapshots (retained ≥ 14–30 days) + Point-in-Time Recovery (PITR) enabled in production.
  - **RPO:** ≤ 24h (MVP snapshots) / ≤ 15m (with PITR).
  - **RTO:** ≤ 4 hours.
- **Cloudflare R2:** Enable bucket versioning / lifecycle retention for `public/audio`, `public/books-free`, and `private/books-paid` so accidental overwrites/deletes are recoverable.
- **Quarterly Restore Drill:** Restore latest production snapshot into an isolated staging project, verify row counts, RLS policies, and application login, then destroy the drill copy and log drill completion date.

---

## 6. Routine Maintenance Schedule

| Cadence | Task |
| :--- | :--- |
| **Daily (automated)** | DB backup, YouTube sync (4×/day), expired session/invite cleanup, pending account-deletion purge sweep |
| **Weekly** | Review open moderation reports & SLA, check failing YouTube embeds (`embed_error_count`), review Sentry top errors |
| **Monthly** | Dependency/security updates, 30-day YouTube inactive-video prune audit, R2 storage cost check |
| **Quarterly** | Backup restore drill, RLS/permission audit, key rotation review, roadmap & `OD` reassessment |

---

## 7. Production Deployment Notes

### 7.1 First Admin Bootstrap (Supabase SQL Editor)
Because `prevent_role_escalation()` blocks role changes unless executed as `service_role` or an existing `admin`, sign up normally first, copy your `auth.users.id`, and run:
```sql
begin;
set local request.jwt.claim.role = 'service_role';
update public.users set role = 'admin' where id = '<YOUR_USER_UUID>';
commit;
```

### 7.2 Commerce API (`workers/commerce-api`)
- Build: `npm run build --workspace=@christian-hub/commerce-api`
- Start: `npm run start --workspace=@christian-hub/commerce-api` (listens on `PORT`, default `8787`)
- Health probe: `GET /health`
- Ensure `ALLOWED_ORIGINS`, `PUBLIC_WEB_URL`, `API_BASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, R2 signing credentials, and Stripe/Chapa webhook secrets are set in the host vault.

### 7.3 Web PWA Hosting (`apps/web`)
- Output directory: `apps/web/dist`
- Cloudflare Pages / Netlify automatically pick up `public/_redirects` and `public/_headers`; Vercel uses `apps/web/vercel.json`.
- Before going live, tighten the `frame-src` / `connect-src` CSP entries in `_headers` to your exact Supabase and R2 CDN domains (removing generic `https:`).
