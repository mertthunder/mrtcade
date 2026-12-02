# mrtcade

**Classic games. Modern link. One desktop client.**

**mrtcade** is a lightweight, zero-install Windows desktop (**`mrtcade.exe`**) **P2P (WebRTC) retro & Flash netplay** client for playing **NES**, **PlayStation (PS1)**, **Flash (`.swf`)**, and **HTML5** games together with friends.

---

## Key Features

- **Multi-Console & Zero-Desync Netplay**
  - **NES:** Libretro FCEUmm (WASM) with automatic offline JSNES fallback, Frame-0 `retro_serialize` state synchronization, and Rollback / Lockstep netcode.
  - **PlayStation (PS1):** Libretro PCSX ReARMed (WASM) supporting `.chd`, `.pbp`, `.bin`, and `.iso` disc images with compressed savestate handshakes.
  - **Flash (`.swf`) & HTML5:** Ruffle WASM + **Zero-Desync 60fps WebRTC Remote Play (Host Stream)** with single-authority mouse handoff (Ghost Cursor + Click Latch), plus classic Lockstep + Seed mode.
- **Built-In Online Archives**
  - **NES Archive:** Curated open-source NES library powered by [Homebrew Hub](https://hh3.gbdev.io/) (visible on the `NES` tab).
  - **Flash Archive:** 100,000+ archived `.swf` titles powered by [Internet Archive](https://archive.org/details/softwarelibrary_flash) (visible on the `Flash / Web` tab).
  - **Direct Link Push & Local Cache:** Selecting an archive title pushes its download link directly to your peer (`ROM_ARCHIVE_PUSH`), verifies via SHA-256, and caches locally in IndexedDB.
- **IP Privacy Relay Support + One-Click Direct P2P**
  - Supports encrypted relay/virtual-IP networking (`10.64.x.y`) or a one-click **"Bypass Server · Direct P2P"** toggle for direct device-to-device WebRTC play.
- **3 Built-In Themes + Open-Source Community Skins (`< 64 KB`)**
  - Includes `Classic` (CRT Charcoal), `DualShock Gray` (1994 PS1 hardware), and `Metal Tactical` (Codec phosphor green), plus a sandboxed pure CSS/JSON community theme loader.

---

## Quick Start (Development)

```bash
# 1. Install dependencies
npm install

# 2. Start Vite dev server
npm run dev

# 3. Build the Windows desktop executable (mrtcade.exe)
npm run build
```

---

## Repository Layout

```text
mrtcade/
├── index.html                  # Desktop client UI
├── src/
│   ├── main.ts                 # Netplay, Remote Play, Archives & UI orchestration
│   ├── cores/                  # NES, PS1 (Libretro), Web/Flash (Ruffle), Archive API clients
│   ├── network/                # WebRTC DataChannel + MediaStream & signaling
│   ├── netplay/                # Rollback & Lockstep engine
│   ├── input/                  # Keyboard, Gamepad, and Mouse authority manager
│   ├── storage/                # IndexedDB SHA-256 ROM cache
│   └── themes/                 # Theme engine and strict CSS sanitizer
├── scripts/
│   ├── build-standalone.mjs    # Desktop client bundler (mrtcade.exe)
│   └── MrtcadeHost.cs          # Lightweight Windows loopback host & EXE wrapper
├── themes/                     # Open-source community skins (< 64 KB pure CSS/JSON)
└── ruffle-custom/              # Custom deterministic Ruffle WASM build guide & script
```

---

## Other Projects by mrt

- **[Vortex (Steam)](https://store.steampowered.com/app/4597290)** — A chaotic indie deck-building roguelike Sudoku puzzle game.
- **[POSTAL 2 — Turkish Dubbing Mod [DEMO] (Steam Workshop)](https://steamcommunity.com/sharedfiles/filedetails/?id=3464337823)** — Early demo of a full-featured Turkish voice-acting mod for POSTAL 2.

---

## Contributing

Bug reports, netcode improvements, UI enhancements, and lightweight community themes (`themes/*.theme.json`) are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines.

## License

Released under the [MIT License](./LICENSE).
