import {
  EMPTY_MOUSE_STATE,
  EmulatorCore,
  MouseFrameState,
  RETRO_BUTTON,
  RomInfo,
} from '../types';
import { computeRomHash } from './builtin-nes-rom';
import type { KeyRemapRule, WebKeyLayout } from '../settings';
import { codeToKeyDescriptor } from '../input/input-manager';

interface KeyDescriptor {
  key: string;
  code: string;
  keyCode: number;
}

export interface WebRemoteEvent {
  kind: 'rawkey';
  type: 'keydown' | 'keyup';
  key: string;
  code: string;
  keyCode: number;
}

const P1_WASD_PROFILE: Record<number, KeyDescriptor> = {
  [RETRO_BUTTON.UP]: { key: 'w', code: 'KeyW', keyCode: 87 },
  [RETRO_BUTTON.DOWN]: { key: 's', code: 'KeyS', keyCode: 83 },
  [RETRO_BUTTON.LEFT]: { key: 'a', code: 'KeyA', keyCode: 65 },
  [RETRO_BUTTON.RIGHT]: { key: 'd', code: 'KeyD', keyCode: 68 },
  [RETRO_BUTTON.B]: { key: ' ', code: 'Space', keyCode: 32 },
  [RETRO_BUTTON.A]: { key: 'f', code: 'KeyF', keyCode: 70 },
  [RETRO_BUTTON.Y]: { key: 'g', code: 'KeyG', keyCode: 71 },
  [RETRO_BUTTON.X]: { key: 'r', code: 'KeyR', keyCode: 82 },
  [RETRO_BUTTON.L1]: { key: 'q', code: 'KeyQ', keyCode: 81 },
  [RETRO_BUTTON.R1]: { key: 'e', code: 'KeyE', keyCode: 69 },
  [RETRO_BUTTON.START]: { key: '1', code: 'Digit1', keyCode: 49 },
  [RETRO_BUTTON.SELECT]: { key: 'Tab', code: 'Tab', keyCode: 9 },
};

const P2_ARROWS_PROFILE: Record<number, KeyDescriptor> = {
  [RETRO_BUTTON.UP]: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  [RETRO_BUTTON.DOWN]: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  [RETRO_BUTTON.LEFT]: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  [RETRO_BUTTON.RIGHT]: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  [RETRO_BUTTON.B]: { key: 'Enter', code: 'Enter', keyCode: 13 },
  [RETRO_BUTTON.A]: { key: 'k', code: 'KeyK', keyCode: 75 },
  [RETRO_BUTTON.Y]: { key: 'l', code: 'KeyL', keyCode: 76 },
  [RETRO_BUTTON.X]: { key: 'i', code: 'KeyI', keyCode: 73 },
  [RETRO_BUTTON.L1]: { key: 'u', code: 'KeyU', keyCode: 85 },
  [RETRO_BUTTON.R1]: { key: 'o', code: 'KeyO', keyCode: 79 },
  [RETRO_BUTTON.START]: { key: '2', code: 'Digit2', keyCode: 50 },
  [RETRO_BUTTON.SELECT]: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
};

const MAPPED_CODES = new Set<string>([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'KeyF', 'KeyG', 'KeyR', 'KeyQ', 'KeyE', 'Digit1', 'Tab',
  'Enter', 'KeyK', 'KeyL', 'KeyI', 'KeyU', 'KeyO', 'Digit2', 'Backspace',
  'KeyZ', 'KeyX', 'KeyC', 'KeyV',
]);

const ALL_BITS = [
  RETRO_BUTTON.UP,
  RETRO_BUTTON.DOWN,
  RETRO_BUTTON.LEFT,
  RETRO_BUTTON.RIGHT,
  RETRO_BUTTON.B,
  RETRO_BUTTON.A,
  RETRO_BUTTON.Y,
  RETRO_BUTTON.X,
  RETRO_BUTTON.L1,
  RETRO_BUTTON.R1,
  RETRO_BUTTON.START,
  RETRO_BUTTON.SELECT,
];

const RUFFLE_CDN = [
  'https://cdn.jsdelivr.net/npm/@ruffle-rs/ruffle@latest/ruffle.js',
  'https://unpkg.com/@ruffle-rs/ruffle',
];

/**
 * Deterministic runtime harness injected into both Flash (Ruffle WASM) and HTML5 iframes:
 * 1. Polyfills localStorage & sessionStorage safely
 * 2. Seeds Math.random() AND crypto.getRandomValues() (used by Ruffle WASM's SmallRng!) from Host's master_seed
 * 3. Locks Date.now(), new Date(), performance.now() to virtual clock (baseTimestampMs + frame * frameMs)
 * 4. Optionally locks requestAnimationFrame to NetplayEngine's stepFrame() via window.__mrtTickFrame()
 * 5. Installs Virtual File System (VFS) resolver for .zip HTML5 games
 */
function buildDeterministicHarnessScript(options: {
  vfsMap?: Record<string, string>;
  masterSeed: number;
  baseTimestampMs: number;
  targetFps: number;
  lockRaf: boolean;
  patchCryptoRng: boolean;
}): string {
  const vfsJson = JSON.stringify(options.vfsMap ?? {});
  const seedInit = (options.masterSeed >>> 0) || 0x6d727463;
  const baseMs = Math.floor(options.baseTimestampMs || 1700000000000);
  const fps = Math.max(10, Math.min(120, options.targetFps || 60));

  return `<script>
(function() {
  // 1. Safe Storage Polyfill
  function createMemStorage() {
    var store = {};
    return {
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v) { store[k] = String(v); },
      removeItem: function(k) { delete store[k]; },
      clear: function() { store = {}; },
      key: function(i) { return Object.keys(store)[i] || null; },
      get length() { return Object.keys(store).length; }
    };
  }
  try { var _t = window.localStorage.length; } catch (e) {
    var memLocal = createMemStorage();
    var memSession = createMemStorage();
    try { Object.defineProperty(window, 'localStorage', { get: function() { return memLocal; } }); } catch (e2) {}
    try { Object.defineProperty(window, 'sessionStorage', { get: function() { return memSession; } }); } catch (e3) {}
  }

  // 1b. WebAudio tee for Zero-Desync Host Remote Play audio streaming
  try {
    var origConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(dest) {
      var res = origConnect.apply(this, arguments);
      try {
        if (dest && this.context && dest === this.context.destination) {
          var ctx = this.context;
          if (!ctx.__mrtStreamDest && typeof ctx.createMediaStreamDestination === 'function') {
            ctx.__mrtStreamDest = ctx.createMediaStreamDestination();
            window.__mrtAudioStream = ctx.__mrtStreamDest.stream;
          }
          if (ctx.__mrtStreamDest && this !== ctx.__mrtStreamDest) {
            origConnect.call(this, ctx.__mrtStreamDest);
          }
        }
      } catch (e) {}
      return res;
    };
  } catch (e) {}

  // 2. Deterministic Seeded PRNG (Mulberry32) for Math.random & Ruffle WASM getrandom
  var seed = ${seedInit} >>> 0;
  function nextU32() {
    var t = (seed = (seed + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }
  Math.random = function() {
    return nextU32() / 4294967296;
  };
  if (${options.patchCryptoRng ? 'true' : 'false'} && window.crypto && window.crypto.getRandomValues) {
    try {
      window.crypto.getRandomValues = function(arr) {
        if (!arr || typeof arr.byteLength !== 'number') return arr;
        var bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
        for (var i = 0; i < bytes.length; i += 4) {
          var r = nextU32();
          bytes[i] = r & 0xff;
          if (i + 1 < bytes.length) bytes[i + 1] = (r >>> 8) & 0xff;
          if (i + 2 < bytes.length) bytes[i + 2] = (r >>> 16) & 0xff;
          if (i + 3 < bytes.length) bytes[i + 3] = (r >>> 24) & 0xff;
        }
        return arr;
      };
    } catch (e) {}
  }

  // 3. Deterministic Monotonic Virtual Clock (Date & performance.now)
  var frameIndex = 0;
  var frameDurationMs = 1000 / ${fps};
  var baseTimeMs = ${baseMs};
  var rafLocked = ${options.lockRaf ? 'true' : 'false'};
  var clockLocked = false;

  var OrigDate = window.Date;
  var origPerfNow = window.performance && window.performance.now ? window.performance.now.bind(window.performance) : function() { return OrigDate.now(); };
  var perfStartOffset = origPerfNow();
  var lastMonotonicPerfMs = 0;

  function virtualNowMs() {
    return baseTimeMs + Math.floor(frameIndex * frameDurationMs);
  }
  function virtualPerfMs() {
    var candidate = rafLocked && clockLocked
      ? frameIndex * frameDurationMs
      : Math.max(0, origPerfNow() - perfStartOffset);
    if (candidate < lastMonotonicPerfMs) candidate = lastMonotonicPerfMs;
    lastMonotonicPerfMs = candidate;
    return candidate;
  }

  function DeterministicDate() {
    if (!(this instanceof DeterministicDate)) {
      return new OrigDate(virtualNowMs()).toString();
    }
    if (arguments.length === 0) return new OrigDate(virtualNowMs());
    if (arguments.length === 1) return new OrigDate(arguments[0]);
    return new OrigDate(
      arguments[0], arguments[1],
      arguments.length > 2 ? arguments[2] : 1,
      arguments.length > 3 ? arguments[3] : 0,
      arguments.length > 4 ? arguments[4] : 0,
      arguments.length > 5 ? arguments[5] : 0,
      arguments.length > 6 ? arguments[6] : 0
    );
  }
  DeterministicDate.prototype = OrigDate.prototype;
  DeterministicDate.UTC = OrigDate.UTC;
  DeterministicDate.parse = OrigDate.parse;
  DeterministicDate.now = virtualNowMs;
  try { window.Date = DeterministicDate; } catch (e) {}

  if (rafLocked) {
    try {
      Object.defineProperty(window.performance, 'now', {
        configurable: true,
        writable: true,
        value: function() { return virtualPerfMs(); }
      });
    } catch (e) {}
  }

  // 4. Deterministic Frame-Locked requestAnimationFrame Bridge
  var origRaf = window.requestAnimationFrame.bind(window);
  var nextRafId = 1;
  var rafQueue = new Map();
  var hasExternalTick = false;

  if (rafLocked) {
    window.requestAnimationFrame = function(cb) {
      var id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    };
    window.cancelAnimationFrame = function(id) {
      rafQueue.delete(id);
    };
    var bootPump = function() {
      if (hasExternalTick) return;
      if (rafQueue.size > 0) {
        var batch = Array.from(rafQueue.entries());
        rafQueue.clear();
        var ts = virtualPerfMs();
        for (var i = 0; i < batch.length; i++) {
          try { batch[i][1](ts); } catch (err) {}
        }
      }
      origRaf(bootPump);
    };
    origRaf(bootPump);
  }

  window.__mrtReSeed = function(newSeed, newBaseMs, newFps) {
    seed = (newSeed >>> 0) || 0x6d727463;
    if (typeof newBaseMs === 'number' && newBaseMs > 0) baseTimeMs = Math.floor(newBaseMs);
    if (typeof newFps === 'number' && newFps >= 10 && newFps <= 120) frameDurationMs = 1000 / newFps;
    frameIndex = 0;
  };

  window.__mrtTickFrame = function(externalFrame) {
    hasExternalTick = true;
    clockLocked = true;
    frameIndex = externalFrame;
    var rp = window.__mrtRufflePlayer;
    if (rp && typeof rp.mrtStepFrame === 'function') {
      try { rp.mrtStepFrame(frameDurationMs); } catch (err) {}
      return;
    }
    if (rafLocked && rafQueue.size > 0) {
      var ts = virtualPerfMs();
      var batch = Array.from(rafQueue.entries());
      rafQueue.clear();
      for (var i = 0; i < batch.length; i++) {
        try { batch[i][1](ts); } catch (err) {}
      }
    }
  };

  window.__mrtGetChecksum = function() {
    var rp = window.__mrtRufflePlayer;
    if (rp && typeof rp.mrtGetStateHash === 'function') {
      try { return rp.mrtGetStateHash() >>> 0; } catch (err) {}
    }
    return ((seed ^ Math.imul(frameIndex, 0x9e3779b1)) >>> 0);
  };

  // 5. Virtual File System (VFS) for .zip HTML5 games
  var vfs = ${vfsJson};
  function resolveVfs(url) {
    if (!url || typeof url !== 'string') return url;
    if (url.indexOf('blob:') === 0 || url.indexOf('data:') === 0) return url;
    var clean = url.split('?')[0].split('#')[0];
    var origin = '';
    try { origin = window.location.origin; } catch (e) {}
    if (origin && origin !== 'null' && clean.indexOf(origin) === 0) clean = clean.slice(origin.length);
    clean = clean.split('\\\\').join('/');
    try { clean = decodeURIComponent(clean); } catch (e) {}
    while (clean.indexOf('./') === 0 || clean.indexOf('../') === 0 || clean.charAt(0) === '/') {
      clean = clean.indexOf('../') === 0 ? clean.slice(3) : clean.indexOf('./') === 0 ? clean.slice(2) : clean.slice(1);
    }
    if (!clean) return url;
    if (vfs[clean]) return vfs[clean];
    var lower = clean.toLowerCase();
    for (var k in vfs) {
      var kl = k.toLowerCase();
      if (kl === lower || kl.endsWith('/' + lower) || lower.endsWith('/' + kl)) {
        return vfs[k];
      }
    }
    return url;
  }

  if (Object.keys(vfs).length > 0) {
    var origFetch = window.fetch;
    if (origFetch) {
      window.fetch = function(input, init) {
        if (typeof input === 'string') input = resolveVfs(input);
        return origFetch.call(this, input, init);
      };
    }
    var origXhrOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url) {
      var args = Array.prototype.slice.call(arguments);
      args[1] = resolveVfs(String(url));
      return origXhrOpen.apply(this, args);
    };
    var origSetAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function(name, value) {
      var n = String(name).toLowerCase();
      if (n === 'src' || n === 'href' || n === 'poster' || n === 'data') value = resolveVfs(String(value));
      return origSetAttr.call(this, name, value);
    };
    [[HTMLScriptElement, 'src'], [HTMLLinkElement, 'href'], [HTMLSourceElement, 'src'], [HTMLVideoElement, 'poster']].forEach(function(p) {
      var d = Object.getOwnPropertyDescriptor(p[0].prototype, p[1]);
      if (d && d.set) {
        Object.defineProperty(p[0].prototype, p[1], {
          get: d.get, configurable: true,
          set: function(v) { d.set.call(this, resolveVfs(String(v))); }
        });
      }
    });
    var imgSrcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (imgSrcDesc && imgSrcDesc.set) {
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        get: imgSrcDesc.get,
        set: function(v) { imgSrcDesc.set.call(this, resolveVfs(v)); }
      });
    }
    var mediaSrcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
    if (mediaSrcDesc && mediaSrcDesc.set) {
      Object.defineProperty(HTMLMediaElement.prototype, 'src', {
        get: mediaSrcDesc.get,
        set: function(v) { mediaSrcDesc.set.call(this, resolveVfs(v)); }
      });
    }
  }
})();
</script>`;
}

/**
 * Unpacks a .zip archive using Central Directory parsing.
 */
async function extractZipArchive(
  zipBytes: Uint8Array
): Promise<{ htmlText: string; vfsMap: Record<string, string>; swf?: Uint8Array }> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const files = new Map<string, Uint8Array>();

  let eocdOffset = -1;
  const minEocd = Math.max(0, zipBytes.byteLength - 65557);
  for (let i = zipBytes.byteLength - 22; i >= minEocd; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  const decompressEntry = async (compression: number, compData: Uint8Array): Promise<Uint8Array> => {
    if (compression === 0) return compData;
    if (compression === 8 && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(compData as unknown as BufferSource);
      writer.close();
      const buf = await new Response(ds.readable).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error('ZIP içinde desteklenmeyen sıkıştırma yöntemi: ' + compression);
  };

  const pending: Promise<void>[] = [];
  if (eocdOffset !== -1) {
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    let cdOffset = view.getUint32(eocdOffset + 16, true);

    for (let idx = 0; idx < totalEntries && cdOffset + 46 <= zipBytes.byteLength; idx++) {
      if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
      const compression = view.getUint16(cdOffset + 10, true);
      const compSize = view.getUint32(cdOffset + 20, true);
      const nameLen = view.getUint16(cdOffset + 28, true);
      const extraLen = view.getUint16(cdOffset + 30, true);
      const commentLen = view.getUint16(cdOffset + 32, true);
      const localHeaderOffset = view.getUint32(cdOffset + 42, true);

      const fileName = new TextDecoder()
        .decode(zipBytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen))
        .replace(/\\/g, '/');

      if (!fileName.endsWith('/') && !fileName.startsWith('__MACOSX/') && localHeaderOffset + 30 <= zipBytes.byteLength) {
        const localNameLen = view.getUint16(localHeaderOffset + 26, true);
        const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const compData = zipBytes.subarray(dataStart, dataStart + compSize);
        pending.push(decompressEntry(compression, compData).then((d) => { files.set(fileName, d); }));
      }

      cdOffset += 46 + nameLen + extraLen + commentLen;
    }
  } else {
    let offset = 0;
    while (offset + 30 <= zipBytes.byteLength) {
      if (view.getUint32(offset, true) !== 0x04034b50) break;
      const compression = view.getUint16(offset + 8, true);
      const compSize = view.getUint32(offset + 18, true);
      const nameLen = view.getUint16(offset + 26, true);
      const extraLen = view.getUint16(offset + 28, true);
      const fileName = new TextDecoder()
        .decode(zipBytes.subarray(offset + 30, offset + 30 + nameLen))
        .replace(/\\/g, '/');
      const dataStart = offset + 30 + nameLen + extraLen;
      const compData = zipBytes.subarray(dataStart, dataStart + compSize);
      if (!fileName.endsWith('/')) {
        files.set(fileName, await decompressEntry(compression, compData));
      }
      offset = dataStart + compSize;
    }
  }

  await Promise.all(pending);

  let swfBest: Uint8Array | undefined;
  for (const [name, data] of files) {
    if (name.toLowerCase().endsWith('.swf') && (!swfBest || data.byteLength > swfBest.byteLength)) swfBest = data;
  }
  if (swfBest) return { htmlText: '', vfsMap: {}, swf: swfBest };

  let htmlPath = '';
  for (const name of files.keys()) {
    const lower = name.toLowerCase();
    if (lower.endsWith('index.html') || lower.endsWith('.html') || lower.endsWith('.htm')) {
      htmlPath = name;
      if (lower === 'index.html' || lower.endsWith('/index.html')) break;
    }
  }

  if (!htmlPath) {
    throw new Error('ZIP arşivinin içinde bir .html veya .swf oyun dosyası bulunamadı.');
  }

  const baseDir = htmlPath.includes('/') ? htmlPath.slice(0, htmlPath.lastIndexOf('/') + 1) : '';
  let htmlText = new TextDecoder().decode(files.get(htmlPath)!);

  const mimeMap: Record<string, string> = {
    js: 'application/javascript',
    mjs: 'application/javascript',
    css: 'text/css',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    json: 'application/json',
    xml: 'application/xml',
    wasm: 'application/wasm',
    ttf: 'font/ttf',
    woff: 'font/woff',
    woff2: 'font/woff2',
  };

  const lookup = new Map<string, string>();
  for (const name of files.keys()) lookup.set(name.toLowerCase(), name);

  const normalizePath = (p: string): string => {
    const out: string[] = [];
    for (const seg of p.split('/')) {
      if (seg === '' || seg === '.') continue;
      if (seg === '..') out.pop();
      else out.push(seg);
    }
    return out.join('/');
  };

  const findFile = (ref: string, fromDir: string): string | null => {
    if (!ref || /^(https?:|data:|blob:|javascript:|#|mailto:|\/\/)/i.test(ref)) return null;
    let clean = ref.split('#')[0].split('?')[0].replace(/\\/g, '/');
    try { clean = decodeURIComponent(clean); } catch {}
    const abs = clean.startsWith('/')
      ? normalizePath(baseDir + clean)
      : normalizePath(fromDir + clean);
    const hit = lookup.get(abs.toLowerCase());
    if (hit) return hit;
    const rootHit = lookup.get(normalizePath(clean).toLowerCase());
    if (rootHit) return rootHit;
    const suffix = '/' + normalizePath(clean).toLowerCase();
    for (const [lower, real] of lookup) {
      if (lower.endsWith(suffix)) return real;
    }
    return null;
  };

  const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
  const mimeOf = (p: string) => mimeMap[p.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
  const blobCache = new Map<string, string>();
  const makeBlob = (real: string, data: Uint8Array): string => {
    const url = URL.createObjectURL(new Blob([data as unknown as BlobPart], { type: mimeOf(real) }));
    blobCache.set(real, url);
    return url;
  };

  for (const [real, data] of files) {
    if (real === htmlPath) continue;
    const ext = real.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'css' || ext === 'js' || ext === 'mjs') continue;
    makeBlob(real, data);
  }
  const rewriteCss = (css: string, cssDir: string): string =>
    css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (m, q, ref) => {
      const real = findFile(ref.trim(), cssDir);
      const blob = real ? blobCache.get(real) : null;
      return blob ? `url(${q}${blob}${q})` : m;
    });
  for (const [real, data] of files) {
    if (!real.toLowerCase().endsWith('.css')) continue;
    const css = rewriteCss(new TextDecoder().decode(data), dirOf(real));
    makeBlob(real, new TextEncoder().encode(css));
  }
  for (const [real, data] of files) {
    const ext = real.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'js' || ext === 'mjs') makeBlob(real, data);
  }

  const htmlDir = dirOf(htmlPath);
  const parsed = new DOMParser().parseFromString(htmlText, 'text/html');

  parsed.querySelectorAll('script[src]').forEach((el) => {
    const real = findFile(el.getAttribute('src') ?? '', htmlDir);
    if (!real) return;
    el.setAttribute('src', blobCache.get(real)!);
  });
  parsed.querySelectorAll('[src], [href], [poster], [data]').forEach((el) => {
    for (const attr of ['src', 'href', 'poster', 'data']) {
      const v = el.getAttribute(attr);
      if (!v) continue;
      const real = findFile(v, htmlDir);
      const blob = real ? blobCache.get(real) : null;
      if (blob) el.setAttribute(attr, blob);
    }
  });
  parsed.querySelectorAll('style').forEach((el) => {
    el.textContent = rewriteCss(el.textContent ?? '', htmlDir);
  });
  parsed.querySelectorAll('[style]').forEach((el) => {
    el.setAttribute('style', rewriteCss(el.getAttribute('style') ?? '', htmlDir));
  });
  htmlText = '<!DOCTYPE html>\n' + parsed.documentElement.outerHTML;

  const vfsMap: Record<string, string> = {};
  for (const [real, url] of blobCache) {
    vfsMap[real] = url;
    if (baseDir && real.startsWith(baseDir)) vfsMap[real.slice(baseDir.length)] = url;
    if (htmlDir && real.startsWith(htmlDir)) vfsMap[real.slice(htmlDir.length)] = url;
  }

  return { htmlText, vfsMap };
}

export class WebGameCore implements EmulatorCore {
  public readonly consoleType: 'flash' | 'web';
  public readonly supportsFastRollback = false;
  public readonly syncHandshakeKind = 'seed' as const;

  private hostContainer: HTMLElement | null = null;
  private iframe: HTMLIFrameElement | null = null;
  private ghostCursorEl: HTMLDivElement | null = null;
  private prevP1Mask = 0;
  private prevP2Mask = 0;
  private frameCounter = 0;
  private layout: WebKeyLayout = 'auto-p1-wasd';
  private currentRom: RomInfo | null = null;
  private isOnline = false;
  private isLocalMouseAuthority = true;
  private syntheticPointerEntered = false;
  private remotePlayHostMode = false;
  private pointerLockRequested = false;

  // Deterministic seed & virtual clock
  private masterSeed = 0x6d727463;
  private baseTimestampMs = 1700000000000;

  // Frame-locked local mouse capture state with sub-frame Click Latch
  private localMouse: MouseFrameState = { ...EMPTY_MOUSE_STATE };
  private prevSyncedMouse: MouseFrameState = { ...EMPTY_MOUSE_STATE };
  private heldMouseButtons = 0;
  private latchedDownButtons = 0;
  private ghostCursorLabel = 'YETKİLİ FARE';

  private splitSampler?: () => { p1: number; p2: number };
  private onExternalKey?: (code: string, pressed: boolean, key?: string, keyCode?: number) => void;
  private onSendWebEvent?: (ev: WebRemoteEvent) => void;
  private onShiftTab?: () => void;
  private customRuffleUrl: string;
  public targetFps = 60;
  private swfUrl: string | null = null;
  private onAspect?: (ratio: number | null) => void;
  private keyRemaps: KeyRemapRule[] = [];
  private injectedRawKeysHeld = new Set<string>();

  constructor(options: {
    isFlash?: boolean;
    layout?: WebKeyLayout;
    keyRemaps?: KeyRemapRule[];
    isOnline?: boolean;
    isLocalMouseAuthority?: boolean;
    customRuffleUrl?: string;
    splitSampler?: () => { p1: number; p2: number };
    onExternalKey?: (code: string, pressed: boolean, key?: string, keyCode?: number) => void;
    onSendWebEvent?: (ev: WebRemoteEvent) => void;
    onShiftTab?: () => void;
    onAspect?: (ratio: number | null) => void;
  } = {}) {
    this.consoleType = options.isFlash ? 'flash' : 'web';
    this.onAspect = options.onAspect;
    this.layout = options.layout ?? 'full-passthrough';
    this.keyRemaps = options.keyRemaps ? [...options.keyRemaps] : [];
    this.isOnline = options.isOnline ?? false;
    this.isLocalMouseAuthority = options.isLocalMouseAuthority ?? true;
    this.customRuffleUrl = (options.customRuffleUrl ?? '').trim();
    this.splitSampler = options.splitSampler;
    this.onExternalKey = options.onExternalKey;
    this.onSendWebEvent = options.onSendWebEvent;
    this.onShiftTab = options.onShiftTab;
  }

  /** Live volume for Ruffle (Flash) and any <audio>/<video> inside the HTML5 game iframe. */
  public setVolume(volume: number): void {
    const v = Math.max(0, Math.min(1, volume));
    try {
      const win = this.iframe?.contentWindow as any;
      const doc = this.iframe?.contentDocument;
      const ruffle = win?.__mrtRufflePlayer;
      if (ruffle) ruffle.volume = v;
      doc?.querySelectorAll('audio,video').forEach((m) => {
        (m as HTMLMediaElement).volume = v;
      });
    } catch {}
  }

  /** Returns keyboard focus into the running game after an overlay/dialog closed. */
  public focusGame(): void {
    try {
      this.iframe?.focus();
      const win = this.iframe?.contentWindow as any;
      const doc = this.iframe?.contentDocument;
      if (win && doc) {
        const stage = this.resolveStageTarget(win, doc);
        stage.focusEl?.focus({ preventScroll: true });
      }
    } catch {}
  }

  public initDeterministicSeed(seed: number, baseTimestampMs: number): void {
    this.masterSeed = seed >>> 0;
    this.baseTimestampMs = Math.floor(baseTimestampMs);
    const win = this.iframe?.contentWindow as any;
    if (win && typeof win.__mrtReSeed === 'function') {
      win.__mrtReSeed(this.masterSeed, this.baseTimestampMs, this.targetFps);
    }
  }

  public setKeyLayout(layout: WebKeyLayout): void {
    this.layout = layout;
  }

  public setKeyRemaps(remaps: KeyRemapRule[]): void {
    this.keyRemaps = [...remaps];
  }

  public injectRawKey(code: string, pressed: boolean, key?: string, keyCode?: number): void {
    const desc = codeToKeyDescriptor(code, key, keyCode);
    if (pressed) {
      this.injectedRawKeysHeld.add(desc.code);
    } else {
      this.injectedRawKeysHeld.delete(desc.code);
    }
    this.dispatchKey(pressed ? 'keydown' : 'keyup', desc);
  }

  public releaseAllInjectedRawKeys(): void {
    for (const code of Array.from(this.injectedRawKeysHeld)) {
      this.dispatchKey('keyup', codeToKeyDescriptor(code));
    }
    this.injectedRawKeysHeld.clear();
  }

  public setOnline(online: boolean): void {
    this.isOnline = online;
    this.updateGhostCursorVisibility();
  }

  /**
   * When true, Host runs the single authoritative game instance and streams 60fps canvas+audio
   * to Guest over WebRTC: Host's own trusted mouse works 100% natively when Host has authority,
   * while Guest's remote inputs (P2 keys + Guest mouse when authorized) inject straight into Host!
   */
  public setRemotePlayHostMode(enabled: boolean): void {
    this.remotePlayHostMode = enabled;
    this.updateGhostCursorVisibility();
  }

  /**
   * Captures the live 60fps WebGL/2D game canvas + WebAudio stream from inside the iframe (incl. Ruffle Shadow DOM).
   */
  public async captureGameStream(fps = 60): Promise<MediaStream | null> {
    for (let attempt = 0; attempt < 60; attempt++) {
      const win = this.iframe?.contentWindow as any;
      const doc = this.iframe?.contentDocument;
      if (win && doc) {
        const stage = this.resolveStageTarget(win, doc);
        const cv = stage.canvas as HTMLCanvasElement | null;
        if (cv && cv.tagName === 'CANVAS' && cv.width > 32 && cv.height > 32 && typeof cv.captureStream === 'function') {
          const out = new MediaStream();
          const vStream = cv.captureStream(fps);
          for (const t of vStream.getVideoTracks()) out.addTrack(t);
          const aStream: MediaStream | undefined = win.__mrtAudioStream;
          if (aStream) {
            for (const t of aStream.getAudioTracks()) out.addTrack(t);
          }
          return out;
        }
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    return null;
  }

  /**
   * Directly applies Guest's mouse state on Host in Remote Play mode (when Guest holds mouse authority).
   */
  public injectRemotePlayMouse(mouse: MouseFrameState): void {
    if (!this.isLocalMouseAuthority) {
      this.applySynchronizedMouse(mouse);
    }
  }

  public setMouseAuthority(isLocalAuthority: boolean): void {
    this.isLocalMouseAuthority = isLocalAuthority;
    this.syntheticPointerEntered = false;
    this.heldMouseButtons = 0;
    this.latchedDownButtons = 0;
    this.prevSyncedMouse = { ...EMPTY_MOUSE_STATE };
    if (isLocalAuthority) {
      // Immediately start streaming pointer state upon receiving authority
      this.localMouse.active = true;
    } else if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {}
    }
    this.updateGhostCursorVisibility();
  }

  public setGhostCursorLabel(label: string): void {
    this.ghostCursorLabel = label;
    const tag = this.ghostCursorEl?.querySelector('.ghost-cursor-tag');
    if (tag) tag.textContent = label;
  }

  public setPointerLockEnabled(enabled: boolean): void {
    this.pointerLockRequested = enabled;
    const target = this.iframe;
    if (!target) return;
    if (enabled && this.isLocalMouseAuthority) {
      try {
        target.requestPointerLock?.();
      } catch {}
    } else if (!enabled && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {}
    }
  }

  public sampleLocalMouse(): MouseFrameState {
    // Latch guarantees even a <16ms click stays DOWN for 1 full frame, then UP next frame
    const effectiveButtons = (this.heldMouseButtons | this.latchedDownButtons) & 0x07;
    this.latchedDownButtons = 0;
    const snap: MouseFrameState = {
      nx: this.localMouse.nx,
      ny: this.localMouse.ny,
      buttons: effectiveButtons,
      wheel: this.localMouse.wheel,
      active: this.localMouse.active,
    };
    this.localMouse.wheel = 0;
    return snap;
  }

  public async init(canvas: HTMLCanvasElement): Promise<void> {
    if (!document.querySelector('link[data-ruffle-prefetch]')) {
      const l = document.createElement('link');
      l.rel = 'prefetch';
      l.as = 'script';
      l.href = this.customRuffleUrl || RUFFLE_CDN[0];
      l.setAttribute('data-ruffle-prefetch', '1');
      document.head.appendChild(l);
    }
    this.hostContainer = canvas.parentElement;
    this.ensureGhostCursor();
  }

  private ensureGhostCursor(): void {
    if (!this.hostContainer) return;
    if (!this.ghostCursorEl) {
      const el = document.createElement('div');
      el.className = 'ghost-cursor hidden';
      el.innerHTML = `<span class="ghost-cursor-dot"></span><span class="ghost-cursor-tag">YETKİLİ FARE</span>`;
      this.hostContainer.appendChild(el);
      this.ghostCursorEl = el;
    }
  }

  private updateGhostCursorVisibility(): void {
    if (!this.ghostCursorEl) return;
    const show = this.isOnline && !this.isLocalMouseAuthority;
    this.ghostCursorEl.classList.toggle('hidden', !show);
  }

  public async loadRom(rom: RomInfo): Promise<void> {
    this.currentRom = rom;
    this.targetFps = 60;
    this.prevP1Mask = 0;
    this.prevP2Mask = 0;
    this.frameCounter = 0;
    this.localMouse = { ...EMPTY_MOUSE_STATE };
    this.prevSyncedMouse = { ...EMPTY_MOUSE_STATE };

    if (!this.hostContainer) return;
    this.removeIframe();
    this.ensureGhostCursor();
    this.updateGhostCursorVisibility();

    const iframe = document.createElement('iframe');
    iframe.className = 'web-game-frame';
    iframe.setAttribute('allow', 'autoplay; fullscreen; gamepad');
    this.hostContainer.appendChild(iframe);
    this.iframe = iframe;

    const ext = rom.name.split('.').pop()?.toLowerCase() ?? 'html';

    if (ext === 'swf') {
      await this.bootSwfGame(iframe, rom.data);
    } else if (ext === 'zip') {
      const { htmlText, vfsMap, swf } = await extractZipArchive(rom.data);
      if (swf) await this.bootSwfGame(iframe, swf);
      else this.bootHtmlGame(iframe, htmlText, vfsMap);
    } else {
      const htmlStr = new TextDecoder().decode(rom.data);
      this.bootHtmlGame(iframe, htmlStr, {});
    }
  }

  private attachIframeInputBridge(iframe: HTMLIFrameElement): void {
    const bindDoc = () => {
      const win = iframe.contentWindow;
      const doc = iframe.contentDocument;
      if (!win || !doc || (win as any).__mrtBridgeBound) return;
      (win as any).__mrtBridgeBound = true;

      // 1. Keyboard bridge (supports Full Keyboard 1:1 + Custom Remapper + Classic 2P layouts)
      const handleKey = (e: KeyboardEvent, pressed: boolean) => {
        if ((e as any).__mrtSynced) return;

        // Shift+Tab inside the game iframe must open the Big Picture control center
        if (e.shiftKey && e.code === 'Tab') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (pressed) this.onShiftTab?.();
          return;
        }

        // Prevent Space/Tab/Arrows from scrolling or stealing iframe focus
        if (
          e.code === 'Space' ||
          e.code === 'Tab' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight'
        ) {
          e.preventDefault();
        }

        this.onExternalKey?.(e.code, pressed, e.key, e.keyCode || e.which || 0);

        // Full Keyboard Passthrough mode: 100+ keys work natively 1:1, with optional custom key remapping!
        if (this.layout === 'full-passthrough') {
          const remap = this.keyRemaps.find((r) => r.from === e.code);
          if (remap && remap.to && remap.to !== e.code) {
            e.stopImmediatePropagation();
            e.preventDefault();
            const targetDesc = codeToKeyDescriptor(remap.to);
            this.dispatchKey(pressed ? 'keydown' : 'keyup', targetDesc);
            if (this.isOnline && !this.remotePlayHostMode) {
              this.onSendWebEvent?.({
                kind: 'rawkey',
                type: pressed ? 'keydown' : 'keyup',
                key: targetDesc.key,
                code: targetDesc.code,
                keyCode: targetDesc.keyCode,
              });
            }
            return;
          }

          if (this.isOnline && !this.remotePlayHostMode) {
            this.onSendWebEvent?.({
              kind: 'rawkey',
              type: pressed ? 'keydown' : 'keyup',
              key: e.key,
              code: e.code,
              keyCode: e.keyCode || e.which,
            });
          }
          return;
        }

        // Classic 2P mapped layout
        if (MAPPED_CODES.has(e.code)) {
          e.stopImmediatePropagation();
          e.preventDefault();
          return;
        }

        if (this.isOnline && !this.remotePlayHostMode) {
          this.onSendWebEvent?.({
            kind: 'rawkey',
            type: pressed ? 'keydown' : 'keyup',
            key: e.key,
            code: e.code,
            keyCode: e.keyCode || e.which,
          });
        }
      };

      win.addEventListener('keydown', (e) => handleKey(e, true), true);
      win.addEventListener('keyup', (e) => handleKey(e, false), true);

      // 2. Single-Authority Mouse Capture Bridge (canvas-relative normalization + click latch)
      const captureMouseEvent = (e: MouseEvent | PointerEvent | WheelEvent) => {
        if ((e as any).__mrtSynced) return;

        // Offline OR Host-with-authority in Remote Play mode: let browser's 100% native trusted clicks pass straight to Ruffle/HTML5!
        if (!this.isOnline || (this.remotePlayHostMode && this.isLocalMouseAuthority)) {
          if (e.type === 'mousedown' && this.pointerLockRequested && !doc.pointerLockElement) {
            try { doc.body?.requestPointerLock?.(); } catch {}
          }
          return;
        }

        // Always prevent raw unsynchronized UI interaction when online
        e.stopImmediatePropagation();
        if (e.type !== 'mousemove' && e.type !== 'pointermove') {
          e.preventDefault();
        }

        if (!this.isLocalMouseAuthority) {
          return;
        }

        const stage = this.resolveStageTarget(win, doc);
        const rect = stage.rect;
        const w = Math.max(1, rect.width);
        const h = Math.max(1, rect.height);

        if (this.pointerLockRequested && (e.type === 'mousedown' || e.type === 'pointerdown') && !doc.pointerLockElement) {
          try { doc.body?.requestPointerLock?.(); } catch {}
        }

        if (doc.pointerLockElement) {
          const dx = ((e as MouseEvent).movementX || 0) / w;
          const dy = ((e as MouseEvent).movementY || 0) / h;
          const curX = this.localMouse.nx / 65535;
          const curY = this.localMouse.ny / 65535;
          this.localMouse.nx = Math.max(0, Math.min(65535, Math.round((curX + dx) * 65535)));
          this.localMouse.ny = Math.max(0, Math.min(65535, Math.round((curY + dy) * 65535)));
        } else {
          const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / w));
          const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / h));
          this.localMouse.nx = Math.round(nx * 65535);
          this.localMouse.ny = Math.round(ny * 65535);
        }

        this.localMouse.active = true;
        if (e.type === 'mousedown' || e.type === 'pointerdown') {
          const bit = e.button === 0 ? 1 : e.button === 2 ? 2 : e.button === 1 ? 4 : 0;
          this.heldMouseButtons |= bit;
          this.latchedDownButtons |= bit;
        } else if (e.type === 'mouseup' || e.type === 'pointerup') {
          const bit = e.button === 0 ? 1 : e.button === 2 ? 2 : e.button === 1 ? 4 : 0;
          this.heldMouseButtons &= ~bit;
        } else if (typeof (e as MouseEvent).buttons === 'number') {
          this.heldMouseButtons = (e as MouseEvent).buttons & 0x07;
        }

        if (e.type === 'wheel') {
          const delta = Math.sign((e as WheelEvent).deltaY) * Math.min(120, Math.abs(Math.round((e as WheelEvent).deltaY)));
          this.localMouse.wheel = Math.max(-127, Math.min(127, this.localMouse.wheel + delta));
        }
      };

      const mouseTypes = [
        'pointermove',
        'pointerdown',
        'pointerup',
        'pointerenter',
        'pointerleave',
        'pointerover',
        'pointerout',
        'mousemove',
        'mousedown',
        'mouseup',
        'mouseenter',
        'mouseleave',
        'mouseover',
        'mouseout',
        'click',
        'dblclick',
        'contextmenu',
        'wheel',
      ] as const;

      for (const evType of mouseTypes) {
        win.addEventListener(evType, captureMouseEvent as EventListener, true);
      }
    };

    iframe.addEventListener('load', bindDoc);
    setTimeout(bindDoc, 50);
    setTimeout(bindDoc, 300);
  }

  public applyRemoteWebEvent(ev: WebRemoteEvent): void {
    const win = this.iframe?.contentWindow;
    const doc = this.iframe?.contentDocument;
    if (!win || !doc) return;

    if (ev.kind === 'rawkey' && ev.code && ev.key !== undefined) {
      this.dispatchKey(ev.type === 'keydown' ? 'keydown' : 'keyup', {
        key: ev.key,
        code: ev.code,
        keyCode: ev.keyCode ?? 0,
      });
    }
  }

  /**
   * Resolves the canonical game canvas, focusable container, and bounding rect
   * (drilling cleanly into Ruffle's Shadow DOM when playing Flash .swf games).
   */
  private resolveStageTarget(
    win: any,
    doc: Document
  ): {
    canvas: HTMLElement | null;
    focusEl: HTMLElement | null;
    ruffle: any;
    rect: { left: number; top: number; width: number; height: number };
  } {
    const ruffle = win.__mrtRufflePlayer || doc.querySelector('ruffle-player');
    let canvas: HTMLElement | null = null;
    let focusEl: HTMLElement | null = null;

    if (ruffle) {
      const sr: ShadowRoot | null = ruffle.shadowRoot || null;
      const rCanvas = sr?.querySelector('canvas') as HTMLElement | null;
      const rContainer = (sr?.querySelector('#container') || sr?.querySelector('[tabindex]')) as HTMLElement | null;
      canvas = rCanvas || (ruffle as HTMLElement);
      focusEl = rContainer || rCanvas || (ruffle as HTMLElement);
    } else {
      let best: HTMLCanvasElement | null = null;
      let bestArea = 0;
      doc.querySelectorAll('canvas').forEach((c) => {
        const area = c.width * c.height;
        if (area > bestArea) {
          best = c;
          bestArea = area;
        }
      });
      canvas = best || doc.body;
      focusEl = canvas;
    }

    const r = canvas?.getBoundingClientRect?.();
    const rect =
      r && r.width > 10 && r.height > 10
        ? { left: r.left, top: r.top, width: r.width, height: r.height }
        : { left: 0, top: 0, width: Math.max(1, win.innerWidth), height: Math.max(1, win.innerHeight) };

    return { canvas, focusEl, ruffle, rect };
  }

  /**
   * Applies the deterministic, frame-locked mouse state identically on BOTH Host and Guest.
   */
  private applySynchronizedMouse(mouse: MouseFrameState): void {
    if (!mouse.active) return;

    const win = this.iframe?.contentWindow as any;
    const doc = this.iframe?.contentDocument;
    if (!win || !doc) return;

    const stage = this.resolveStageTarget(win, doc);
    const rect = stage.rect;
    const normX = Math.max(0, Math.min(1, mouse.nx / 65535));
    const normY = Math.max(0, Math.min(1, mouse.ny / 65535));
    const x = rect.left + normX * rect.width;
    const y = rect.top + normY * rect.height;

    // Update Ghost Cursor overlay accurately relative to hostContainer
    if (this.ghostCursorEl && !this.isLocalMouseAuthority && this.isOnline && this.iframe) {
      const hostW = Math.max(1, this.iframe.clientWidth || win.innerWidth);
      const hostH = Math.max(1, this.iframe.clientHeight || win.innerHeight);
      const pctX = Math.max(0, Math.min(100, (x / hostW) * 100));
      const pctY = Math.max(0, Math.min(100, (y / hostH) * 100));
      this.ghostCursorEl.style.left = `${pctX.toFixed(2)}%`;
      this.ghostCursorEl.style.top = `${pctY.toFixed(2)}%`;
      this.ghostCursorEl.classList.toggle('down', mouse.buttons !== 0);
      const tag = this.ghostCursorEl.querySelector('.ghost-cursor-tag');
      if (tag && tag.textContent !== this.ghostCursorLabel) {
        tag.textContent = this.ghostCursorLabel;
      }
    }

    // If custom deterministic Ruffle exposes direct mouse API, use it
    if (stage.ruffle && typeof stage.ruffle.mrtSetMouse === 'function') {
      try {
        stage.ruffle.mrtSetMouse(normX, normY, mouse.buttons, mouse.wheel);
        this.prevSyncedMouse = { ...mouse };
        return;
      } catch {}
    }

    // For Ruffle Flash games, ALWAYS target the WebGL <canvas> inside shadowRoot so overlay divs never swallow clicks!
    // For HTML5 games, prefer elementFromPoint (so DOM menu buttons work) falling back to stage.canvas.
    let target: Element | null = stage.ruffle
      ? stage.canvas
      : doc.elementFromPoint(x, y) || stage.canvas || doc.body;
    if (!target) return;

    const prev = this.prevSyncedMouse;
    const moved = mouse.nx !== prev.nx || mouse.ny !== prev.ny;
    const baseInit: MouseEventInit & { composed?: boolean } = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: x,
      clientY: y,
      screenX: x,
      screenY: y,
      buttons: mouse.buttons,
      view: win,
    };

    const localX = normX * rect.width;
    const localY = normY * rect.height;

    const patchCoords = (ev: Event) => {
      try {
        // Ruffle WASM (ruffle_web) reads event.offsetX / offsetY to map pointer to Flash stage!
        Object.defineProperty(ev, 'offsetX', { get: () => localX });
        Object.defineProperty(ev, 'offsetY', { get: () => localY });
        Object.defineProperty(ev, 'pageX', { get: () => x });
        Object.defineProperty(ev, 'pageY', { get: () => y });
      } catch {}
      (ev as any).__mrtSynced = true;
    };

    const fire = (type: string, button = 0) => {
      try {
        if (type.startsWith('pointer')) {
          const P = win.PointerEvent || PointerEvent;
          const pev = new P(type, {
            ...baseInit,
            button,
            isPrimary: true,
            pointerId: 1,
            pointerType: 'mouse',
            width: 1,
            height: 1,
            pressure: mouse.buttons ? 0.5 : 0,
          });
          patchCoords(pev);
          target!.dispatchEvent(pev);
        } else {
          const M = win.MouseEvent || MouseEvent;
          const mev = new M(type, { ...baseInit, button });
          patchCoords(mev);
          target!.dispatchEvent(mev);
        }
      } catch {}
    };

    if (!this.syntheticPointerEntered && !this.isLocalMouseAuthority) {
      this.syntheticPointerEntered = true;
      fire('pointerover', 0);
      fire('pointerenter', 0);
      fire('mouseover', 0);
      fire('mouseenter', 0);
    }

    if (moved) {
      fire('pointermove', 0);
      fire('mousemove', 0);
    }

    const checks: Array<[number, number]> = [
      [1, 0],
      [2, 2],
      [4, 1],
    ];
    for (const [bit, btnCode] of checks) {
      const wasDown = (prev.buttons & bit) !== 0;
      const isDown = (mouse.buttons & bit) !== 0;
      if (!wasDown && isDown) {
        // Ensure Ruffle / HTML5 canvas holds focus so clicks & subsequent keys register cleanly
        try {
          stage.focusEl?.focus?.({ preventScroll: true });
        } catch {}
        fire('pointerdown', btnCode);
        fire('mousedown', btnCode);
      } else if (wasDown && !isDown) {
        fire('pointerup', btnCode);
        fire('mouseup', btnCode);
        if (btnCode === 0) fire('click', 0);
      }
    }

    if (mouse.wheel !== 0) {
      try {
        const W = win.WheelEvent || WheelEvent;
        const wev = new W('wheel', { ...baseInit, deltaY: mouse.wheel });
        (wev as any).__mrtSynced = true;
        target.dispatchEvent(wev);
      } catch {}
    }

    this.prevSyncedMouse = { ...mouse };
  }

  private bootHtmlGame(
    iframe: HTMLIFrameElement,
    rawHtml: string,
    vfsMap: Record<string, string>
  ): void {
    const harness = buildDeterministicHarnessScript({
      vfsMap,
      masterSeed: this.masterSeed,
      baseTimestampMs: this.baseTimestampMs,
      targetFps: this.targetFps,
      lockRaf: true,
      patchCryptoRng: true,
    });
    let injected = rawHtml;
    if (/<head[^>]*>/i.test(injected)) {
      injected = injected.replace(/<head[^>]*>/i, (match) => `${match}\n${harness}`);
    } else if (/<html[^>]*>/i.test(injected)) {
      injected = injected.replace(/<html[^>]*>/i, (match) => `${match}\n<head>${harness}</head>`);
    } else {
      injected = `${harness}\n${injected}`;
    }

    const doc = iframe.contentDocument;
    if (doc) {
      doc.open();
      doc.write(injected);
      doc.close();
    } else {
      iframe.srcdoc = injected;
    }

    this.attachIframeInputBridge(iframe);
    this.detectHtmlAspect(iframe);
  }

  private detectHtmlAspect(iframe: HTMLIFrameElement): void {
    this.onAspect?.(null);
    let tries = 0;
    const timer = window.setInterval(() => {
      tries++;
      if (this.iframe !== iframe || tries > 20) {
        window.clearInterval(timer);
        return;
      }
      const doc = iframe.contentDocument;
      if (!doc) return;
      let best: HTMLCanvasElement | null = null;
      let bestArea = 0;
      doc.querySelectorAll('canvas').forEach((c) => {
        const area = c.width * c.height;
        if (area > bestArea) {
          best = c;
          bestArea = area;
        }
      });
      const cv = best as HTMLCanvasElement | null;
      if (cv && cv.width > 64 && cv.height > 64) {
        this.onAspect?.(cv.width / cv.height);
        window.clearInterval(timer);
      }
    }, 300);
  }

  private async readSwfAspect(bytes: Uint8Array): Promise<number | null> {
    try {
      const sig = String.fromCharCode(bytes[0], bytes[1], bytes[2]);
      let head: Uint8Array;
      if (sig === 'FWS') {
        head = bytes.subarray(8, 8 + 32);
      } else if (sig === 'CWS') {
        const ds = new DecompressionStream('deflate');
        const w = ds.writable.getWriter();
        w.write(bytes.subarray(8) as unknown as BufferSource);
        w.close();
        const buf = new Uint8Array(await new Response(ds.readable).arrayBuffer());
        head = buf.subarray(0, 32);
      } else {
        return null;
      }
      const nbits = head[0] >> 3;
      let pos = 5;
      const readBits = (n: number): number => {
        let v = 0;
        for (let i = 0; i < n; i++, pos++) v = (v << 1) | ((head[pos >> 3] >> (7 - (pos & 7))) & 1);
        return v;
      };
      const xmin = readBits(nbits);
      const xmax = readBits(nbits);
      const ymin = readBits(nbits);
      const ymax = readBits(nbits);
      const w = xmax - xmin;
      const h = ymax - ymin;
      const rectBytes = Math.ceil((5 + 4 * nbits) / 8);
      const fps = head[rectBytes + 1] + head[rectBytes] / 256;
      if (fps >= 1 && fps <= 120) this.targetFps = fps;
      return w > 0 && h > 0 ? w / h : null;
    } catch {
      return null;
    }
  }

  private async bootSwfGame(iframe: HTMLIFrameElement, swfBytes: Uint8Array): Promise<void> {
    this.onAspect?.(null);
    const ratio = await this.readSwfAspect(swfBytes);
    if (ratio && this.iframe === iframe) this.onAspect?.(ratio);

    const swfUrl = URL.createObjectURL(new Blob([swfBytes as unknown as BlobPart], { type: 'application/x-shockwave-flash' }));
    this.swfUrl = swfUrl;

    const harness = buildDeterministicHarnessScript({
      masterSeed: this.masterSeed,
      baseTimestampMs: this.baseTimestampMs,
      targetFps: this.targetFps,
      // Keep native rAF unlocked for stock Ruffle WASM so WebGL/keyboard polling never stalls;
      // custom Ruffle build with mrtStepFrame() is stepped directly by __mrtTickFrame().
      lockRaf: false,
      patchCryptoRng: true,
    });

    const primaryRuffle = this.customRuffleUrl || RUFFLE_CDN[0];
    const fallbackRuffle = this.customRuffleUrl ? RUFFLE_CDN[0] : RUFFLE_CDN[1];

    const swfRunnerHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
${harness}
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #000; overflow: hidden; display: flex; align-items: center; justify-content: center; font-family: Consolas, monospace; color: #ebe5d6; }
  #player { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
  ruffle-player, ruffle-embed { width: 100% !important; height: 100% !important; }
</style>
<script src="${primaryRuffle}" onerror="var s=document.createElement('script');s.src='${fallbackRuffle}';document.head.appendChild(s);"></script>
</head>
<body>
  <div id="player">Deterministik Flash motoru (Ruffle) yükleniyor…</div>
  <script>
    function bootRuffle() {
      if (!window.RufflePlayer || !window.RufflePlayer.newest) {
        setTimeout(bootRuffle, 120);
        return;
      }
      var ruffle = window.RufflePlayer.newest();
      var container = document.getElementById('player');
      container.innerHTML = '';
      var player = ruffle.createPlayer();
      player.style.width = '100%';
      player.style.height = '100%';
      container.appendChild(player);
      window.__mrtRufflePlayer = player;
      player.load({
        url: "${swfUrl}",
        autoplay: 'on',
        quality: 'high',
        preferredRenderer: 'webgl',
        maxExecutionDuration: 60,
        unmuteOverlay: 'hidden',
        letterbox: 'off',
        warnOnUnsupportedContent: false,
        // Custom deterministic Ruffle WASM options (safely ignored by stock Ruffle)
        masterSeed: ${this.masterSeed >>> 0},
        baseTimestampMs: ${Math.floor(this.baseTimestampMs)},
        manualTick: true
      });
    }
    window.addEventListener('DOMContentLoaded', bootRuffle);
  </script>
</body>
</html>`;

    const doc = iframe.contentDocument;
    if (doc) {
      doc.open();
      doc.write(swfRunnerHtml);
      doc.close();
    } else {
      iframe.srcdoc = swfRunnerHtml;
    }

    this.attachIframeInputBridge(iframe);
  }

  private dispatchKey(type: 'keydown' | 'keyup', desc: KeyDescriptor): void {
    const win = this.iframe?.contentWindow as any;
    const doc = this.iframe?.contentDocument;
    if (!win || !doc) return;

    const stage = this.resolveStageTarget(win, doc);

    // Ensure Ruffle container / game canvas has focus so keyboard input is accepted
    if (type === 'keydown' && stage.focusEl) {
      try {
        if (doc.activeElement !== stage.focusEl && doc.activeElement !== stage.ruffle) {
          stage.focusEl.focus({ preventScroll: true });
        }
      } catch {}
    }

    const EventCtor = win.KeyboardEvent || KeyboardEvent;
    const ev = new EventCtor(type, {
      key: desc.key,
      code: desc.code,
      keyCode: desc.keyCode,
      which: desc.keyCode,
      bubbles: true,
      cancelable: true,
      composed: true,
      view: win,
    });
    try {
      Object.defineProperty(ev, 'keyCode', { get: () => desc.keyCode });
      Object.defineProperty(ev, 'which', { get: () => desc.keyCode });
      Object.defineProperty(ev, 'key', { get: () => desc.key });
      Object.defineProperty(ev, 'code', { get: () => desc.code });
    } catch {}
    (ev as any).__mrtSynced = true;

    try {
      // Dispatch ONCE to the deepest active target; bubbles:true + composed:true
      // carries it cleanly through Ruffle shadow #container -> ruffle-player -> document -> window!
      const target: EventTarget = stage.canvas || stage.focusEl || doc.body || win;
      target.dispatchEvent(ev);
    } catch {}
  }

  private syncPlayerKeys(
    prevMask: number,
    nextMask: number,
    profile: Record<number, KeyDescriptor>
  ): void {
    const diff = prevMask ^ nextMask;
    if (diff === 0) return;

    for (const bit of ALL_BITS) {
      if ((diff & bit) !== 0) {
        const desc = profile[bit];
        if (desc) {
          const pressed = (nextMask & bit) !== 0;
          this.dispatchKey(pressed ? 'keydown' : 'keyup', desc);
        }
      }
    }
  }

  public stepFrame(p1Mask: number, p2Mask: number, _render: boolean, mouseState?: MouseFrameState): void {
    this.frameCounter++;

    if (this.layout !== 'full-passthrough') {
      let effP1 = p1Mask;
      let effP2 = p2Mask;

      if (!this.isOnline && this.splitSampler) {
        const split = this.splitSampler();
        effP1 = split.p1;
        effP2 = split.p2;
      }

      const p1Profile = this.layout === 'auto-p1-arrows' ? P2_ARROWS_PROFILE : P1_WASD_PROFILE;
      const p2Profile = this.layout === 'auto-p1-arrows' ? P1_WASD_PROFILE : P2_ARROWS_PROFILE;

      // 1. Apply synchronized keyboard transitions (classic mapped layout)
      this.syncPlayerKeys(this.prevP1Mask, effP1, p1Profile);
      this.syncPlayerKeys(this.prevP2Mask, effP2, p2Profile);
      this.prevP1Mask = effP1;
      this.prevP2Mask = effP2;
    }

    // 2. Apply synchronized frame-locked mouse state (when online)
    if (this.isOnline && mouseState && mouseState.active) {
      this.applySynchronizedMouse(mouseState);
    }

    // 3. Advance deterministic virtual clock + Ruffle / HTML5 rAF by exactly 1 frame
    const win = this.iframe?.contentWindow as any;
    if (win && typeof win.__mrtTickFrame === 'function') {
      win.__mrtTickFrame(this.frameCounter);
    }
  }

  public async saveStateAsync(): Promise<Uint8Array> {
    return new Uint8Array(0);
  }

  public async loadStateAsync(_state: Uint8Array): Promise<void> {
    if (this.currentRom) {
      await this.loadRom(this.currentRom);
    }
  }

  public getStateChecksum(): number {
    const win = this.iframe?.contentWindow as any;
    if (win && typeof win.__mrtGetChecksum === 'function') {
      return win.__mrtGetChecksum() >>> 0;
    }
    return this.frameCounter >>> 0;
  }

  public reset(): void {
    if (this.currentRom) {
      void this.loadRom(this.currentRom);
    }
  }

  private removeIframe(): void {
    if (this.swfUrl) {
      URL.revokeObjectURL(this.swfUrl);
      this.swfUrl = null;
    }
    if (this.iframe) {
      try {
        const win = this.iframe.contentWindow as any;
        const ruffle = win?.__mrtRufflePlayer;
        if (ruffle) {
          try { ruffle.volume = 0; } catch {}
          try { ruffle.pause?.(); } catch {}
          try { ruffle.remove?.(); } catch {}
        }
        this.iframe.srcdoc = '';
        this.iframe.src = 'about:blank';
      } catch {}
      this.iframe.remove();
      this.iframe = null;
    }
    if (this.ghostCursorEl) {
      this.ghostCursorEl.classList.add('hidden');
    }
  }

  public destroy(): void {
    this.releaseAllInjectedRawKeys();
    this.removeIframe();
    if (this.ghostCursorEl) {
      this.ghostCursorEl.remove();
      this.ghostCursorEl = null;
    }
  }
}

export function createBuiltInWebGameRom(): RomInfo {
  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
  html, body { width: 100%; height: 100%; background: #100f0e; overflow: hidden; font-family: 'Cascadia Mono', Consolas, monospace; }
  canvas { width: 100%; height: 100%; display: block; cursor: pointer; }
</style>
</head>
<body>
<canvas id="c" width="800" height="600"></canvas>
<script>
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const keys = {};
  let mode = 'temple';
  let level = 1;

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Digit1') switchMode('temple');
    if (e.code === 'Digit2') switchMode('soccer');
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * 800;
    const my = ((e.clientY - rect.top) / rect.height) * 600;
    if (my <= 48) {
      if (mx >= 250 && mx <= 395) switchMode('temple');
      if (mx >= 405 && mx <= 550) switchMode('soccer');
    }
  });

  const p1 = { x: 110, y: 500, vx: 0, vy: 0, w: 30, h: 38, color: '#ff6a2b', name: '1P ATEŞ', score: 0, onGround: false, dashCd: 0 };
  const p2 = { x: 660, y: 500, vx: 0, vy: 0, w: 30, h: 38, color: '#4cc9f0', name: '2P BUZ', score: 0, onGround: false, dashCd: 0 };
  const ball = { x: 400, y: 260, vx: 0, vy: 0, r: 18 };

  const templePlatforms = [
    { x: 0, y: 556, w: 800, h: 44 },
    { x: 60, y: 445, w: 230, h: 16 },
    { x: 510, y: 445, w: 230, h: 16 },
    { x: 245, y: 340, w: 310, h: 16 },
    { x: 70, y: 225, w: 200, h: 16 },
    { x: 530, y: 225, w: 200, h: 16 },
    { x: 310, y: 130, w: 180, h: 16 }
  ];

  let gems = [];
  function resetTemple() {
    p1.x = 100; p1.y = 500; p1.vx = 0; p1.vy = 0;
    p2.x = 670; p2.y = 500; p2.vx = 0; p2.vy = 0;
    gems = [
      { x: 170, y: 410, type: 'fire', taken: false },
      { x: 625, y: 410, type: 'ice', taken: false },
      { x: 400, y: 305, type: 'fire', taken: false },
      { x: 170, y: 190, type: 'ice', taken: false },
      { x: 630, y: 190, type: 'fire', taken: false },
      { x: 400, y: 95, type: 'ice', taken: false }
    ];
  }

  function resetSoccerPositions() {
    p1.x = 160; p1.y = 500; p1.vx = 0; p1.vy = 0;
    p2.x = 610; p2.y = 500; p2.vx = 0; p2.vy = 0;
    ball.x = 400; ball.y = 240; ball.vx = (Math.random() - 0.5) * 3; ball.vy = -2;
  }

  function switchMode(m) {
    mode = m;
    p1.score = 0; p2.score = 0;
    if (m === 'temple') resetTemple();
    else resetSoccerPositions();
  }

  resetTemple();

  function moveChar(p, up, left, right, action, platList) {
    const boost = action && p.dashCd === 0 ? 9.0 : 4.7;
    if (action && p.dashCd === 0) p.dashCd = 32;
    if (p.dashCd > 0) p.dashCd--;

    if (left) p.vx = -boost;
    else if (right) p.vx = boost;
    else p.vx *= 0.78;

    if (up && p.onGround) {
      p.vy = -11.8;
      p.onGround = false;
    }

    p.vy += 0.52;
    p.x += p.vx;
    p.y += p.vy;

    if (p.x < 16) p.x = 16;
    if (p.x + p.w > 784) p.x = 784 - p.w;

    p.onGround = false;
    for (const pl of platList) {
      if (p.x + p.w > pl.x && p.x < pl.x + pl.w && p.y + p.h >= pl.y && p.y + p.h <= pl.y + pl.h + 15 && p.vy >= 0) {
        p.y = pl.y - p.h;
        p.vy = 0;
        p.onGround = true;
      }
    }
  }

  function step() {
    const p1Up = keys['KeyW'];
    const p1Left = keys['KeyA'];
    const p1Right = keys['KeyD'];
    const p1Act = keys['Space'] || keys['KeyF'] || keys['KeyZ'];

    const p2Up = keys['ArrowUp'];
    const p2Left = keys['ArrowLeft'];
    const p2Right = keys['ArrowRight'];
    const p2Act = keys['Enter'] || keys['KeyK'] || keys['ShiftRight'];

    const activePlats = mode === 'temple' ? templePlatforms : [{ x: 0, y: 556, w: 800, h: 44 }];
    moveChar(p1, p1Up, p1Left, p1Right, p1Act, activePlats);
    moveChar(p2, p2Up, p2Left, p2Right, p2Act, activePlats);

    if (mode === 'temple') {
      for (const g of gems) {
        if (g.taken) continue;
        if (g.type === 'fire' && Math.hypot(p1.x + 15 - g.x, p1.y + 19 - g.y) < 26) {
          g.taken = true; p1.score++;
        }
        if (g.type === 'ice' && Math.hypot(p2.x + 15 - g.x, p2.y + 19 - g.y) < 26) {
          g.taken = true; p2.score++;
        }
      }
      if (gems.every((g) => g.taken)) {
        level++;
        resetTemple();
      }
    } else {
      ball.vy += 0.34;
      ball.x += ball.vx;
      ball.y += ball.vy;

      if (ball.y + ball.r >= 556) {
        ball.y = 556 - ball.r;
        ball.vy *= -0.78;
        ball.vx *= 0.985;
      }
      if (ball.y - ball.r < 54) {
        ball.y = 54 + ball.r;
        ball.vy *= -0.8;
      }

      if (ball.x - ball.r <= 24) {
        if (ball.y >= 410) {
          p2.score++;
          resetSoccerPositions();
        } else {
          ball.x = 24 + ball.r;
          ball.vx *= -0.85;
        }
      }
      if (ball.x + ball.r >= 776) {
        if (ball.y >= 410) {
          p1.score++;
          resetSoccerPositions();
        } else {
          ball.x = 776 - ball.r;
          ball.vx *= -0.85;
        }
      }

      for (const [p, act] of [[p1, p1Act], [p2, p2Act]]) {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        const dx = ball.x - cx;
        const dy = ball.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < ball.r + 22 && dist > 0.1) {
          const kick = act ? 11.5 : 7.5;
          ball.vx = (dx / dist) * kick + p.vx * 0.45;
          ball.vy = (dy / dist) * kick - (act ? 4.5 : 2.2);
        }
      }
    }

    ctx.fillStyle = '#11100f';
    ctx.fillRect(0, 0, 800, 600);

    ctx.fillStyle = '#191816';
    ctx.fillRect(0, 0, 800, 48);
    ctx.fillStyle = mode === 'temple' ? '#ff6a2b' : '#262420';
    ctx.fillRect(250, 9, 145, 30);
    ctx.fillStyle = mode === 'soccer' ? '#ff6a2b' : '#262420';
    ctx.fillRect(405, 9, 145, 30);

    ctx.font = 'bold 12px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = mode === 'temple' ? '#121110' : '#9a9385';
    ctx.fillText('[1] TAPINAK CO-OP', 322, 28);
    ctx.fillStyle = mode === 'soccer' ? '#121110' : '#9a9385';
    ctx.fillText('[2] KAFA TOPU', 477, 28);

    ctx.font = 'bold 15px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ff6a2b';
    ctx.fillText('1P ATEŞ (WASD+Boşluk): ' + p1.score, 18, 29);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#4cc9f0';
    ctx.fillText('2P BUZ (Oklar+Enter): ' + p2.score, 782, 29);

    for (const pl of activePlats) {
      ctx.fillStyle = '#26231f';
      ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
      ctx.fillStyle = '#474239';
      ctx.fillRect(pl.x, pl.y, pl.w, 3);
    }

    if (mode === 'temple') {
      for (const g of gems) {
        if (g.taken) continue;
        ctx.fillStyle = g.type === 'fire' ? '#ff6a2b' : '#4cc9f0';
        ctx.beginPath();
        ctx.moveTo(g.x, g.y - 11);
        ctx.lineTo(g.x + 11, g.y);
        ctx.lineTo(g.x, g.y + 11);
        ctx.lineTo(g.x - 11, g.y);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = '#ebe5d6';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 410, 22, 146);
      ctx.strokeRect(774, 410, 22, 146);

      ctx.fillStyle = '#f0bf4c';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#121110';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (const p of [p1, p2]) {
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = '#121110';
      ctx.fillRect(p.x + 6, p.y + 9, 5, 5);
      ctx.fillRect(p.x + 19, p.y + 9, 5, 5);
      ctx.fillStyle = '#ebe5d6';
      ctx.font = 'bold 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.name, p.x + p.w / 2, p.y - 7);
    }

    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
</script>
</body>
</html>`;

  const data = new TextEncoder().encode(html);
  return {
    name: 'Ates-ve-Buz-2K.html',
    size: data.byteLength,
    hash: computeRomHash(data),
    consoleType: 'web',
    data,
    isBuiltIn: true,
  };
}
