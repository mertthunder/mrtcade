import { detectDefaultLang, tr } from '../i18n';
/**
 * In-App Community Workshop Browser (v3.4.0).
 * Browse & 1-click install sanitized CSS themes (<= 64 KB), intro packs, and RAM score splitters.
 */

export interface WorkshopItem {
  id: string;
  kind: 'theme' | 'intro' | 'splitter';
  name: string;
  author: string;
  description: string;
  css?: string;
  accent?: string;
}

const FALLBACK_ITEMS: WorkshopItem[] = [
  {
    id: 'ws-amber-crt',
    kind: 'theme',
    name: 'Amber CRT Phosphor',
    author: 'mrtcade Community',
    description: 'Warm amber terminal tones with subtle high-contrast borders.',
    css: ':root { --signal: #f59e0b; --accent: #f59e0b; --ink: #0f0c07; --panel: #1a140c; }',
  },
  {
    id: 'ws-mint-handheld',
    kind: 'theme',
    name: 'Mint Handheld',
    author: 'mrtcade Community',
    description: 'Crisp mint-emerald accents inspired by classic pocket LCD screens.',
    css: ':root { --signal: #34d399; --accent: #34d399; --ink: #09110d; --panel: #101b16; }',
  },
  {
    id: 'ws-cobalt-station',
    kind: 'theme',
    name: 'Cobalt Living Room',
    author: 'mrtcade Community',
    description: 'Deep cobalt living-room console palette with cool glass edges.',
    css: ':root { --signal: #3b82f6; --accent: #3b82f6; --ink: #090c14; --panel: #111827; }',
  },
  {
    id: 'ws-splitter-arcade',
    kind: 'splitter',
    name: 'Arcade Classics Splitter Pack',
    author: 'mrtcade Community',
    description: 'Extra RAM score & stage split metadata for classic 8-bit/16-bit arcade runs.',
  },
];

function sanitizeCss(raw: string): string {
  if (!raw || raw.length > 65536) return '';
  // Block remote URLs, @import, javascript:, and expression()
  if (/@import|url\s*\(\s*['"]?(?:https?:|data:|javascript:)|expression\s*\(/i.test(raw)) return '';
  return raw;
}

export function applyWorkshopTheme(item: WorkshopItem): boolean {
  const safe = sanitizeCss(item.css || '');
  if (!safe) return false;
  let styleEl = document.getElementById('mrtcade-workshop-theme') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'mrtcade-workshop-theme';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = safe;
  try {
    localStorage.setItem('mrtcade.workshopTheme.v1', JSON.stringify({ id: item.id, name: item.name, css: safe }));
  } catch {}
  return true;
}

export function hydrateSavedWorkshopTheme(): void {
  try {
    const raw = localStorage.getItem('mrtcade.workshopTheme.v1');
    if (!raw) return;
    const item = JSON.parse(raw) as WorkshopItem;
    if (item?.css) applyWorkshopTheme(item);
  } catch {}
}

export async function openCommunityWorkshopModal(serverUrl: string): Promise<void> {
  document.getElementById('workshop-modal')?.remove();
  const origin = serverUrl && /^https?:\/\//i.test(serverUrl) ? serverUrl.replace(/\/+$/, '') : 'https://mrtcade.online';

  let items: WorkshopItem[] = FALLBACK_ITEMS;
  try {
    const resp = await fetch(`${origin}/api/workshop`, { cache: 'no-store' });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data?.items) && data.items.length > 0) items = data.items;
    }
  } catch {}

  const wrap = document.createElement('div');
  wrap.id = 'workshop-modal';
  wrap.style.cssText =
    'position:fixed;inset:0;z-index:9400;background:rgba(8,8,10,0.82);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:18px;';

  const box = document.createElement('div');
  box.style.cssText =
    'width:min(760px,94vw);max-height:82vh;overflow:auto;background:#161412;border:1px solid rgba(255,255,255,0.16);border-radius:14px;padding:18px;color:#efe9dc;display:flex;flex-direction:column;gap:12px;';

  const lang = detectDefaultLang();
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:10px;';
  head.innerHTML = `<div><strong style="font-size:17px;">${tr(lang, 'wsTitle')}</strong><div class="hint">${tr(lang, 'wsSub')}</div></div>`;
  const closeWrap = document.createElement('div');
  closeWrap.style.cssText = 'display:flex;gap:8px;';
  const resetTheme = document.createElement('button');
  resetTheme.type = 'button';
  resetTheme.className = 'btn btn-sm';
  resetTheme.textContent = tr(lang, 'wsResetTheme');
  resetTheme.onclick = () => {
    document.getElementById('mrtcade-workshop-theme')?.remove();
    try { localStorage.removeItem('mrtcade.workshopTheme.v1'); } catch {}
  };
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-sm btn-accent';
  closeBtn.textContent = tr(lang, 'hpdClose');
  closeBtn.onclick = () => wrap.remove();
  closeWrap.append(resetTheme, closeBtn);
  head.appendChild(closeWrap);
  box.appendChild(head);

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;';
  for (const it of items) {
    const c = document.createElement('div');
    c.style.cssText =
      'background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.1);border-radius:11px;padding:12px;display:flex;flex-direction:column;gap:6px;';
    const badge = document.createElement('span');
    badge.style.cssText = 'font:700 10.5px monospace;text-transform:uppercase;color:var(--signal,#ff6a2b);';
    badge.textContent = it.kind;
    const title = document.createElement('strong');
    title.textContent = it.name;
    const desc = document.createElement('span');
    desc.className = 'hint';
    const descKeyMap: Record<string, string> = {
      'ws-amber-crt': 'wsDescAmber',
      'ws-mint-handheld': 'wsDescMint',
      'ws-cobalt-station': 'wsDescCobalt',
      'ws-splitter-arcade': 'wsDescSplits',
    };
    const localizedDesc = descKeyMap[it.id] ? tr(lang, descKeyMap[it.id]) : it.description;
    desc.textContent = `${localizedDesc} — ${it.author}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm btn-accent';
    btn.textContent = tr(lang, it.kind === 'theme' ? 'wsInstallTheme' : 'wsInstallPack');
    btn.onclick = () => {
      if (it.kind === 'theme') {
        const ok = applyWorkshopTheme(it);
        btn.textContent = tr(lang, ok ? 'wsInstalled' : 'wsBlockedUnsafe');
      } else {
        try {
          localStorage.setItem(`mrtcade.workshopPack.${it.id}`, JSON.stringify(it));
        } catch {}
        btn.textContent = tr(lang, 'wsInstalled');
      }
    };
    c.append(badge, title, desc, btn);
    grid.appendChild(c);
  }
  box.appendChild(grid);
  wrap.appendChild(box);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) wrap.remove();
  });
  document.body.appendChild(wrap);
}
