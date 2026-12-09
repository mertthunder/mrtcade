<p align="center">
  <img src="./docs/assets/banner.jpg" alt="mrtcade — Classic Games · Modern P2P Link" width="100%" />
</p>

<p align="center">
  <a href="https://mrtcade.online"><img src="https://img.shields.io/badge/website-mrtcade.online-ff6a2b?style=flat-square" alt="Website" /></a>
  <a href="https://github.com/mertthunder/mrtcade/releases"><img src="https://img.shields.io/badge/release-v2.4.7-a3e36b?style=flat-square&labelColor=1e1d1b" alt="Release v2.4.7" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-1e1d1b?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/platforms-Windows%20(Rust%20%2B%20EXE)%20%C2%B7%20Android%20APK%20%C2%B7%20Web-1e1d1b?style=flat-square" alt="Platforms" />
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

| Build | Runtime | Highlights |
| :--- | :--- | :--- |
| **Native Rust Desktop** (`mrtcade-rust-desktop.exe`) | Rust + Tauri v2 + WebView2 | Standalone native Windows binary, local `%APPDATA%` preferences IPC, native fullscreen toggle |
| **Portable Windows EXE** (`mrtcade.exe`) | Lightweight C# Loopback Host | Single-file zero-install executable (`< 1 MB`) with instant update check |
| **Android Beta** (`mrtcade-android-beta.apk`) | Capacitor Native Android | Ergonomic multi-touch gamepad, landscape play mode, deep links (`mrtcade://join/...`), native room share |
| **Instant Web Deck** (`mrtcade.online/play`) | Modern Browser (WASM + WebRTC) | Play or join a friend's invite link directly in the browser with zero install |

---

## What's New & Key Features

### Big Picture (TV Arcade Mode) & `Shift+Tab` Control Center
- **10-Foot Console Experience (`F10`):** Fullscreen CRT boot intro with Web Audio synth chime, dynamic cover-art backdrops, and full **Xbox / DualSense / Keyboard** spatial navigation.
- **Full-Bleed Cinema Gameplay:** Games scale edge-to-edge with exact aspect-ratio lock (`4:3`, console native, or widescreen stretch) and optional PVM / GBA / Arcade bezels.
- **PlayStation-Style In-Game Overlay (`Shift+Tab` or `L1+R1+Start`):** Frosted glass slide-over panel for instant Save Slots, live volume, CRT/Phosphor/LCD filters, bezels, Room/Netplay drawer, screenshots, and clean return to Big Picture.

### 6 Platforms · Zero-Desync Netplay
- **NES:** Instant JSNES engine with optional Libretro FCEUmm WASM core, Frame-0 `retro_serialize` state sync, and Rollback / Lockstep netcode.
- **SNES · GBA · SEGA · PlayStation (PS1):** Libretro WASM cores (`snes9x`, `mgba`, `genesis_plus_gx`, `pcsx_rearmed`) supporting `.sfc/.smc`, `.gba`, `.md/.gen`, and `.chd/.pbp/.bin/.iso` disc images with compressed savestate handshakes.
- **Flash (`.swf`) & HTML5:** Ruffle WASM + **Zero-Desync 60fps WebRTC Host Stream** with single-authority mouse handoff (Ghost Cursor + Click Latch), plus classic deterministic Lockstep + Seed mode.
- **Clean Lifecycle & Context Isolation:** Returning to the main menu immediately halts emulation, audio contexts, recordings, and P2P streams and resets the `<canvas>` so switching between 2D and WebGL cores never overlaps or glitches.

### Box-Art Library, Save Slots & Built-In Archives
- **3:4 Poster Box-Art Deck:** Console-inspired library cards, featured hero showcase, and `Ctrl+K` instant command/search palette.
- **Visual Save Slots (1–5):** Quick save (`F5`) / quick load (`F7`) plus 5 thumbnail slots stored locally in IndexedDB; loading a slot as Host automatically syncs the state to your peer.
- **Curated & Open Archives:** Built-in **mrtcade Curated Catalog** (with Google Drive smart ROM caching), **NES & GBA Homebrew Hub**, **PS1 Open Discs**, and **100,000+ Flash Archive** titles — with automatic peer link push (`ROM_ARCHIVE_PUSH`) and SHA-256 verification.

### Privacy-First Networking, Social & Localization
- **Encrypted IP Privacy Relay or Direct P2P:** Hide your home IP behind virtual relay networking (`10.64.x.y`), or flip **"Bypass Server · Direct P2P"** in one click.
- **Live Lobbies, Spectators & Chat:** Public or password-protected rooms, live spectator streaming, P2P in-game chat, Discord-style auto-compressed profile avatars (PP), live audio output device switching, and WebM clip recording.
- **9 Languages Everywhere:** Full UI and Big Picture support for **Türkçe, English, Deutsch, Español, Français, Русский, 中文, 한국어, and 日本語**.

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
