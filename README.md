<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="Kova" width="88" />
</p>

<h1 align="center">Kova</h1>

<p align="center">
  <strong>Your PC game command center — native Rust speed, keyboard-first launching, and ultra-low background footprint.</strong>
</p>

---

## Highlights

- **Unified PC Library:** Auto-discovers installed games across **Steam, Epic Games, Xbox Game Pass, Battle.net, Ubisoft Connect, EA App, Riot, GOG**, and custom standalone `.exe` / `.lnk` titles (including native drag-and-drop import), suggesting duplicates for review and sorting utilities into *Apps & Tools*.
- **Floating Spotlight Overlay & Instant Keyboard Launch:** Summon Kova's glassy see-through Spotlight launcher over any window with `Ctrl+Alt+Space` (customizable), launch your last-played games directly with `Alt+1`–`Alt+9`, or press `P` to resume your `#1` most recently played title.
- **Native Discord Rich Presence:** Zero-dependency Windows Named Pipe IPC client broadcasting live game title, launcher, total playtime, elapsed timer, AFK pause state, and automatic Steam artwork—with fast auto-refresh and reconnection.
- **HowLongToBeat Estimates:** Built-in HLTB completion-time lookups (Main / Main+Extra / Completionist) cached locally in SQLite, with batch fetching and "Shortest to Beat" library sorting.
- **Ultra-Lightweight Playtime Tracker:** Direct Win32 process inspection with `szExeFile` pre-filtering (~85% fewer syscalls), O(1) active-PID liveness checks, AFK idle auto-pause, and WebView2 process-tree working-set trimming when minimized to the system tray.
- **Gamer's Toolbox:** Automatic save-folder detection & versioned `.zip` save snapshots (with pre-restore safety backups & auto-backup on exit), launch profiles with High Performance power-plan automation & companion apps, disk storage audit, analytics heatmap, clipboard `Ctrl+V` cover paste, and portable JSON/CSV/SQLite exports.
- **Silent Windows Autostart & Auto Update Checker:** Starts hidden in the system tray (`--minimized`) with zero window flash, built-in Registry & Task Manager Startup diagnostics, single-instance guard, and quiet GitHub Releases update notifications.

---

## Windows installation

Download the x64 setup executable from [GitHub Releases](https://github.com/hodd1444/kova/releases/latest). Before upgrading, export your library in Settings → Backup .db and quit Kova from the tray.
The app doesn't have a code-signing certificate yet, so you'll see a warning when installing the app. To bypass the warning, click on `More Info -> Install Anyway`

## Development preview

See the [implementation timeline and remaining work](TIMELINE.md). Build a separate Windows executable with `bun run tauri build --no-bundle --config src-tauri/tauri.preview.conf.json`. Quit any running Kova instance from the tray first. A normal launch uses the existing database and adds columns and tables. Export a database backup from Settings before trying a preview against your library.

For an isolated database, launch `Kova-preview.exe --portable` from a writable directory. The database, cache and default backups go in a sibling `KovaData` folder. This does not move your existing library or rewrite absolute paths. WebView storage, Windows startup preferences and shortcuts are still associated with the desktop application.

### Discord activity

Kova asks Discord to display the game title followed by “with Kova”. For example, the member list can show **Playing Fortnite with Kova**. The app header, ordering of concurrent activities and final text depend on the Discord client. The connection indicator reports Discord's reply to Kova, not what other people see.

Kova republishes when it detects a launcher handoff. To resend the current activity from the lobby, open the overlay with `Ctrl+Alt+Space` and choose **Refresh Discord**. If the game's own activity wins, go to Discord → User Settings → Registered Games and turn off sharing for the competing game. Leave activity sharing enabled for Kova. If the game has its own integration switch, disable that integration too. See [Discord activity sharing](https://support.discord.com/hc/en-us/articles/7931156448919-Activity-Sharing-on-Discord-FAQ).

**Settings → Discord Rich Presence** has separate controls for total time, session history and game stats. The last two are off by default. Session counts and best active durations exclude manually added sessions. Game stats refresh at launch and every five active minutes.

- For Steam achievements, enter your SteamID64 and save settings. Provide a personal Steam Web API key in the `KOVA_STEAM_API_KEY` environment variable before launching Kova. The key stays out of the database. Private profiles and unsupported games may return no counts. See [Steam player achievements](https://partner.steamgames.com/doc/webapi/ISteamUserStats#GetPlayerAchievements).
- For Fortnite, a separate tracker must write a UTF-8 file named `fortnite-stats.json` in the Kova data folder. Use the button in Discord settings to open the folder. The title must be Fortnite. Both numbers must be nonnegative integers. Kova ignores files over 4 KB or older than 24 hours. An example file follows.

```json
{"wins": 5, "eliminations": 24}
```

### Library, saves and controllers

- Enable GOG Galaxy in launcher settings for existing libraries. Scanning reads registered installations with an executable and launches them directly.
- Combine a smart collection with search and other filters, then choose **Save filters**. Named filters and thumbnail images are local to the WebView. **Possible duplicates** suggests titles for manual review.
- Use **Play journal** in game details for ratings, reviews, playthrough dates, milestones and session notes. Refresh artwork to populate cached publisher, release and screenshot links for existing games. Screenshots require an internet connection.
- **Couch mode** cycles through installed games in the filtered library. Use left and right, A or Enter to launch, B or Escape to exit. Standard WebView gamepads are supported. Add a ROM by selecting its emulator in Add Game, then choose a game file. Use one emulator instance at a time.
- For a [Ludusavi preview](https://github.com/mtkennerly/ludusavi/blob/master/docs/cli.md), run `ludusavi backup --preview --api -- "Game Title" | Set-Content -Encoding utf8 preview.json` in PowerShell. Choose **Ludusavi** in game details and review the files before adding them. Only existing local files for the exact title are imported. Registry entries and future files are excluded.
- Scheduled backups are disabled by default. When enabled in Settings, Kova checks due games while running, skips the active game and writes full ZIP archives. A synced backup folder can be selected. Keep the live SQLite database outside cloud-sync folders.
- The restore preview compares archive entries to current files. Check the destination paths. Files outside the snapshot are kept. Kova stages replacements and attempts rollback on write failures. Keep a separate backup for disk failures or power loss.

## Keyboard Shortcuts

Press `?` anywhere inside Kova to open the interactive shortcuts cheat sheet.

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + Alt + Space` | Summon floating Spotlight Quick-Launch overlay (global, customizable) |
| `Alt + 1` – `Alt + 9` | Direct-launch your 1st–9th most recently played game |
| Hold `Alt` | Highlight quick-launch keycaps on the Jump Back In dock |
| `P` | Resume your `#1` last-played game from Home / Last Played |
| `Alt + ←` / `Alt + →` | Navigate Back / Forward (also supports Mouse Back / Forward buttons) |
| `Ctrl + K` or `/` | Open Command Palette |
| `1` – `5` | Switch views (Home, Last Played, Analytics, Toolbox, Apps & Tools) |
| `[` | Toggle compact sidebar icon rail |
| `↑ ↓ ← →` / `H J K L` | Navigate cover grid / list |
| `Enter` / `Shift + Enter` | Open game details / Instant launch focused game |
| `Ctrl + V` | Paste custom cover art from clipboard (in Detail View) |
| `F` / `S` / `N` / `B` | Toggle favorite / Cycle status / Focus notes / Snapshot save |
| `?` | Open Keyboard & Mouse Shortcuts cheat sheet |

---

## Development & Release Build

### Prerequisites
- [Rust](https://rustup.rs/) (stable toolchain)
- [Bun](https://bun.sh/) (v1.2+)
- Windows 10/11 with WebView2 Runtime

### Commands

```bash
# Install frontend dependencies
bun install

# Run in development mode (Vite + Tauri)
bun run tauri dev

# Typecheck & build frontend only
bun run build

# Run Rust unit tests
cd src-tauri && cargo test

# Build stylized Windows release installer (NSIS setup .exe)
bun run tauri build
```

---

## License

MIT © 2026 Kova — see [LICENSE](LICENSE).
