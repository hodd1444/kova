# Changelog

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
