# ADR-0003: Backend YouTube Caching & Strict IFrame ToS Compliance

- **Status:** Accepted
- **Date:** December 29, 2026

## Context
YouTube Data API v3 caps free usage at **10,000 units/day**, and `search.list` costs 100 units per call. Calling YouTube directly from clients exhausts quota rapidly and leaks keys. Meanwhile, YouTube ToS prohibits audio extraction/screen-off playback and obscuring player chrome.

## Decision
1. Clients **never** call YouTube Data API v3.
2. A scheduled backend worker polls whitelisted channels every 6–12 hours using `channels.list` (cached uploads playlist ID), `playlistItems.list`, and batched `videos.list` (1 unit each). `search.list` is strictly forbidden.
3. Unavailable/deleted/unembeddable videos are marked inactive/pruned periodically (at least every 30 days) per Developer Policies.
4. Video playback uses only the official YouTube IFrame Player API (`rel=0`, no overlays concealing branding/controls), paired with automatic audio-focus pause handoff against hosted audio.

## Alternatives Considered
- **Direct client-side YouTube API calls:** Rejected (key exposure, instant quota exhaustion).
- **Audio stripping / proxy streaming:** Rejected (direct YouTube ToS violation, legal/ban risk).

## Consequences
- Estimated daily consumption is **240–600 units/day** (< 6% of free tier) for 50 channels.
- Same-channel related videos can still appear on pause/end per YouTube's post-2018 `rel=0` behavior; documented honestly in `SRS.md`.
- Screen-off listening is reserved solely for licensed hosted audio (`FR-AUD-01..07`).
