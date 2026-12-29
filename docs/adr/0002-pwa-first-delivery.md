# ADR-0002: Web PWA-First Delivery Strategy

- **Status:** Proposed (pending ratification of `OD-01`)
- **Date:** December 29, 2026

## Context
The v1.0 SRS listed `"Web PWA and/or Mobile App"`, leaving offline storage, biometric lock, background audio, and App Store/Play Store billing rules ambiguous.

## Decision
Target a **responsive Web PWA first** for Phase 1, with a formal evaluation gate prior to Phase 2/3 to decide whether to wrap or build native iOS/Android clients (e.g., Capacitor, React Native, or Flutter) based on real user retention and iOS Safari audio/storage metrics.

## Alternatives Considered
- **Native-only (Swift/Kotlin):** High dual-platform cost and slower iteration for an MVP; excludes desktop study users.
- **Cross-platform native first (Flutter/RN):** Good mobile UX, but slower web SEO/shareable deep links and forces Apple/Google IAP rules early for Phase 3 ebooks.

## Consequences
- Single codebase across mobile and desktop browsers; instant deep links and updates without app-store review delays.
- Direct web payment flexibility for Phase 3 bookstore (Stripe/Chapa).
- **Trade-offs:** iOS Safari PWA imposes stricter IndexedDB/Cache eviction limits and less reliable background audio/push than native apps; mitigated by clear UX and keeping domain/API layers platform-agnostic.
