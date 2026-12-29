# ADR-0004: Realtime Broadcast Channels Over `postgres_changes`

- **Status:** Accepted
- **Date:** December 29, 2026

## Context
The SRS targets **10,000 concurrent active users** (with 3,000+ simultaneous chat connections). In Supabase Realtime, `postgres_changes` evaluates PostgreSQL RLS policies once per inserted row *per connected subscriber* on a single replication thread, creating severe CPU/latency bottlenecks at scale.

## Decision
Use a **Write-to-API → Persist → Broadcast** architecture:
- Clients send chat mutations (`POST`, `PATCH`, `DELETE`, `pray`) to `/api/v1`.
- The backend validates auth, membership, sanctions, rate limits, XSS, and excerpt caps, commits to PostgreSQL, reads the masked row from `chat_messages_public`, and emits a lightweight event on a **Realtime Broadcast channel** (`room:{id}`).
- Reconnecting clients catch up missed history via cursor-paginated `GET /chat/rooms/:id/messages?after=`.

## Alternatives Considered
- **`postgres_changes` subscriptions:** Simpler prototype setup, rejected due to RLS fan-out bottlenecks and risk of leaking unmasked columns if base tables are subscribed directly.
- **Self-hosted Socket.IO cluster immediately:** Adds infrastructure overhead before Phase 1 load justifies it.

## Consequences
- Scales cleanly to thousands of room subscribers with `< 500ms` p95 delivery.
- Guarantees anonymous prayer identity masking *before* messages ever leave the server.
- Slightly more backend glue code (emitting Broadcast after DB commit); mitigated by clean service helpers in the `chat` module.
