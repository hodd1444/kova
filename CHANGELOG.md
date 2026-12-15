# Changelog

## v1.2.2 — Riot Top-Level Game Launch Fix

Download **Kova_1.2.2_x64-setup.exe** for Windows x64. Quit Kova from the tray before upgrading (or use Kova's 1-click in-app updater).

### Fixes
- **Riot Games Launch Fix (`os error 5`)**: Updated Riot game discovery to always pick each game's top-level entry executable (e.g. `VALORANT.exe`, `LeagueClient.exe`, `LoR.exe`, `2XKO.exe`) instead of Vanguard-protected inner binaries (`VALORANT-Win64-Shipping.exe`, `Game\League of Legends.exe`), and automatically heals existing entries on rescan.

## v1.2.1 — Direct Launch, Non-Steam Metadata & In-App Updater

Download **Kova_1.2.1_x64-setup.exe** for Windows x64. Quit Kova from the tray before upgrading (or use Kova's new 1-click in-app updater).

### Fixes & Improvements
- **Direct Game Executables & UAC Elevation Fix**: Stopped Riot and other launcher providers from storing store client executables (such as `RiotClientServices.exe`) as a game's `.exe`; rescans automatically heal stale entries to the direct game binary (e.g. `VALORANT-Win64-Shipping.exe` / `VALORANT.exe`), and launching elevated games now falls back cleanly to Win32 `ShellExecuteW` instead of failing with `os error 740`.
- **Non-Steam Artwork & Metadata Fallback**: Added a zero-API-key fallback via **PCGamingWiki** and **Wikipedia** so non-Steam titles (VALORANT, League of Legends, Escape from Tarkov, Battle.net/Riot/Manual games) automatically pull cover art, developer, genres, and descriptions instead of appearing blank.
- **Official In-App Updater & Topbar Update Pill**: Locked update checks strictly to `hodd1444/kova` (removed custom repository inputs), added a `/releases` fallback when `/releases/latest` is unavailable, added a top-bar update pill that appears only when an update is available or downloading, and implemented 1-click in-app installer download with live progress that launches the installer and cleanly closes Kova.

## v1.2.0 — Flatter UI & Unified Game Details

Download **Kova_1.2.0_x64-setup.exe** for Windows x64. Quit Kova from the tray before upgrading.

### UI & Visual Polish
- Flattened the entire interface while keeping Kova's Carbon / Void / Graphite + Signal Ember + Pulse Mint branding: replaced wireframe icons with solid flat-filled icons, added monochrome launcher icons in the sidebar, and reserved Signal Ember highlights strictly for primary CTAs and the 3px sidebar active indicator.
- Decluttered the Home & Library screen: removed the redundant 4-card overflow strip, duplicate inline search bar, noisy corner launcher/heart badges, and empty 0-count sidebar sources/statuses; added crisp 2px borders on banners/covers, quiet `1`–`5` quick-launch keycaps (expanding to `Alt+1–5` on hold), and unified the flat theme across the Global Spotlight Overlay.
- Improved readability and accessibility across the app: bumped text sizes and contrast, fixed button/icon/text alignment and the Now Playing clock pill, fixed native `<select>` spacing with auto-sized custom dropdowns, and added quick-jump section navigation and focus rings to Settings.
- Added a **Tags** submenu to the game right-click context menu with 1-click multi-toggle and inline tag creation.

### Unified Game Detail Page & New Tabs
- Redesigned Game Details into a full-width, theme-aware continuous surface fading seamlessly from the hero banner with a unified 5-column metric strip, hairline layout, and `scrollbar-gutter: stable` (zero tab-switch shift). Notes, Play Journal, Info, and Performance settings render cleanly as prose/tables until you click **Edit** (or press `N`).
- **Media & Clips tab**: Auto-scans **Medal.tv** (including custom clip folders from Medal settings), **Steam** screenshots, **Windows Game Bar**, **NVIDIA**, and custom folders, with an image lightbox and 1-click **Set as Banner** / **Set as Cover**.
- **Progress tab**: Per-game custom **Goals & Checklist** with completion bar (all launchers) plus Steam global achievement rarity.
- **Tweaks & Config tab**: Launch profile summary, editable tweak reminders, and an inline `.ini` / `.cfg` / `.json` config viewer & editor that automatically creates a timestamped `.kova.bak` backup before saving.
- **Patch Notes tab**: Official Steam news feed plus cross-launcher title matching and web patch-notes fallback for non-Steam games.
- **Performance tab**: Save tuned graphics preset, resolution, upscaling (DLSS/FSR/XeSS), target/avg FPS, GPU/driver, and optimization notes per game.

## v1.1.0 — Library, saves and Discord

Download **Kova_1.1.0_x64-setup.exe** for Windows x64. Quit Kova from the tray before upgrading. Back up your library using Settings → Backup .db before opening the new version, which extends the database schema.

### Changes

- Added smart collections, saved searches, duplicate review, GOG discovery, a play journal and annual summaries.
- Added save verification, restore previews, safety backups, scheduled ZIP snapshots and Ludusavi preview imports.
- Added fullscreen couch mode, launch delays, companion ordering, a ROM picker and optional portable data storage.
- Fixed a Settings crash, Steam playtime double counting on rescans, stale last-played dates and merging games with save settings.
- Added branded Discord activity, optional session and game stats, automatic updates on launcher handoff and a Refresh Discord button in the overlay.

### Discord and upgrade notes

Discord controls activity priority. If Fortnite takes over in the lobby, disable sharing for Fortnite under Discord → User Settings → Registered Games and keep global activity sharing enabled. Fortnite stats require a separate tracker export. Steam achievements require a SteamID64 and personal Web API key. See the [setup guide](https://github.com/hodd1444/kova/blob/v1.1.0/README.md#discord-activity).

The playtime fix preserves existing totals. It cannot reliably identify overlap in previously imported history.

## v1.0.0 — Initial Public Release

### Brand, Installer & UI
- Introduced the **Kova** brand identity featuring the flat coherent orange-gradient geometric `K` mark, strict two-accent **Signal Ember (`#FF5A36`) + Pulse Mint (`#2DD4BF`)** color system, and Carbon / Void / Graphite theme presets.
- Built Kova's custom stylized Windows NSIS installer (`Kova_1.0.0_x64-setup.exe`) with branded sidebar/header graphics, clean upgrade & uninstall lifecycle hooks, and `Kova.exe` main binary naming.
- Reworked Home into an adaptive Bento **Jump Back In** Spotlight Hero + Quick-Launch Dock (`Alt+1`–`Alt+9` direct launch, hold-`Alt` keycap illumination, `P` instant resume), collapsible sidebar rail (`[`), Back/Forward navigation history (`Alt+←/→` & mouse side buttons), and interactive `?` Shortcuts Cheat Sheet.
- Added standalone glassy floating Spotlight Quick-Launch overlay (`Ctrl+Alt+Space`, customizable) with smooth transitions and direct Play / Open Details actions.
- Added quick filters (**Installed**, **Playing**, **Favorites**, **Never Played**, **Recently Added**), prominent Library Favorite badges, hover-only Play buttons, launch splash with opt-in tactile chimes, and **Reduced Motion / Eco Mode**.

### Features
- Multi-launcher auto-discovery across **Steam, Epic Games, Xbox, Battle.net, Ubisoft, EA, Riot**, and custom `.exe` / `.lnk` entries (with native OS drag-and-drop import), duplicate merging, and automatic utility classification.
- Built-in zero-dependency **Discord Rich Presence** (native Windows Named Pipe IPC) with instant CDN asset rendering, automatic Steam cover artwork, playtime & AFK states, and fast auto-refresh/reconnect.
- **HowLongToBeat** completion-time estimator with local SQLite caching, batch lookup, and "Shortest to Beat" sorting.
- Launch profiles with executable/argument overrides, High Performance Windows power plan switching, and companion app lifecycle hooks.
- Save-file auto-detection, atomic versioned `.zip` snapshots with pre-restore safety backups and auto-backup on exit, clipboard `Ctrl+V` cover paste, disk storage analyzer, playtime analytics heatmap, media cache maintenance, Copy Diagnostics, and portable JSON/CSV/SQLite exports.
- Native Windows single-instance guard and silent GitHub Releases auto-update checker.

### Performance, Security & Reliability
- Pre-filtered OS/browser processes via `PROCESSENTRY32W.szExeFile`, adaptive tracker polling with `spawn_blocking`, trimmed Tokio runtime, capped SQLite page cache, lazy-created floating overlay, and WebView2-only working-set trimming when minimized to the system tray.
- Hardened Content Security Policy (CSP), scoped `asset://` protocol strictly to Kova's media cache, validated image payloads, and protected against zip-slip and CSV formula injection.
- Fixed zero-flash `--minimized` Windows autostart with live Registry / Task Manager Startup diagnostics & one-click repair in Settings.
