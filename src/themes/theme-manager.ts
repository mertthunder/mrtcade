import type { BuiltInThemeId, CustomThemeManifest } from '../types';

export const MAX_CUSTOM_THEME_BYTES = 64 * 1024; // 64 KB hard limit to keep frontend ultra-light
const CUSTOM_THEMES_STORAGE_KEY = 'mrtcade.custom-themes.v1';

export interface ThemeMeta {
  id: string;
  name: string;
  description: string;
  author: string;
  builtIn: boolean;
}

export const BUILTIN_THEMES: ThemeMeta[] = [
  {
    id: 'classic',
    name: 'Classic Charcoal',
    description: 'Matte charcoal canvas, warm cream ink, and signal orange.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'dualshock-gray',
    name: 'DualShock Gray (PS1)',
    description: '1994 PlayStation 1 matte gray console shell and dark CRT display.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'metal-tactical',
    name: 'Metal Tactical (Codec)',
    description: 'MGS1 Codec emerald-black phosphor green and amber CRT.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'ember',
    name: 'Signal Ember',
    description: 'Volcanic dark obsidian with glowing amber-orange ember accents.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'midnight',
    name: 'Midnight Cobalt',
    description: 'Abyssal midnight navy surfaces with crisp electric sapphire highlights.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'cyber',
    name: 'Cyber Synthwave',
    description: 'Deep neon obsidian violet paired with electric cyan and magenta.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'emerald',
    name: 'Emerald Arcade',
    description: 'Dark cabinet slate with vibrant arcade emerald glow.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'crimson',
    name: 'Crimson Neon',
    description: 'Stealth carbon obsidian with razor ruby-crimson highlights.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'sakura',
    name: 'Sakura Twilight',
    description: 'Deep twilight plum canvas with warm cherry blossom rose accents.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'aurora',
    name: 'Aurora Borealis',
    description: 'Polar night slate illuminated by northern lights teal and violet.',
    author: 'mrtcade',
    builtIn: true,
  },
  {
    id: 'gold',
    name: 'Trophy Gold',
    description: 'Luxury matte onyx paired with brushed championship gold.',
    author: 'mrtcade',
    builtIn: true,
  },
];

const FORBIDDEN_CSS_PATTERNS = [
  /@import\b/i,
  /javascript\s*:/i,
  /expression\s*\(/i,
  /behavior\s*:/i,
  /<\/?script/i,
  /url\(\s*['"]?\s*https?:/i, // Disallow remote tracking / heavy external assets
];

export function validateThemeCss(css: string): { ok: boolean; error?: string } {
  const byteLen = new TextEncoder().encode(css).byteLength;
  if (byteLen === 0) return { ok: false, error: 'Tema CSS içeriği boş.' };
  if (byteLen > MAX_CUSTOM_THEME_BYTES) {
    return {
      ok: false,
      error: `Tema dosyası çok büyük (${(byteLen / 1024).toFixed(1)} KB). En fazla 64 KB olabilir.`,
    };
  }
  for (const pat of FORBIDDEN_CSS_PATTERNS) {
    if (pat.test(css)) {
      return {
        ok: false,
        error: 'Güvenlik & hafiflik kuralı: harici URL, @import veya script içeren temalar engellenir.',
      };
    }
  }
  return { ok: true };
}

export function loadCustomThemes(): CustomThemeManifest[] {
  try {
    const raw = localStorage.getItem(CUSTOM_THEMES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is CustomThemeManifest =>
        Boolean(t && typeof t.id === 'string' && typeof t.name === 'string' && typeof t.css === 'string')
    );
  } catch {
    return [];
  }
}

function saveCustomThemes(list: CustomThemeManifest[]): void {
  try {
    localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

export function listAllThemes(): ThemeMeta[] {
  const custom = loadCustomThemes().map<ThemeMeta>((t) => ({
    id: t.id,
    name: `${t.name} (Community)`,
    description: t.description || 'Özel topluluk teması',
    author: t.author || 'Topluluk',
    builtIn: false,
  }));
  return [...BUILTIN_THEMES, ...custom];
}

export function parseAndInstallCustomTheme(
  fileName: string,
  textContent: string
): { ok: boolean; theme?: CustomThemeManifest; error?: string } {
  const rawBytes = new TextEncoder().encode(textContent).byteLength;
  if (rawBytes > MAX_CUSTOM_THEME_BYTES) {
    return {
      ok: false,
      error: `Dosya ${(rawBytes / 1024).toFixed(1)} KB — topluluk temaları en fazla 64 KB olabilir.`,
    };
  }

  let manifest: CustomThemeManifest;
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.json')) {
    try {
      const parsed = JSON.parse(textContent);
      if (!parsed || typeof parsed.css !== 'string' || typeof parsed.name !== 'string') {
        return { ok: false, error: 'JSON tema dosyasında "name" ve "css" alanları zorunludur.' };
      }
      const cleanId =
        'custom-' +
        String(parsed.id || parsed.name)
          .toLowerCase()
          .replace(/[^a-z0-9-_]/g, '-')
          .slice(0, 32);
      manifest = {
        id: cleanId,
        name: String(parsed.name).slice(0, 32),
        author: parsed.author ? String(parsed.author).slice(0, 32) : 'Topluluk',
        version: parsed.version ? String(parsed.version).slice(0, 12) : '1.0',
        description: parsed.description ? String(parsed.description).slice(0, 120) : '',
        css: parsed.css,
      };
    } catch {
      return { ok: false, error: 'JSON tema dosyası geçerli değil.' };
    }
  } else {
    const baseName = fileName.replace(/\.[^.]+$/, '').slice(0, 32) || 'Ozel-Tema';
    const cleanId = 'custom-' + baseName.toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    manifest = {
      id: cleanId,
      name: baseName,
      author: 'Yerel',
      version: '1.0',
      description: 'Doğrudan içe aktarılan CSS teması',
      css: textContent,
    };
  }

  const check = validateThemeCss(manifest.css);
  if (!check.ok) return { ok: false, error: check.error };

  const existing = loadCustomThemes().filter((t) => t.id !== manifest.id);
  existing.push(manifest);
  saveCustomThemes(existing);
  return { ok: true, theme: manifest };
}

export function removeCustomTheme(themeId: string): void {
  const next = loadCustomThemes().filter((t) => t.id !== themeId);
  saveCustomThemes(next);
}

export function applyTheme(themeId: string): void {
  const root = document.documentElement;
  let styleEl = document.getElementById('mrt-custom-theme-style') as HTMLStyleElement | null;

  const builtInIds: BuiltInThemeId[] = [
    'classic',
    'dualshock-gray',
    'metal-tactical',
    'ember',
    'midnight',
    'cyber',
    'emerald',
    'crimson',
    'sakura',
    'aurora',
    'gold',
  ];
  if ((builtInIds as string[]).includes(themeId)) {
    root.dataset.theme = themeId;
    if (styleEl) styleEl.textContent = '';
    return;
  }

  const custom = loadCustomThemes().find((t) => t.id === themeId);
  if (custom && validateThemeCss(custom.css).ok) {
    root.dataset.theme = 'custom';
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'mrt-custom-theme-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = custom.css;
  } else {
    root.dataset.theme = 'classic';
    if (styleEl) styleEl.textContent = '';
  }
}

export function buildThemeTemplateJson(): string {
  const sample: CustomThemeManifest = {
    id: 'my-retro-skin',
    name: 'Benim Retro Temam',
    author: 'SeninAdin',
    version: '1.0.0',
    description: 'Hafif (< 64 KB) saf CSS değişkenleriyle hazırlanmış özel tema.',
    css: `:root[data-theme="custom"] {
  --ink: #10162f;
  --panel: #162044;
  --panel-2: #1f2d5e;
  --line: #2d4282;
  --line-2: #415db0;
  --paper: #eef4ff;
  --mute: #9cb7ff;
  --dim: #6782c9;
  --signal: #f7d547;
  --signal-ink: #0d1433;
  --phos: #7ef7b4;
  --warn: #fbbf24;
  --bad: #f87171;
}`,
  };
  return JSON.stringify(sample, null, 2);
}
