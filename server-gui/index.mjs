import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILES_DIR = path.join(DATA_DIR, 'files');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'change-me-please';

fs.mkdirSync(FILES_DIR, { recursive: true });

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {}
  return {
    branding: { name: 'My mrtcade Server', accent: '#ff6a2b' },
    collections: [{ key: 'main', name: 'Main Library', visibility: 'public', accent: '#ff6a2b' }],
    games: [],
    friends: [],
  };
}

let config = loadConfig();
function saveConfig() {
  const tmp = `${CONFIG_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2), 'utf8');
  fs.renameSync(tmp, CONFIG_FILE);
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-file-name',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(obj));
}

function isAdmin(req) {
  const hdr = String(req.headers.authorization || '');
  const tok = hdr.startsWith('Bearer ') ? hdr.slice(7).trim() : '';
  return tok && tok === ADMIN_TOKEN;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') { sendJson(res, 204, {}); return; }

  if (pathname === '/api/health') {
    sendJson(res, 200, { ok: true, name: config.branding.name, accent: config.branding.accent, games: config.games.length, collections: config.collections.length, online: 0, rooms: 0 });
    return;
  }

  if (pathname === '/api/site-info') {
    sendJson(res, 200, { ok: true, name: config.branding.name, accent: config.branding.accent, version: '3.1.0', onlineCount: 0, activeRooms: 0 });
    return;
  }

  if (pathname === '/api/lobby') {
    sendJson(res, 200, { ok: true, rooms: [] });
    return;
  }

  if (pathname.startsWith('/api/library/') && method === 'GET') {
    const key = decodeURIComponent(pathname.slice('/api/library/'.length)).trim();
    const col = config.collections.find((c) => c.key === key);
    if (!col) { sendJson(res, 404, { ok: false, error: 'Library key not found.' }); return; }
    const games = config.games
      .filter((g) => g.libraryKey === key)
      .map((g) => ({ ...g, downloadUrl: g.storedFile ? `/api/files/${encodeURIComponent(g.storedFile)}` : g.externalUrl || '' }));
    sendJson(res, 200, { ok: true, collection: col, games });
    return;
  }

  if (pathname.startsWith('/api/files/') && method === 'GET') {
    const safe = path.basename(decodeURIComponent(pathname.slice('/api/files/'.length)));
    const full = path.join(FILES_DIR, safe);
    if (!full.startsWith(FILES_DIR) || !fs.existsSync(full)) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(full).size });
    fs.createReadStream(full).pipe(res);
    return;
  }

  if (pathname.startsWith('/api/admin/')) {
    if (!isAdmin(req)) { sendJson(res, 401, { ok: false, error: 'Invalid admin token.' }); return; }
    if (pathname === '/api/admin/state' && method === 'GET') { sendJson(res, 200, { ok: true, config, rooms: [] }); return; }
    if (pathname === '/api/admin/branding' && method === 'POST') {
      const b = await readJson(req);
      config.branding.name = String(b.name || config.branding.name).slice(0, 60);
      config.branding.accent = /^#[0-9a-f]{6}$/i.test(String(b.accent || '')) ? b.accent : config.branding.accent;
      saveConfig();
      sendJson(res, 200, { ok: true, branding: config.branding });
      return;
    }
    if (pathname === '/api/admin/collections' && method === 'POST') {
      const b = await readJson(req);
      const key = String(b.key || '').trim().replace(/[^a-zA-Z0-9-_]/g, '').slice(0, 32);
      if (!key) { sendJson(res, 400, { ok: false, error: 'Key required.' }); return; }
      const col = { key, name: String(b.name || key).slice(0, 60), visibility: b.visibility === 'public' ? 'public' : 'key-only', accent: b.accent || config.branding.accent };
      const idx = config.collections.findIndex((c) => c.key === key);
      if (idx >= 0) config.collections[idx] = col; else config.collections.push(col);
      saveConfig();
      sendJson(res, 200, { ok: true, collection: col });
      return;
    }
    if (pathname.startsWith('/api/admin/collections/') && method === 'DELETE') {
      const key = decodeURIComponent(pathname.slice('/api/admin/collections/'.length));
      if (key !== 'main') {
        config.collections = config.collections.filter((c) => c.key !== key);
        saveConfig();
      }
      sendJson(res, 200, { ok: true });
      return;
    }
    if (pathname === '/api/admin/games/upload' && method === 'POST') {
      const raw = decodeURIComponent(String(req.headers['x-file-name'] || 'game.rom'));
      const stored = `${Date.now()}-${crypto.randomUUID().slice(0, 6)}${path.extname(raw).toLowerCase() || '.rom'}`;
      const out = fs.createWriteStream(path.join(FILES_DIR, stored));
      let size = 0;
      req.on('data', (c) => { size += c.length; });
      await new Promise((resolve, reject) => { req.pipe(out); out.on('finish', resolve); out.on('error', reject); });
      sendJson(res, 200, { ok: true, storedFile: stored, fileName: raw, size });
      return;
    }
    if (pathname === '/api/admin/games' && method === 'POST') {
      const b = await readJson(req);
      const game = {
        id: b.id || `g-${crypto.randomUUID().slice(0, 8)}`,
        title: String(b.title || 'Untitled').slice(0, 100),
        consoleType: String(b.consoleType || 'nes').toLowerCase(),
        libraryKey: String(b.libraryKey || 'main'),
        storedFile: String(b.storedFile || ''),
        externalUrl: String(b.externalUrl || ''),
        coverUrl: String(b.coverUrl || ''),
        size: Number(b.size || 0),
        createdAt: Date.now(),
      };
      config.games.unshift(game);
      saveConfig();
      sendJson(res, 200, { ok: true, game });
      return;
    }
    if (pathname.startsWith('/api/admin/games/') && method === 'DELETE') {
      const id = decodeURIComponent(pathname.slice('/api/admin/games/'.length));
      config.games = config.games.filter((g) => g.id !== id);
      saveConfig();
      sendJson(res, 200, { ok: true });
      return;
    }
    if (pathname === '/api/admin/friends' && method === 'POST') {
      const b = await readJson(req);
      const name = String(b.name || '').trim().slice(0, 32);
      if (name && !config.friends.includes(name)) config.friends.push(name);
      saveConfig();
      sendJson(res, 200, { ok: true, friends: config.friends });
      return;
    }
    if (pathname.startsWith('/api/admin/friends/') && method === 'DELETE') {
      const name = decodeURIComponent(pathname.slice('/api/admin/friends/'.length));
      config.friends = config.friends.filter((f) => f !== name);
      saveConfig();
      sendJson(res, 200, { ok: true, friends: config.friends });
      return;
    }
  }

  const indexPath = path.join(__dirname, 'public', 'index.html');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(indexPath).pipe(res);
}).listen(PORT, '0.0.0.0', () => {
  console.log(`[mrtcade-server-gui] Running on http://0.0.0.0:${PORT}`);
});
