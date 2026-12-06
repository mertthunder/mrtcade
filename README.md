<p align="center">
  <img src="./docs/assets/banner.jpg" alt="mrtcade — Classic Games · Modern P2P Link" width="100%" />
</p>

<p align="center">
  <a href="https://mrtcade.online"><img src="https://img.shields.io/badge/website-mrtcade.online-ff6a2b?style=flat-square" alt="Website" /></a>
  <a href="./CHANGELOG.md"><img src="https://img.shields.io/badge/release-v2.4.0-a3e36b?style=flat-square&labelColor=1e1d1b" alt="Release v2.4.0" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-1e1d1b?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20(.exe)-1e1d1b?style=flat-square" alt="Windows Desktop" />
  <img src="https://img.shields.io/badge/consoles-NES%20%C2%B7%20SNES%20%C2%B7%20GBA%20%C2%B7%20SEGA%20%C2%B7%20PS1%20%C2%B7%20Flash-2b2926?style=flat-square" alt="Consoles" />
  <img src="https://img.shields.io/badge/transport-WebRTC%20P2P%20%2B%20Relay-a3e36b?style=flat-square&labelColor=1e1d1b" alt="WebRTC P2P" />
  <img src="https://img.shields.io/badge/stack-TypeScript%20%C2%B7%20WASM%20%C2%B7%20C%23-3178c6?style=flat-square" alt="Stack" />
  <a href="https://buymeacoffee.com/mertthunder"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?style=flat-square&logo=buy-me-a-coffee&logoColor=black" alt="Buy Me a Coffee" /></a>
</p>

<h3 align="center">Classic games. Modern link. One desktop client.</h3>

<p align="center">
  <strong>Website &amp; Download:</strong> <a href="https://mrtcade.online">https://mrtcade.online</a>
</p>

<p align="center">
  <strong>mrtcade</strong> is a lightweight, zero-install Windows desktop (<code>mrtcade.exe</code>) <strong>P2P (WebRTC) retro &amp; Flash netplay</strong> client for playing <strong>NES</strong>, <strong>SNES</strong>, <strong>GBA</strong>, <strong>SEGA Mega Drive</strong>, <strong>PlayStation (PS1)</strong>, <strong>Flash (<code>.swf</code>)</strong>, and <strong>HTML5</strong> games together with friends.
</p>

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
  - Supports encrypted relay/virtual-IP networking (`10.64.x.y`) so your real home IP stays hidden, or a one-click **"Bypass Server · Direct P2P"** toggle for direct device-to-device WebRTC play.

---

## Built-In Themes & Community Skins (`< 64 KB`)

<p align="center">
  <img src="./docs/assets/themes-showcase.jpg" alt="mrtcade 3 Built-In Themes: Classic Charcoal, DualShock Gray, Metal Tactical" width="100%" />
</p>

Ships with **Classic Charcoal**, **DualShock Gray**, and **Metal Tactical**, plus a sandboxed pure CSS/JSON community theme loader (`< 64 KB`, zero JavaScript or remote asset calls). See [themes/README.md](./themes/README.md) to craft and submit your own skin.

---

## Netplay Architecture

```mermaid
flowchart LR
  H["Host (mrtcade.exe)"] -->|SHA-256 Check / ROM Link Push| G["Guest (mrtcade.exe)"]
  H -->|NES & PS1: Frame-0 retro_serialize + Rollback/Lockstep| T["WebRTC DataChannel"]
  H -->|Flash & HTML5: 60fps Canvas+Audio Host Stream| M["WebRTC MediaStream"]
  T <-->|Encrypted TURN Relay or Direct P2P| G
  M -->|Zero-Desync Video/Audio| G
  G -->|10-byte Low-Latency Keys & Mouse| H
```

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
├── docs/assets/                # README visuals & GitHub social preview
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

## Contributing

Bug reports, netcode improvements, UI enhancements, and lightweight community themes (`themes/*.theme.json`) are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines.

## License

Released under the [MIT License](./LICENSE).
