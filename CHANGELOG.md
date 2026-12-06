# Changelog

All notable changes to **mrtcade** are documented in this file.

## [v2.4.0] — 2026-12-06

### Added
- **Hybrid Console Shelf Hub + Cinema Arcade Deck UI:** Brand-new flagship desktop layout combining a visual Game Library Hub (cover cards, play time tracking, Save Slots 1–3 hero previews, live rooms panel) with a Cinema Play Stage (slim left icon rail, frosted-glass control dock, and collapsible Cinema Focus Mode).
- **SEGA Genesis / Mega Drive Console:** Added Libretro `genesis_plus_gx` core supporting `.md`, `.gen`, and `.smd` 2-player netplay.
- **Open PS1 Archive (Internet Archive) & GBA Archive (Homebrew Hub):** Browse and launch open-source PlayStation 1 homebrew / Net Yaroze / demo discs and GBA/GBC homebrew directly inside the unified Archives modal, plus multi-emulator server custom catalog support.
- **Solo-Only Instant Rewind (`Backspace`):** Hold `Backspace` (or the dock button) to smoothly rewind up to ~15 seconds during solo play — automatically disabled online for zero desync.
- **Retro Console Bezels & Color Controls:** Choose between **Sony PVM CRT**, **GBA Handheld**, **Arcade Cabinet**, or frameless view, plus live Brightness / Contrast / Saturation sliders.
- **`Ctrl+K` Command Palette, Global Drag & Drop, Retro Avatars & Profile Backup:** Search games/archives/actions with `Ctrl+K`, drag-and-drop any ROM onto the window, pick a profile avatar, copy 1-click invite links, and export/import settings as `.json`.

## [v2.3.1] — 2026-12-03

### Added
- **Live Audio Output Device Selector:** Switch between headphones and speakers live under **Settings → Audio** (`setSinkId` across WebAudio `AudioContext` cores + Remote Play `<video>` without restarting the game).
- **9-Language Localization (TR / EN / DE / ES / FR / RU / ZH / KO / JA):** Added German, Spanish, French, Russian, Chinese, Korean, and Japanese across both the desktop client (inside **Settings → Profile** and first-launch setup) and the web portal.
- **Topbar Update Pill (`⬇ Update`):** Persistent pulsing indicator in the app top bar whenever a SHA-256 verified update is ready to apply.

### Fixed
- **EXE Auto-Updater Launch Timing:** Fixed an early polling race where `pollStatus` could stop polling while the host updater thread was still in `idle` state, and accelerated background update checks on launch.

## [v2.3.0] — 2026-12-03

### Added
- **SNES & Game Boy Advance (GBA) Consoles:** Added Libretro `snes9x` (`.sfc`, `.smc`) and `mgba` (`.gba`, `.gb`, `.gbc`) cores with native NTSC/PAL/GBA timing and Frame-0 SaveState netplay.
- **In-App Live Lobby Browser:** Browse active rooms directly inside `mrtcade.exe` under **Play with a Friend → Live Lobby** with one-click **Join** and **👁 Watch**.
- **Password-Protected Rooms & Spectator Mode:** Hosts can set an optional room password (`🔒`), and 3rd-party viewers can watch ongoing matches live at 60fps over a read-only WebRTC stream.
- **In-Game P2P Chat Overlay:** Press `T` during online play for a translucent corner chat with auto-fade and one-click quick reactions (`GG!`, `Hazırım`, `1 dk`, `Tekrar!`).
- **Save State Slots (1–5):** Persistent IndexedDB save slots with canvas thumbnail previews, `F5` quick save / `F7` quick load, and automatic Host → Guest synchronization during online play.
- **Recent & Favorites Shelf:** Pin cached games with stars and relaunch in one click without picking files again.
- **Screenshot & Video Clip Capture:** Press `F12` for instant PNG screenshots and click `●` to record `.webm` gameplay clips.
- **1P ↔ 2P Controller Swap & Gamepad Rumble:** Hosts can swap 1P/2P controller ports mid-match (`SWAP_PLAYERS`), plus Gamepad Haptics vibration support and test button.
- **Safe 2x Fast-Forward & Retro Display Filters:** Solo-only protected 2x Fast-Forward (strictly disabled online and on Flash/Web to guarantee zero desync) plus Curved CRT, Phosphor Bloom, and Classic Green LCD filters.
- **Website Changelog Tab & Unique-IP Online Counter:** Added `06 CHANGELOG` (`/guncellemeler`) on `mrtcade.online` and deduplicated the online counter by unique IP.

---

## [v2.2.0] — 2026-12-02

### Added
- **SHA-256 Verified EXE Auto-Updater:** `mrtcade.exe` checks `mrtcade.online/api/version` in the background, validates `MZ` header + SHA-256 + `MRTCADE_BUILD_EPOCH`, and applies updates seamlessly.
- **First-Launch Onboarding & Live Lobby Usernames:** Prompts for username, language, and theme on first launch; displays prominent `👤 username` badges on Live Lobby cards with live `UPDATE_NICK` sync.
- **Bilingual TR / EN App Interface:** Zero-dependency `TR | EN` switcher synced between the desktop app and web portal.
- **Full Keyboard Passthrough & Arbitrary Key Remapper:** 100+ key 1:1 passthrough for Flash/HTML5 (`REMOTE_KEY_EVENT`), unlimited custom `From → To` key remap rules + presets, customizable app hotkeys, and full keyboard/mouse binding for NES/PS1.

---

## [v2.1.0] — 2026-12-01

### Added
- **Zero-Desync 60fps Flash / Web Remote Play:** Host streams canvas + audio over WebRTC with single-authority mouse handoff and low-latency input return.
- **Built-In NES Homebrew & 100K+ Flash Archives:** Search and launch directly with peer link push (`ROM_ARCHIVE_PUSH`) and local IndexedDB cache.
- **Encrypted IP-Privacy Relay Bridge (`10.64.x.y`) & One-Click Direct P2P:** Hides real home IPs behind TURN relay or bypasses the server in one click.
- **3 Built-In Themes & `< 64 KB` Community Theme Loader:** Classic Charcoal, DualShock Gray, Metal Tactical, plus safe pure CSS/JSON community skins.
