/**
 * mrtcade Community Relay & Library Server (MIT)
 * Implements mrtcade-library/v1 + minimal P2P room signaling WebSocket (/ws).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8787);
const ROMS_DIR = path.resolve(process.env.ROMS_DIR || './roms');
const CONFIG_PATH = path.resolve(process.env.COLLECTIONS_FILE || './collections.json');
const FALLBACK_CONFIG = path.resolve('./collections.example.json');

function loadCollections() {
  const file = fs.existsSync(CONFIG_PATH) ? CONFIG_PATH : FALLBACK_CONFIG;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { serverName: 'mrtcade Community Relay', collections: [] };
  }
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(obj));
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/health') {
    return sendJson(res, 200, { ok: true, service: 'mrtcade-community-relay', protocol: 'mrtcade-library/v1' });
  }

  if (url.pathname === '/api/library/resolve' && req.method === 'GET') {
    const key = (url.searchParams.get('key') || '').trim().toLowerCase();
    const cfg = loadCollections();
    const col = (cfg.collections || []).find((c) => String(c.key || '').trim().toLowerCase() === key);
    if (!col) return sendJson(res, 404, { ok: false, error: 'Library key not found on this relay.' });

    const games = (col.games || []).map((g) => {
      let size = Number(g.size || 0);
      if (!size && g.localFile) {
        const full = path.resolve(ROMS_DIR, path.basename(g.localFile));
        if (fs.existsSync(full)) size = fs.statSync(full).size;
      }
      return {
        id: String(g.id),
        title: String(g.title || g.fileName || 'Untitled'),
        consoleType: String(g.consoleType || 'nes').toLowerCase(),
        fileName: String(g.fileName || g.localFile || `${g.id}.rom`),
        size,
        description: String(g.description || ''),
        coverUrl: String(g.coverUrl || ''),
        videoId: String(g.videoId || ''),
        videoStartSec: Number(g.videoStartSec || 0),
        downloadUrl: g.externalUrl
          ? String(g.externalUrl)
          : `/api/library/download/${encodeURIComponent(g.id)}?key=${encodeURIComponent(col.key)}`,
      };
    });

    return sendJson(res, 200, {
      ok: true,
      protocol: 'mrtcade-library/v1',
      collection: {
        key: col.key,
        name: col.name || col.key,
        description: col.description || '',
        author: col.author || 'Community',
        accent: col.accent || '#ff6a2b',
        serverName: cfg.serverName || 'Community Relay',
      },
      games,
    });
  }

  if (url.pathname.startsWith('/api/library/download/') && req.method === 'GET') {
    const id = decodeURIComponent(url.pathname.slice('/api/library/download/'.length));
    const key = (url.searchParams.get('key') || '').trim().toLowerCase();
    const cfg = loadCollections();
    const col = (cfg.collections || []).find((c) => String(c.key || '').trim().toLowerCase() === key);
    if (!col) return sendJson(res, 403, { ok: false, error: 'Invalid library key' });
    const game = (col.games || []).find((g) => String(g.id) === id);
    if (!game) return sendJson(res, 404, { ok: false, error: 'Game not found in collection' });
    if (game.externalUrl) {
      res.writeHead(302, { Location: game.externalUrl, 'Access-Control-Allow-Origin': '*' });
      return res.end();
    }
    const safeFile = path.resolve(ROMS_DIR, path.basename(String(game.localFile || '')));
    if (!safeFile.startsWith(ROMS_DIR) || !fs.existsSync(safeFile)) {
      return sendJson(res, 404, { ok: false, error: 'ROM file missing on relay disk' });
    }
    const stat = fs.statSync(safeFile);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': stat.size,
      'Content-Disposition': `attachment; filename="${path.basename(game.fileName || safeFile)}"`,
      'Access-Control-Allow-Origin': '*',
    });
    return fs.createReadStream(safeFile).pipe(res);
  }

  return sendJson(res, 404, { ok: false, error: 'Not found' });
});

// Minimal P2P room signaling WebSocket relay (/ws)
const rooms = new Map();
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (msg.type === 'HOST_ROOM' && msg.roomCode) {
      rooms.set(msg.roomCode, { host: ws, offer: msg.offer, meta: msg });
      ws.roomCode = msg.roomCode;
      ws.send(JSON.stringify({ type: 'ROOM_HOSTED', roomCode: msg.roomCode }));
    } else if (msg.type === 'JOIN_ROOM' && msg.roomCode) {
      const room = rooms.get(msg.roomCode);
      if (!room) return ws.send(JSON.stringify({ type: 'ERROR', error: 'Room not found' }));
      room.guest = ws;
      ws.send(JSON.stringify({ type: 'HOST_OFFER', offer: room.offer, roomCode: msg.roomCode }));
    } else if (msg.type === 'GUEST_ANSWER' && msg.roomCode) {
      const room = rooms.get(msg.roomCode);
      if (room?.host?.readyState === 1) {
        room.host.send(JSON.stringify({ type: 'GUEST_ANSWER', answer: msg.answer, guestNick: msg.guestNick }));
      }
    }
  });
  ws.on('close', () => {
    if (ws.roomCode) rooms.delete(ws.roomCode);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[mrtcade-community-relay] Listening on http://0.0.0.0:${PORT}`);
});
