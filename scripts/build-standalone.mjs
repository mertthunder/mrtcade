import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';

const rootDir = process.cwd();
const htmlTemplate = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const cssContent = fs.readFileSync(path.join(rootDir, 'src', 'style.css'), 'utf8');

const result = await build({
  entryPoints: [path.join(rootDir, 'src', 'main.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  write: false,
});

const jsBundle = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const buildEpoch = Math.floor(Date.now() / 1000);
const standaloneHtml =
  htmlTemplate
    .replace(
      '<link rel="stylesheet" href="/src/style.css" />',
      () => `<style>\n${cssContent}\n</style>`
    )
    .replace(
      '<script type="module" src="/src/main.ts"></script>',
      () => `<script>\n${jsBundle}\n</script>`
    ) + `\n<!-- MRTCADE_BUILD_EPOCH=${buildEpoch} -->\n`;

const htmlOutPath = path.join(rootDir, 'mrtcade.html');
fs.writeFileSync(htmlOutPath, standaloneHtml, 'utf8');
console.log(`[1/2] Tarayici surumu hazir: ${htmlOutPath} (${(standaloneHtml.length / 1024).toFixed(1)} KB)`);

/**
 * Signed distance to a rounded rectangle centered at (cx, cy) with half-extents (hx, hy) and radius r
 */
function sdRoundRect(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - (hx - r);
  const qy = Math.abs(py - cy) - (hy - r);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

/**
 * Distance from point (px, py) to horizontal segment [x1..x2] at y
 */
function sdHorizSegment(px, py, x1, x2, y) {
  const clampedX = Math.max(x1, Math.min(x2, px));
  return Math.hypot(px - clampedX, py - y);
}

/**
 * Evaluates the exact in-app mrtcade SVG logo in 24x24 viewBox coordinates:
 * - Outer badge: rect(0.5, 0.5, 23, 23, rx=4.5) fill #121110
 * - Handheld frame: <rect x="4" y="2.5" width="16" height="19" rx="2" stroke="#ebe5d6" stroke-width="1.7"/>
 * - Orange screen: <rect x="7.5" y="6" width="9" height="6" fill="#ff6a2b"/>
 * - Bottom dashes: <path d="M8 17.5h1.5M11.25 17.5h1.5M14.5 17.5H16" stroke="#ebe5d6" stroke-width="1.7" stroke-linecap="round"/>
 */
function sampleMrtcadeLogoAt(vx, vy) {
  // 1. Background rounded tile (#121110)
  const dBadge = sdRoundRect(vx, vy, 12, 12, 11.2, 11.2, 4.2);
  if (dBadge > 0) {
    return [0, 0, 0, 0];
  }

  // Subtle dark border around badge (#2b2925)
  let r = 0x14;
  let g = 0x13;
  let b = 0x11;
  if (dBadge > -0.8) {
    r = 0x2b;
    g = 0x29;
    b = 0x25;
  }

  // 2. Inner screen <rect x="7.5" y="6" width="9" height="6" /> -> center (12, 9), half (4.5, 3.0)
  const dScreen = sdRoundRect(vx, vy, 12.0, 9.0, 4.5, 3.0, 0.35);
  if (dScreen <= 0) {
    return [0xff, 0x6a, 0x2b, 255]; // Signal orange #ff6a2b
  }

  // 3. Handheld frame stroke: <rect x="4" y="2.5" width="16" height="19" rx="2" /> -> center (12, 12), half (8, 9.5)
  const dFrameCenter = Math.abs(sdRoundRect(vx, vy, 12.0, 12.0, 8.0, 9.5, 2.0));
  if (dFrameCenter <= 0.88) {
    return [0xeb, 0xe5, 0xd6, 255]; // Cream #ebe5d6
  }

  // 4. Three bottom control dashes at y=17.5: [8..9.5], [11.25..12.75], [14.5..16]
  const dDash1 = sdHorizSegment(vx, vy, 8.0, 9.5, 17.5);
  const dDash2 = sdHorizSegment(vx, vy, 11.25, 12.75, 17.5);
  const dDash3 = sdHorizSegment(vx, vy, 14.5, 16.0, 17.5);
  if (Math.min(dDash1, dDash2, dDash3) <= 0.88) {
    return [0xeb, 0xe5, 0xd6, 255]; // Cream #ebe5d6
  }

  return [r, g, b, 255];
}

/**
 * Renders the mrtcade SVG logo at size x size with 4x4 supersampling into a BMP DIB buffer for .ico
 */
function renderIconBmpDib(size) {
  const xorSize = size * size * 4;
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andSize = andRowBytes * size;
  const bmpHeaderSize = 40;
  const dib = Buffer.alloc(bmpHeaderSize + xorSize + andSize, 0);

  dib.writeUInt32LE(bmpHeaderSize, 0);
  dib.writeInt32LE(size, 4);
  dib.writeInt32LE(size * 2, 8);
  dib.writeUInt16LE(1, 12);
  dib.writeUInt16LE(32, 14);
  dib.writeUInt32LE(0, 16);
  dib.writeUInt32LE(xorSize + andSize, 20);

  const subSamples = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < subSamples; sy++) {
        for (let sx = 0; sx < subSamples; sx++) {
          const vx = ((x + (sx + 0.5) / subSamples) / size) * 24.0;
          const vy = ((y + (sy + 0.5) / subSamples) / size) * 24.0;
          const [r, g, b, a] = sampleMrtcadeLogoAt(vx, vy);
          sr += r * (a / 255);
          sg += g * (a / 255);
          sb += b * (a / 255);
          sa += a;
        }
      }
      const totalSamples = subSamples * subSamples;
      const finalA = Math.round(sa / totalSamples);
      const alphaNorm = finalA > 0 ? sa / 255 : 1;
      const finalR = finalA > 0 ? Math.min(255, Math.round(sr / alphaNorm)) : 0;
      const finalG = finalA > 0 ? Math.min(255, Math.round(sg / alphaNorm)) : 0;
      const finalB = finalA > 0 ? Math.min(255, Math.round(sb / alphaNorm)) : 0;

      // Bottom-up row for ICO BMP
      const bmpRow = size - 1 - y;
      const pxOffset = bmpHeaderSize + (bmpRow * size + x) * 4;
      dib[pxOffset] = finalB;
      dib[pxOffset + 1] = finalG;
      dib[pxOffset + 2] = finalR;
      dib[pxOffset + 3] = finalA;

      if (finalA < 128) {
        const andByteIndex = bmpHeaderSize + xorSize + bmpRow * andRowBytes + (x >> 3);
        dib[andByteIndex] |= 1 << (7 - (x & 7));
      }
    }
  }

  return dib;
}

/**
 * Encodes a 256x256 RGBA PNG buffer for the high-DPI Vista/Win10/Win11 .ico layer
 */
function renderIconPng256() {
  const size = 256;
  const rawData = Buffer.alloc(size * (1 + size * 4), 0);
  const subSamples = 2;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    rawData[rowStart] = 0; // PNG filter type 0 (None)
    for (let x = 0; x < size; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < subSamples; sy++) {
        for (let sx = 0; sx < subSamples; sx++) {
          const vx = ((x + (sx + 0.5) / subSamples) / size) * 24.0;
          const vy = ((y + (sy + 0.5) / subSamples) / size) * 24.0;
          const [r, g, b, a] = sampleMrtcadeLogoAt(vx, vy);
          sr += r * (a / 255);
          sg += g * (a / 255);
          sb += b * (a / 255);
          sa += a;
        }
      }
      const total = subSamples * subSamples;
      const finalA = Math.round(sa / total);
      const alphaNorm = finalA > 0 ? sa / 255 : 1;
      const px = rowStart + 1 + x * 4;
      rawData[px] = finalA > 0 ? Math.min(255, Math.round(sr / alphaNorm)) : 0;
      rawData[px + 1] = finalA > 0 ? Math.min(255, Math.round(sg / alphaNorm)) : 0;
      rawData[px + 2] = finalA > 0 ? Math.min(255, Math.round(sb / alphaNorm)) : 0;
      rawData[px + 3] = finalA;
    }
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

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(rawData, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function generateMultiSizeMrtcadeIcon(icoPath) {
  const sizes = [16, 32, 48, 64, 256];
  const payloads = sizes.map((sz) => (sz === 256 ? renderIconPng256() : renderIconBmpDib(sz)));

  const count = sizes.length;
  const headerSize = 6 + count * 16;
  const dirHeader = Buffer.alloc(headerSize, 0);
  dirHeader.writeUInt16LE(0, 0);
  dirHeader.writeUInt16LE(1, 2);
  dirHeader.writeUInt16LE(count, 4);

  let dataOffset = headerSize;
  for (let i = 0; i < count; i++) {
    const sz = sizes[i];
    const data = payloads[i];
    const entryOffset = 6 + i * 16;
    dirHeader.writeUInt8(sz === 256 ? 0 : sz, entryOffset);
    dirHeader.writeUInt8(sz === 256 ? 0 : sz, entryOffset + 1);
    dirHeader.writeUInt8(0, entryOffset + 2);
    dirHeader.writeUInt8(0, entryOffset + 3);
    dirHeader.writeUInt16LE(1, entryOffset + 4);
    dirHeader.writeUInt16LE(32, entryOffset + 6);
    dirHeader.writeUInt32LE(data.length, entryOffset + 8);
    dirHeader.writeUInt32LE(dataOffset, entryOffset + 12);
    dataOffset += data.length;
  }

  fs.writeFileSync(icoPath, Buffer.concat([dirHeader, ...payloads]));
}

const icoPath = path.join(rootDir, 'scripts', 'mrtcade.ico');
generateMultiSizeMrtcadeIcon(icoPath);

const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const csSourcePath = path.join(rootDir, 'scripts', 'MrtcadeHost.cs');
const exeOutPath = path.join(rootDir, 'mrtcade.exe');

if (fs.existsSync(cscPath)) {
  const buildInfoPath = path.join(rootDir, 'scripts', 'BuildInfo.g.cs');
  fs.writeFileSync(
    buildInfoPath,
    `namespace MrtcadeHost { internal static class BuildInfo { public const long BuildEpoch = ${buildEpoch}L; } }\n`,
    'utf8'
  );
  const oldTmp = path.join(rootDir, 'scripts', '.mrtcade.old.exe');
  try {
    if (fs.existsSync(oldTmp)) fs.unlinkSync(oldTmp);
  } catch {}
  try {
    if (fs.existsSync(exeOutPath)) fs.renameSync(exeOutPath, oldTmp);
  } catch {}
  try {
    execFileSync(
      cscPath,
      [
        '/nologo',
        '/target:winexe',
        '/optimize+',
        '/r:System.Windows.Forms.dll',
        '/r:System.Drawing.dll',
        `/out:${exeOutPath}`,
        `/win32icon:${icoPath}`,
        `/resource:${htmlOutPath},mrtcade.html`,
        `/resource:${icoPath},mrtcade.ico`,
        csSourcePath,
        buildInfoPath,
      ],
      { stdio: 'inherit' }
    );
  } finally {
    try {
      if (fs.existsSync(buildInfoPath)) fs.unlinkSync(buildInfoPath);
    } catch {}
  }
  try {
    if (fs.existsSync(oldTmp)) fs.unlinkSync(oldTmp);
  } catch {}
  // Refresh Windows Explorer icon cache
  try {
    execFileSync('ie4uinit.exe', ['-show'], { stdio: 'ignore' });
  } catch {}
  const exeStat = fs.statSync(exeOutPath);
  console.log(`[2/2] Masaustu (.exe) surumu hazir: ${exeOutPath} (${(exeStat.size / 1024).toFixed(1)} KB)`);
}
