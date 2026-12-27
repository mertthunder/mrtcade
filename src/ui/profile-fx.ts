import type { AvatarFrameGenConfig } from '../account/account-client';

interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  swayPhase: number;
  color: string;
  alpha: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Star {
  x: number;
  y: number;
  r: number;
  twinkle: number;
  speed: number;
}

interface ShootStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

interface FrameParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  rot: number;
  color: string;
}

const CURATED_OUTLINE_PALETTES: [string, string][] = [
  ['#ff6b2c', '#ffd166'],
  ['#22d3ee', '#a855f7'],
  ['#f472b6', '#fbcfe8'],
  ['#34d399', '#22d3ee'],
  ['#f5b942', '#ff5c22'],
  ['#f43f5e', '#c084fc'],
  ['#38bdf8', '#818cf8'],
  ['#4ade80', '#facc15'],
  ['#fb7185', '#fda4af'],
  ['#e879f9', '#38bdf8'],
];

const GEN_STYLES = [
  'orbit-stars',
  'sakura-petals',
  'pixel-fire',
  'electric-arcs',
  'cyber-brackets',
  'holo-spin',
  'neon-rings',
] as const;

export function randomizeOutlineGen(): AvatarFrameGenConfig {
  const pal = CURATED_OUTLINE_PALETTES[Math.floor(Math.random() * CURATED_OUTLINE_PALETTES.length)];
  const style = GEN_STYLES[Math.floor(Math.random() * GEN_STYLES.length)];
  const speed = Math.round((0.8 + Math.random() * 0.9) * 10) / 10;
  return { style, c1: pal[0], c2: pal[1], speed };
}

/**
 * Maps perimeter progress t in [0, 1) to (x, y) on a rounded square of box [x0, y0, size, size] with radius r.
 */
function pointOnRoundedSquare(t: number, x0: number, y0: number, size: number, r: number): { x: number; y: number; nx: number; ny: number } {
  const tt = ((t % 1) + 1) % 1;
  const straight = Math.max(0, size - 2 * r);
  const arcLen = (Math.PI * r) / 2;
  const total = 4 * straight + 4 * arcLen;
  let d = tt * total;

  // Top edge (left -> right)
  if (d < straight) return { x: x0 + r + d, y: y0, nx: 0, ny: -1 };
  d -= straight;
  // Top-right corner
  if (d < arcLen) {
    const a = -Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
    return { x: x0 + size - r + Math.cos(a) * r, y: y0 + r + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) };
  }
  d -= arcLen;
  // Right edge (top -> bottom)
  if (d < straight) return { x: x0 + size, y: y0 + r + d, nx: 1, ny: 0 };
  d -= straight;
  // Bottom-right corner
  if (d < arcLen) {
    const a = (d / arcLen) * (Math.PI / 2);
    return { x: x0 + size - r + Math.cos(a) * r, y: y0 + size - r + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) };
  }
  d -= arcLen;
  // Bottom edge (right -> left)
  if (d < straight) return { x: x0 + size - r - d, y: y0 + size, nx: 0, ny: 1 };
  d -= straight;
  // Bottom-left corner
  if (d < arcLen) {
    const a = Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
    return { x: x0 + r + Math.cos(a) * r, y: y0 + size - r + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) };
  }
  d -= arcLen;
  // Left edge (bottom -> top)
  if (d < straight) return { x: x0, y: y0 + size - r - d, nx: -1, ny: 0 };
  d -= straight;
  // Top-left corner
  const a = Math.PI + (d / arcLen) * (Math.PI / 2);
  return { x: x0 + r + Math.cos(a) * r, y: y0 + r + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) };
}

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function draw8BitSakuraPetal(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, rot: number, color: string, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  // Classic 8-bit 5x4 notched cherry blossom pixel silhouette
  ctx.fillRect(-px * 2, -px, px * 4, px * 2);
  ctx.fillRect(-px, -px * 2, px * 2, px);
  ctx.fillRect(-px, px, px * 3, px);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(-px, -px, px, px);
  ctx.restore();
}

function draw4PointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r, 0);
  ctx.quadraticCurveTo(0, 0, 0, -r);
  ctx.fill();
  ctx.restore();
}

export class ProfileFxEngine {
  private raf = 0;
  private running = false;
  private lastTs = 0;

  private bannerCanvas: HTMLCanvasElement | null = null;
  private bannerTheme = 'classic';
  private petals: Petal[] = [];
  private sparks: Spark[] = [];
  private stars: Star[] = [];
  private shoots: ShootStar[] = [];
  private rainDrops: { x: number; y: number; len: number; speed: number; color: string }[] = [];

  private frameCanvas: HTMLCanvasElement | null = null;
  private frameMode = 'none';
  private frameGen: AvatarFrameGenConfig = { style: 'orbit-stars', c1: '#ff6b2c', c2: '#22d3ee', speed: 1 };
  private frameParts: FrameParticle[] = [];
  private bgCanvas: HTMLCanvasElement | null = null;
  private profileBg = 'none';
  private avatarRadius: 'rounded' | 'sharp' | 'circle' = 'rounded';
  private bgMotes: { x: number; y: number; r: number; sp: number; p: number; d: number }[] =
    Array.from({ length: 36 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 1.9, sp: 0.014 + Math.random() * 0.03, p: Math.random() * 6.28, d: 0.4 + Math.random() * 0.8 }));
  private bgRain: { x: number; y: number; l: number; sp: number }[] =
    Array.from({ length: 56 }, () => ({ x: Math.random(), y: Math.random(), l: 14 + Math.random() * 22, sp: 0.36 + Math.random() * 0.4 }));

  public attach(
    bannerCanvas: HTMLCanvasElement | null,
    frameCanvas: HTMLCanvasElement | null,
    bgCanvas?: HTMLCanvasElement | null,
  ): void {
    this.bannerCanvas = bannerCanvas;
    this.frameCanvas = frameCanvas;
    if (bgCanvas !== undefined) this.bgCanvas = bgCanvas;
  }

  public configure(
    bannerTheme: string,
    frameMode: string,
    frameGen?: AvatarFrameGenConfig | null,
    profileBg?: string,
    avatarRadius?: string,
  ): void {
    const themeChanged = this.bannerTheme !== (bannerTheme || 'classic');
    this.bannerTheme = bannerTheme || 'classic';
    const frameChanged = this.frameMode !== (frameMode || 'none');
    this.frameMode = frameMode || 'none';
    if (profileBg !== undefined) this.profileBg = profileBg || 'none';
    if (avatarRadius === 'sharp' || avatarRadius === 'circle' || avatarRadius === 'rounded') {
      this.avatarRadius = avatarRadius;
    }
    if (frameGen && typeof frameGen === 'object') {
      this.frameGen = {
        style: frameGen.style || 'orbit-stars',
        c1: frameGen.c1 || '#ff6b2c',
        c2: frameGen.c2 || '#22d3ee',
        speed: Math.max(0.5, Math.min(2.5, Number(frameGen.speed) || 1)),
      };
    }
    if (themeChanged) this.seedBannerParticles();
    if (frameChanged) this.frameParts = [];
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTs = performance.now();
    this.seedBannerParticles();
    const tick = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.004, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.renderBanner(now / 1000, dt);
      this.renderFrame(now / 1000, dt);
      this.renderBgAmbient(now / 1000);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private renderBgAmbient(t: number): void {
    const c = this.bgCanvas;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const w = Math.max(160, Math.round(rect.width));
    const h = Math.max(120, Math.round(rect.height));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const id = this.profileBg;

    if (id === 'bg-armored' || id === 'warm-dusk') {
      for (const m of this.bgMotes.slice(0, 22)) {
        ctx.fillStyle = `rgba(232,196,132,${0.12 + 0.14 * m.d})`;
        ctx.beginPath();
        ctx.arc(((m.x + t * m.sp * 1.5) % 1.08) * w - 10, ((m.y + Math.sin(t * 0.6 + m.p) * 0.02 + 1) % 1) * h, m.r * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'bg-radio' || id === 'winter-snow') {
      ctx.strokeStyle = 'rgba(212,232,232,0.22)';
      for (const d of this.bgRain.slice(0, 38)) {
        const x = ((d.x + t * 0.09) % 1.1) * w - 16;
        const y = ((d.y + t * 0.18) % 1.1) * h - 8;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 6, y + 3.5); ctx.stroke();
      }
    } else if (id === 'night-rain' || id === 'bg-manor' || id === 'wet-alley') {
      ctx.strokeStyle = 'rgba(186,214,242,0.20)';
      for (const d of this.bgRain.slice(0, id === 'bg-manor' ? 22 : 48)) {
        const x = d.x * w;
        const y = ((d.y + t * d.sp) % 1.2) * h - 24;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + d.l); ctx.stroke();
      }
    } else if (id === 'bg-lakeside') {
      for (const m of this.bgMotes.slice(0, 26)) {
        ctx.fillStyle = `rgba(196,198,196,${0.14 + 0.16 * m.d})`;
        ctx.fillRect(((m.x + Math.sin(t * 0.7 + m.p) * 0.03 + 1) % 1) * w, ((m.y + t * m.sp) % 1.1) * h - 8, 2, 2);
      }
    } else if (id === 'bg-stonefuse' || id === 'ember-drift') {
      for (const m of this.bgMotes.slice(0, 18)) {
        ctx.fillStyle = 'rgba(242,168,72,0.42)';
        ctx.fillRect(m.x * w, (1 - ((m.y + t * m.sp * 1.5) % 1)) * h, 2, 2);
      }
    } else if (id === 'bg-gilded' || id === 'bg-outpost' || id === 'bg-clockwork') {
      const col = id === 'bg-clockwork' ? '76,166,138' : '226,204,118';
      for (const m of this.bgMotes.slice(0, 18)) {
        ctx.fillStyle = `rgba(${col},${0.16 + 0.22 * Math.abs(Math.sin(t * 1.3 + m.p))})`;
        ctx.beginPath();
        ctx.arc(((m.x + Math.sin(t * 0.4 + m.p) * 0.025 + 1) % 1) * w, (1 - ((m.y + t * m.sp * 0.7) % 1)) * h, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'sakura-breeze' || id === 'autumn-dusk') {
      const col = id === 'autumn-dusk' ? 'rgba(208,118,62,0.45)' : 'rgba(232,186,206,0.45)';
      for (const m of this.bgMotes.slice(0, 16)) {
        ctx.save();
        ctx.translate(((m.x + t * 0.028) % 1.1) * w - 10, ((m.y + t * m.sp * 1.2) % 1.1) * h - 10);
        ctx.rotate(t * 0.9 + m.p);
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.ellipse(0, 0, 3.5, 2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    } else if (id === 'graphite-crt') {
      ctx.strokeStyle = 'rgba(235,229,214,0.14)';
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const y = h * 0.52 + Math.sin(x * 0.02 + t * 1.8) * 16;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  public stop(): void {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private resizeBannerIfNeeded(): { w: number; h: number } | null {
    const c = this.bannerCanvas;
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width));
    const h = Math.max(120, Math.round(rect.height));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    return { w, h };
  }

  private seedBannerParticles(): void {
    const dim = this.resizeBannerIfNeeded() || { w: 920, h: 210 };
    const { w, h } = dim;
    this.petals = [];
    this.sparks = [];
    this.stars = [];
    this.shoots = [];
    this.rainDrops = [];

    if (this.bannerTheme === 'sakura') {
      const cols = ['#fbcfe8', '#f9a8d4', '#f472b6', '#ffe4e6'];
      for (let i = 0; i < 42; i++) {
        this.petals.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: 16 + Math.random() * 28,
          vy: 22 + Math.random() * 34,
          size: 2 + Math.floor(Math.random() * 2.4),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 2.4,
          swayPhase: Math.random() * Math.PI * 2,
          color: cols[i % cols.length],
          alpha: 0.45 + Math.random() * 0.5,
        });
      }
    } else if (this.bannerTheme === 'midnight') {
      for (let i = 0; i < 65; i++) {
        this.stars.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 0.7 + Math.random() * 1.7,
          twinkle: Math.random() * Math.PI * 2,
          speed: 5 + Math.random() * 14,
        });
      }
    } else if (this.bannerTheme === 'cyber') {
      for (let i = 0; i < 34; i++) {
        this.rainDrops.push({
          x: (i / 34) * w + Math.random() * 20,
          y: Math.random() * h,
          len: 26 + Math.random() * 44,
          speed: 90 + Math.random() * 130,
          color: i % 3 === 0 ? '#e879f9' : '#22d3ee',
        });
      }
    } else {
      const count = this.bannerTheme === 'classic' ? 16 : 36;
      const palette =
        this.bannerTheme === 'ember' ? ['#ff5c22', '#ff9a3c', '#fde047']
        : this.bannerTheme === 'gold' ? ['#fef08a', '#f5b942', '#fbbf24']
        : this.bannerTheme === 'emerald' ? ['#4ade80', '#22c55e', '#86efac']
        : this.bannerTheme === 'crimson' ? ['#fb7185', '#f43f5e', '#fda4af']
        : this.bannerTheme === 'holo-prism' ? ['#22d3ee', '#a855f7', '#f472b6', '#fde047']
        : ['#f4efe3', '#d6cfc2'];
      for (let i = 0; i < count; i++) {
        this.sparks.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 26,
          vy: -(14 + Math.random() * 34),
          size: 1.8 + Math.random() * 3,
          life: Math.random() * 4,
          maxLife: 2.4 + Math.random() * 3,
          color: palette[i % palette.length],
        });
      }
    }
  }

  private renderBanner(t: number, dt: number): void {
    const c = this.bannerCanvas;
    if (!c) return;
    const dim = this.resizeBannerIfNeeded();
    if (!dim) return;
    const { w, h } = dim;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    if (this.bannerTheme === 'custom') return;

    if (this.bannerTheme === 'sakura') {
      // 8-Bit Sakura Fall (matching Big Picture sakura-8bit vibe)
      for (const p of this.petals) {
        p.x += (p.vx + Math.sin(t * 2.1 + p.swayPhase) * 18) * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        if (p.y > h + 16) {
          p.y = -12;
          p.x = Math.random() * w;
        }
        if (p.x > w + 16) p.x = -12;
        draw8BitSakuraPetal(ctx, p.x, p.y, p.size, p.rot, p.color, p.alpha);
      }
      return;
    }

    if (this.bannerTheme === 'aurora') {
      // Flowing multi-ribbon northern lights
      const ribbons = [
        { amp: 24, freq: 0.0055, speed: 0.7, yBase: h * 0.36, color: 'rgba(16, 185, 129, 0.24)' },
        { amp: 20, freq: 0.007, speed: -0.55, yBase: h * 0.52, color: 'rgba(56, 189, 248, 0.22)' },
        { amp: 18, freq: 0.0045, speed: 0.9, yBase: h * 0.64, color: 'rgba(168, 85, 247, 0.22)' },
      ];
      for (const r of ribbons) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 18) {
          const y = r.yBase + Math.sin(x * r.freq + t * r.speed) * r.amp + Math.cos(x * r.freq * 0.6 - t * 0.4) * 10;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, r.yBase - 30, 0, h);
        grad.addColorStop(0, r.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fill();
      }
      return;
    }

    if (this.bannerTheme === 'midnight') {
      for (const s of this.stars) {
        s.x -= s.speed * dt;
        if (s.x < -4) { s.x = w + 4; s.y = Math.random() * h; }
        const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.8 + s.twinkle));
        ctx.fillStyle = `rgba(219, 234, 254, ${a.toFixed(2)})`;
        ctx.fillRect(Math.round(s.x), Math.round(s.y), s.r * 1.4, s.r * 1.4);
      }
      if (Math.random() < dt * 0.45 && this.shoots.length < 2) {
        this.shoots.push({ x: w * (0.35 + Math.random() * 0.6), y: Math.random() * h * 0.45, vx: -280 - Math.random() * 140, vy: 90 + Math.random() * 60, life: 0.7 });
      }
      for (let i = this.shoots.length - 1; i >= 0; i--) {
        const sh = this.shoots[i];
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
        sh.life -= dt;
        if (sh.life <= 0) { this.shoots.splice(i, 1); continue; }
        const g = ctx.createLinearGradient(sh.x, sh.y, sh.x - sh.vx * 0.14, sh.y - sh.vy * 0.14);
        g.addColorStop(0, `rgba(255,255,255,${Math.min(1, sh.life * 1.6)})`);
        g.addColorStop(1, 'rgba(96,165,250,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sh.x, sh.y);
        ctx.lineTo(sh.x - sh.vx * 0.14, sh.y - sh.vy * 0.14);
        ctx.stroke();
      }
      return;
    }

    if (this.bannerTheme === 'cyber') {
      // Neon synthwave rain + subtle horizon lines
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.08)';
      ctx.lineWidth = 1;
      for (let y = h * 0.55; y < h; y += 16) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      for (const r of this.rainDrops) {
        r.y += r.speed * dt;
        if (r.y - r.len > h) { r.y = -10; r.x = Math.random() * w; }
        const g = ctx.createLinearGradient(r.x, r.y - r.len, r.x, r.y);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, r.color);
        ctx.strokeStyle = g;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y - r.len);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      return;
    }

    // Sparks / Gold Glints / Emerald Pixels / Holo Shards / Ember / Crimson / Classic
    for (const s of this.sparks) {
      s.life += dt;
      s.x += (s.vx + Math.sin(t * 2 + s.y * 0.04) * 10) * dt;
      s.y += s.vy * dt;
      if (s.life >= s.maxLife || s.y < -12 || s.x < -12 || s.x > w + 12) {
        s.x = Math.random() * w;
        s.y = h + 6;
        s.life = 0;
      }
      const p = s.life / s.maxLife;
      const alpha = Math.sin(p * Math.PI) * (this.bannerTheme === 'classic' ? 0.35 : 0.85);
      if (this.bannerTheme === 'gold') {
        draw4PointStar(ctx, s.x, s.y, s.size * 2.1, s.color, alpha);
      } else if (this.bannerTheme === 'holo-prism') {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(t * 1.4 + s.size);
        ctx.globalAlpha = alpha * 0.8;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 1.5;
        const r = s.size * 2.8;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r * 0.88, r * 0.7);
        ctx.lineTo(-r * 0.88, r * 0.7);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        const sz = Math.round(s.size);
        ctx.fillRect(Math.round(s.x), Math.round(s.y), sz, sz);
      }
    }
    ctx.globalAlpha = 1;
  }

  private renderFrame(t: number, dt: number): void {
    const c = this.frameCanvas;
    if (!c) return;
    const W = 144;
    const H = 144;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);

    // Outer-bezel animated micro-details for the 12 new raster WebP hardware frames (256->144 scale)
    if (this.frameMode.startsWith('gs-')) {
      const sc = W / 256;
      ctx.save();
      ctx.scale(sc, sc);
      if (this.frameMode === 'gs-armored') {
        const litCount = Math.floor(t * 2.6) % 6;
        for (let i = 0; i < 5; i++) {
          const on = i < litCount;
          ctx.fillStyle = on ? '#f2b441' : '#3a3425';
          if (on) { ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 6; }
          ctx.fillRect(88 + i * 17, 228, 12, 7);
          ctx.shadowBlur = 0;
        }
      } else if (this.frameMode === 'gs-dotmatrix') {
        const pulse = 0.58 + 0.42 * Math.sin(t * 2.0);
        ctx.fillStyle = `rgba(224,62,48,${pulse})`;
        ctx.shadowColor = '#e03e30'; ctx.shadowBlur = 7;
        ctx.beginPath(); ctx.arc(27, 98, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
      } else if (this.frameMode === 'gs-radio') {
        ctx.fillStyle = '#78d4c4';
        ctx.font = 'bold 14px ui-monospace, monospace';
        ctx.fillText('140.85', 52, 235);
        for (let b = 0; b < 6; b++) {
          const bh = 4 + (Math.sin(t * 2.4 + b * 0.8) * 0.5 + 0.5) * 8;
          ctx.fillStyle = b < 5 ? '#5ba89b' : '#264442';
          ctx.fillRect(156 + b * 8.5, 236 - bh, 5.5, bh);
        }
      } else if (this.frameMode === 'gs-lakeside') {
        const nx = 128 + Math.sin(t * 1.9) * 32 + Math.sin(t * 11) * 1.6;
        ctx.strokeStyle = '#d96e3b'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(nx, 224); ctx.lineTo(nx, 237); ctx.stroke();
      } else if (this.frameMode === 'gs-stonefuse') {
        const sp = 0.72 + 0.28 * Math.sin(t * 14);
        ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 9;
        draw4PointStar(ctx, 240, 10, 9.5 * sp, '#fde68a', 0.96);
        ctx.shadowBlur = 0;
      } else if (this.frameMode === 'gs-manor') {
        ctx.beginPath(); ctx.rect(48, 223, 160, 15); ctx.clip();
        ctx.strokeStyle = '#48c474'; ctx.lineWidth = 2.2; ctx.beginPath();
        const ph = (t * 48) % 64;
        for (let x = 0; x < 160; x += 2) {
          const u = (x + ph) % 64;
          let dy = 0;
          if (u > 22 && u < 26) dy = -2.4;
          else if (u >= 26 && u < 30) dy = 4.2;
          else if (u >= 30 && u < 34) dy = -5.2;
          else if (u >= 34 && u < 38) dy = 2.2;
          const px = 48 + x; const py = 230.5 + dy;
          if (x === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // 8 New General Procedural Hardware Frames (all use destination-out transparent center!)
    const extraFrames = new Set(['pixel-cartridge', 'corner-ticks', 'double-metal', 'arcade-marquee', 'cassette-deck', 'frost-glass', 'stained-glass', 'vinyl-gold']);
    if (extraFrames.has(this.frameMode)) {
      const bx = 18; const by = 18; const bs = 108;
      const rad = this.avatarRadius === 'circle' ? bs / 2 : this.avatarRadius === 'sharp' ? 3 : 16;
      ctx.save();
      if (this.frameMode === 'pixel-cartridge') {
        drawRoundedRectPath(ctx, bx - 7, by - 7, bs + 14, bs + 14, 7);
        ctx.strokeStyle = '#474541'; ctx.lineWidth = 7; ctx.stroke();
        ctx.strokeStyle = '#75716a'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#262421';
        for (let i = 0; i < 6; i++) { ctx.fillRect(bx - 10, by + 20 + i * 11, 4, 4); ctx.fillRect(bx + bs + 6, by + 20 + i * 11, 4, 4); }
        ctx.fillRect(bx + 26, by - 10, bs - 52, 5);
        ctx.fillStyle = '#ff6a2b'; ctx.fillRect(bx + 29, by - 8.5, 14, 2);
      } else if (this.frameMode === 'corner-ticks') {
        drawRoundedRectPath(ctx, bx - 2, by - 2, bs + 4, bs + 4, rad + 1);
        ctx.strokeStyle = 'rgba(235,229,214,0.28)'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.strokeStyle = '#ff6a2b'; ctx.lineWidth = 2.4;
        for (const [x, y, dx, dy] of [[bx - 9, by - 9, 1, 1], [bx + bs + 9, by - 9, -1, 1], [bx - 9, by + bs + 9, 1, -1], [bx + bs + 9, by + bs + 9, -1, -1]]) {
          ctx.beginPath(); ctx.moveTo(x + dx * 16, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * 16); ctx.stroke();
        }
        ctx.fillStyle = Math.sin(t * 3.2) > 0 ? '#ef4444' : '#7f1d1d';
        ctx.beginPath(); ctx.arc(bx + bs - 2, by - 8, 3, 0, Math.PI * 2); ctx.fill();
      } else if (this.frameMode === 'double-metal') {
        drawRoundedRectPath(ctx, bx - 8, by - 8, bs + 16, bs + 16, rad + 4);
        const mg = ctx.createLinearGradient(bx - 8, by - 8, bx + bs + 8, by + bs + 8);
        mg.addColorStop(0, '#8a8e96'); mg.addColorStop(0.35, '#42454c'); mg.addColorStop(0.65, '#9ea2aa'); mg.addColorStop(1, '#2c2e33');
        ctx.fillStyle = mg; ctx.fill(); ctx.strokeStyle = '#b4b8c0'; ctx.lineWidth = 1; ctx.stroke();
        for (const [rx, ry] of [[bx - 4, by - 4], [bx + bs + 4, by - 4], [bx - 4, by + bs + 4], [bx + bs + 4, by + bs + 4]]) {
          ctx.fillStyle = '#24262b'; ctx.beginPath(); ctx.arc(rx, ry, 2.8, 0, Math.PI * 2); ctx.fill();
        }
      } else if (this.frameMode === 'arcade-marquee') {
        drawRoundedRectPath(ctx, bx - 8, by - 8, bs + 16, bs + 16, 12);
        ctx.strokeStyle = '#332117'; ctx.lineWidth = 9.5; ctx.stroke();
        ctx.strokeStyle = '#6c4935'; ctx.lineWidth = 1; ctx.stroke();
        for (let i = 0; i < 16; i++) {
          const p = pointOnRoundedSquare(i / 16, bx - 8, by - 8, bs + 16, 12);
          const lit = (Math.floor(t * 4) + i) % 2 === 0;
          ctx.fillStyle = lit ? '#fde68a' : '#78350f';
          if (lit) { ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 7; }
          ctx.beginPath(); ctx.arc(p.x, p.y, lit ? 2.8 : 2, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
        }
      } else if (this.frameMode === 'cassette-deck') {
        drawRoundedRectPath(ctx, bx - 7, by - 8, bs + 14, bs + 21, 8);
        ctx.fillStyle = '#202126'; ctx.fill(); ctx.strokeStyle = '#50525c'; ctx.lineWidth = 1.2; ctx.stroke();
        const lL = Math.round(3 + (Math.sin(t * 5.1) * 0.5 + 0.5) * 4.5);
        const lR = Math.round(2 + (Math.sin(t * 6.3 + 1.4) * 0.5 + 0.5) * 5.2);
        for (let b = 0; b < 8; b++) {
          ctx.fillStyle = b < lL ? (b >= 6 ? '#ef4444' : '#f59e0b') : '#34363d'; ctx.fillRect(bx + 10 + b * 6, by + bs + 3, 4, 3);
          ctx.fillStyle = b < lR ? (b >= 6 ? '#ef4444' : '#f59e0b') : '#34363d'; ctx.fillRect(bx + 10 + b * 6, by + bs + 7.5, 4, 3);
        }
      } else if (this.frameMode === 'frost-glass') {
        drawRoundedRectPath(ctx, bx - 3, by - 3, bs + 6, bs + 6, rad + 2);
        ctx.strokeStyle = 'rgba(186,230,253,0.72)'; ctx.lineWidth = 3.2; ctx.stroke();
        for (const [cx, cy] of [[bx - 4, by - 4], [bx + bs + 4, by - 4], [bx - 4, by + bs + 4], [bx + bs + 4, by + bs + 4]]) {
          draw4PointStar(ctx, cx, cy, 4.8, '#e0f2fe', 0.65 + 0.3 * Math.sin(t * 2 + cx));
        }
      } else if (this.frameMode === 'stained-glass') {
        drawRoundedRectPath(ctx, bx - 5, by - 5, bs + 10, bs + 10, 8);
        ctx.strokeStyle = '#1b1b1f'; ctx.lineWidth = 6.5; ctx.stroke();
        const panes: [number, number, string][] = [[bx - 6, by - 6, '#991b1b'], [bx + bs - 8, by - 6, '#1e40af'], [bx - 6, by + bs - 8, '#b45309'], [bx + bs - 8, by + bs - 8, '#92400e']];
        for (const [px, py, c] of panes) {
          ctx.fillStyle = c; ctx.fillRect(px, py, 14, 14); ctx.strokeStyle = '#121110'; ctx.lineWidth = 1.5; ctx.strokeRect(px, py, 14, 14);
        }
      } else if (this.frameMode === 'vinyl-gold') {
        for (let rr = 56; rr <= 66; rr += 2.4) {
          ctx.strokeStyle = Math.abs(rr - 61) < 1.2 ? '#9e762d' : '#2d261c';
          ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.arc(72, 72, rr, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'destination-out';
      drawRoundedRectPath(ctx, bx, by, bs, bs, rad);
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
      return;
    }

    // Determine effective procedural style & colors
    let style = '';
    let c1 = '#ff6b2c';
    let c2 = '#22d3ee';
    let speed = 1;

    if (this.frameMode === 'starlight-orbit') {
      style = 'orbit-stars'; c1 = '#fde68a'; c2 = '#38bdf8'; speed = 1;
    } else if (this.frameMode === 'sakura-bloom') {
      style = 'sakura-petals'; c1 = '#f472b6'; c2 = '#fbcfe8'; speed = 1;
    } else if (this.frameMode === 'cyber-circuit') {
      style = 'cyber-brackets'; c1 = '#22d3ee'; c2 = '#e879f9'; speed = 1.1;
    } else if (this.frameMode === 'pixel-fire') {
      style = 'pixel-fire'; c1 = '#ff5c22'; c2 = '#fde047'; speed = 1.2;
    } else if (this.frameMode === 'electric-arc') {
      style = 'electric-arcs'; c1 = '#38bdf8'; c2 = '#c084fc'; speed = 1.3;
    } else if (this.frameMode === 'custom-gen') {
      style = this.frameGen.style || 'orbit-stars';
      c1 = this.frameGen.c1 || '#ff6b2c';
      c2 = this.frameGen.c2 || '#22d3ee';
      speed = this.frameGen.speed || 1;
    } else {
      return;
    }

    // Avatar box is centered 108x108 inside 144x144 => margin 18px
    const bx = 18;
    const by = 18;
    const bSize = 108;
    const rad = 18;
    const ts = t * speed;

    // 1. Base glowing animated outline stroke
    ctx.save();
    const grad = ctx.createLinearGradient(
      W / 2 + Math.cos(ts * 1.4) * 70,
      H / 2 + Math.sin(ts * 1.4) * 70,
      W / 2 - Math.cos(ts * 1.4) * 70,
      H / 2 - Math.sin(ts * 1.4) * 70,
    );
    grad.addColorStop(0, c1);
    grad.addColorStop(0.5, c2);
    grad.addColorStop(1, c1);
    drawRoundedRectPath(ctx, bx, by, bSize, bSize, rad);
    ctx.lineWidth = style === 'holo-spin' ? 5 : 3.5;
    ctx.strokeStyle = grad;
    ctx.shadowColor = c1;
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.restore();

    // 2. Style-specific procedural animations
    if (style === 'orbit-stars') {
      const count = 4;
      for (let i = 0; i < count; i++) {
        const baseT = (ts * 0.16 + i / count) % 1;
        // Comet trail
        for (let k = 6; k >= 1; k--) {
          const pt = pointOnRoundedSquare(baseT - k * 0.012, bx, by, bSize, rad);
          ctx.fillStyle = i % 2 === 0 ? c1 : c2;
          ctx.globalAlpha = (1 - k / 7) * 0.45;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.2 * (1 - k / 8), 0, Math.PI * 2);
          ctx.fill();
        }
        const head = pointOnRoundedSquare(baseT, bx, by, bSize, rad);
        draw4PointStar(ctx, head.x, head.y, 7.5, i % 2 === 0 ? c1 : c2, 0.98);
      }
      ctx.globalAlpha = 1;
    } else if (style === 'sakura-petals') {
      // Spawn mini 8-bit sakura petals detaching from the avatar perimeter
      if (this.frameParts.length < 18 && Math.random() < dt * 10 * speed) {
        const pt = pointOnRoundedSquare(Math.random(), bx, by, bSize, rad);
        this.frameParts.push({
          x: pt.x + pt.nx * 2,
          y: pt.y + pt.ny * 2,
          vx: pt.nx * (10 + Math.random() * 12) + 8,
          vy: pt.ny * 8 + 12 + Math.random() * 14,
          size: 1.6 + Math.random() * 1.1,
          life: 0,
          maxLife: 1.1 + Math.random() * 0.9,
          rot: Math.random() * Math.PI * 2,
          color: Math.random() > 0.45 ? c1 : c2,
        });
      }
      for (let i = this.frameParts.length - 1; i >= 0; i--) {
        const fp = this.frameParts[i];
        fp.life += dt;
        fp.x += fp.vx * dt;
        fp.y += fp.vy * dt;
        fp.rot += 2.2 * dt;
        if (fp.life >= fp.maxLife) { this.frameParts.splice(i, 1); continue; }
        const a = Math.sin((fp.life / fp.maxLife) * Math.PI) * 0.95;
        draw8BitSakuraPetal(ctx, fp.x, fp.y, fp.size, fp.rot, fp.color, a);
      }
      // Two softly orbiting blossoms right on the frame
      for (let i = 0; i < 2; i++) {
        const pt = pointOnRoundedSquare(ts * 0.12 + i * 0.5, bx, by, bSize, rad);
        draw8BitSakuraPetal(ctx, pt.x, pt.y, 2.3, ts * 1.5 + i, i === 0 ? c2 : c1, 0.95);
      }
    } else if (style === 'pixel-fire') {
      // 8-bit rising pixel flames around perimeter
      if (this.frameParts.length < 44 && Math.random() < dt * 36 * speed) {
        const pt = pointOnRoundedSquare(Math.random(), bx, by, bSize, rad);
        this.frameParts.push({
          x: pt.x + (Math.random() - 0.5) * 4,
          y: pt.y + (Math.random() - 0.5) * 4,
          vx: pt.nx * 8 + (Math.random() - 0.5) * 14,
          vy: -(24 + Math.random() * 34),
          size: 3 + Math.floor(Math.random() * 3),
          life: 0,
          maxLife: 0.35 + Math.random() * 0.45,
          rot: 0,
          color: Math.random() > 0.4 ? c2 : c1,
        });
      }
      for (let i = this.frameParts.length - 1; i >= 0; i--) {
        const fp = this.frameParts[i];
        fp.life += dt;
        fp.x += fp.vx * dt;
        fp.y += fp.vy * dt;
        if (fp.life >= fp.maxLife) { this.frameParts.splice(i, 1); continue; }
        const p = fp.life / fp.maxLife;
        ctx.fillStyle = p < 0.35 ? c2 : c1;
        ctx.globalAlpha = (1 - p) * 0.92;
        const sz = Math.max(2, Math.round(fp.size * (1 - p * 0.4)));
        ctx.fillRect(Math.round(fp.x - sz / 2), Math.round(fp.y - sz / 2), sz, sz);
      }
      ctx.globalAlpha = 1;
    } else if (style === 'electric-arcs') {
      // Crackling jagged lightning arcs jumping along the perimeter
      ctx.save();
      ctx.lineWidth = 1.8;
      ctx.shadowBlur = 10;
      for (let bolt = 0; bolt < 3; bolt++) {
        const startT = (ts * 0.28 + bolt * 0.33 + Math.sin(ts * 9 + bolt) * 0.03) % 1;
        ctx.strokeStyle = bolt % 2 === 0 ? c1 : c2;
        ctx.shadowColor = bolt % 2 === 0 ? c1 : c2;
        ctx.beginPath();
        const segs = 7;
        for (let s = 0; s <= segs; s++) {
          const pt = pointOnRoundedSquare(startT + s * 0.022, bx, by, bSize, rad);
          const jitter = s === 0 || s === segs ? 0 : (Math.sin(t * 42 + s * 13 + bolt * 7) * 6.5);
          const px = pt.x + pt.nx * jitter;
          const py = pt.y + pt.ny * jitter;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();
    } else if (style === 'cyber-brackets') {
      // Corner HUD brackets + racing data nodes
      ctx.save();
      const pad = 11;
      const bLen = 18;
      ctx.strokeStyle = c2;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = c2;
      ctx.shadowBlur = 10;
      const corners = [
        [pad, pad + bLen, pad, pad, pad + bLen, pad],
        [W - pad - bLen, pad, W - pad, pad, W - pad, pad + bLen],
        [W - pad, H - pad - bLen, W - pad, H - pad, W - pad - bLen, H - pad],
        [pad + bLen, H - pad, pad, H - pad, pad, H - pad - bLen],
      ];
      for (const [x1, y1, x2, y2, x3, y3] of corners) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x3, y3);
        ctx.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const pt = pointOnRoundedSquare(ts * 0.25 + i * 0.25, bx, by, bSize, rad);
        ctx.fillStyle = i % 2 === 0 ? c1 : c2;
        ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
      }
      ctx.restore();
    } else if (style === 'holo-spin') {
      // Double counter-rotating glowing energy arcs
      ctx.save();
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 2; i++) {
        const base = (i === 0 ? ts * 0.22 : -ts * 0.18) + i * 0.5;
        ctx.strokeStyle = i === 0 ? c1 : c2;
        ctx.shadowColor = i === 0 ? c1 : c2;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        for (let k = 0; k <= 14; k++) {
          const pt = pointOnRoundedSquare(base + k * 0.015, bx - 4, by - 4, bSize + 8, rad + 3);
          if (k === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    } else if (style === 'neon-rings') {
      // Expanding subtle breathing double neon halo
      const pulse = 0.5 + 0.5 * Math.sin(ts * 3.2);
      ctx.save();
      drawRoundedRectPath(ctx, bx - 4 - pulse * 4, by - 4 - pulse * 4, bSize + 8 + pulse * 8, bSize + 8 + pulse * 8, rad + 4);
      ctx.strokeStyle = c2;
      ctx.globalAlpha = 0.25 + (1 - pulse) * 0.55;
      ctx.lineWidth = 2;
      ctx.shadowColor = c2;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.restore();
    }
  }
}
