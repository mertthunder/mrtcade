<p align="center">
  <img src="./docs/assets/banner.jpg" alt="mrtcade — Classic Games · Modern P2P Link" width="100%" />
</p>

<p align="center">
  <a href="https://mrtcade.online"><img src="https://img.shields.io/badge/website-mrtcade.online-ff6a2b?style=flat-square" alt="Website" /></a>
  <a href="https://mrtcade.online/updates"><img src="https://img.shields.io/badge/release-v3.3.0-a3e36b?style=flat-square&labelColor=1e1d1b" alt="Release v3.3.0" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-1e1d1b?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/platforms-Windows%20(Rust%20%2B%20EXE)%20%C2%B7%20Linux%20%C2%B7%20Android%20APK%20%C2%B7%20Web-1e1d1b?style=flat-square" alt="Platforms" />
  <img src="https://img.shields.io/badge/consoles-NES%20%C2%B7%20SNES%20%C2%B7%20GBA%20%C2%B7%20SEGA%20%C2%B7%20PS1%20%C2%B7%20PS2%20%C2%B7%20Xbox%20%C2%B7%20Flash-2b2926?style=flat-square" alt="Consoles" />
  <img src="https://img.shields.io/badge/languages-9%20(TR%20EN%20DE%20ES%20FR%20RU%20ZH%20KO%20JA)-3178c6?style=flat-square" alt="Languages" />
  <a href="https://buymeacoffee.com/mertthunder"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?style=flat-square&logo=buy-me-a-coffee&logoColor=black" alt="Buy Me a Coffee" /></a>
</p>

<h3 align="center">Classic games. Zero-desync P2P netplay. Windows, Android &amp; Web.</h3>

<p align="center">
  <strong>Play &amp; Download:</strong> <a href="https://mrtcade.online">https://mrtcade.online</a> ·
  <strong>Full Changelog &amp; Details:</strong> <a href="https://mrtcade.online/updates">https://mrtcade.online/updates</a>
</p>

<p align="center">
  <strong>mrtcade</strong> is an open-source, cross-platform <strong>WebRTC P2P retro &amp; Flash netplay</strong> deck for playing <strong>NES</strong>, <strong>SNES</strong>, <strong>GBA</strong>, <strong>SEGA Mega Drive</strong>, <strong>PlayStation (PS1)</strong>, <strong>PlayStation 2 (PS2 · PC Early Beta)</strong>, <strong>Xbox (PC Early Beta)</strong>, <strong>Flash (<code>.swf</code>)</strong>, and <strong>HTML5</strong> games together with friends — featuring a console-grade <strong>Big Picture TV Mode</strong> (4 layouts), full-page desktop workspace tabs, native <strong>Rust (Tauri v2)</strong> desktop build, and <strong>Android APK</strong>.
</p>

> **Note:** We skipped **v3.2** and jumped straight from **v3.1 → v3.3.0** due to rapid development. Full, detailed release notes for every update are published on **[mrtcade.online/updates](https://mrtcade.online/updates)** rather than duplicated here.
>
> **Android Update:** A **new Android APK build** with the latest improvements is coming **next week**.

---

## Current State (v3.3.0)

| Build | Status | Runtime | Summary |
| :--- | :--- | :--- | :--- |
| **Portable Windows EXE** (`mrtcade.exe`) | **v3.3.0** | Lightweight C# Loopback Host | Single zero-install `.exe` with Station launcher, System Tray minimize, Big Picture, Discord RPC |
| **Native Rust Desktop** (`mrtcade-rust.exe`) | **v3.3.0** | Rust + Tauri v2 + WebView2 | Native binary with in-process PS2 (`pcsx2_libretro.dll`), DXGI/WASAPI capture, System Tray minimize |
| **Browser PWA** (`/play/`) | **v3.3.0** | Vite + Libretro WASM + Ruffle | Instant browser play for NES, SNES, GBA, Mega Drive, PS1, Flash & HTML5 |
| **Linux Desktop** (`.AppImage` / `.deb`) | CI Build | Rust + Tauri v2 + WebKitGTK | Automated `x86_64` build workflow |
| **Android APK** (`mrtcade.apk`) | Next Week | Capacitor Native Android | Current APK stays live; **new v3.3 Android APK build coming next week** |
| **Self-Host Server GUI** (`mrtcade-server.exe`) | Open Source | Windows GUI + Node / Docker | Run your own signaling relay, library keys & friends hub |

### What Works Today
- **Emulators & Netplay:** NES, SNES, GBA, SEGA Mega Drive, and Flash (`.swf`) are **Stable**; PS1 is **Early Beta**; PC-only PS2 (native in-process `pcsx2_libretro.dll`) and Xbox are **Early Beta**.
- **Desktop Workspace & Big Picture:** Full-page tabs for Library, Play Stage, Tournaments, Archives, Remote Play, My Devices (P2P cross-device games & save states), and Downloads (pause/cancel/speed limit), plus 4 Big Picture layouts (**Horizon**, **Wave**, **Ribbon**, **Blade**) and a Quick Actions / Power Menu with Windows System Tray minimize.
- **Social & Tools:** Steam-style animated profiles, zero-storage P2P friend chat, 250 achievements, draggable Speedrun Timer with `speedrun.com` splits & WR lookup, and **9-language UI parity** (TR, EN, DE, ES, FR, RU, ZH, KO, JA).

---

## Known Issues (v3.3.0)

- **Live RAM Score Counters (NES Tetris & PS1 Metal Slug X):** Live in-game RAM score detection on Libretro WASM cores is still unreliable and may not update the score pill or profile Arcade High Scores yet (under active investigation).
- **Steam First-Time Install Dialog:** Valve's Steam client still enforces its own one-time install/EULA confirmation dialog for brand-new uninstalled games (already-installed games launch directly).
- **PS2 / Xbox WAN Netplay:** Currently transitioning to Host-Stream + Port 2/3/4 direct input for desync-free WAN sessions.
- **Android APK:** Currently on the previous release; the new **v3.3 Android APK** build arrives **next week**.

---

## Quick Start (Development)

```bash
npm install
npm run dev
npm run build
```

For full update history, compatibility matrix, and live downloads, visit **[https://mrtcade.online](https://mrtcade.online)**.

## License

Released under the [MIT License](./LICENSE).
