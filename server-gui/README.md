# mrtcade Server GUI (Open Source · MIT)

Self-host your own mrtcade library server with a web GUI to manage:
- **Branding** (Server name, accent color)
- **Custom Game Libraries & Library Keys** (upload ROM/SWF files or external links)
- **Local Friends / Members List**
- **API v1 Endpoints** compatible with the mrtcade Desktop, Rust, Browser, and Android apps

## Quickstart (Docker)

```bash
ADMIN_TOKEN="your-secret-token" docker compose up -d --build
```

Open `http://localhost:8787` to access the GUI, then add `http://your-server:8787` plus any Library Key inside mrtcade Settings → Libraries.

## API v1 Endpoints
- `GET /api/health` — Server status & branding
- `GET /api/library/:key` — Public game list for a Library Key
- `GET /api/files/:file` — Stream/download an uploaded ROM/SWF
- `GET /api/admin/state` — Full config (requires `Authorization: Bearer <ADMIN_TOKEN>`)
- `POST /api/admin/branding` — Update server name & accent
- `POST /api/admin/collections` — Create/update a Library Key collection
- `POST /api/admin/games` — Add game entry (URL or uploaded file)
- `POST /api/admin/games/upload` — Binary ROM/SWF upload (`x-file-name` header)
- `DELETE /api/admin/games/:id` — Delete a game entry
- `POST /api/admin/friends` — Add/remove a member on this server

## Legal Notice
You are solely responsible for the content you upload or link on your self-hosted server. Only host files you own or have rights to distribute.
