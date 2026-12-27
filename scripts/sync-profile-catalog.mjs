import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();

// 1. ESM bundle for Node server (`server/profile-catalog.mjs`)
await build({
  entryPoints: [path.join(root, 'src', 'shared', 'profile-catalog.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: ['node20'],
  outfile: path.join(root, 'server', 'profile-catalog.mjs'),
  banner: { js: '// Generated from src/shared/profile-catalog.ts via scripts/sync-profile-catalog.mjs' },
});

// 2. Browser IIFE global for website (`server/public/profile-catalog.js`)
await build({
  entryPoints: [path.join(root, 'src', 'shared', 'profile-catalog.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'MrtcadeProfileCatalog',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  outfile: path.join(root, 'server', 'public', 'profile-catalog.js'),
  banner: { js: '/* Generated from src/shared/profile-catalog.ts via scripts/sync-profile-catalog.mjs */' },
});

// 3. Browser IIFE global for website ProfileFxEngine (`server/public/profile-fx-app.js`)
await build({
  entryPoints: [path.join(root, 'src', 'ui', 'profile-fx.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'MrtcadeAppProfileFx',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  outfile: path.join(root, 'server', 'public', 'profile-fx-app.js'),
  banner: { js: '/* Generated from src/ui/profile-fx.ts via scripts/sync-profile-catalog.mjs */' },
});

console.log('[sync-profile-catalog] Built server/profile-catalog.mjs, server/public/profile-catalog.js, and server/public/profile-fx-app.js');
