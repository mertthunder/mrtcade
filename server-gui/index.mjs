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

const DEFAULT_NETWORK_PRESETS = [
  { id: 'ps2-openspy', consoleType: 'ps2', name: 'PS2 OpenSpy', primaryDns: '45.7.228.197', secondaryDns: '0.0.0.0', notes: 'Community PS2 online revival', enabled: true },
  { id: 'ps2-psrewired', consoleType: 'ps2', name: 'PS2 PSRewired', primaryDns: '67.222.156.250', secondaryDns: '0.0.0.0', notes: 'SOCOM / Outbreak / Twisted Metal', enabled: true },
  { id: 'xbox-insignia', consoleType: 'xbox', name: 'Xbox Insignia Live', primaryDns: '46.101.64.175', secondaryDns: '1.1.1.1', notes: 'Original Xbox Live replacement', enabled: true },
];

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (!Array.isArray(parsed.networkPresets) || parsed.networkPresets.length === 0) {
        parsed.networkPresets = DEFAULT_NETWORK_PRESETS.map((p) => ({ ...p }));
      }
      return parsed;
    }
  } catch {}
  return {
    branding: { name: 'My mrtcade Server', accent: '#ff6a2b' },
    collections: [{ key: 'main', name: 'Main Library', visibility: 'public', accent: '#ff6a2b' }],
    games: [],
    friends: [],
    networkPresets: DEFAULT_NETWORK_PRESETS.map((p) => ({ ...p })),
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
    sendJson(res, 200, { ok: true, name: config.branding.name, accent: config.branding.accent, version: '3.4.0', onlineCount: 0, activeRooms: 0, networkPresets: (config.networkPresets || []).length });
    return;
  }

  if (pathname === '/api/network-presets' && method === 'GET') {
    const presets = (config.networkPresets || []).filter((p) => p.enabled !== false);
    sendJson(res, 200, { ok: true, serverName: config.branding.name, presets });
    return;
  }

  if (pathname === '/api/workshop' && method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      items: [
        { id: 'ws-amber-crt', kind: 'theme', name: 'Amber CRT Phosphor', author: config.branding.name, description: 'Warm amber terminal tones.', css: ':root { --signal: #f59e0b; --accent: #f59e0b; --ink: #0f0c07; --panel: #1a140c; }' },
        { id: 'ws-mint-handheld', kind: 'theme', name: 'Mint Handheld', author: config.branding.name, description: 'Crisp mint-emerald handheld palette.', css: ':root { --signal: #34d399; --accent: #34d399; --ink: #09110d; --panel: #101b16; }' },
      ],
    });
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
    if (pathname === '/api/admin/network-presets' && method === 'POST') {
      const b = await readJson(req);
      const id = String(b.id || '').trim() || `dns-${crypto.randomUUID().slice(0, 6)}`;
      const name = String(b.name || '').trim().slice(0, 60);
      const primaryDns = String(b.primaryDns || '').trim().slice(0, 64);
      if (!name || !primaryDns) { sendJson(res, 400, { ok: false, error: 'Name and Primary DNS required.' }); return; }
      const preset = {
        id,
        consoleType: String(b.consoleType || 'ps2').toLowerCase(),
        name,
        primaryDns,
        secondaryDns: String(b.secondaryDns || '0.0.0.0').trim().slice(0, 64),
        notes: String(b.notes || '').trim().slice(0, 120),
        enabled: b.enabled !== false,
      };
      if (!Array.isArray(config.networkPresets)) config.networkPresets = [];
      const idx = config.networkPresets.findIndex((p) => p.id === id);
      if (idx >= 0) config.networkPresets[idx] = preset; else config.networkPresets.push(preset);
      saveConfig();
      sendJson(res, 200, { ok: true, preset });
      return;
    }
    if (pathname.startsWith('/api/admin/network-presets/') && method === 'DELETE') {
      const id = decodeURIComponent(pathname.slice('/api/admin/network-presets/'.length));
      config.networkPresets = (config.networkPresets || []).filter((p) => p.id !== id);
      saveConfig();
      sendJson(res, 200, { ok: true });
      return;
    }
  }

  const indexPath = path.join(__dirname, 'public', 'index.html');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(indexPath).pipe(res);
}).listen(PORT, '0.0.0.0', () => {
  console.log(`[mrtcade-server-gui] Running on http://0.0.0.0:${PORT}`);
});
