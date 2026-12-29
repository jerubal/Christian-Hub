# ADR-0001: Modular Monolith with Supabase (PostgreSQL) & Cloudflare R2

- **Status:** Accepted
- **Date:** December 29, 2026

## Context
Christian Society Hub spans seven tightly linked modules (Bible, Audio, YouTube, Chat, Library, Notebook, Admin). Microservices would multiply deployment, auth, cross-module transaction, and observability overhead for an early-stage team targeting 100k accounts / 10k concurrent users.

## Decision
Build a **modular monolith** backed by:
- **Supabase (PostgreSQL 15+):** Relational integrity, Auth, Row-Level Security (RLS), Full-Text Search (FTS), and Realtime Broadcast.
- **Cloudflare R2 + Edge CDN:** Zero-egress S3-compatible media/PDF delivery with HTTP byte-range support and short-lived presigned URLs.
- **Node.js (LTS) background worker:** Isolated process for cron sync, notifications, and media scanning.

Domain modules interact through explicit service interfaces and own distinct database tables (`docs/architecture.md §2`).

## Alternatives Considered
- **Microservices:** Rejected due to operational complexity, distributed transactions across cross-module links, and premature scaling cost.
- **NoSQL (Firestore/MongoDB):** Rejected because cross-module references, entitlements, financial ledgers, and RLS policies benefit strongly from PostgreSQL relational guarantees.
- **AWS S3 + CloudFront:** Rejected initially due to higher media egress costs compared to Cloudflare R2 for audio/PDF streaming.

## Consequences
- Faster MVP delivery, single migration history, atomic transactions for prayer counts/orders/entitlements.
- Clear module seams allow extracting chat or media workers later if scale requires it.
- Vendor coupling to Supabase Auth/Realtime is moderated by keeping business logic inside clean domain services and standard PostgreSQL DDL.
