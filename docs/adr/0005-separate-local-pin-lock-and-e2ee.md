# ADR-0005: Separate Local PIN App-Lock from Passphrase-Based E2EE

- **Status:** Accepted
- **Date:** December 29, 2026

## Context
SRS v1.0 paired a 4–6 digit PIN lock with optional client-side diary encryption while simultaneously requiring full-text keyword search across notes. Encrypting cloud-stored ciphertext with a raw 4–6 digit PIN enables trivial offline brute-force cracking (10k–1M guesses), and server-side PostgreSQL FTS cannot index ciphertext.

## Decision
Explicitly separate the two features into independent controls (Phase 2):
1. **Local App-Lock (`FR-AUTH-05`):** Optional device-only PIN or biometric/WebAuthn gate protecting the Notebook UI against casual snooping. Notes continue using TLS + AES-256-at-rest storage and support full Postgres FTS.
2. **Optional E2EE Diary (`FR-NOT-06`):** True client-side encryption for users requesting zero-knowledge privacy. Uses a random 256-bit DEK wrapped by a KEK derived from a strong user passphrase (Argon2id/scrypt) + AEAD cipher (AES-256-GCM / XChaCha20-Poly1305). Stores `content_text = NULL` so server FTS excludes encrypted entries; search runs solely on decrypted client cache. Requires explicit recovery-key consent.

## Alternatives Considered
- **PIN-derived encryption key:** Rejected (insecure against database leaks).
- **Mandatory E2EE for all notes:** Rejected (breaks cross-device search, increases support lockouts and onboarding friction for typical users).

## Consequences
- Honest security guarantees with zero false cryptographic promises.
- Preserves fast server-side FTS for standard notes while offering true E2EE for users with high privacy sensitivity.
- Slight UI complexity explaining the two options, addressed directly in `docs/ui-ux-spec.md §2.5`.
