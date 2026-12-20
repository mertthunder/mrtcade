import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const csFile = path.join(root, 'scripts', 'MrtcadeServerGui.cs');
const htmlRes = path.join(root, 'server-gui', 'public', 'index.html');
const outExe = path.join(root, 'mrtcade-server.exe');
const outZip = path.join(root, 'mrtcade-server-gui.zip');
const icoPath = path.join(root, 'src-tauri', 'icons', 'icon.ico');

const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
if (!fs.existsSync(csc)) {
  throw new Error('csc.exe not found at ' + csc);
}

const args = [
  '/nologo',
  '/target:winexe',
  '/optimize+',
  `/out:${outExe}`,
  '/r:System.Windows.Forms.dll',
  '/r:System.Drawing.dll',
  '/r:System.Web.Extensions.dll',
  `/resource:${htmlRes},MrtcadeServerGui.index.html`,
];
if (fs.existsSync(icoPath)) {
  args.push(`/win32icon:${icoPath}`);
}
args.push(csFile);

console.log('[build-server-exe] Compiling mrtcade-server.exe...');
execFileSync(csc, args, { stdio: 'inherit' });
console.log(`[build-server-exe] Built ${outExe} (${fs.statSync(outExe).size} bytes)`);

if (fs.existsSync(outZip)) fs.unlinkSync(outZip);
console.log('[build-server-exe] Packaging mrtcade-server-gui.zip...');
execFileSync('powershell', [
  '-NoProfile',
  '-Command',
  `Compress-Archive -Path "${path.join(root, 'server-gui', '*')}" -DestinationPath "${outZip}" -Force`,
], { stdio: 'inherit' });
console.log(`[build-server-exe] Built ${outZip} (${fs.statSync(outZip).size} bytes)`);
