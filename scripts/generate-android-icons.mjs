import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function sdRoundRect(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - (hx - r);
  const qy = Math.abs(py - cy) - (hy - r);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

function sdHorizSegment(px, py, x1, x2, y) {
  const clampedX = Math.max(x1, Math.min(x2, px));
  return Math.hypot(px - clampedX, py - y);
}

/**
 * Samples the mrtcade handheld icon in 24x24 viewBox space.
 * mode: 'full' (square dark tile), 'round' (circle dark tile), 'foreground' (transparent bg, padded for adaptive icon)
 */
function sampleIcon(vx, vy, mode) {
  let sx = vx;
  let sy = vy;

  if (mode === 'foreground') {
    // Adaptive icon safe zone is central 66% -> scale emblem down cleanly
    sx = (vx - 12) / 0.62 + 12;
    sy = (vy - 12) / 0.62 + 12;
  }

  let bgR = 0x12, bgG = 0x11, bgB = 0x10, bgA = 255;
  if (mode === 'round') {
    const dist = Math.hypot(vx - 12, vy - 12);
    if (dist > 11.6) return [0, 0, 0, 0];
    if (dist > 10.9) {
      bgR = 0x2b; bgG = 0x29; bgB = 0x25;
    }
  } else if (mode === 'full') {
    const dBadge = sdRoundRect(vx, vy, 12, 12, 11.4, 11.4, 3.8);
    if (dBadge > 0) return [0, 0, 0, 0];
    if (dBadge > -0.75) {
      bgR = 0x2b; bgG = 0x29; bgB = 0x25;
    }
  } else {
    bgA = 0;
  }

  // Inner orange screen
  const dScreen = sdRoundRect(sx, sy, 12.0, 9.0, 4.5, 3.0, 0.35);
  if (dScreen <= 0) {
    return [0xff, 0x6a, 0x2b, 255];
  }

  // Handheld frame stroke
  const dFrameCenter = Math.abs(sdRoundRect(sx, sy, 12.0, 12.0, 8.0, 9.5, 2.0));
  if (dFrameCenter <= 0.92) {
    return [0xeb, 0xe5, 0xd6, 255];
  }

  // Three bottom control dashes
  const dDash1 = sdHorizSegment(sx, sy, 8.0, 9.5, 17.5);
  const dDash2 = sdHorizSegment(sx, sy, 11.25, 12.75, 17.5);
  const dDash3 = sdHorizSegment(sx, sy, 14.5, 16.0, 17.5);
  if (Math.min(dDash1, dDash2, dDash3) <= 0.92) {
    return [0xeb, 0xe5, 0xd6, 255];
  }

  return [bgR, bgG, bgB, bgA];
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, 'ascii');
  data.copy(chunk, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  chunk.writeUInt32BE(crc, 8 + data.length);
  return chunk;
}

function renderPng(width, height, sampler) {
  const raw = Buffer.alloc(height * (1 + width * 4), 0);
  const sub = 2;
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const [r, g, b, a] = sampler(x + (sx + 0.5) / sub, y + (sy + 0.5) / sub, width, height);
          sr += r * (a / 255);
          sg += g * (a / 255);
          sb += b * (a / 255);
          sa += a;
        }
      }
      const total = sub * sub;
      const finalA = Math.round(sa / total);
      const alphaNorm = finalA > 0 ? sa / 255 : 1;
      const px = rowStart + 1 + x * 4;
      raw[px] = finalA > 0 ? Math.min(255, Math.round(sr / alphaNorm)) : 0;
      raw[px + 1] = finalA > 0 ? Math.min(255, Math.round(sg / alphaNorm)) : 0;
      raw[px + 2] = finalA > 0 ? Math.min(255, Math.round(sb / alphaNorm)) : 0;
      raw[px + 3] = finalA;
    }
  }
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

const resRoot = path.join(process.cwd(), 'android', 'app', 'src', 'main', 'res');
const mipmaps = [
  { dir: 'mipmap-mdpi', icon: 48, fg: 108 },
  { dir: 'mipmap-hdpi', icon: 72, fg: 162 },
  { dir: 'mipmap-xhdpi', icon: 96, fg: 216 },
  { dir: 'mipmap-xxhdpi', icon: 144, fg: 324 },
  { dir: 'mipmap-xxxhdpi', icon: 192, fg: 432 },
];

for (const m of mipmaps) {
  const dirPath = path.join(resRoot, m.dir);
  fs.mkdirSync(dirPath, { recursive: true });
  fs.writeFileSync(
    path.join(dirPath, 'ic_launcher.png'),
    renderPng(m.icon, m.icon, (x, y, w, h) => sampleIcon((x / w) * 24, (y / h) * 24, 'full'))
  );
  fs.writeFileSync(
    path.join(dirPath, 'ic_launcher_round.png'),
    renderPng(m.icon, m.icon, (x, y, w, h) => sampleIcon((x / w) * 24, (y / h) * 24, 'round'))
  );
  fs.writeFileSync(
    path.join(dirPath, 'ic_launcher_foreground.png'),
    renderPng(m.fg, m.fg, (x, y, w, h) => sampleIcon((x / w) * 24, (y / h) * 24, 'foreground'))
  );
  console.log(`Generated icons in ${m.dir} (${m.icon}px / fg ${m.fg}px)`);
}

// Replace default Capacitor splash screens with dark charcoal #121110 + centered mrtcade emblem
const splashDirs = fs
  .readdirSync(resRoot)
  .filter((name) => name === 'drawable' || name.startsWith('drawable-'));

for (const d of splashDirs) {
  const splashFile = path.join(resRoot, d, 'splash.png');
  if (!fs.existsSync(splashFile)) continue;
  const isLand = d.includes('land');
  const w = isLand ? 640 : 360;
  const h = isLand ? 360 : 640;
  const emblemSize = Math.min(w, h) * 0.28;
  const cx = w / 2;
  const cy = h / 2;
  fs.writeFileSync(
    splashFile,
    renderPng(w, h, (x, y) => {
      const vx = ((x - (cx - emblemSize / 2)) / emblemSize) * 24;
      const vy = ((y - (cy - emblemSize / 2)) / emblemSize) * 24;
      if (vx >= 0 && vx <= 24 && vy >= 0 && vy <= 24) {
        const [r, g, b, a] = sampleIcon(vx, vy, 'full');
        if (a > 0) return [r, g, b, 255];
      }
      return [0x12, 0x11, 0x10, 255];
    })
  );
  console.log(`Updated splash screen: ${d}/splash.png (${w}x${h})`);
}
