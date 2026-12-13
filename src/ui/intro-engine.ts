/**
 * mrtcade Big Picture Opening Effects & Open-Source Community Intro Engine (.mrtcade-intro.json)
 * Safe declarative engine: zero eval/arbitrary JS — runs identically on Windows EXE, Web, and Android APK.
 */

export type BuiltinIntroId =
  | 'neon-core'
  | 'sakura-8bit'
  | 'title-smash'
  | 'matrix-rain'
  | 'starfield-warp'
  | 'monolith'
  | 'arcade-coin'
  | 'cyber-grid'
  | 'crt-retro'
  | 'fast';

export type IntroCanvasEffect =
  | 'none'
  | 'sakura-8bit'
  | 'title-smash'
  | 'matrix-rain'
  | 'starfield-warp';

export interface IntroAudioNote {
  timeMs: number;
  freqHz: number;
  slideToHz?: number;
  durationMs: number;
  wave?: OscillatorType;
  gain?: number;
  filterHz?: number;
}

export interface CommunityIntroPack {
  format: 'mrtcade-intro/v1';
  id: string; // e.g. 'sakura-drift' (stored & referenced as 'custom:sakura-drift')
  name: string;
  author: string;
  version?: string;
  durationMs: number; // 450..6000
  subtitle?: string;
  baseStyle?: BuiltinIntroId;
  canvasEffect?: IntroCanvasEffect;
  palette: {
    bg: string;
    accent: string;
    accent2?: string;
    text?: string;
  };
  layers?: {
    rings?: boolean;
    beam?: boolean;
    nebula?: boolean;
    grid?: boolean;
    particles?: boolean;
    scanlines?: boolean;
    progressBar?: boolean;
  };
  audio: IntroAudioNote[];
}

export interface IntroOptionMeta {
  id: string;
  name: string;
  author?: string;
  isCustom: boolean;
  durationMs: number;
  pack?: CommunityIntroPack;
}

const CUSTOM_INTROS_KEY = 'mrtcade.customIntros.v1';

export const BUILTIN_INTROS: { id: BuiltinIntroId; defaultName: string; durationMs: number; canvasEffect?: IntroCanvasEffect }[] = [
  { id: 'neon-core', defaultName: 'Neon Core', durationMs: 2400 },
  { id: 'sakura-8bit', defaultName: '8-Bit Sakura Fall', durationMs: 3100, canvasEffect: 'sakura-8bit' },
  { id: 'title-smash', defaultName: 'Hero Title Card', durationMs: 2650, canvasEffect: 'title-smash' },
  { id: 'matrix-rain', defaultName: 'Digital Rain', durationMs: 2700, canvasEffect: 'matrix-rain' },
  { id: 'starfield-warp', defaultName: 'Starfield Warp', durationMs: 2650, canvasEffect: 'starfield-warp' },
  { id: 'monolith', defaultName: 'Monolith Glow', durationMs: 2550 },
  { id: 'arcade-coin', defaultName: 'Arcade Coin-Op', durationMs: 2100 },
  { id: 'cyber-grid', defaultName: 'Cyber Horizon', durationMs: 2450 },
  { id: 'crt-retro', defaultName: 'CRT Warmup', durationMs: 2150 },
  { id: 'fast', defaultName: 'Instant Snap', durationMs: 650 },
];

function sanitizeColor(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const s = v.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
  if (/^(rgba?|hsla?)\([0-9.,%\s/+-]+\)$/.test(s)) return s;
  return fallback;
}

export function validateIntroPack(raw: unknown): CommunityIntroPack {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid JSON object');
  const obj = raw as Record<string, unknown>;
  const idRaw = String(obj.id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 32);
  if (!idRaw || idRaw.length < 2) throw new Error('Intro "id" must be at least 2 characters');
  const name = String(obj.name || '').trim().slice(0, 42);
  if (!name) throw new Error('Intro "name" is required');
  const author = String(obj.author || 'Community').trim().slice(0, 36);
  const durationMs = Math.max(450, Math.min(6000, Number(obj.durationMs) || 2200));
  const subtitle = typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 64) : undefined;
  const validBases: BuiltinIntroId[] = [
    'neon-core', 'sakura-8bit', 'title-smash', 'matrix-rain', 'starfield-warp',
    'crt-retro', 'monolith', 'arcade-coin', 'cyber-grid', 'fast',
  ];
  const baseStyle = validBases.includes(obj.baseStyle as BuiltinIntroId)
    ? (obj.baseStyle as BuiltinIntroId)
    : 'neon-core';
  const validCanvas: IntroCanvasEffect[] = ['none', 'sakura-8bit', 'title-smash', 'matrix-rain', 'starfield-warp'];
  const canvasEffect: IntroCanvasEffect = validCanvas.includes(obj.canvasEffect as IntroCanvasEffect)
    ? (obj.canvasEffect as IntroCanvasEffect)
    : (BUILTIN_INTROS.find((b) => b.id === baseStyle)?.canvasEffect || 'none');

  const palRaw = (obj.palette && typeof obj.palette === 'object' ? obj.palette : {}) as Record<string, unknown>;
  const palette = {
    bg: sanitizeColor(palRaw.bg, '#070910'),
    accent: sanitizeColor(palRaw.accent, '#ff6a2b'),
    accent2: sanitizeColor(palRaw.accent2, '#4c8bf5'),
    text: sanitizeColor(palRaw.text, '#f4efe3'),
  };

  const layRaw = (obj.layers && typeof obj.layers === 'object' ? obj.layers : {}) as Record<string, unknown>;
  const layers = {
    rings: layRaw.rings !== undefined ? Boolean(layRaw.rings) : true,
    beam: layRaw.beam !== undefined ? Boolean(layRaw.beam) : false,
    nebula: layRaw.nebula !== undefined ? Boolean(layRaw.nebula) : true,
    grid: Boolean(layRaw.grid),
    particles: Boolean(layRaw.particles),
    scanlines: Boolean(layRaw.scanlines),
    progressBar: layRaw.progressBar !== undefined ? Boolean(layRaw.progressBar) : true,
  };

  const allowedWaves: OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square'];
  const audio: IntroAudioNote[] = Array.isArray(obj.audio)
    ? obj.audio.slice(0, 48).map((n) => {
        const item = (n && typeof n === 'object' ? n : {}) as Record<string, unknown>;
        return {
          timeMs: Math.max(0, Math.min(5500, Number(item.timeMs) || 0)),
          freqHz: Math.max(30, Math.min(4200, Number(item.freqHz) || 261.63)),
          slideToHz: item.slideToHz ? Math.max(30, Math.min(4200, Number(item.slideToHz))) : undefined,
          durationMs: Math.max(30, Math.min(3500, Number(item.durationMs) || 400)),
          wave: allowedWaves.includes(item.wave as OscillatorType) ? (item.wave as OscillatorType) : 'sine',
          gain: Math.max(0.05, Math.min(1.5, Number(item.gain) || 0.7)),
          filterHz: item.filterHz ? Math.max(120, Math.min(12000, Number(item.filterHz))) : undefined,
        };
      })
    : [];

  return {
    format: 'mrtcade-intro/v1',
    id: idRaw,
    name,
    author,
    version: typeof obj.version === 'string' ? obj.version.slice(0, 16) : '1.0',
    durationMs,
    subtitle,
    baseStyle,
    canvasEffect,
    palette,
    layers,
    audio,
  };
}

export function loadCustomIntros(): CommunityIntroPack[] {
  try {
    const raw = localStorage.getItem(CUSTOM_INTROS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const valid: CommunityIntroPack[] = [];
    for (const item of arr) {
      try {
        valid.push(validateIntroPack(item));
      } catch {}
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveCustomIntro(pack: CommunityIntroPack): CommunityIntroPack[] {
  const list = loadCustomIntros().filter((p) => p.id !== pack.id);
  list.push(pack);
  try {
    localStorage.setItem(CUSTOM_INTROS_KEY, JSON.stringify(list));
  } catch {}
  return list;
}

export function deleteCustomIntro(id: string): CommunityIntroPack[] {
  const cleanId = id.replace(/^custom:/, '');
  const list = loadCustomIntros().filter((p) => p.id !== cleanId);
  try {
    localStorage.setItem(CUSTOM_INTROS_KEY, JSON.stringify(list));
  } catch {}
  return list;
}

export function getCustomIntroByStyleId(styleId: string): CommunityIntroPack | null {
  if (!styleId.startsWith('custom:')) return null;
  const id = styleId.slice('custom:'.length);
  return loadCustomIntros().find((p) => p.id === id) || null;
}

export function getAllIntroOptions(labels?: Partial<Record<BuiltinIntroId, string>>): IntroOptionMeta[] {
  const builtins: IntroOptionMeta[] = BUILTIN_INTROS.map((b) => ({
    id: b.id,
    name: labels?.[b.id] || b.defaultName,
    isCustom: false,
    durationMs: b.durationMs,
  }));
  const customs: IntroOptionMeta[] = loadCustomIntros().map((p) => ({
    id: `custom:${p.id}`,
    name: `${p.name} (${p.author})`,
    author: p.author,
    isCustom: true,
    durationMs: p.durationMs,
    pack: p,
  }));
  return [...builtins, ...customs];
}

export function createStarterIntroTemplate(): CommunityIntroPack {
  return {
    format: 'mrtcade-intro/v1',
    id: 'my-custom-intro',
    name: 'My Custom Intro',
    author: 'Community',
    version: '1.0',
    durationMs: 2200,
    subtitle: 'COMMUNITY BIG PICTURE INTRO',
    baseStyle: 'monolith',
    palette: {
      bg: '#080a14',
      accent: '#38bdf8',
      accent2: '#a78bfa',
      text: '#f8fafc',
    },
    layers: {
      rings: true,
      beam: false,
      nebula: true,
      grid: false,
      particles: true,
      scanlines: false,
      progressBar: true,
    },
    audio: [
      { timeMs: 80, freqHz: 110, slideToHz: 146.83, durationMs: 900, wave: 'sine', gain: 0.9 },
      { timeMs: 220, freqHz: 293.66, durationMs: 1100, wave: 'triangle', gain: 0.6, filterHz: 2200 },
      { timeMs: 360, freqHz: 440, durationMs: 1100, wave: 'sine', gain: 0.55 },
      { timeMs: 520, freqHz: 659.25, durationMs: 1200, wave: 'triangle', gain: 0.5, filterHz: 3200 },
    ],
  };
}

/** Play synthesized WebAudio soundscape for any built-in or community intro pack. */
export function playIntroAudio(
  ctx: AudioContext,
  styleId: string,
  masterVolumePct: number,
  customPack?: CommunityIntroPack | null,
): void {
  const now = ctx.currentTime + 0.08;
  const v = Math.max(0.015, 0.068 * (masterVolumePct / 100));

  const playNotes = (notes: IntroAudioNote[]) => {
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.wave || 'sine';
      const t0 = now + n.timeMs / 1000;
      const dur = Math.max(0.04, n.durationMs / 1000);
      osc.frequency.setValueAtTime(n.freqHz, t0);
      if (n.slideToHz && n.slideToHz !== n.freqHz) {
        osc.frequency.exponentialRampToValueAtTime(n.slideToHz, t0 + dur * 0.72);
      }
      const peak = v * (n.gain ?? 0.75);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.08, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      if (n.filterHz) {
        const flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(n.filterHz, t0);
        osc.connect(flt).connect(gain).connect(ctx.destination);
      } else {
        osc.connect(gain).connect(ctx.destination);
      }
      osc.start(t0);
      osc.stop(t0 + dur + 0.04);
    }
  };

  if (customPack && customPack.audio.length > 0) {
    playNotes(customPack.audio);
    return;
  }

  const normalized = styleId === 'steam-pulse' ? 'neon-core' : styleId;

  if (normalized === 'fast') {
    playNotes([
      { timeMs: 0, freqHz: 392, slideToHz: 587.33, durationMs: 260, wave: 'triangle', gain: 0.9 },
      { timeMs: 90, freqHz: 783.99, durationMs: 280, wave: 'sine', gain: 0.65 },
    ]);
    return;
  }

  if (normalized === 'sakura-8bit') {
    // Soft 8-bit Japanese Hirajoshi pentatonic sakura breeze arpeggio
    playNotes([
      { timeMs: 40, freqHz: 293.66, durationMs: 950, wave: 'triangle', gain: 0.72, filterHz: 1800 },
      { timeMs: 170, freqHz: 329.63, durationMs: 650, wave: 'square', gain: 0.35, filterHz: 2400 },
      { timeMs: 310, freqHz: 440.0, durationMs: 700, wave: 'square', gain: 0.38, filterHz: 2600 },
      { timeMs: 460, freqHz: 493.88, durationMs: 750, wave: 'triangle', gain: 0.52 },
      { timeMs: 630, freqHz: 659.25, durationMs: 950, wave: 'square', gain: 0.34, filterHz: 2800 },
      { timeMs: 820, freqHz: 880.0, durationMs: 1150, wave: 'sine', gain: 0.48 },
      { timeMs: 1080, freqHz: 1174.66, durationMs: 1200, wave: 'triangle', gain: 0.36, filterHz: 3200 },
      { timeMs: 1320, freqHz: 587.33, durationMs: 1200, wave: 'sine', gain: 0.65 },
    ]);
    return;
  }

  if (normalized === 'title-smash') {
    // Invincible-inspired comic title card riser + massive bass SLAM + heroic brass chord
    playNotes([
      { timeMs: 0, freqHz: 95.0, slideToHz: 340.0, durationMs: 620, wave: 'sawtooth', gain: 0.55, filterHz: 1400 },
      { timeMs: 640, freqHz: 115.0, slideToHz: 38.0, durationMs: 520, wave: 'sine', gain: 1.45 },
      { timeMs: 640, freqHz: 146.83, durationMs: 1150, wave: 'sawtooth', gain: 0.55, filterHz: 1100 },
      { timeMs: 655, freqHz: 220.0, durationMs: 1150, wave: 'sawtooth', gain: 0.48, filterHz: 1600 },
      { timeMs: 670, freqHz: 293.66, durationMs: 1200, wave: 'triangle', gain: 0.65 },
      { timeMs: 690, freqHz: 440.0, durationMs: 1250, wave: 'sawtooth', gain: 0.35, filterHz: 2400 },
      { timeMs: 720, freqHz: 587.33, durationMs: 1150, wave: 'sine', gain: 0.48 },
    ]);
    return;
  }

  if (normalized === 'matrix-rain') {
    // Cascading cyber terminal droplets + dark emerald chord lock
    playNotes([
      { timeMs: 20, freqHz: 55.0, durationMs: 1900, wave: 'sawtooth', gain: 0.55, filterHz: 320 },
      { timeMs: 120, freqHz: 523.25, durationMs: 140, wave: 'square', gain: 0.28, filterHz: 2200 },
      { timeMs: 230, freqHz: 659.25, durationMs: 140, wave: 'square', gain: 0.28, filterHz: 2200 },
      { timeMs: 340, freqHz: 783.99, durationMs: 140, wave: 'square', gain: 0.3, filterHz: 2400 },
      { timeMs: 450, freqHz: 1046.5, durationMs: 220, wave: 'square', gain: 0.32, filterHz: 2600 },
      { timeMs: 640, freqHz: 220.0, durationMs: 1300, wave: 'triangle', gain: 0.62, filterHz: 1500 },
      { timeMs: 740, freqHz: 329.63, durationMs: 1300, wave: 'sine', gain: 0.55 },
      { timeMs: 860, freqHz: 493.88, durationMs: 1300, wave: 'triangle', gain: 0.48, filterHz: 2200 },
    ]);
    return;
  }

  if (normalized === 'starfield-warp') {
    // Sci-fi hyperspace turbine swell + luminous arrival chord
    playNotes([
      { timeMs: 0, freqHz: 70.0, slideToHz: 280.0, durationMs: 1200, wave: 'sawtooth', gain: 0.48, filterHz: 900 },
      { timeMs: 180, freqHz: 140.0, slideToHz: 560.0, durationMs: 1020, wave: 'sine', gain: 0.45 },
      { timeMs: 1120, freqHz: 130.81, durationMs: 1250, wave: 'sine', gain: 1.0 },
      { timeMs: 1140, freqHz: 261.63, durationMs: 1250, wave: 'triangle', gain: 0.65 },
      { timeMs: 1180, freqHz: 392.0, durationMs: 1250, wave: 'sine', gain: 0.58 },
      { timeMs: 1220, freqHz: 523.25, durationMs: 1250, wave: 'triangle', gain: 0.52 },
      { timeMs: 1280, freqHz: 783.99, durationMs: 1150, wave: 'sine', gain: 0.4 },
    ]);
    return;
  }

  if (normalized === 'monolith') {
    // PS5-inspired ethereal obsidian glass pad + crystalline bell shimmer
    playNotes([
      { timeMs: 0, freqHz: 98.0, slideToHz: 110.0, durationMs: 1850, wave: 'sine', gain: 1.05 },
      { timeMs: 120, freqHz: 220.0, durationMs: 1700, wave: 'triangle', gain: 0.55, filterHz: 900 },
      { timeMs: 260, freqHz: 329.63, durationMs: 1550, wave: 'sine', gain: 0.55 },
      { timeMs: 520, freqHz: 659.25, durationMs: 1450, wave: 'sine', gain: 0.5 },
      { timeMs: 680, freqHz: 987.77, durationMs: 1300, wave: 'triangle', gain: 0.35, filterHz: 2600 },
      { timeMs: 880, freqHz: 1318.51, durationMs: 1100, wave: 'sine', gain: 0.25 },
    ]);
    return;
  }

  if (normalized === 'arcade-coin') {
    // Classic coin-insert metallic ping + rapid 8-bit chiptune power-up arpeggio
    playNotes([
      { timeMs: 0, freqHz: 987.77, durationMs: 95, wave: 'square', gain: 0.55, filterHz: 3400 },
      { timeMs: 85, freqHz: 1318.51, durationMs: 360, wave: 'square', gain: 0.6, filterHz: 3800 },
      { timeMs: 440, freqHz: 261.63, durationMs: 110, wave: 'square', gain: 0.5, filterHz: 2400 },
      { timeMs: 530, freqHz: 329.63, durationMs: 110, wave: 'square', gain: 0.5, filterHz: 2600 },
      { timeMs: 620, freqHz: 392.0, durationMs: 110, wave: 'square', gain: 0.52, filterHz: 2800 },
      { timeMs: 710, freqHz: 523.25, durationMs: 140, wave: 'square', gain: 0.58, filterHz: 3200 },
      { timeMs: 820, freqHz: 659.25, durationMs: 580, wave: 'triangle', gain: 0.72 },
      { timeMs: 820, freqHz: 1046.5, durationMs: 520, wave: 'sine', gain: 0.42 },
    ]);
    return;
  }

  if (normalized === 'cyber-grid') {
    // Synthwave bass sweep + detuned retro fifth chord
    playNotes([
      { timeMs: 0, freqHz: 55.0, slideToHz: 110.0, durationMs: 950, wave: 'sawtooth', gain: 0.72, filterHz: 420 },
      { timeMs: 280, freqHz: 220.0, durationMs: 1350, wave: 'sawtooth', gain: 0.42, filterHz: 1300 },
      { timeMs: 300, freqHz: 221.4, durationMs: 1350, wave: 'sawtooth', gain: 0.42, filterHz: 1450 },
      { timeMs: 460, freqHz: 329.63, durationMs: 1200, wave: 'triangle', gain: 0.62, filterHz: 2100 },
      { timeMs: 640, freqHz: 440.0, slideToHz: 659.25, durationMs: 980, wave: 'sawtooth', gain: 0.35, filterHz: 2600 },
      { timeMs: 860, freqHz: 880.0, durationMs: 850, wave: 'sine', gain: 0.4 },
    ]);
    return;
  }

  if (normalized === 'crt-retro') {
    // CRT warm-up beam snap + nostalgic 4-note triad
    playNotes([
      { timeMs: 0, freqHz: 60.0, slideToHz: 120.0, durationMs: 320, wave: 'sawtooth', gain: 0.35, filterHz: 280 },
      { timeMs: 160, freqHz: 261.63, durationMs: 1150, wave: 'sine', gain: 0.78 },
      { timeMs: 250, freqHz: 329.63, durationMs: 1150, wave: 'sine', gain: 0.78 },
      { timeMs: 340, freqHz: 392.0, durationMs: 1150, wave: 'sine', gain: 0.78 },
      { timeMs: 430, freqHz: 523.25, durationMs: 1250, wave: 'triangle', gain: 0.82 },
    ]);
    return;
  }

  // Default: 'neon-core' — Warm sub-bass swell + rich Cmaj9 harmonic shimmer
  playNotes([
    { timeMs: 0, freqHz: 65.41, slideToHz: 130.81, durationMs: 1500, wave: 'sine', gain: 1.15 },
    { timeMs: 40, freqHz: 261.63, durationMs: 1350, wave: 'sine', gain: 0.8 },
    { timeMs: 125, freqHz: 329.63, durationMs: 1350, wave: 'sine', gain: 0.8 },
    { timeMs: 210, freqHz: 392.0, durationMs: 1350, wave: 'sine', gain: 0.8 },
    { timeMs: 295, freqHz: 493.88, durationMs: 1350, wave: 'triangle', gain: 0.78 },
    { timeMs: 380, freqHz: 587.33, durationMs: 1400, wave: 'triangle', gain: 0.75 },
  ]);
}


/**
 * 60fps Canvas renderer for special Steam-Deck-inspired Big Picture opening animations
 * ('sakura-8bit', 'title-smash', 'matrix-rain', 'starfield-warp').
 * Returns a stop() cleanup callback.
 */
export function startIntroCanvas(
  canvas: HTMLCanvasElement,
  effect: IntroCanvasEffect,
  accentHex = '#ff6a2b',
  accent2Hex = '#4c8bf5',
): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx || effect === 'none') {
    canvas.classList.add('hidden');
    return () => {};
  }

  canvas.classList.remove('hidden');
  let rafId = 0;
  let stopped = false;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(320, Math.floor(window.innerWidth * dpr));
    canvas.height = Math.max(200, Math.floor(window.innerHeight * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const W = () => window.innerWidth;
  const H = () => window.innerHeight;
  const startMs = performance.now();

  if (effect === 'sakura-8bit') {
    // 8-bit pixel-snapped sakura cherry blossom petals falling from top to bottom
    const px = 4;
    const colors = ['#f9a8d4', '#f472b6', '#fbcfe8', '#ec4899', '#fff1f5'];
    const stars = Array.from({ length: 42 }, () => ({
      x: Math.random() * W(),
      y: Math.random() * H() * 0.72,
      phase: Math.random() * Math.PI * 2,
      size: Math.random() > 0.7 ? px * 1.5 : px,
    }));
    const petals = Array.from({ length: 72 }, (_, i) => ({
      x: Math.random() * (W() + 180) - 90,
      y: -Math.random() * H() * 1.15 - (i % 10) * 14,
      vy: 68 + Math.random() * 105,
      vx: -28 + Math.random() * 56,
      swayAmp: 18 + Math.random() * 34,
      swayFreq: 1.6 + Math.random() * 2.4,
      phase: Math.random() * Math.PI * 2,
      scale: Math.random() > 0.45 ? 1 : 1.5,
      color: colors[i % colors.length],
    }));

    const drawPixelPetal = (cx: number, cy: number, s: number, color: string, flip: boolean) => {
      const p = Math.max(2, Math.round(px * s));
      const gx = Math.round(cx / px) * px;
      const gy = Math.round(cy / px) * px;
      ctx.fillStyle = color;
      if (flip) {
        ctx.fillRect(gx, gy, p * 2, p);
        ctx.fillRect(gx - p, gy + p, p * 3, p);
        ctx.fillRect(gx, gy + p * 2, p * 2, p);
      } else {
        ctx.fillRect(gx, gy, p, p * 2);
        ctx.fillRect(gx + p, gy - p, p, p * 3);
        ctx.fillRect(gx + p * 2, gy, p, p * 2);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(gx + p, gy, Math.max(2, Math.round(p * 0.6)), Math.max(2, Math.round(p * 0.6)));
    };

    const tick = (now: number) => {
      if (stopped) return;
      const dt = Math.min(0.05, 1 / 60);
      const t = (now - startMs) / 1000;
      const w = W();
      const h = H();

      // Twilight pixel-art indigo gradient sky
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#120b24');
      grad.addColorStop(0.55, '#1e1233');
      grad.addColorStop(1, '#2b1530');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Twinkling 8-bit stars
      for (const st of stars) {
        const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3.2 + st.phase));
        ctx.fillStyle = `rgba(255, 241, 245, ${a.toFixed(2)})`;
        ctx.fillRect(Math.round(st.x / px) * px, Math.round(st.y / px) * px, st.size, st.size);
      }

      // Soft horizon moon glow
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 20, w * 0.5, h * 0.48, Math.min(w, h) * 0.46);
      glow.addColorStop(0, 'rgba(244, 114, 182, 0.22)');
      glow.addColorStop(1, 'rgba(244, 114, 182, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      for (const pt of petals) {
        pt.y += pt.vy * dt;
        pt.x += (pt.vx + Math.sin(t * pt.swayFreq + pt.phase) * pt.swayAmp) * dt;
        if (pt.y > h + 30) {
          pt.y = -24;
          pt.x = Math.random() * w;
        }
        const flip = Math.sin(t * 4.5 + pt.phase) > 0;
        drawPixelPetal(pt.x, pt.y, pt.scale, pt.color, flip);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  } else if (effect === 'title-smash') {
    // Invincible-inspired bold comic speed-lines + impact burst + energy flecks
    const lines = Array.from({ length: 48 }, (_, i) => ({
      angle: (i / 48) * Math.PI * 2 + (Math.random() - 0.5) * 0.06,
      width: 2 + Math.random() * 5,
      offset: Math.random() * 140,
      speed: 550 + Math.random() * 650,
    }));
    const flecks = Array.from({ length: 46 }, () => {
      const a = Math.random() * Math.PI * 2;
      const spd = 220 + Math.random() * 760;
      return {
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 4 + Math.random() * 11,
        rot: Math.random() * Math.PI,
        color: Math.random() > 0.35 ? '#facc15' : accentHex,
      };
    });

    const tick = (now: number) => {
      if (stopped) return;
      const t = (now - startMs) / 1000;
      const w = W();
      const h = H();
      const cx = w * 0.5;
      const cy = h * 0.5;
      const impact = t >= 0.64;

      // Background shifts dramatically on SLAM at 0.64s
      ctx.fillStyle = impact ? '#0b3a82' : '#081126';
      ctx.fillRect(0, 0, w, h);

      // Subtle comic halftone dot vignette
      ctx.fillStyle = impact ? 'rgba(0, 0, 0, 0.18)' : 'rgba(56, 189, 248, 0.08)';
      for (let y = 16; y < h; y += 28) {
        for (let x = 16; x < w; x += 28) {
          ctx.fillRect(x, y, 3, 3);
        }
      }

      // Kinetic speed-lines converging / bursting
      ctx.save();
      ctx.translate(cx, cy);
      const maxR = Math.hypot(cx, cy) + 80;
      for (const ln of lines) {
        ctx.save();
        ctx.rotate(ln.angle);
        const r0 = impact ? Math.max(90, 120 + ((t - 0.64) * ln.speed) % 340) : Math.max(60, 420 - t * 520);
        ctx.fillStyle = impact ? 'rgba(250, 204, 21, 0.22)' : 'rgba(56, 189, 248, 0.28)';
        ctx.beginPath();
        ctx.moveTo(r0, -ln.width * 0.5);
        ctx.lineTo(maxR, -ln.width * 1.6);
        ctx.lineTo(maxR, ln.width * 1.6);
        ctx.lineTo(r0, ln.width * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      if (impact) {
        const dt = t - 0.64;
        // White-yellow comic shockwave flash decaying rapidly
        if (dt < 0.24) {
          ctx.fillStyle = `rgba(254, 240, 138, ${((1 - dt / 0.24) * 0.75).toFixed(2)})`;
          ctx.fillRect(0, 0, w, h);
        }
        // Shockwave ring
        const ringR = dt * 1500;
        ctx.strokeStyle = `rgba(250, 204, 21, ${Math.max(0, 0.9 - dt * 1.4).toFixed(2)})`;
        ctx.lineWidth = Math.max(2, 16 - dt * 26);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // Comic energy flecks flying outward
        for (const fl of flecks) {
          const x = cx + fl.vx * dt;
          const y = cy + fl.vy * dt + 120 * dt * dt;
          const alpha = Math.max(0, 1 - dt * 0.72);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(fl.rot + dt * 4);
          ctx.fillStyle = fl.color;
          ctx.globalAlpha = alpha;
          ctx.fillRect(-fl.size * 0.5, -fl.size * 0.25, fl.size, fl.size * 0.5);
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  } else if (effect === 'matrix-rain') {
    const colW = 18;
    const cols = Math.ceil(W() / colW);
    const drops = Array.from({ length: cols }, () => -Math.random() * 28);
    const speeds = Array.from({ length: cols }, () => 14 + Math.random() * 18);
    const glyphs = '0123456789ABCDEFMRTCADEｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ';
    ctx.fillStyle = '#030805';
    ctx.fillRect(0, 0, W(), H());

    const tick = () => {
      if (stopped) return;
      const w = W();
      const h = H();
      ctx.fillStyle = 'rgba(3, 8, 5, 0.14)';
      ctx.fillRect(0, 0, w, h);
      ctx.font = '700 15px monospace';
      for (let i = 0; i < drops.length; i++) {
        const x = i * colW;
        const y = drops[i] * colW;
        const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
        ctx.fillStyle = '#d9f99d';
        ctx.fillText(ch, x, y);
        ctx.fillStyle = 'rgba(74, 222, 128, 0.65)';
        ctx.fillText(glyphs[(i + Math.floor(drops[i])) % glyphs.length], x, y - colW);
        drops[i] += speeds[i] / 60;
        if (y > h + 40 && Math.random() > 0.96) drops[i] = -2;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  } else if (effect === 'starfield-warp') {
    const stars = Array.from({ length: 180 }, () => ({
      x: (Math.random() - 0.5) * 1600,
      y: (Math.random() - 0.5) * 1000,
      z: Math.random() * 1100 + 80,
      color: Math.random() > 0.72 ? accentHex : Math.random() > 0.5 ? accent2Hex : '#f8fafc',
    }));

    const tick = (now: number) => {
      if (stopped) return;
      const t = (now - startMs) / 1000;
      const w = W();
      const h = H();
      const cx = w * 0.5;
      const cy = h * 0.5;
      const speed = t < 1.15 ? 16 + t * 52 : Math.max(8, 72 - (t - 1.15) * 45);

      ctx.fillStyle = 'rgba(5, 7, 15, 0.34)';
      ctx.fillRect(0, 0, w, h);

      for (const s of stars) {
        const prevZ = s.z;
        s.z -= speed;
        if (s.z <= 12) {
          s.x = (Math.random() - 0.5) * 1600;
          s.y = (Math.random() - 0.5) * 1000;
          s.z = 1100;
          continue;
        }
        const sx = cx + (s.x / s.z) * 420;
        const sy = cy + (s.y / s.z) * 420;
        const px = cx + (s.x / prevZ) * 420;
        const py = cy + (s.y / prevZ) * 420;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = Math.max(1, (1 - s.z / 1100) * 3.2);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  return () => {
    stopped = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.classList.add('hidden');
  };
}
