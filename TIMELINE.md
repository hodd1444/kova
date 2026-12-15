# Kova v1.1.0 timeline

Windows · 15 December 2026

Steps 1–10 describe the work included in v1.1.0. The remaining estimates are planning ranges.

## Preview follow-up

- Settings crashed when its loading screen switched to the full view. The new React test reproduced the failure and now passes through reopening Settings.
- Kova republishes activity on a detected game process handoff. The overlay offers **Refresh Discord** during an active session. Reconnect waits for the worker result. A simulated Fortnite overlay test checks reconnect and error feedback.
- Live Fortnite lobby priority remains unverified. A launcher handoff and a lobby transition are separate events. Discord may still show the game's own activity first.

## Implementation order

| Step | Milestone | Work in this release | Verification |
|---|---|---|---|
| 01 | Discord | Game title with Kova branding, active minute updates, AFK, acknowledgement checks, opt-in session count and longest session, Steam achievements and Fortnite file import | Payload and parser tests passed. Live Discord priority depends on the client. |
| 02 | Save safety | Reject incomplete snapshots, validate configured destinations, stage and compare files, require a safety copy before overwrites, attempt rollback on failure | Temporary-file tests passed for a round trip, missing paths, failed safety copy, changed roots and damaged archive. |
| 03 | Tracking | Reconcile Steam totals per provider, preserve provider recency when deleting sessions, unify exit handling, detect missing single-source installs with reachable parents | Rescan, recency and offline-parent tests passed. Live process handoffs need checking. |
| 04 | Testing | Windows CI for Rust, Bun and the Vite build | 31 Rust tests and 10 Bun tests passed locally. Hosted workflow has not run. |
| 05 | Library | GOG registry discovery, five smart filters, named searches, thumbnail artwork, sorting, duplicate review and safer merges | Collection tests and merge tests passed. GOG launch needs a registered game. |
| 06 | History | Edit metadata, cache Steam publisher and release info, show screenshot links, save ratings, reviews, session notes, completion dates and milestones | Journal merge tested. Online artwork and the analytics UI need visual checks. |
| 07 | Backups | Ludusavi JSON preview import, restore comparison, configurable exit threshold, optional scheduling, synced-folder support and safer SQLite export | Import, due-date query and replacement export tests passed. Full scheduled run pending. |
| 08 | Controls | Fullscreen couch mode, standard gamepad and keyboard controls, ordered companion apps, launch delays, working directory, overlay session summary | Typechecked and compiled. Controller and tray behavior need live checks. |
| 09 | Portability | Portable data directory, manual ROM picker with emulator launch preference, Steam achievement counts | Separate database path implemented. No cross-device synchronization service. |
| 10 | Engineering | Split SQLite functions into six modules and load views, modals and overlay separately. Added a distinct preview build target. | Production frontend and Kova-preview.exe built. Largest JS chunk 241.79 KB. Two Clippy argument-count warnings remain. |

## Next release gates

The estimates below are planning ranges in developer working days. They are not deadlines or scheduled automations.

| Order | Estimate | Remaining work | Completion check |
|---|---|---|---|
| 11 · Windows validation | 2–4 days | Try a copy of an existing database, GOG, controller input, tray launch, backup schedule, Discord with Fortnite and a Steam game | Verify what a second Discord account sees. Confirm native and Kova activity settings. Check for duplicate sessions and failed restores. |
| 12 · Reliability | 3–6 days | Handle missing installations across merged providers, overlapping accounts and active rescan timing. Add power-loss recovery and preview destination remapping. | Exercise suspended disks, interrupted writes, stale paths and provider changes in fixtures. |
| 13 · Library and history | 4–8 days | Expand the rule editor and layouts, support explicit metadata match selection and offline screenshot caching, and add a calendar with session drilldown | Verify keyboard navigation, large libraries and offline browsing. |
| 14 · Backup portability | 8–15 days | Versioned incremental archives, snapshot-to-snapshot comparisons, portable migration with path remapping and automatic Ludusavi discovery | Restore complete chains after retention and validate migration on a second machine. |
| 15 · Game profiles | 6–12 days | Per-game audio devices, display and refresh-rate switching, configurable overlay widgets, and deeper mod manager support | Restore Windows settings on exit and failed launches. |
| 16 · Platform work | Separate design and estimates | Provider plug-ins, cloud account and conflict resolution, full achievement history, Linux and Steam Deck | Select service and privacy model, test multiple devices and qualify platform-specific launchers. |
| 17 · Engineering | 5–10 days | Split command and Zustand modules, shared controls, generated bindings, interactive component tests, virtualization and benchmarks | Record cold start, overlay latency, idle CPU, memory, full initial download and 1,000-game filtering results. |

## Behavior worth checking

- [Discord setup and tracker format](README.md#discord-activity) explains the optional settings. The tracker file supplies aggregate values only. Kova does not collect native Fortnite match data. Discord controls the activity order.
- Steam reconciliation applies on future scans. Existing inflated values are preserved because the original overlap cannot be determined reliably.
- Restore leaves unrelated files intact and requires free space for staging and backups. It does not guarantee atomic recovery from a machine crash.
- Scheduled backups are full ZIP files. Synced folders use the service already installed on the PC.
- An existing Kova instance must exit before opening the preview. [Preview instructions](README.md#development-preview) explain isolated testing.
