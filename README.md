<p align="center">
  <img src="./docs/assets/banner.jpg" alt="mrtcade — Classic Games · Modern P2P Link" width="100%" />
</p>

<p align="center">
  <a href="https://mrtcade.online"><img src="https://img.shields.io/badge/website-mrtcade.online-ff6a2b?style=flat-square" alt="Website" /></a>
  <a href="https://mrtcade.online/updates"><img src="https://img.shields.io/badge/release-v3.4.0-a3e36b?style=flat-square&labelColor=1e1d1b" alt="Release v3.4.0" /></a>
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
> **Android Update:** The **v3.4.0 Android APK** is now live on **[mrtcade.online](https://mrtcade.online)** and **[GitHub Releases (`android-beta`)](https://github.com/mertthunder/mrtcade/releases/tag/android-beta)**.

---

## Current State (v3.4.0)

| Build | Status | Runtime | Summary |
| :--- | :--- | :--- | :--- |
| **Portable Windows EXE** (`mrtcade.exe`) | **v3.4.0** | Lightweight C# Loopback Host | Zero-install `.exe` with Virtual L2 LAN Switch, 4P Netplay, Google Drive Cloud Saves, WebGL Shaders, Workshop, 4 UI click sound packs & Big Picture |
| **Native Rust Desktop** (`mrtcade-rust.exe`) | **v3.4.0** | Rust + Tauri v2 + WebView2 | Native binary with in-process PS2 (`pcsx2_libretro.dll`), `mrtcade_wpcap.dll` L2 LAN shim, DXGI/WASAPI capture & System Tray minimize |
| **Browser PWA** (`/play/`) | **v3.4.0** | Vite + Libretro WASM + Ruffle | Instant browser play with WebGL shaders, Settings Search, OSK & Google Drive OAuth callback |
| **Linux Desktop** (`.AppImage` / `.deb`) | **v3.4.0** CI | Rust + Tauri v2 + WebKitGTK | Automated `x86_64` build workflow |
| **Android APK** (`mrtcade.apk`) | **v3.4.0** | Capacitor Native Android | Touch Gamepad Layout Editor, dual analog sticks, Device Sync v2 & 9-language UI parity |
| **Self-Host Server GUI** (`mrtcade-server.exe`) | **v3.4.0** | Windows GUI + Node / Docker | Host your own signaling relay, library keys, PS2/Xbox DNS presets & friends hub |

### What Works Today
- **Emulators & Netplay:** NES, SNES, GBA, SEGA Mega Drive, and Flash (`.swf`) are **Stable**; PS1, PC-only PS2 (LRPS2 / PCSX2), and Xbox (Xemu) are **Early Beta** with **WAN Host-Stream**, **Virtual L2 LAN / System Link** (`mrtcade_wpcap.dll`, zero VPN), and **Experimental Lockstep Input-Sync**, plus **PS2 OpenSpy / PSRewired / Xbox Insignia** DNS presets. Opt-in **N64, PSP, and Dreamcast** are staged behind an off-by-default toggle.
- **4-Player Netplay & Cloud Saves:** Up to 4 players with mid-session drop-in join and live **Port 1–4 / Spectator** manager, plus **Google Drive Cloud Saves** (`My Drive/mrtcade Saves/`, OAuth 2.0 PKCE + minimal `drive.file` scope + optional AES-256 `.mrtenc` encryption — see **[Quickstart & FAQ #11](https://mrtcade.online)** for Google OAuth setup).
- **UI, Audio & Complete 9-Language Parity:** Full-page workspace tabs, 4 Big Picture layouts (**Horizon**, **Wave**, **Ribbon**, **Blade**), Quick Actions / System Tray minimize, Universal Settings Search (`Ctrl+F` / gamepad `Y`), Controller OSK, WebGL Shaders (*CRT Royale*, *xBRZ*, *LCD Grid*, *Sharp Bilinear*), Dynamic Box-Art Accent, Community Workshop, Touch Gamepad Editor, 4 tactile UI click sound styles, 250 achievements, draggable Speedrun Timer (`speedrun.com` splits & WR), and **complete 9-language parity** (TR, EN, DE, ES, FR, RU, ZH, KO, JA) with zero OS emojis.

---

## Known Issues (v3.4.0)

- **Steam First-Time Install Dialog:** Valve's Steam client still enforces its own one-time install/EULA confirmation dialog for brand-new uninstalled games (already-installed games launch directly).
- **Google Drive Cloud Saves OAuth:** Uses your own free Google Cloud OAuth Client ID (step-by-step guide in **[Quickstart & FAQ #11](https://mrtcade.online)**).
- **Experimental / Early Beta Systems:** PS1, PS2 (PC), Xbox (PC), Remote Play, and opt-in N64 / PSP / Dreamcast cores are actively polished; **WAN Host-Stream** is recommended for cross-platform desync-free PS2/Xbox play.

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
