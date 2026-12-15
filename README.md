<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="Kova" width="88" />
</p>

<h1 align="center">Kova</h1>

<p align="center">
  <strong>Your PC game command center — native Rust speed, keyboard-first launching, and ultra-low background footprint.</strong>
</p>

---

## Highlights

- **Unified PC Library:** Auto-discovers installed games across **Steam, Epic Games, Xbox Game Pass, Battle.net, Ubisoft Connect, EA App, Riot**, and custom standalone `.exe` / `.lnk` titles (including native drag-and-drop import), automatically merging duplicates and sorting utilities into *Apps & Tools*.
- **Floating Spotlight Overlay & Instant Keyboard Launch:** Summon Kova's glassy see-through Spotlight launcher over any window with `Ctrl+Alt+Space` (customizable), launch your last-played games directly with `Alt+1`–`Alt+9`, or press `P` to resume your `#1` most recently played title.
- **Native Discord Rich Presence:** Zero-dependency Windows Named Pipe IPC client broadcasting live game title, launcher, total playtime, elapsed timer, AFK pause state, and automatic Steam artwork—with fast auto-refresh and reconnection.
- **HowLongToBeat Estimates:** Built-in HLTB completion-time lookups (Main / Main+Extra / Completionist) cached locally in SQLite, with batch fetching and "Shortest to Beat" library sorting.
- **Ultra-Lightweight Playtime Tracker:** Direct Win32 process inspection with `szExeFile` pre-filtering (~85% fewer syscalls), O(1) active-PID liveness checks, AFK idle auto-pause, and WebView2 process-tree working-set trimming when minimized to the system tray.
- **Gamer's Toolbox:** Automatic save-folder detection & versioned `.zip` save snapshots (with pre-restore safety backups & auto-backup on exit), launch profiles with High Performance power-plan automation & companion apps, disk storage audit, analytics heatmap, clipboard `Ctrl+V` cover paste, and portable JSON/CSV/SQLite exports.
- **Silent Windows Autostart & Auto Update Checker:** Starts hidden in the system tray (`--minimized`) with zero window flash, built-in Registry & Task Manager Startup diagnostics, single-instance guard, and quiet GitHub Releases update notifications.

---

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
