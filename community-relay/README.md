# mrtcade Community Relay & Library Server (Open Source)

Run your own self-hosted **mrtcade** game library + P2P room signaling relay server in under 2 minutes.
Share a single key like `my-pack@your-domain.com` with friends — they enter it inside **mrtcade** (Windows, Web, or Android APK) and your library mounts instantly!

## Features
- **Open Protocol (`mrtcade-library/v1`):** Compatible out of the box with official mrtcade builds.
- **Named Library Keys:** Create public or key-locked collections (`collections.json`) serving local ROM files or direct HTTPS links.
- **Built-in Room Code Signaling (`WS /ws`):** Optional self-hosted P2P room directory + signaling relay so your community isn't tied to any central server.
- **Zero Heavy Dependencies:** Pure Node.js 20+ (only `ws` for WebSocket signaling).

## Quick Start
```bash
cp collections.example.json collections.json
mkdir -p roms
# Put your .nes / .sfc / .gba / .md / .chd / .swf files inside ./roms/
npm install
npm start
```

## Docker
```bash
docker build -t mrtcade-relay .
docker run -d -p 8787:8787 \
  -v $(pwd)/collections.json:/app/collections.json:ro \
  -v $(pwd)/roms:/app/roms:ro \
  --name mrtcade-relay mrtcade-relay
```

## Connecting from mrtcade
1. Open **mrtcade** → **Settings** → **Libraries & Keys** (or **Archives** → **+ Add Library Key**).
2. Enter `<your-key>@<your-domain-or-ip:8787>`, e.g.:
   - `retro-night@arcade.example.com`
   - `lan-pack@192.168.1.50:8787`
3. Your library appears immediately in **Archives**, **Library Hub**, and **Big Picture Mode**.

## Protocol Specification (`mrtcade-library/v1`)
- `GET /api/library/resolve?key=<key>` → Returns `{ ok: true, protocol: "mrtcade-library/v1", collection: { key, name, description, author, accent, serverName }, games: [...] }`
- `GET /api/library/download/:id?key=<key>` → Streams the ROM binary with CORS enabled.
- `GET /health` → Returns `{ ok: true, service: "mrtcade-community-relay" }`.

## License
MIT
