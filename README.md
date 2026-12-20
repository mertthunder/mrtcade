<p align="center">
  <img src="./docs/assets/banner.jpg" alt="mrtcade — Classic Games · Modern P2P Link" width="100%" />
</p>

<p align="center">
  <a href="https://mrtcade.online"><img src="https://img.shields.io/badge/website-mrtcade.online-ff6a2b?style=flat-square" alt="Website" /></a>
  <a href="https://github.com/mertthunder/mrtcade/releases"><img src="https://img.shields.io/badge/release-v3.1.0-a3e36b?style=flat-square&labelColor=1e1d1b" alt="Release v3.1.0" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-1e1d1b?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/platforms-Windows%20(Rust%20%2B%20EXE)%20%C2%B7%20Linux%20%C2%B7%20Android%20APK%20%C2%B7%20Web-1e1d1b?style=flat-square" alt="Platforms" />
  <img src="https://img.shields.io/badge/consoles-NES%20%C2%B7%20SNES%20%C2%B7%20GBA%20%C2%B7%20SEGA%20%C2%B7%20PS1%20%C2%B7%20Flash-2b2926?style=flat-square" alt="Consoles" />
  <img src="https://img.shields.io/badge/languages-9%20(TR%20EN%20DE%20ES%20FR%20RU%20ZH%20KO%20JA)-3178c6?style=flat-square" alt="Languages" />
  <a href="https://buymeacoffee.com/mertthunder"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?style=flat-square&logo=buy-me-a-coffee&logoColor=black" alt="Buy Me a Coffee" /></a>
</p>

<h3 align="center">Classic games. Zero-desync P2P netplay. Windows, Android &amp; Web.</h3>

<p align="center">
  <strong>Play &amp; Download:</strong> <a href="https://mrtcade.online">https://mrtcade.online</a> ·
  <a href="https://github.com/mertthunder/mrtcade/releases">Releases (Rust Desktop &amp; Android APK)</a>
</p>

<p align="center">
  <strong>mrtcade</strong> is an open-source, cross-platform <strong>WebRTC P2P retro &amp; Flash netplay</strong> deck for playing <strong>NES</strong>, <strong>SNES</strong>, <strong>GBA</strong>, <strong>SEGA Mega Drive</strong>, <strong>PlayStation (PS1)</strong>, <strong>Flash (<code>.swf</code>)</strong>, and <strong>HTML5</strong> games together with friends — featuring a console-grade <strong>Big Picture TV Mode</strong>, <strong>PlayStation-style <code>Shift+Tab</code> Control Center</strong>, native <strong>Rust (Tauri v2)</strong> desktop build, and <strong>Android APK</strong> with ergonomic multi-touch controls.
</p>

---

## Platforms & Cross-Platform Play

Every build connects to the same live lobbies and supports full **cross-platform netplay** (Windows ↔ Android ↔ Browser):

| Build | Channel | Runtime | Highlights |
| :--- | :--- | :--- | :--- |
| **Portable Windows EXE** (`mrtcade.exe`) | Stable v3.1.0 | Lightweight C# Loopback Host | Zero-install single executable (`~2.2 MB`), **mrtcade Station** unified launcher, instant fullscreen Big Picture, Discord Rich Presence, PC ↔ Tablet Remote Play (Experimental) |
| **Native Rust Desktop** (`mrtcade-rust.exe`) | Stable v3.1.0 | Rust + Tauri v2 + WebView2 | Standalone native Rust binary (`~5.0 MB`) with GPU-native DXGI Desktop Duplication & WASAPI audio capture, instant fullscreen Big Picture boot, and anti-junk Root Scanner |
| **Android APK** (`mrtcade.apk`) | Stable v3.1.0 | Capacitor Native Android | Upgraded 8-way slide D-Pad & 5 customizable Flash touch presets, Bluetooth DualSense support, native emulator launching (25+ emulators), mobile Big Picture, and Remote Play |
| **Linux Desktop** (`.AppImage` / `.deb`) | Stable v3.1.0 | Rust + Tauri v2 + WebKitGTK | Automated GitHub Actions Linux build (`x86_64`) plus instant Browser PWA at `https://mrtcade.online/play/` |
| **Self-Host Server GUI** (`mrtcade-server.exe` / `server-gui/`) | Open Source | Native Windows GUI + Node/Docker | Run your own private P2P signaling relay, Remote Play broker, custom ROM library keys (`key@host`), and friends hub |

---

## What's New in v3.1.0 (Unified Stable Release)

- **Unified Stable Release & Self-Host Server GUI (`mrtcade-server.exe` + `server-gui/`):** All official builds are now unified on the single Stable `v3.1.0` channel (with clear in-app notices on experimental features), joined by a zero-setup standalone Windows Server GUI executable and Node/Docker self-host package.
- **Deterministic Sync Spectator Mode:** Spectating **NES, SNES, GBA, Mega Drive, and PS1** lobbies synchronizes live save-states and frame-by-frame inputs over a WebRTC DataChannel so spectators run the game locally at native 60 FPS (with automatic video fallback for Flash games).
- **PC ↔ Tablet Remote Play Overhaul *(Experimental)*:** Zero-gesture-deadlock Windows WASAPI Loopback PCM audio streamed over a dedicated DataChannel directly to the tablet, GPU-native DXGI Desktop Duplication capture, Ultra-Low-Latency Direct single-encode video transport, bidirectional PC ↔ Tablet library sync, Xbox / KB+Mouse / Keyboard input modes, and live Resolution / FPS / Bitrate / Audio controls.
- **Instant True Fullscreen Big Picture Boot:** Fixed startup window flashing across Windows EXE, Native Rust, Android, and Browser when *Always Start in Big Picture* is enabled.
- **Interactive 60fps SVG Controller Visualizer & Android Bluetooth DualSense:** Pick your controller (**PS5 DualSense**, DualShock 4, Xbox, Switch Pro, or Retro Arcade) in Settings → Pad to test live sticks, deadzones, buttons, and analog triggers across every platform, with Android Bluetooth DualSense HAT normalization.
- **Upgraded Android Flash Touch Controls:** True 8-way slide D-Pad with diagonal tracking, 5 presets (Platformer, WASD, Arena, Mouse, Mini Keys), quick Enter/Pause/Esc pills, and a live Edit Mode to drag clusters and adjust scale & opacity.
- **Core Stability Promotions, Public Player Search & 2FA Resend:** **NES, SNES, GBA, Mega Drive, and Flash** are now Stable; **PlayStation 1** is Early Beta; **PS2 & Xbox** are listed under Planned. Added guest-accessible Public Player Search across web & app (`Ctrl+K`) and a 2FA Resend Email fallback with 30s cooldown.

## Previous Highlights (v3.0.0) & Core Features

### Steam-Style Animated Profiles, GIF Cropper & Zero-Storage P2P Chat
- **Animated Profile Showcases:** Full 2-column player profiles with 60fps Canvas banner scenes (8-Bit Sakura Fall, Aurora Ribbons, Starfield Meteors, Cyber Rain), **Procedural Animated PFP Outline Generator** (with Randomize), Supporter animated backgrounds/frames, Favorite Game Showcase, Trophy progress, Recent Rooms, and clickable Friends preview.
- **Discord-Style Animated GIF Crop & Zoom Studio:** Upload animated GIFs for Avatars (all users) and Banners/Backgrounds (Supporters) with live drag-to-pan and zoom framing while preserving 100% of GIF animation frames.
- **Slide-Over Friends Drawer & Zero-Server P2P Chat (`Ctrl+Shift+F`):** Right-side Friends sidebar across Desktop, Big Picture, and Shift+Tab with direct DTLS-encrypted WebRTC DataChannel chat (zero messages stored on the server) and 1-click Room Invites.
- **Direct-P2P Matchmaking + 10s Telemetry Heartbeat:** Pick Direct P2P (lowest ping & best NES/Flash 60 FPS) or Relay Protected (hide IP) on room start while preserving Live Lobby, Friends Join, and accurate playtime tracking.
- **DualSense Bluetooth & Controller Settings Navigation:** Automatic HID normalizer for PS5 DualSense / PS4 DualShock 4 over Windows Bluetooth plus full gamepad navigation inside Desktop & Big Picture Settings.
- **11 Built-In App UI Themes:** Classic Charcoal, DualShock Gray, Metal Tactical, Signal Ember, Midnight Cobalt, Cyber Synthwave, Emerald Arcade, Crimson Neon, Sakura Twilight, Aurora Borealis, and Trophy Gold.

### mrtcade Station — Unified Game & Emulator Launcher
- **Single Root Folder Layout:** Set one Root Folder (e.g. `D:\mrtcade-station`) and auto-create/discover `roms/<console>` folders plus an embedded `emulators/` directory for portable binaries.
- **1-Click External Emulators & Steam:** Auto-detects **PCSX2, RPCS3, DuckStation, Dolphin, PPSSPP, Cemu, Ryujinx, Xenia, RetroArch, and Steam**, plus lets you add unlimited **Custom Systems & RetroArch `.dll` Cores** (`{core}` / `{rom}` CLI templates).
- **Zero-Conflict Handoff:** Suspends Big Picture gamepad polling and background video while an external emulator runs, tracks playtime automatically, updates Discord Rich Presence, and refocuses mrtcade when you exit.

### Big Picture (TV Arcade Mode) & `Shift+Tab` Control Center
- **10-Foot Console Experience (`F10` / Always-Start Fullscreen):** True native fullscreen boot with **10 built-in opening effects** (Neon Core, 8-Bit Sakura Fall, Hero Title Card, Digital Rain, Starfield Warp, Monolith, Arcade Coin-Op, Cyber Horizon, CRT Warmup, Instant Snap) + an **open-source JSON Intro SDK** (`community-intros/`), custom monochrome SVG icons (zero OS emojis), and laptop + XInput gamepad battery HUD.
- **Full-Bleed Cinema Gameplay & Working Retro Shaders:** Edge-to-edge scaling (`4:3`, native, stretch) with **Retro Video Filters** (CRT Curve, RGB Phosphor Grille, Game Boy Dot-Matrix LCD), **CRT Scanlines**, and **Screen Bezels** (Sony PVM-20M4U, GBA Handheld, Arcade Cabinet).
- **PlayStation-Style In-Game Overlay (`Shift+Tab` or `L1+R1+Start`):** Frosted glass slide-over Control Center for instant Save Slots, live volume, filters, bezels, aspect ratio, Room/Netplay drawer, screenshots, and clean return to Big Picture.
- **Embedded Theme-Matched Settings:** Full console Settings rail embedded right inside Big Picture (including Account/2FA, Friends, Library Keys, Storage Manager, and Station & Emulators) matching every theme.

### 6 Platforms · Zero-Desync Netplay
- **NES:** Instant JSNES engine with optional Libretro FCEUmm WASM core, Frame-0 `retro_serialize` state sync, and Rollback / Lockstep netcode.
- **SNES · GBA · SEGA · PlayStation (PS1):** Libretro WASM cores (`snes9x`, `mgba`, `genesis_plus_gx`, `pcsx_rearmed`) supporting `.sfc/.smc`, `.gba`, `.md/.gen`, and `.chd/.pbp/.bin/.iso` disc images with compressed savestate handshakes.
- **Flash (`.swf`) & HTML5:** Ruffle WASM + **Zero-Desync 60fps WebRTC Host Stream** with single-authority mouse handoff (Ghost Cursor + Click Latch), plus classic deterministic Lockstep + Seed mode.
- **Clean Lifecycle & Context Isolation:** Returning to the main menu immediately halts emulation, audio contexts, recordings, and P2P streams and resets the `<canvas>` so switching between 2D and WebGL cores never overlaps or glitches.

### Box-Art Library, Save Slots & Built-In Archives
- **3:4 Poster Box-Art Deck:** Console-inspired library cards, featured hero showcase, and `Ctrl+K` instant command/search palette.
- **Visual Save Slots (1–5):** Quick save (`F5`) / quick load (`F7`) plus 5 thumbnail slots stored locally in IndexedDB; loading a slot as Host automatically syncs the state to your peer.
- **Curated & Open Archives:** Built-in **mrtcade Curated Catalog** (with Google Drive smart ROM caching), **NES & GBA Homebrew Hub**, **PS1 Open Discs**, and **100,000+ Flash Archive** titles — with automatic peer link push (`ROM_ARCHIVE_PUSH`) and SHA-256 verification.

### Privacy-First Networking, Library Keys, Discord RPC & Localization
- **Encrypted IP Privacy Relay or Direct P2P:** Hide your home IP behind virtual relay networking (`10.64.x.y`), or flip **"Bypass Server · Direct P2P"** in one click.
- **P2P File Transfer Privacy (`Auto-send game file to peer`):** Disable automatic local ROM sharing when hosting so guests simply pick their own SHA-256 matching copy.
- **Custom Library Keys & Open-Source Relay (`community-relay/`):** Mount custom catalogs or self-hosted community library relays via `key@host` using the open `mrtcade-library/v1` protocol.
- **Native Discord Rich Presence & Social:** Built-in Windows IPC Rich Presence (App ID `1581706896971145269`), `mrtcade.online` accounts with Email 2FA, Friends list, Trophies, Room History, live spectator streaming, P2P chat, and WebM clip recording.
- **9 Languages Everywhere (Verified 100% Parity):** Full UI, Settings, Station, and Big Picture translations for **Türkçe, English, Deutsch, Español, Français, Русский, 中文, 한국어, and 日本語** verified via `node scripts/check-i18n.mjs`.

---

## Built-In Themes & Community Skins (`< 64 KB`)

<p align="center">
  <img src="./docs/assets/themes-showcase.jpg" alt="mrtcade Built-In Themes: Classic Charcoal, DualShock Gray, Metal Tactical" width="100%" />
</p>

Ships with **Classic Charcoal**, **DualShock Gray**, and **Metal Tactical**, plus a sandboxed pure CSS/JSON community theme loader (`< 64 KB`, zero JavaScript or external requests). See [themes/README.md](./themes/README.md) to craft and submit your own skin.

---

## Netplay Architecture

```mermaid
flowchart LR
  H["Host (Rust · EXE · APK · Web)"] -->|SHA-256 Check / Archive Link Push| G["Guest (Rust · EXE · APK · Web)"]
  H -->|NES · SNES · GBA · SEGA · PS1: Frame-0 State + Rollback/Lockstep| T["WebRTC DataChannel"]
  H -->|Flash & HTML5: 60fps Canvas+Audio Host Stream| M["WebRTC MediaStream"]
  T <-->|Encrypted TURN Relay or Direct P2P| G
  M -->|Zero-Desync Video/Audio| G
  G -->|Low-Latency Keys, Gamepad & Mouse| H
```

---

## Quick Start (Development)

```bash
# 1. Install dependencies
npm install

# 2. Start Vite dev server
npm run dev

# 3. Build web bundle (mrtcade.html) + portable Windows EXE (mrtcade.exe)
npm run build
```

### Automated Cross-Platform Builds (GitHub Actions)
- **Native Rust Desktop (`src-tauri/`):** Built automatically via [build-rust-desktop.yml](./.github/workflows/build-rust-desktop.yml) on `windows-latest` using Tauri v2.
- **Android Beta APK (`android/`):** Built automatically via [build-apk.yml](./.github/workflows/build-apk.yml) using Capacitor + Gradle.

---

## Repository Layout

```text
mrtcade/
├── index.html                  # Unified desktop, mobile & Big Picture UI shell
├── docs/assets/                # README visuals & social preview artwork
├── src/
│   ├── main.ts                 # Netplay, Remote Play, Archives, Save Slots & Hub orchestration
│   ├── big-picture.ts          # 10-foot TV Arcade mode & PlayStation-style Shift+Tab overlay
│   ├── bp-i18n.ts              # 9-language Big Picture translations
│   ├── i18n.ts                 # 9-language application translations
│   ├── cores/                  # JSNES, Libretro WASM (SNES/GBA/SEGA/PS1), Ruffle/Web & Archive APIs
│   ├── network/                # WebRTC DataChannel + MediaStream transport & room signaling
│   ├── netplay/                # Rollback & Lockstep netplay engine
│   ├── input/                  # Keyboard, Gamepad (Xbox/DualSense), Touch & Mouse authority
│   ├── storage/                # IndexedDB SHA-256 ROM cache & Save State slots
│   └── themes/                 # Theme engine & strict CSS sanitizer
├── src-tauri/                  # Native Rust (Tauri v2) Windows desktop shell
├── android/                    # Capacitor Android APK project
├── scripts/                    # Standalone EXE bundler (MrtcadeHost.cs) & icon generators
├── themes/                     # Open-source community skins (< 64 KB pure CSS/JSON)
└── .github/workflows/          # Automated Rust Desktop & Android APK release pipelines
```

---

## Contributing

Bug reports, netcode improvements, UI/UX enhancements, translations, and lightweight community themes (`themes/*.theme.json`) are always welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines.

## License

Released under the [MIT License](./LICENSE).
