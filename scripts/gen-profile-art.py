#!/usr/bin/env python3
"""
mrtcade Profile Customizations v2 — High-Craft Local Asset Synthesizer
Generates:
  - 12 physically-shaded RGBA WebP avatar frames (256x256, guaranteed transparent center)
  - 18 Steam-style wing-composed WebP backgrounds (960x540: 8 true Bayer pixel-art + 10 35mm-grain)
  - Bespoke pixel-art avatar_mrt, continuous 506+100 artwork split, fav_game_cover, and 1+3 screenshots
  - scratch/art_manifest.json (base64 WebP data URIs)
  - scratch/contact_frames.png & scratch/contact_bgs.jpg for visual inspection
"""

import base64
import io
import json
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PUB_FRAMES = os.path.join(REPO_ROOT, "public", "profile-art", "frames")
PUB_BGS = os.path.join(REPO_ROOT, "public", "profile-art", "bgs")
PUB_MINI = os.path.join(REPO_ROOT, "public", "profile-art", "mini")
PUB_BANNERS = os.path.join(REPO_ROOT, "public", "profile-art", "banners")
SRV_FRAMES = os.path.join(REPO_ROOT, "server", "public", "profile-art", "frames")
SRV_BGS = os.path.join(REPO_ROOT, "server", "public", "profile-art", "bgs")
SRV_MINI = os.path.join(REPO_ROOT, "server", "public", "profile-art", "mini")
SRV_BANNERS = os.path.join(REPO_ROOT, "server", "public", "profile-art", "banners")
for _d in (PUB_FRAMES, PUB_BGS, PUB_MINI, PUB_BANNERS, SRV_FRAMES, SRV_BGS, SRV_MINI, SRV_BANNERS):
    os.makedirs(_d, exist_ok=True)

# ---------------------------------------------------------------------------
# Helpers: Noise, Bayer 4x4, Normal-Map Shading, SDF, Data URI
# ---------------------------------------------------------------------------

BAYER4 = np.array([
    [ 0,  8,  2, 10],
    [12,  4, 14,  6],
    [ 3, 11,  1,  9],
    [15,  7, 13,  5],
], dtype=np.float32) / 16.0 - 0.5


def value_noise(h, w, scale, seed=0):
    rng = np.random.default_rng(seed)
    gh = max(2, int(math.ceil(h / scale)) + 2)
    gw = max(2, int(math.ceil(w / scale)) + 2)
    grid = rng.random((gh, gw), dtype=np.float32)
    ys = np.arange(h, dtype=np.float32) / scale
    xs = np.arange(w, dtype=np.float32) / scale
    yi = np.floor(ys).astype(np.int32)
    xi = np.floor(xs).astype(np.int32)
    yf = ys - yi
    xf = xs - xi
    # Smoothstep
    yf = yf * yf * (3.0 - 2.0 * yf)
    xf = xf * xf * (3.0 - 2.0 * xf)
    y0 = grid[yi[:, None], xi[None, :]]
    y1 = grid[yi[:, None] + 1, xi[None, :]]
    x0 = grid[yi[:, None], xi[None, :] + 1]
    x1 = grid[yi[:, None] + 1, xi[None, :] + 1]
    top = y0 * (1.0 - xf[None, :]) + x0 * xf[None, :]
    bot = y1 * (1.0 - xf[None, :]) + x1 * xf[None, :]
    return top * (1.0 - yf[:, None]) + bot * yf[:, None]


def fbm(h, w, base_scale=64, octaves=4, seed=0):
    out = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for i in range(octaves):
        sc = max(2.0, base_scale / (2 ** i))
        out += value_noise(h, w, sc, seed + i * 31) * amp
        norm += amp
        amp *= 0.5
    return out / norm


def sd_rrect(x, y, cx, cy, hw, hh, r):
    dx = np.abs(x - cx) - (hw - r)
    dy = np.abs(y - cy) - (hh - r)
    outside = np.sqrt(np.maximum(dx, 0.0) ** 2 + np.maximum(dy, 0.0) ** 2)
    inside = np.minimum(np.maximum(dx, dy), 0.0)
    return outside + inside - r


def shade_height(height, albedo, strength=2.6, light=(-0.55, -0.68, 0.48), rim=(0.5, 0.55, 0.66),
                 spec_pow=26.0, spec_int=0.35, ambient=0.34, rim_int=0.14):
    """Sobel-style normal map Blinn-Phong lighting over RGB albedo (0..255 float)."""
    gx = np.zeros_like(height)
    gy = np.zeros_like(height)
    gx[:, 1:-1] = (height[:, 2:] - height[:, :-2]) * 0.5
    gy[1:-1, :] = (height[2:, :] - height[:-2, :]) * 0.5
    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(height)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nx /= nlen; ny /= nlen; nz /= nlen

    lx, ly, lz = light
    ll = math.sqrt(lx*lx + ly*ly + lz*lz)
    lx /= ll; ly /= ll; lz /= ll
    ndotl = np.maximum(0.0, nx * lx + ny * ly + nz * lz)

    hx, hy, hz = lx, ly, lz + 1.0
    hl = math.sqrt(hx*hx + hy*hy + hz*hz)
    hx /= hl; hy /= hl; hz /= hl
    spec = np.power(np.maximum(0.0, nx * hx + ny * hy + nz * hz), spec_pow) * spec_int

    rx, ry, rz = rim
    rl = math.sqrt(rx*rx + ry*ry + rz*rz)
    rx /= rl; ry /= rl; rz /= rl
    rm = np.maximum(0.0, nx * rx + ny * ry + nz * rz) * rim_int

    lit = albedo * (ambient + ndotl[..., None] * 0.88 + rm[..., None]) + spec[..., None] * 255.0
    return np.clip(lit, 0, 255)


def bayer_dither_grad(h, w, stops, seed=0):
    """stops: list of (pos 0..1, (r,g,b)) -> Bayer 4x4 dithered pixel-art vertical gradient."""
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    dither = np.tile(BAYER4, (h // 4 + 1, w // 4 + 1))[:h, :w]
    n = len(stops) - 1
    out = np.zeros((h, w, 3), dtype=np.uint8)
    pos_arr = np.array([s[0] for s in stops], dtype=np.float32)
    col_arr = np.array([s[1] for s in stops], dtype=np.float32)
    # Banded interpolation with Bayer threshold
    ygrid = np.broadcast_to(ys, (h, w))
    for i in range(n):
        p0, p1 = pos_arr[i], pos_arr[i + 1]
        mask = (ygrid >= p0) & (ygrid <= p1 + 1e-5)
        if not np.any(mask):
            continue
        t = np.clip((ygrid - p0) / max(1e-5, p1 - p0), 0.0, 1.0)
        # Quantize to 5 dithered bands for authentic 16-bit look
        levels = 5.0
        q = np.floor(np.clip(t * levels + dither * 0.85 + 0.5, 0.0, levels)) / levels
        c = col_arr[i][None, None, :] * (1.0 - q[..., None]) + col_arr[i + 1][None, None, :] * q[..., None]
        out[mask] = np.clip(c[mask], 0, 255).astype(np.uint8)
    return out


def apply_wing_vignette(arr, center_dark=0.52, wing_start=0.22, wing_end=0.38):
    """Keep left/right 26% wings rich and luminous while darkening the central 48% for card readability."""
    h, w = arr.shape[:2]
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)
    dist = np.abs(xs - 0.5) * 2.0  # 0 at center, 1 at edges
    # smooth transition
    t = np.clip((dist - (1.0 - 2.0 * wing_end)) / max(0.01, 2.0 * (wing_end - wing_start)), 0.0, 1.0)
    t = t * t * (3.0 - 2.0 * t)
    mult = center_dark + (1.0 - center_dark) * t
    # subtle top/bottom vignette
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)
    yv = 1.0 - 0.22 * np.power(np.abs(ys - 0.48) * 2.0, 2.2)
    out = arr.astype(np.float32) * mult[None, :, None] * yv[:, None, None]
    return np.clip(out, 0, 255).astype(np.uint8)


def add_film_grain(arr, amount=8.0, seed=7):
    rng = np.random.default_rng(seed)
    grain = rng.normal(0.0, amount, (arr.shape[0], arr.shape[1], 1)).astype(np.float32)
    return np.clip(arr.astype(np.float32) + grain, 0, 255).astype(np.uint8)


def glow_radial(arr, cx, cy, radius, color, intensity=0.5):
    h, w = arr.shape[:2]
    yy, xx = np.ogrid[:h, :w]
    d2 = ((xx - cx) ** 2 + (yy - cy) ** 2) / max(1.0, radius ** 2)
    g = np.exp(-d2 * 2.4).astype(np.float32) * intensity
    c = np.array(color, dtype=np.float32)[None, None, :]
    out = arr.astype(np.float32) + g[..., None] * c
    return np.clip(out, 0, 255).astype(np.uint8)


def upscale_pixel_art(arr, scale=3, subtle_crt=True):
    im = Image.fromarray(arr).resize((arr.shape[1] * scale, arr.shape[0] * scale), Image.NEAREST)
    out = np.array(im, dtype=np.float32)
    if subtle_crt:
        # Very light phosphor scanline texture so pixel art breathes naturally
        sl = np.ones((out.shape[0], 1, 1), dtype=np.float32)
        sl[2::3, 0, 0] = 0.94
        out *= sl
    return np.clip(out, 0, 255).astype(np.uint8)


def to_data_uri(img, fmt="WEBP", quality=82, path=None):
    if path:
        img.save(path, format=fmt, quality=quality, method=6 if fmt == "WEBP" else None)
    buf = io.BytesIO()
    if fmt == "WEBP":
        img.save(buf, format="WEBP", quality=quality, method=6)
        mime = "image/webp"
    else:
        img.save(buf, format=fmt)
        mime = "image/png"
    return f"data:{mime};base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))


# ---------------------------------------------------------------------------
# Frame Helpers: Common SDF + Guaranteed Transparent Center Cutout
# ---------------------------------------------------------------------------

def make_frame_grid(S=256):
    y, x = np.mgrid[0:S, 0:S].astype(np.float32)
    return x, y


def frame_base_bevel(d_out, d_in, bevel_w=6.0):
    """Smooth chamfered frame height map between d_out <= 0 and d_in >= 0."""
    outer_slope = np.clip(-d_out / bevel_w, 0.0, 1.0)
    inner_slope = np.clip(d_in / (bevel_w * 0.8), 0.0, 1.0)
    # Rounded chamfer curve
    h = np.minimum(outer_slope, inner_slope)
    return np.sin(h * math.pi * 0.5)


def finalize_frame_rgba(rgb, mask_alpha, x, y, inner_hw=85.5, inner_hh=85.5, inner_r=18.0, cx=128.0, cy=128.0):
    """Guarantees RAZOR-CLEAN transparent center cutout + soft inner AO shadow on bezel lip."""
    d_in = sd_rrect(x, y, cx, cy, inner_hw, inner_hh, inner_r)
    # Soft inner lip darkening just outside the opening (gives real recessed glass depth)
    ao = np.clip(d_in / 9.0, 0.0, 1.0)
    rgb = rgb * (0.58 + 0.42 * ao[..., None])
    # Exact alpha cutout: 0 inside, smooth 1.5px anti-aliased edge
    in_alpha = np.clip(d_in + 0.8, 0.0, 1.0)
    alpha = np.clip(mask_alpha * in_alpha, 0.0, 1.0)
    rgba = np.zeros((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    rgba[..., 3] = (alpha * 255.0).astype(np.uint8)
    return Image.fromarray(rgba)


def add_hex_bolt(h, albedo, mask, x, y, bx, by, r=8.2, col=(142, 148, 126)):
    dx = x - bx; dy = y - by
    dist = np.sqrt(dx*dx + dy*dy)
    # Hex distance
    ang = np.arctan2(dy, dx)
    hex_r = r * math.cos(math.pi / 6.0) / np.cos(((ang + math.pi / 6.0) % (math.pi / 3.0)) - math.pi / 6.0)
    in_bolt = dist < hex_r
    bevel = np.clip((hex_r - dist) / 2.2, 0.0, 1.0)
    # AO ring around bolt
    ao = np.clip((dist - hex_r) / 4.0, 0.52, 1.0)
    albedo[dist < hex_r + 4.5] *= ao[dist < hex_r + 4.5, None]
    h[in_bolt] = 0.85 + bevel[in_bolt] * 0.65
    albedo[in_bolt] = np.array(col, dtype=np.float32) * (0.85 + 0.25 * bevel[in_bolt, None])
    # Inner socket dimple
    sock = dist < r * 0.34
    h[sock] = 0.55
    albedo[sock] = np.array(col, dtype=np.float32) * 0.42
    mask[in_bolt] = np.maximum(mask[in_bolt], 1.0)


def add_flat_screw(h, albedo, x, y, sx, sy, r=6.0, angle=0.5, col=(128, 134, 142)):
    dx = x - sx; dy = y - sy
    dist = np.sqrt(dx*dx + dy*dy)
    in_s = dist < r
    dome = np.sqrt(np.maximum(0.0, 1.0 - (dist / r) ** 2))
    # Slot
    u = dx * math.cos(angle) + dy * math.sin(angle)
    v = -dx * math.sin(angle) + dy * math.cos(angle)
    slot = (np.abs(v) < 1.15) & (np.abs(u) < r * 0.78)
    h[in_s] = 0.85 + dome[in_s] * 0.42
    albedo[in_s] = np.array(col, dtype=np.float32)
    h[slot & in_s] = 0.38
    albedo[slot & in_s] = np.array([26, 28, 30], dtype=np.float32)


def draw_bitmap_text(albedo, h, text, x0, y0, col, scale=2, recess=True):
    """Crisp pixel-stenciled text stamped onto metal/plastic bezel."""
    img = Image.new("L", (256, 256), 0)
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype(r"C:\Windows\Fonts\consolab.ttf", 11 * scale // 2)
    except Exception:
        font = ImageFont.load_default()
    d.text((x0, y0), text, fill=255, font=font, anchor="mm")
    m = np.array(img, dtype=np.float32) / 255.0
    if recess:
        h[...] = h - m * 0.25
    albedo[...] = albedo * (1.0 - m[..., None]) + np.array(col, dtype=np.float32)[None, None, :] * m[..., None]


# ---------------------------------------------------------------------------
# 12 Physically-Shaded Game-Special Avatar Frames (256x256 RGBA)
# ---------------------------------------------------------------------------

def build_frame_mslug(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 114, 116, 14)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 17)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=8.0)

    # Brushed olive-drab steel grain + subtle armor weld noise
    brush = value_noise(S, S, 18, 11) * 0.05 + value_noise(S, S, 3, 22) * 0.04
    streak = value_noise(S, S, 24, 33)
    h += brush * 0.65
    olive_base = np.array([69, 77, 56], dtype=np.float32)
    olive_dark = np.array([46, 52, 37], dtype=np.float32)
    albedo = olive_dark[None, None, :] + (olive_base - olive_dark)[None, None, :] * (0.35 + 0.65 * streak[..., None])

    # Subtle edge paint scratches revealing bare brushed steel
    scratch_n = value_noise(S, S, 4, 41)
    edge_band = (d_out > -11.0) & (d_out < -1.5) & (scratch_n > 0.72)
    albedo[edge_band] = np.array([138, 142, 134], dtype=np.float32)
    h[edge_band] += 0.08

    # Inner dark rubber gasket rim
    gasket = (d_in >= 0) & (d_in < 6.5)
    albedo[gasket] = np.array([28, 31, 24], dtype=np.float32)
    h[gasket] = 0.25

    # 4 corner armor tabs + hex bolts
    for (bx, by) in [(27, 27), (229, 27), (27, 229), (229, 229)]:
        add_hex_bolt(h, albedo, mask, x, y, bx, by, r=8.2, col=(132, 138, 116))

    # Top riveted olive nameplate for SV-001
    plate = (x >= 84) & (x <= 172) & (y >= 12) & (y <= 32)
    h[plate] = 1.25
    albedo[plate] = np.array([44, 49, 36], dtype=np.float32)
    border = plate & ((x <= 86) | (x >= 170) | (y <= 14) | (y >= 30))
    albedo[border] = np.array([104, 112, 86], dtype=np.float32)
    draw_bitmap_text(albedo, h, "MK-01", 128, 22, (232, 182, 68), scale=2, recess=False)

    # Bottom recessed ammo LED slot
    slot = (x >= 82) & (x <= 174) & (y >= 224) & (y <= 239)
    h[slot] = 0.12
    albedo[slot] = np.array([22, 24, 19], dtype=np.float32)
    slot_lip = (x >= 80) & (x <= 176) & (y >= 222) & (y <= 241) & (~slot)
    albedo[slot_lip] = np.array([96, 102, 82], dtype=np.float32)

    # Crisp diagonal seam cuts
    for (sx, sy, ex, ey) in [(14, 62, 34, 62), (222, 62, 242, 62), (14, 194, 34, 194), (222, 194, 242, 194)]:
        seam = (x >= sx) & (x <= ex) & (np.abs(y - sy) < 1.2)
        h[seam] = 0.25
        albedo[seam] *= 0.55

    rgb = shade_height(h, albedo, strength=5.0, spec_pow=22.0, spec_int=0.34, ambient=0.36)
    return finalize_frame_rgba(rgb, mask, x, y)


def build_frame_tetris(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 114, 118, 16)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 14)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=7.5)

    # Stippled 1989 Game Boy DMG putty-grey molded ABS plastic
    stipple = value_noise(S, S, 2.2, 55) * 0.035 + value_noise(S, S, 28, 66) * 0.03
    h += stipple
    albedo = np.broadcast_to(np.array([112, 109, 100], dtype=np.float32), (S, S, 3)).copy()
    albedo += (stipple[..., None] - 0.03) * 180.0

    # Twin classic DMG burgundy & navy pinstripes across top bezel
    stripe1 = (x >= 26) & (x <= 230) & (y >= 20) & (y <= 23)
    stripe2 = (x >= 26) & (x <= 230) & (y >= 26) & (y <= 29)
    albedo[stripe1] = np.array([138, 48, 66], dtype=np.float32)
    albedo[stripe2] = np.array([46, 62, 104], dtype=np.float32)

    # Sunken olive LCD lens surround lip
    lcd_lip = (d_in >= 0) & (d_in < 10.0)
    albedo[lcd_lip] = np.array([88, 98, 68], dtype=np.float32)
    h[lcd_lip] = 0.42
    lcd_dark = (d_in >= 0) & (d_in < 3.0)
    albedo[lcd_dark] = np.array([34, 40, 26], dtype=np.float32)

    # Left shoulder recessed battery lens socket
    batt = np.sqrt((x - 27) ** 2 + (y - 98) ** 2) < 5.5
    h[batt] = 0.2
    albedo[batt] = np.array([56, 22, 20], dtype=np.float32)
    draw_bitmap_text(albedo, h, "BAT", 27, 114, (64, 62, 56), scale=2, recess=False)

    # 3 recessed classic tetromino silhouettes along bottom chin
    t_col = np.array([62, 60, 54], dtype=np.float32)
    for (tx, ty) in [
        (76, 226), (82, 226), (88, 226), (82, 232),   # T-piece
        (114, 228), (120, 228), (126, 228), (132, 228), # I-piece
        (160, 226), (166, 226), (166, 232), (172, 232), # Z-piece
    ]:
        blk = (x >= tx) & (x < tx + 5) & (y >= ty) & (y < ty + 5)
        h[blk] = 0.35
        albedo[blk] = t_col

    rgb = shade_height(h, albedo, strength=4.2, spec_pow=36.0, spec_int=0.22, ambient=0.40)
    return finalize_frame_rgba(rgb, mask, x, y, inner_r=14.0)


def build_frame_contra(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 112, 112, 12)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 15)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=7.5)

    # Brushed dark gunmetal anodized steel
    brush_h = value_noise(S, S, 10, 77) * 0.03 + np.sin(y * 1.4) * 0.008
    albedo = np.broadcast_to(np.array([62, 68, 74], dtype=np.float32), (S, S, 3)).copy()
    albedo += (brush_h[..., None] - 0.015) * 320.0
    h += brush_h

    # Diagonal woven crimson cloth bandana wrapped over top-left corner
    diag = x + y
    band = (diag >= 30) & (diag <= 74) & (mask > 0.2)
    weave = ((np.sin(x * 1.8) * np.sin(y * 1.8)) * 0.5 + 0.5) * 0.08
    fold = np.sin((diag - 30) / 44.0 * math.pi)
    h[band] = 1.15 + fold[band] * 0.28 + weave[band]
    band_col = np.array([178, 44, 44], dtype=np.float32) * (0.72 + 0.34 * fold[band, None] + weave[band, None] * 1.5)
    albedo[band] = band_col
    # Stitched border along bandana edges
    stitch = band & ((np.abs(diag - 35) < 1.3) | (np.abs(diag - 69) < 1.3)) & (((x - y) % 8) < 4)
    albedo[stitch] = np.array([232, 198, 168], dtype=np.float32)

    # 3 recessed flathead screws
    for (sx, sy, ang) in [(224, 32, 0.7), (32, 224, 2.2), (224, 224, -0.4)]:
        add_flat_screw(h, albedo, x, y, sx, sy, r=7.2, angle=ang, col=(142, 148, 156))

    # Inner dark anodized chamfer
    inner_lip = (d_in >= 0) & (d_in < 5.0)
    albedo[inner_lip] = np.array([24, 27, 30], dtype=np.float32)
    h[inner_lip] = 0.28

    rgb = shade_height(h, albedo, strength=5.0, spec_pow=30.0, spec_int=0.38, ambient=0.34)
    return finalize_frame_rgba(rgb, mask, x, y)


def build_frame_mgs(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 114, 116, 8)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 12)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=6.0)

    # Bead-blasted dark matte slate-black Codec aluminum
    grain = value_noise(S, S, 2.0, 88) * 0.04
    h += grain
    albedo = np.broadcast_to(np.array([26, 39, 41], dtype=np.float32), (S, S, 3)).copy()
    albedo += (grain[..., None] - 0.02) * 140.0

    # Double phosphor-teal wireframe channels milled into aluminum
    c1 = (np.abs(d_out + 6.5) < 1.2)
    c2 = (np.abs(d_in - 5.5) < 1.1)
    albedo[c1] = np.array([94, 178, 162], dtype=np.float32)
    albedo[c2] = np.array([62, 122, 114], dtype=np.float32)
    h[c1] = 0.55; h[c2] = 0.55

    # Finely milled horizontal calibration ticks on left/right rails
    for ty in range(48, 210, 16):
        tk = ((x >= 18) & (x <= 27) | (x >= 229) & (x <= 238)) & (np.abs(y - ty) < 1.1)
        albedo[tk] = np.array([91, 168, 155], dtype=np.float32) * 0.85

    # Top subtle CODEC plate
    top_box = (x >= 96) & (x <= 160) & (y >= 17) & (y <= 32)
    albedo[top_box] = np.array([15, 24, 26], dtype=np.float32)
    h[top_box] = 0.25
    draw_bitmap_text(albedo, h, "RADIO", 128, 24.5, (118, 206, 190), scale=2, recess=False)

    # Bottom sunken glass readout slot for live 140.85 + 6-bar meter
    bot = (x >= 44) & (x <= 212) & (y >= 222) & (y <= 239)
    albedo[bot] = np.array([11, 19, 20], dtype=np.float32)
    h[bot] = 0.12

    rgb = shade_height(h, albedo, strength=4.2, spec_pow=40.0, spec_int=0.30, ambient=0.40)
    return finalize_frame_rgba(rgb, mask, x, y, inner_r=12.0)


def build_frame_silenthill(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 113, 116, 10)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 14)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=7.5)

    # Oxidized weathered iron + fBm rust patina blisters concentrated near corners/edges
    n1 = fbm(S, S, 36, 4, seed=101)
    n2 = fbm(S, S, 10, 3, seed=202)
    corner_bias = np.clip((np.abs(x - 128) + np.abs(y - 128)) / 180.0 - 0.55, 0.0, 1.0)
    rust_amt = np.clip((n1 * 0.72 + n2 * 0.28 + corner_bias * 0.48 - 0.48) * 3.0, 0.0, 1.0)

    iron = np.array([64, 60, 56], dtype=np.float32)
    rust_dark = np.array([92, 46, 28], dtype=np.float32)
    rust_light = np.array([156, 84, 48], dtype=np.float32)
    rust_col = rust_dark[None, None, :] * (1.0 - n2[..., None]) + rust_light[None, None, :] * n2[..., None]
    albedo = iron[None, None, :] * (1.0 - rust_amt[..., None]) + rust_col * rust_amt[..., None]
    h += (n2 - 0.5) * 0.24 - rust_amt * 0.10

    # Bottom recessed vintage radio frequency dial window
    win = (x >= 56) & (x <= 200) & (y >= 222) & (y <= 238)
    h[win] = 0.15
    albedo[win] = np.array([26, 23, 21], dtype=np.float32)
    trim = (x >= 53) & (x <= 203) & (y >= 220) & (y <= 240) & (~win)
    albedo[trim] = np.array([128, 104, 72], dtype=np.float32)
    # Dial ticks
    for tx in range(66, 192, 12):
        th = 6 if ((tx - 66) % 24 == 0) else 3
        tk = (np.abs(x - tx) < 0.8) & (y >= 225) & (y <= 225 + th)
        albedo[tk] = np.array([208, 174, 128], dtype=np.float32)

    rgb = shade_height(h, albedo, strength=5.6, spec_pow=16.0, spec_int=0.18, ambient=0.38)
    return finalize_frame_rgba(rgb, mask, x, y, inner_r=14.0)


def build_frame_sotn(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 112, 112, 12)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 14)
    # Add pointed gothic top arch finial silhouette
    arch_d = np.sqrt(((x - 128) * 1.15) ** 2 + ((y - 16) * 0.82) ** 2) - 18.0
    finial = (y <= 32) & (np.abs(x - 128) < np.maximum(0.0, (y - 3.0) * 0.95))
    d_comb = np.minimum(d_out, np.where(finial, -3.5, 99.0))
    mask = np.clip(-d_comb + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_comb, d_in, bevel_w=7.0)

    # Hammered wrought iron outer
    hammer = fbm(S, S, 14, 3, seed=303)
    h += (hammer - 0.5) * 0.16
    albedo = np.broadcast_to(np.array([44, 39, 48], dtype=np.float32), (S, S, 3)).copy()
    albedo += (hammer[..., None] - 0.5) * 28.0

    # Deep burgundy velvet inner mat
    velvet = (d_in >= 0) & (d_in < 11.5)
    vel_n = value_noise(S, S, 2.5, 309)
    albedo[velvet] = np.array([98, 28, 44], dtype=np.float32) * (0.85 + 0.28 * vel_n[velvet, None])
    h[velvet] = 0.55

    # Tarnished silver outer filigree border & corner diamond medallions
    fil = (np.abs(d_out + 5.5) < 1.35) | (np.abs(d_in - 11.5) < 1.2)
    albedo[fil] = np.array([194, 178, 146], dtype=np.float32)
    h[fil] = 1.08
    for (cx, cy) in [(27, 27), (229, 27), (27, 229), (229, 229)]:
        dm = np.abs(x - cx) + np.abs(y - cy)
        in_dm = dm < 11.0
        albedo[in_dm] = np.array([198, 182, 148], dtype=np.float32)
        h[in_dm] = 1.18 - dm[in_dm] * 0.02
        gem = dm < 4.5
        albedo[gem] = np.array([112, 28, 46], dtype=np.float32)
        h[gem] = 1.35

    # Moonstone jewel in gothic top arch
    md = np.sqrt((x - 128) ** 2 + (y - 20) ** 2)
    ring = (md >= 5.0) & (md < 8.5)
    albedo[ring] = np.array([204, 188, 154], dtype=np.float32)
    h[ring] = 1.25
    stone = md < 5.2
    albedo[stone] = np.array([218, 224, 238], dtype=np.float32)
    h[stone] = 1.48

    rgb = shade_height(h, albedo, strength=5.0, spec_pow=28.0, spec_int=0.38, ambient=0.35)
    return finalize_frame_rgba(rgb, mask, x, y, inner_r=14.0)


def build_frame_sor(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 114, 114, 14)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 15)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=7.5)

    # Matte-black Japanese Mega Drive ABS housing
    grain = value_noise(S, S, 2.0, 412) * 0.025
    h += grain
    albedo = np.broadcast_to(np.array([38, 41, 47], dtype=np.float32), (S, S, 3)).copy()
    albedo += (grain[..., None] - 0.012) * 140.0

    # Sculpted horizontal hardware grip ribs on left/right sides
    for ry in range(52, 206, 14):
        rib = (((x >= 16) & (x <= 34)) | ((x >= 222) & (x <= 240))) & (np.abs(y - ry) < 2.2)
        h[rib] = 0.25
        albedo[rib] = np.array([18, 20, 24], dtype=np.float32)

    # Crisp horizontally-brushed metallic gold shoulder stripe + 16-BIT plaque
    stripe = (x >= 38) & (x <= 218) & (y >= 24) & (y <= 28.5)
    albedo[stripe] = np.array([208, 166, 78], dtype=np.float32)
    h[stripe] = 1.12
    plq = (x >= 96) & (x <= 160) & (y >= 16) & (y <= 32)
    albedo[plq] = np.array([28, 30, 35], dtype=np.float32)
    h[plq] = 1.2
    draw_bitmap_text(albedo, h, "16-BIT", 128, 24, (232, 194, 108), scale=2, recess=False)

    # Bottom power-LED slot
    led_slot = (x >= 180) & (x <= 202) & (y >= 226) & (y <= 233)
    albedo[led_slot] = np.array([92, 26, 24], dtype=np.float32)
    h[led_slot] = 0.28
    # Classic subtle horizontal emblem grooves bottom-left
    gline = (x >= 46) & (x <= 112) & (np.abs(y - 229.5) < 1.3)
    albedo[gline] = np.array([112, 118, 128], dtype=np.float32)

    rgb = shade_height(h, albedo, strength=5.0, spec_pow=32.0, spec_int=0.34, ambient=0.36)
    return finalize_frame_rgba(rgb, mask, x, y, inner_r=15.0)


def build_frame_famicom(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 114, 114, 14)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 15)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=7.5)

    # 1983 Famicom deep glossy burgundy lacquer
    gloss = value_noise(S, S, 36, 501) * 0.03
    albedo = np.broadcast_to(np.array([108, 30, 44], dtype=np.float32), (S, S, 3)).copy()
    albedo += (gloss[..., None] - 0.015) * 180.0

    # Warm ivory-cream molded inner bevel
    cream = (d_in >= 0) & (d_in < 11.5)
    albedo[cream] = np.array([218, 206, 182], dtype=np.float32)
    h[cream] = 0.82

    # 4 brushed antique-brass corner plate inlays with micro-rivets
    brush = value_noise(S, S, 18, 509)
    for (x0, y0, x1, y1) in [(16, 16, 40, 40), (216, 16, 240, 40), (16, 216, 40, 240), (216, 216, 240, 240)]:
        inlay = (x >= x0) & (x <= x1) & (y >= y0) & (y <= y1) & (mask > 0.2) & (d_in >= 9.0)
        albedo[inlay] = np.array([208, 164, 78], dtype=np.float32) * (0.86 + 0.24 * brush[inlay, None])
        h[inlay] = 1.18
        # corner rivet
        rx = (x0 + x1) * 0.5; ry = (y0 + y1) * 0.5
        rv = np.sqrt((x - rx) ** 2 + (y - ry) ** 2) < 2.6
        albedo[rv] = np.array([124, 92, 34], dtype=np.float32)
        h[rv] = 1.32

    draw_bitmap_text(albedo, h, "I", 56, 25, (230, 198, 126), scale=2, recess=False)
    draw_bitmap_text(albedo, h, "II", 198, 25, (230, 198, 126), scale=2, recess=False)

    rgb = shade_height(h, albedo, strength=4.6, spec_pow=44.0, spec_int=0.44, ambient=0.38)
    return finalize_frame_rgba(rgb, mask, x, y, inner_r=15.0)


def build_frame_zelda(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 113, 113, 12)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 14)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=7.5)

    # Brushed antique-gold metallic 1986 cartridge
    brush = value_noise(S, S, 20, 610) * 0.04 + np.sin((x + y) * 0.08) * 0.015
    h += brush
    albedo = np.array([196, 156, 72], dtype=np.float32)[None, None, :] * (0.85 + 0.30 * value_noise(S, S, 36, 612)[..., None])

    # Engraved dark inner groove
    groove = (d_in >= 6.5) & (d_in < 10.5)
    h[groove] = 0.28
    albedo[groove] = np.array([88, 66, 24], dtype=np.float32)

    # 4 dark-emerald cabochon corner rivets
    for (ex, ey) in [(29, 29), (227, 29), (29, 227), (227, 227)]:
        d = np.sqrt((x - ex) ** 2 + (y - ey) ** 2)
        bezel = d < 8.5
        albedo[bezel] = np.array([118, 88, 32], dtype=np.float32)
        h[bezel] = 1.05
        gem = d < 5.6
        dome = np.sqrt(np.maximum(0.0, 1.0 - (d / 5.6) ** 2))
        albedo[gem] = np.array([42, 132, 92], dtype=np.float32) * (0.7 + 0.55 * dome[gem, None])
        h[gem] = 1.15 + dome[gem] * 0.45

    # Embossed 3-triangle gold crest in top center
    crect = (x >= 106) & (x <= 150) & (y >= 16) & (y <= 34)
    albedo[crect] = np.array([68, 50, 18], dtype=np.float32)
    h[crect] = 0.32
    # Original geometric diamond relic emblem
    cdm = np.abs(x - 128) * 1.15 + np.abs(y - 25) * 1.0
    crest = (cdm <= 7.8) & (cdm >= 4.2) | (cdm <= 2.4)
    albedo[crest] = np.array([244, 214, 128], dtype=np.float32)
    h[crest] = 1.35

    rgb = shade_height(h, albedo, strength=5.0, spec_pow=40.0, spec_int=0.45, ambient=0.38)
    return finalize_frame_rgba(rgb, mask, x, y, inner_r=14.0)


def build_frame_bomberman(S=256):
    # Authentic crisp 64x64 pixel-art stone masonry frame upscaled 4x nearest-neighbor
    N = 64
    arr = np.zeros((N, N, 4), dtype=np.uint8)
    rng = np.random.default_rng(707)
    base_stone = (58, 62, 70)
    hi_stone = (92, 97, 108)
    sh_stone = (34, 37, 42)
    mortar = (22, 24, 28)
    moss = (64, 86, 56)

    for py in range(N):
        for px in range(N):
            # Inside opening [10..53]
            inside = (10 <= px <= 53) and (10 <= py <= 53)
            # Outer chamfer
            in_outer = (3 <= px <= 60) and (3 <= py <= 60)
            corner_cut = (px in (3, 60) and py in (3, 60))
            if not in_outer or corner_cut or inside:
                continue
            # Brick mortar seams
            is_h = (py in (6, 10, 17, 25, 33, 41, 49, 53, 57))
            shift = 4 if ((py // 8) % 2 == 0) else 0
            is_v = ((px + shift) % 8 == 0) and (py < 10 or py > 53)
            is_h2 = (py % 8 == 0) and (px < 10 or px > 53)
            is_m = (px in (6, 10, 53, 57) and 10 <= py <= 53) or is_v or is_h2
            if is_m:
                c = mortar
            else:
                n = rng.random()
                if py == 4 or px == 4:
                    c = hi_stone
                elif py == 59 or px == 59:
                    c = sh_stone
                elif n > 0.88 and (py > 48 or px < 10):
                    c = moss
                elif n > 0.72:
                    c = hi_stone
                elif n < 0.25:
                    c = sh_stone
                else:
                    c = base_stone
            arr[py, px] = (c[0], c[1], c[2], 255)

    # Woven pixel fuse cord exiting top-right corner
    for (fx, fy, c) in [
        (55, 3, (132, 108, 76)), (56, 2, (162, 134, 96)), (57, 1, (162, 134, 96)),
        (58, 1, (132, 108, 76)), (59, 2, (162, 134, 96)), (60, 2, (238, 152, 54)),
    ]:
        arr[fy, fx] = (c[0], c[1], c[2], 255)

    im = Image.fromarray(arr).resize((S, S), Image.NEAREST)
    # Apply clean rounded-center cutout so it fits rounded/sharp/circle seamlessly
    x, y = make_frame_grid(S)
    arr_big = np.array(im, dtype=np.float32)
    return finalize_frame_rgba(arr_big[..., :3], arr_big[..., 3] / 255.0, x, y, inner_hw=85.5, inner_hh=85.5, inner_r=14.0)


def build_frame_jrpg(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 110, 110, 12)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 12)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=6.5)

    # 1995 royal-indigo lacquered RPG dialog bezel
    indigo = np.broadcast_to(np.array([34, 54, 96], dtype=np.float32), (S, S, 3)).copy()
    grad_y = np.linspace(1.22, 0.72, S, dtype=np.float32)[:, None, None]
    albedo = indigo * grad_y

    # Crisp satin-silver double bead piping
    p1 = np.abs(d_out + 5.2) < 1.8
    p2 = np.abs(d_in - 5.2) < 1.3
    albedo[p1] = np.array([216, 226, 240], dtype=np.float32)
    albedo[p2] = np.array([178, 194, 218], dtype=np.float32)
    h[p1] = 1.22; h[p2] = 1.12

    # 4 physically-lit antique-brass clockwork gears mounted in outer corners
    for (gx, gy) in [(24, 24), (232, 24), (24, 232), (232, 232)]:
        dx = x - gx; dy = y - gy
        dist = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        teeth = (np.sin(ang * 10.0) > 0.0).astype(np.float32)
        outer_r = 16.5 + teeth * 3.8
        in_gear = (dist < outer_r) & (dist > 6.5)
        mask[in_gear] = 1.0
        h[in_gear] = 1.38
        albedo[in_gear] = np.array([196, 156, 78], dtype=np.float32)
        hub = dist <= 6.5
        mask[hub] = 1.0
        h[hub] = 1.52
        albedo[hub] = np.array([134, 102, 46], dtype=np.float32)

    rgb = shade_height(h, albedo, strength=4.8, spec_pow=38.0, spec_int=0.40, ambient=0.38)
    return finalize_frame_rgba(rgb, mask, x, y, inner_r=12.0)


def build_frame_re(S=256):
    x, y = make_frame_grid(S)
    d_out = sd_rrect(x, y, 128, 128, 114, 116, 10)
    d_in = sd_rrect(x, y, 128, 128, 86, 86, 12)
    mask = np.clip(-d_out + 0.8, 0.0, 1.0)
    h = frame_base_bevel(d_out, d_in, bevel_w=8.5)

    # Dark carved antique walnut wood-grain normal map
    n = fbm(S, S, 32, 4, seed=909)
    # 45-degree mitered wood direction (horizontal grain on top/bottom, vertical on sides)
    is_tb = np.abs(y - 128) > np.abs(x - 128)
    coord = np.where(is_tb, y * 0.28 + n * 10.0, x * 0.28 + n * 10.0)
    grain = (np.sin(coord) * 0.5 + 0.5)
    walnut_d = np.array([44, 27, 19], dtype=np.float32)
    walnut_l = np.array([92, 58, 39], dtype=np.float32)
    albedo = walnut_d[None, None, :] * (1.0 - grain[..., None]) + walnut_l[None, None, :] * grain[..., None]
    h += (grain - 0.5) * 0.14

    # Mitered corner seams
    miter = (np.abs(np.abs(x - 128) - np.abs(y - 128)) < 0.9) & (d_in > 0)
    h[miter] *= 0.65
    albedo[miter] *= 0.62

    # 4 tarnished antique-brass corner escutcheons with brads
    brass = np.array([186, 144, 72], dtype=np.float32)
    for (cx, cy, sx, sy) in [(16, 16, 1, 1), (240, 16, -1, 1), (16, 240, 1, -1), (240, 240, -1, -1)]:
        br_h = (np.abs(x - cx - sx * 12) <= 12) & (np.abs(y - cy - sy * 3.5) <= 3.5)
        br_v = (np.abs(y - cy - sy * 12) <= 12) & (np.abs(x - cx - sx * 3.5) <= 3.5)
        br = (br_h | br_v) & (mask > 0.2)
        albedo[br] = brass
        h[br] = 1.24

    # Bottom recessed ECG glass slot for live green FINE pulse
    win = (x >= 46) & (x <= 210) & (y >= 222) & (y <= 239)
    albedo[win] = np.array([12, 22, 15], dtype=np.float32)
    h[win] = 0.12

    rgb = shade_height(h, albedo, strength=4.8, spec_pow=34.0, spec_int=0.34, ambient=0.36)
    return finalize_frame_rgba(rgb, mask, x, y, inner_r=12.0)


FRAME_BUILDERS = {
    "gs-armored": build_frame_mslug,
    "gs-dotmatrix": build_frame_tetris,
    "gs-outpost": build_frame_contra,
    "gs-radio": build_frame_mgs,
    "gs-lakeside": build_frame_silenthill,
    "gs-nocturne": build_frame_sotn,
    "gs-midnight": build_frame_sor,
    "gs-lacquer": build_frame_famicom,
    "gs-gilded": build_frame_zelda,
    "gs-stonefuse": build_frame_bomberman,
    "gs-clockwork": build_frame_jrpg,
    "gs-manor": build_frame_re,
}


# ---------------------------------------------------------------------------
# 8 True 16-Bit/32-Bit Bayer-Dithered Pixel-Art Steam Backgrounds (320x180 -> 960x540)
# ---------------------------------------------------------------------------

def px_bg_mslug():
    W, H = 320, 180
    arr = bayer_dither_grad(H, W, [
        (0.0,  (42, 30, 22)),
        (0.45, (84, 52, 30)),
        (0.68, (132, 76, 38)),
        (0.76, (44, 31, 22)),
        (1.0,  (18, 14, 11)),
    ])
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    # Distant layered desert mesas
    d.polygon([(0, 128), (22, 108), (58, 108), (74, 126), (120, 128), (195, 130), (228, 112), (270, 112), (288, 124), (320, 124), (320, 180), (0, 180)], fill=(38, 26, 19))
    d.polygon([(0, 136), (44, 132), (96, 140), (224, 140), (268, 128), (320, 132), (320, 180), (0, 180)], fill=(26, 18, 13))
    # LEFT WING: Pixel-art SV-001 tank turret & hull + stacked sandbags
    d.rectangle([10, 126, 56, 146], fill=(56, 62, 44))   # hull
    d.rectangle([16, 115, 42, 127], fill=(70, 78, 55))   # turret
    d.rectangle([20, 117, 38, 121], fill=(88, 96, 68))   # turret highlight
    d.rectangle([42, 119, 70, 123], fill=(56, 62, 44))   # cannon barrel
    d.rectangle([68, 118, 73, 124], fill=(84, 88, 68))   # muzzle brake
    d.rectangle([6, 142, 60, 152], fill=(28, 28, 22))    # treads
    for wx in range(12, 56, 10):
        d.ellipse([wx-3, 144, wx+3, 150], fill=(48, 52, 40))
    # Sandbag barricade
    for (sx, sy) in [(54, 144), (66, 144), (60, 139)]:
        d.rounded_rectangle([sx, sy, sx+14, sy+6], radius=2, fill=(104, 82, 56))
        d.line([(sx+2, sy+1), (sx+11, sy+1)], fill=(134, 106, 72))
    # RIGHT WING: Crumbling sandstone arch & riveted steel bridge truss tower
    d.rectangle([252, 86, 266, 156], fill=(66, 46, 32))
    d.rectangle([294, 78, 310, 156], fill=(54, 38, 27))
    d.pieslice([252, 74, 310, 122], 180, 360, fill=(66, 46, 32))
    d.pieslice([264, 86, 298, 120], 180, 360, fill=(84, 52, 30))
    # Steel bridge truss tower
    for y in range(62, 142, 12):
        d.line([(236, y), (252, y)], fill=(42, 34, 28), width=2)
        d.line([(236, y), (252, y+12)], fill=(32, 26, 22), width=1)
        d.line([(252, y), (236, y+12)], fill=(32, 26, 22), width=1)
    d.rectangle([234, 58, 254, 62], fill=(68, 54, 42))
    # Warm dusk sun halo on far right horizon
    out = glow_radial(np.array(im), 248, 108, 46, (217, 155, 38), 0.34)
    # Sparse pixel stars in calm top
    rng = np.random.default_rng(12)
    for _ in range(28):
        sx, sy = int(rng.integers(0, W)), int(rng.integers(0, 62))
        out[sy, sx] = (212, 192, 152)
    return upscale_pixel_art(apply_wing_vignette(out, center_dark=0.50, wing_start=0.22, wing_end=0.38), 3)


def px_bg_tetris():
    W, H = 320, 180
    arr = bayer_dither_grad(H, W, [
        (0.0, (17, 20, 18)),
        (0.6, (29, 34, 28)),
        (1.0, (16, 18, 16)),
    ])
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(22)
    # Subtle faint pixel masonry grid in deep shadow
    for x in range(0, W, 16):
        d.line([(x, 0), (x, H)], fill=(38, 44, 34))
    for y in range(0, H, 16):
        d.line([(0, y), (W, y)], fill=(38, 44, 34))
    # LEFT WING: Brutalist rooftops + stepped spires
    blocks_l = [(0, 96, 36, 180), (26, 78, 54, 180), (48, 108, 78, 180), (70, 128, 92, 180)]
    for b in blocks_l:
        d.rectangle(b, fill=(24, 28, 22))
        d.line([(b[0], b[1]), (b[2], b[1])], fill=(62, 72, 52))
        for wy in range(b[1] + 8, 164, 10):
            for wx in range(b[0] + 5, b[2] - 4, 8):
                if rng.random() > 0.55:
                    col = (182, 148, 76) if rng.random() > 0.35 else (118, 134, 78)
                    d.rectangle([wx, wy, wx+3, wy+4], fill=col)
    # Classic stepped dome spire left
    d.polygon([(30, 78), (40, 54), (50, 78)], fill=(32, 38, 28))
    d.ellipse([33, 62, 47, 76], fill=(44, 52, 38))
    d.line([(40, 44), (40, 56)], fill=(124, 142, 86))
    # RIGHT WING: Stepped towers + spire silhouette
    blocks_r = [(228, 122, 254, 180), (248, 94, 280, 180), (274, 72, 320, 180)]
    for b in blocks_r:
        d.rectangle(b, fill=(24, 28, 22))
        d.line([(b[0], b[1]), (b[2], b[1])], fill=(62, 72, 52))
        for wy in range(b[1] + 8, 164, 10):
            for wx in range(b[0] + 5, b[2] - 4, 8):
                if rng.random() > 0.55:
                    col = (182, 148, 76) if rng.random() > 0.3 else (118, 134, 78)
                    d.rectangle([wx, wy, wx+3, wy+4], fill=col)
    d.ellipse([282, 54, 304, 76], fill=(46, 54, 40))
    d.polygon([(287, 56), (293, 38), (299, 56)], fill=(36, 42, 30))
    d.line([(293, 32), (293, 40)], fill=(143, 163, 84))
    out = glow_radial(np.array(im), 293, 64, 42, (143, 163, 84), 0.16)
    return upscale_pixel_art(apply_wing_vignette(out, center_dark=0.58, wing_start=0.22, wing_end=0.38), 3)


def px_bg_contra():
    W, H = 320, 180
    arr = bayer_dither_grad(H, W, [
        (0.0, (10, 20, 17)),
        (0.55, (18, 34, 28)),
        (1.0, (8, 14, 12)),
    ])
    # Organic dithered jungle mist texture
    mist = fbm(H, W, 32, 3, seed=215)
    arr = np.clip(arr.astype(np.float32) + (mist[..., None] - 0.5) * 14.0, 0, 255).astype(np.uint8)
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(218)
    # LEFT WING: Stepped mossy jungle cliff + weathered steel bunker pillbox
    d.polygon([(0, 44), (36, 52), (62, 68), (74, 108), (84, 180), (0, 180)], fill=(15, 25, 20))
    d.polygon([(0, 48), (32, 56), (54, 70), (62, 82), (0, 82)], fill=(26, 46, 34))
    # Layered organic foliage clusters along upper-left & cliff edge
    for (fx, fy, r, c) in [
        (8, 22, 18, (22, 46, 32)), (28, 18, 20, (28, 56, 38)), (50, 26, 16, (20, 42, 30)),
        (16, 40, 16, (26, 52, 36)), (44, 42, 14, (18, 38, 27)), (70, 34, 11, (22, 44, 31)),
        (8, 152, 18, (18, 36, 26)), (26, 164, 16, (22, 44, 30)), (68, 168, 14, (18, 34, 24)),
    ]:
        for _ in range(9):
            ox, oy = int(rng.integers(-r//2, r//2+1)), int(rng.integers(-r//2, r//2+1))
            rr = int(rng.integers(max(4, r//3), max(5, int(r*0.7))))
            d.ellipse([fx+ox-rr, fy+oy-rr, fx+ox+rr, fy+oy+rr], fill=c)
    # Bunker pillbox
    d.rectangle([14, 108, 60, 136], fill=(42, 50, 46))
    d.rectangle([11, 103, 64, 110], fill=(64, 72, 66))
    d.line([(12, 104), (63, 104)], fill=(90, 98, 92))
    d.rectangle([24, 117, 50, 123], fill=(12, 16, 14))
    d.rectangle([34, 119, 38, 121], fill=(208, 62, 56))
    # Mossy hanging vines
    for vx in (18, 42, 62):
        vy_end = int(rng.integers(64, 96))
        d.line([(vx, 0), (vx + int(rng.integers(-3, 4)), vy_end)], fill=(26, 52, 36))
    # RIGHT WING: Jagged dark rock gorge + organic moonlit cascading waterfall
    d.polygon([(232, 180), (242, 92), (258, 52), (274, 34), (320, 24), (320, 180)], fill=(14, 22, 19))
    d.polygon([(294, 180), (300, 62), (320, 48), (320, 180)], fill=(18, 28, 24))
    # Irregular vertical waterfall streaks & mist base
    for i in range(18):
        sx = int(rng.integers(258, 294))
        sy0 = int(rng.integers(42, 76))
        sy1 = int(rng.integers(140, 178))
        bright = int(rng.integers(92, 168))
        col = (int(bright * 0.68), int(bright * 0.90), int(bright * 0.88))
        d.line([(sx, sy0), (sx, sy1)], fill=col, width=1 if rng.random() > 0.45 else 2)
    # White mist foam at bottom and crest
    for _ in range(28):
        fx = int(rng.integers(254, 298))
        fy = int(rng.integers(156, 176))
        r = int(rng.integers(3, 8))
        d.ellipse([fx-r, fy-r//2, fx+r, fy+r//2], fill=(138, 174, 168))
    for _ in range(10):
        fx = int(rng.integers(260, 294))
        fy = int(rng.integers(42, 54))
        d.ellipse([fx-4, fy-2, fx+4, fy+2], fill=(154, 188, 182))
    out = glow_radial(np.array(im), 276, 164, 48, (164, 206, 198), 0.28)
    out = glow_radial(out, 276, 40, 38, (132, 172, 168), 0.20)
    return upscale_pixel_art(apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38), 3)


def px_bg_sotn():
    W, H = 320, 180
    arr = bayer_dither_grad(H, W, [
        (0.0, (22, 14, 26)),
        (0.55, (40, 23, 36)),
        (1.0, (14, 10, 16)),
    ])
    cloud_n = fbm(H, W, 38, 3, seed=312)
    arr = np.clip(arr.astype(np.float32) + (cloud_n[..., None] - 0.5) * 16.0, 0, 255).astype(np.uint8)
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    # Soft pale harvest moon upper right (no hard cut strip!)
    d.ellipse([236, 20, 278, 62], fill=(214, 198, 172))
    d.ellipse([246, 28, 257, 39], fill=(192, 175, 148))
    d.ellipse([259, 41, 267, 49], fill=(196, 179, 152))
    # Translucent drifting cloud wisps blended organically over moon
    base_np = np.array(im, dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    wisp = np.exp(-((yy - 49) / 6.5) ** 2) * np.clip(cloud_n * 1.4 - 0.25, 0.0, 0.72)
    base_np = base_np * (1.0 - wisp[..., None]) + np.array([34, 21, 32], dtype=np.float32)[None, None, :] * wisp[..., None]
    im = Image.fromarray(np.clip(base_np, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # LEFT WING: Gothic cathedral spire & lancet glowing window + iron fence
    d.polygon([(0, 180), (0, 24), (16, 24), (25, 2), (34, 24), (48, 44), (62, 48), (66, 180)], fill=(18, 13, 21))
    d.polygon([(48, 44), (54, 18), (60, 44)], fill=(18, 13, 21))
    d.rectangle([16, 70, 34, 118], fill=(128, 84, 48))
    d.pieslice([16, 60, 34, 80], 180, 360, fill=(146, 98, 56))
    d.line([(25, 60), (25, 118)], fill=(20, 13, 20), width=2)
    d.line([(16, 92), (34, 92)], fill=(20, 13, 20), width=2)
    # Wrought-iron gate pickets & candelabra
    for gx in range(56, 86, 6):
        d.line([(gx, 148), (gx, 180)], fill=(28, 22, 30))
        d.polygon([(gx-1, 148), (gx, 144), (gx+1, 148)], fill=(38, 30, 40))
    d.rectangle([68, 130, 70, 172], fill=(64, 54, 66))
    d.rectangle([62, 134, 76, 136], fill=(64, 54, 66))
    d.rectangle([62, 129, 63, 133], fill=(242, 204, 112))
    d.rectangle([68, 125, 70, 130], fill=(242, 204, 112))
    d.rectangle([75, 129, 76, 133], fill=(242, 204, 112))
    # RIGHT WING: Twin gothic spire & arched crimson window
    d.polygon([(252, 180), (260, 76), (278, 34), (296, 76), (320, 58), (320, 180)], fill=(18, 13, 21))
    d.rectangle([272, 96, 286, 134], fill=(116, 38, 54))
    d.pieslice([272, 88, 286, 104], 180, 360, fill=(142, 46, 64))
    d.line([(279, 88), (279, 134)], fill=(20, 13, 20), width=2)
    out = glow_radial(np.array(im), 257, 41, 56, (224, 208, 182), 0.24)
    out = glow_radial(out, 25, 92, 34, (218, 148, 68), 0.26)
    return upscale_pixel_art(apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38), 3)


def px_bg_sor():
    W, H = 320, 180
    arr = bayer_dither_grad(H, W, [
        (0.0, (14, 18, 28)),
        (0.58, (22, 28, 42)),
        (0.76, (16, 18, 26)),
        (1.0, (10, 12, 18)),
    ])
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(77)
    # LEFT WING: Brick tenement + fire escape + warm windows
    d.rectangle([0, 24, 76, 152], fill=(24, 26, 36))
    d.line([(76, 24), (76, 152)], fill=(52, 58, 74))
    for wy in range(34, 136, 16):
        for wx in range(10, 62, 16):
            lit = rng.random() > 0.42
            col = (212, 166, 82) if lit else (16, 19, 28)
            d.rectangle([wx, wy, wx+9, wy+10], fill=col)
    # Fire escape zig-zag
    for fy in range(44, 136, 24):
        d.line([(60, fy), (78, fy)], fill=(68, 74, 92), width=2)
        d.line([(74, fy), (62, fy+24)], fill=(48, 52, 66), width=1)
    # Streetlamp left
    d.rectangle([78, 108, 80, 156], fill=(56, 60, 72))
    d.rectangle([75, 106, 84, 109], fill=(238, 194, 108))
    # RIGHT WING: Corner building + warm windows + streetlamp
    d.rectangle([244, 18, 320, 152], fill=(22, 24, 34))
    for wy in range(28, 138, 16):
        for wx in range(254, 310, 18):
            lit = rng.random() > 0.45
            col = (208, 158, 78) if lit else (14, 17, 26)
            d.rectangle([wx, wy, wx+10, wy+10], fill=col)
    d.rectangle([238, 108, 240, 156], fill=(56, 60, 72))
    d.rectangle([234, 106, 243, 109], fill=(238, 194, 108))
    # Wet street amber reflections along bottom
    for rx in range(62, 96, 4):
        d.line([(rx, 158), (rx, 174)], fill=(122, 94, 48))
    for rx in range(224, 256, 4):
        d.line([(rx, 158), (rx, 174)], fill=(122, 94, 48))
    out = glow_radial(np.array(im), 80, 108, 36, (207, 163, 72), 0.32)
    out = glow_radial(out, 238, 108, 36, (207, 163, 72), 0.32)
    return upscale_pixel_art(apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38), 3)


def px_bg_famicom():
    W, H = 320, 180
    arr = bayer_dither_grad(H, W, [
        (0.0, (24, 18, 34)),
        (0.55, (48, 24, 32)),
        (0.76, (28, 16, 20)),
        (1.0, (14, 10, 12)),
    ])
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    # Soft rolling hills
    d.ellipse([-20, 126, 130, 224], fill=(28, 20, 22))
    d.ellipse([190, 132, 340, 228], fill=(24, 18, 20))
    # LEFT WING: Mossy stepped brick ramparts
    for (bx, by) in [(0, 132), (20, 132), (40, 132), (0, 114), (20, 114), (0, 96)]:
        d.rectangle([bx, by, bx+19, by+17], fill=(92, 40, 38))
        d.rectangle([bx, by, bx+19, by+2], fill=(138, 66, 56))
        d.line([(bx, by+8), (bx+19, by+8)], fill=(48, 20, 20))
        d.line([(bx+9, by), (bx+9, by+8)], fill=(48, 20, 20))
    # RIGHT WING: Classic pixel fortress turret silhouette + warm lantern
    d.rectangle([254, 86, 304, 162], fill=(38, 24, 28))
    for cx in [254, 268, 282, 296]:
        d.rectangle([cx, 74, cx+9, 86], fill=(48, 30, 34))
    d.rectangle([272, 104, 286, 124], fill=(208, 152, 68)) # warm window
    d.pieslice([272, 96, 286, 112], 180, 360, fill=(224, 168, 78))
    out = glow_radial(np.array(im), 279, 112, 38, (207, 160, 70), 0.30)
    rng = np.random.default_rng(88)
    for _ in range(36):
        out[int(rng.integers(2, 74)), int(rng.integers(2, W-2))] = (228, 214, 184)
    return upscale_pixel_art(apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38), 3)


def px_bg_zelda():
    W, H = 320, 180
    arr = bayer_dither_grad(H, W, [
        (0.0, (12, 24, 17)),
        (0.6, (19, 38, 26)),
        (1.0, (10, 18, 13)),
    ])
    moss_n = fbm(H, W, 28, 3, seed=412)
    arr = np.clip(arr.astype(np.float32) + (moss_n[..., None] - 0.5) * 14.0, 0, 255).astype(np.uint8)
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(415)
    # LEFT & RIGHT gnarled giant oak trunks with flared roots & textured bark
    d.polygon([(0, 0), (50, 0), (42, 66), (48, 134), (72, 180), (0, 180)], fill=(26, 22, 17))
    d.polygon([(270, 0), (320, 0), (320, 180), (248, 180), (272, 132), (276, 64)], fill=(26, 22, 17))
    for _ in range(28):
        bx = int(rng.integers(4, 42)); by = int(rng.integers(14, 168))
        d.line([(bx, by), (bx + int(rng.integers(-2, 3)), by + int(rng.integers(8, 22)))], fill=(48, 42, 30))
        bx2 = int(rng.integers(276, 316)); by2 = int(rng.integers(14, 168))
        d.line([(bx2, by2), (bx2 + int(rng.integers(-2, 3)), by2 + int(rng.integers(8, 22)))], fill=(48, 42, 30))
    # Organic clustered pixel leaf canopies (no flat big circles!)
    for (cx, cy, rad, cols) in [
        (16, 16, 26, [(20, 44, 28), (28, 58, 36), (36, 72, 42)]),
        (56, 14, 22, [(18, 40, 26), (26, 54, 34)]),
        (86, 10, 16, [(16, 36, 24), (24, 48, 30)]),
        (238, 12, 18, [(18, 40, 26), (26, 52, 32)]),
        (274, 18, 26, [(20, 46, 30), (30, 62, 38), (40, 78, 44)]),
        (308, 28, 24, [(18, 42, 28), (26, 54, 34)]),
    ]:
        for _ in range(28):
            ox = int(rng.integers(-rad, rad + 1))
            oy = int(rng.integers(-rad // 2, rad // 2 + 1))
            r = int(rng.integers(4, 9))
            d.ellipse([cx + ox - r, cy + oy - r, cx + ox + r, cy + oy + r], fill=cols[int(rng.integers(0, len(cols)))])
    # Mossy ground floor tufts & warm forest motes
    for _ in range(18):
        fx = int(rng.integers(0, 78)) if rng.random() < 0.5 else int(rng.integers(242, 320))
        d.ellipse([fx-8, 168, fx+8, 180], fill=(24, 50, 32))
    # Soft diagonal golden sunbeam on right wing + warm glow dots
    out = np.array(im, dtype=np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    beam = np.clip(1.0 - np.abs((xx - 248) + yy * 0.38) / 24.0, 0.0, 1.0)
    beam *= (1.0 - yy / H * 0.5)
    out += beam[..., None] * np.array([216, 188, 92], dtype=np.float32) * 0.22
    out = np.clip(out, 0, 255).astype(np.uint8)
    out = glow_radial(out, 62, 134, 24, (218, 182, 82), 0.28)
    out = glow_radial(out, 252, 122, 22, (218, 182, 82), 0.24)
    return upscale_pixel_art(apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38), 3)


def px_bg_bomberman():
    W, H = 320, 180
    arr = bayer_dither_grad(H, W, [
        (0.0, (20, 22, 26)),
        (0.55, (28, 30, 36)),
        (1.0, (14, 15, 18)),
    ])
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    # Subtle arena stone floor tiles in low relief
    for gy in range(96, H, 14):
        for gx in range(0, W, 18):
            if ((gx // 18) + (gy // 14)) % 2 == 0:
                d.rectangle([gx+1, gy+1, gx+16, gy+12], fill=(32, 34, 40))
    # LEFT & RIGHT carved stone pillars + iron wall torches
    for px in (12, 272):
        d.rectangle([px, 28, px+34, 168], fill=(48, 52, 60))
        d.rectangle([px-4, 24, px+38, 34], fill=(64, 68, 78))
        for my in range(44, 160, 18):
            d.line([(px, my), (px+34, my)], fill=(26, 28, 34))
        # Torch bracket & warm flame
        tx = px + 36 if px < 160 else px - 6
        d.rectangle([tx, 76, tx+4, 92], fill=(40, 36, 32))
        d.ellipse([tx-2, 64, tx+6, 78], fill=(232, 137, 44))
        d.ellipse([tx, 68, tx+4, 76], fill=(248, 214, 128))
    out = glow_radial(np.array(im), 50, 72, 48, (232, 137, 44), 0.36)
    out = glow_radial(out, 268, 72, 48, (232, 137, 44), 0.36)
    return upscale_pixel_art(apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38), 3)


# ---------------------------------------------------------------------------
# 10 Full-Resolution 35mm-Grain Moody Steam Backgrounds (960x540)
# ---------------------------------------------------------------------------

def film_bg_mgs():
    W, H = 960, 540
    fog = fbm(H, W, 110, 4, seed=11)
    sky = np.zeros((H, W, 3), dtype=np.float32)
    ys = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    sky = np.array([14, 24, 27])[None, None, :] * (1 - ys[..., None]) + np.array([28, 44, 48])[None, None, :] * ys[..., None]
    sky = sky + fog[..., None] * np.array([26, 40, 42])

    im = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # Subtle authentic Codec telemetry grid
    for gx in range(0, W, 64):
        d.line([(gx, 0), (gx, H)], fill=(54, 94, 88), width=1)
    for gy in range(0, H, 64):
        d.line([(0, gy), (W, gy)], fill=(54, 94, 88), width=1)
    # Blend grid subtly back into sky
    arr = (np.array(im, dtype=np.float32) * 0.28 + sky * 0.72)
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # LEFT: Snowy Alaskan concrete hangar & angled floodlight tower
    d.polygon([(0, 160), (140, 160), (210, 220), (210, 540), (0, 540)], fill=(18, 28, 30))
    d.rectangle([38, 250, 152, 540], fill=(12, 19, 21))
    d.line([(38, 250), (152, 250)], fill=(68, 108, 102), width=2)
    # RIGHT: Steel radar lattice tower & dish
    d.line([(818, 540), (842, 118)], fill=(38, 62, 62), width=3)
    d.line([(892, 540), (868, 118)], fill=(38, 62, 62), width=3)
    for ry in range(150, 520, 48):
        d.line([(836, ry), (874, ry)], fill=(32, 54, 54), width=2)
        d.line([(836, ry), (874, ry+48)], fill=(26, 44, 46), width=1)
    d.arc([810, 74, 898, 152], 140, 320, fill=(78, 128, 120), width=4)
    out = glow_radial(np.array(im), 165, 190, 220, (112, 182, 174), 0.22)
    out = apply_wing_vignette(out, center_dark=0.58, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 6.5, seed=101)


def film_bg_silenthill():
    W, H = 960, 540
    fog1 = fbm(H, W, 140, 4, seed=21)
    fog2 = fbm(H, W, 55, 3, seed=29)
    ys = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    base = np.array([34, 36, 36])[None, None, :] * (1 - ys[..., None]) + np.array([20, 21, 22])[None, None, :] * ys[..., None]
    base = base + (fog1 * 0.65 + fog2 * 0.35)[..., None] * 38.0
    im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # LEFT: Weathered wooden signpost (blank) & rusted chain-link fence
    d.rectangle([108, 220, 122, 540], fill=(28, 24, 22))
    d.rectangle([62, 238, 176, 272], fill=(42, 34, 30))
    d.line([(62, 238), (176, 238)], fill=(78, 60, 48), width=2)
    for fx in range(0, 190, 22):
        d.line([(fx, 340), (fx+24, 540)], fill=(38, 32, 30), width=1)
        d.line([(fx+24, 340), (fx, 540)], fill=(38, 32, 30), width=1)
    # RIGHT: Lone streetlamp silhouette with volumetric warm-sodium halation
    d.rectangle([802, 168, 810, 540], fill=(18, 19, 20))
    d.line([(764, 168), (810, 168)], fill=(22, 23, 24), width=5)
    out = glow_radial(np.array(im), 768, 176, 175, (218, 148, 88), 0.38)
    out = glow_radial(out, 768, 176, 24, (252, 222, 172), 0.72)
    out = apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 8.5, seed=202)


def film_bg_jrpg():
    W, H = 960, 540
    neb = fbm(H, W, 120, 4, seed=31)
    ys = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    sky = np.array([12, 20, 38])[None, None, :] * (1 - ys[..., None]) + np.array([22, 34, 56])[None, None, :] * ys[..., None]
    sky = sky + neb[..., None] * np.array([14, 36, 40])
    im = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # Crisp starfield
    rng = np.random.default_rng(31)
    for _ in range(140):
        sx, sy = int(rng.integers(0, W)), int(rng.integers(0, H * 0.78))
        br = int(rng.integers(150, 245))
        d.ellipse([sx, sy, sx+1, sy+1], fill=(br, br, min(255, br+12)))
    # LEFT: Finely drafted antique-brass celestial astrolabe rings
    for r in (130, 108, 72):
        d.ellipse([110-r, 260-r, 110+r, 260+r], outline=(184, 148, 78), width=2 if r == 108 else 1)
    for deg in range(0, 360, 30):
        rad = math.radians(deg)
        d.line([(110 + math.cos(rad)*108, 260 + math.sin(rad)*108),
                (110 + math.cos(rad)*130, 260 + math.sin(rad)*130)], fill=(184, 148, 78), width=1)
    # RIGHT: Dark ridge & pale emerald Lifestream glow rising
    d.polygon([(640, 540), (740, 390), (835, 312), (960, 260), (960, 540)], fill=(12, 18, 28))
    out = glow_radial(np.array(im), 820, 420, 200, (76, 166, 138), 0.30)
    out = glow_radial(out, 110, 260, 120, (184, 148, 78), 0.14)
    out = apply_wing_vignette(out, center_dark=0.55, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 4.5, seed=303)


def film_bg_re():
    W, H = 960, 540
    tex = fbm(H, W, 64, 4, seed=41)
    base = np.broadcast_to(np.array([28, 20, 16], dtype=np.float32), (H, W, 3)).copy()
    base += tex[..., None] * 18.0
    im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # LEFT: Dark carved walnut bookshelves + warm crackling hearth glow
    for sx in range(0, 190, 62):
        d.rectangle([sx, 0, sx+56, 540], fill=(22, 15, 11))
        for sy in range(44, 480, 66):
            d.rectangle([sx+4, sy, sx+52, sy+6], fill=(46, 30, 21))
            for bx in range(sx+8, sx+48, 9):
                d.rectangle([bx, sy-34, bx+6, sy-1], fill=(54 + (bx % 20), 34, 26))
    # RIGHT: Tall backlit leaded gothic library window
    d.rectangle([740, 48, 902, 430], fill=(32, 44, 58))
    d.rectangle([740, 48, 902, 430], outline=(24, 16, 12), width=10)
    d.line([(821, 48), (821, 430)], fill=(24, 16, 12), width=6)
    for wy in (160, 275, 360):
        d.line([(740, wy), (902, wy)], fill=(24, 16, 12), width=5)
    out = glow_radial(np.array(im), 115, 420, 230, (214, 128, 52), 0.34)
    out = glow_radial(out, 821, 180, 180, (142, 174, 206), 0.22)
    out = apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 6.5, seed=404)


def film_bg_night_rain():
    W, H = 960, 540
    n = fbm(H, W, 96, 3, seed=51)
    ys = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    sky = np.array([16, 26, 40])[None, None, :] * (1 - ys[..., None]) + np.array([12, 16, 24])[None, None, :] * ys[..., None]
    sky = sky + n[..., None] * 16.0
    im = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # Apartment dark window frame on wings
    d.rectangle([0, 0, 96, 540], fill=(14, 14, 16))
    d.rectangle([864, 0, 960, 540], fill=(14, 14, 16))
    d.rectangle([0, 488, 960, 540], fill=(16, 14, 14))
    # Distant wet city skyline silhouettes
    for (x0, h0) in [(96, 220), (150, 180), (210, 250), (690, 210), (758, 170), (812, 230)]:
        d.rectangle([x0, h0, x0+62, 488], fill=(14, 20, 30))
        d.rectangle([x0+14, h0+28, x0+24, h0+42], fill=(212, 158, 92))
    out = glow_radial(np.array(im), 140, 380, 180, (218, 134, 72), 0.28)
    out = glow_radial(out, 810, 180, 190, (108, 154, 204), 0.20)
    out = apply_wing_vignette(out, center_dark=0.56, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 6.0, seed=505)


def film_bg_warm_dusk():
    W, H = 960, 540
    n = fbm(H, W, 120, 4, seed=61)
    ys = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    sky = np.array([48, 28, 24])[None, None, :] * (1 - ys[..., None]) + np.array([18, 14, 13])[None, None, :] * ys[..., None]
    sky = sky + n[..., None] * np.array([42, 22, 14])
    im = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # Rooftop railing & utility poles on left/right wings
    d.rectangle([108, 48, 120, 540], fill=(20, 16, 15))
    d.line([(68, 118), (164, 118)], fill=(20, 16, 15), width=4)
    d.line([(0, 140), (280, 200)], fill=(24, 18, 17), width=2)
    d.rectangle([824, 62, 836, 540], fill=(20, 16, 15))
    d.line([(780, 128), (880, 128)], fill=(20, 16, 15), width=4)
    d.line([(660, 196), (960, 148)], fill=(24, 18, 17), width=2)
    d.rectangle([0, 440, 960, 540], fill=(16, 13, 12))
    out = glow_radial(np.array(im), 720, 260, 280, (255, 126, 62), 0.34)
    out = apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 6.5, seed=606)


def film_bg_vinyl_lounge():
    W, H = 960, 540
    n = fbm(H, W, 64, 4, seed=71)
    base = np.array([34, 24, 18])[None, None, :] + n[..., None] * 18.0
    im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # LEFT: Vintage turntable platter silhouette with brass tonearm
    d.ellipse([26, 290, 236, 500], fill=(20, 16, 14), outline=(88, 70, 46), width=3)
    for r in range(36, 98, 10):
        d.ellipse([131-r, 395-r, 131+r, 395+r], outline=(42, 34, 26), width=1)
    d.ellipse([104, 368, 158, 422], fill=(154, 114, 62))
    d.line([(210, 280), (156, 376)], fill=(196, 162, 96), width=4)
    # RIGHT: Warm shaded desk lamp cone
    d.polygon([(780, 120), (880, 120), (920, 210), (740, 210)], fill=(48, 36, 26))
    d.rectangle([826, 210, 834, 460], fill=(32, 24, 18))
    out = glow_radial(np.array(im), 830, 250, 240, (240, 178, 86), 0.36)
    out = apply_wing_vignette(out, center_dark=0.52, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 6.0, seed=707)


def film_bg_sakura_breeze():
    W, H = 960, 540
    n = fbm(H, W, 110, 3, seed=81)
    ys = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    sky = np.array([30, 21, 36])[None, None, :] * (1 - ys[..., None]) + np.array([15, 12, 19])[None, None, :] * ys[..., None]
    sky = sky + n[..., None] * 14.0
    im = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # Asymmetric wooden temple eave upper-left + hanging warm paper lantern
    d.polygon([(0, 0), (268, 0), (218, 28), (112, 46), (0, 62)], fill=(19, 13, 16))
    for rx in range(18, 220, 34):
        d.line([(rx, 0), (rx - 14, 42)], fill=(38, 25, 22), width=4)
    # Hanging muted lantern left
    d.line([(162, 34), (162, 82)], fill=(48, 34, 30), width=2)
    d.ellipse([146, 82, 178, 126], fill=(168, 102, 72))
    d.rectangle([152, 79, 172, 84], fill=(28, 18, 16))
    d.rectangle([152, 124, 172, 129], fill=(28, 18, 16))
    # Delicate curving sakura branch reaching from upper-right across top edge
    d.line([(960, 88), (856, 62), (766, 98), (702, 88)], fill=(46, 28, 28), width=8)
    d.line([(856, 62), (804, 148)], fill=(42, 26, 26), width=5)
    d.line([(766, 98), (734, 162)], fill=(38, 24, 24), width=3)
    rng = np.random.default_rng(84)
    # Airy scattered translucent petals (no dense symmetrical blobs!)
    for (cx, cy, spread) in [(900, 74, 42), (842, 70, 38), (792, 118, 34), (748, 146, 30), (710, 92, 26), (110, 142, 44)]:
        for _ in range(9):
            ox, oy = int(rng.integers(-spread, spread)), int(rng.integers(-spread//2, spread//2))
            r = int(rng.integers(3, 7))
            col = (204, 138, 162) if rng.random() > 0.45 else (232, 192, 208)
            d.ellipse([cx+ox-r, cy+oy-r*0.7, cx+ox+r, cy+oy+r*0.7], fill=col)
    # Distant drifting stray petals
    for _ in range(18):
        px, py = int(rng.integers(40, W-40)), int(rng.integers(40, H-40))
        d.ellipse([px-3, py-1, px+3, py+2], fill=(198, 148, 168))
    out = glow_radial(np.array(im), 162, 104, 110, (238, 152, 92), 0.30)
    out = apply_wing_vignette(out, center_dark=0.58, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 5.5, seed=808)


def film_bg_forest_mist():
    W, H = 960, 540
    fog = fbm(H, W, 120, 4, seed=91)
    ys = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    sky = np.array([22, 36, 30])[None, None, :] * (1 - ys[..., None]) + np.array([12, 18, 16])[None, None, :] * ys[..., None]
    sky = sky + fog[..., None] * 28.0
    im = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # Pine silhouettes on left & right wings
    for (px, ph, pw) in [(24, 140, 38), (78, 175, 44), (138, 240, 40), (804, 215, 42), (866, 155, 48), (924, 120, 42)]:
        for tier in range(5):
            ty = ph + tier * 52
            tw = pw + tier * 12
            d.polygon([(px, ty), (px-tw, ty+74), (px+tw, ty+74)], fill=(12, 20, 16))
        d.rectangle([px-7, ph+240, px+7, 540], fill=(10, 15, 13))
    out = apply_wing_vignette(np.array(im), center_dark=0.55, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 6.5, seed=909)


def film_bg_arcade_bokeh():
    W, H = 960, 540
    base = np.broadcast_to(np.array([20, 17, 16], dtype=np.float32), (H, W, 3)).copy()
    im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    # Warm wooden CRT arcade cabinet silhouettes on left & right wings
    for (cx, w0) in [(16, 118), (826, 118)]:
        d.rectangle([cx, 88, cx+w0, 540], fill=(28, 22, 19))
        d.rectangle([cx+12, 108, cx+w0-12, 158], fill=(98, 62, 34)) # marquee glow
        d.rectangle([cx+14, 190, cx+w0-14, 290], fill=(38, 48, 62)) # CRT screen
    out = np.array(im, dtype=np.float32)
    # Soft warm tungsten bokeh
    for (bx, by, br, col, it) in [
        (74, 132, 90, (255, 156, 78), 0.34),
        (884, 132, 90, (255, 156, 78), 0.34),
        (165, 220, 120, (218, 174, 82), 0.16),
        (790, 240, 110, (112, 158, 208), 0.18),
    ]:
        out = glow_radial(out, bx, by, br, col, it)
    out = apply_wing_vignette(out, center_dark=0.58, wing_start=0.22, wing_end=0.38)
    return add_film_grain(out, 7.0, seed=1010)


BG_BUILDERS = {
    "bg-armored": px_bg_mslug,
    "bg-dotmatrix": px_bg_tetris,
    "bg-outpost": px_bg_contra,
    "bg-nocturne": px_bg_sotn,
    "bg-midnight": px_bg_sor,
    "bg-lacquer": px_bg_famicom,
    "bg-gilded": px_bg_zelda,
    "bg-stonefuse": px_bg_bomberman,
    "bg-radio": film_bg_mgs,
    "bg-lakeside": film_bg_silenthill,
    "bg-clockwork": film_bg_jrpg,
    "bg-manor": film_bg_re,
    "night-rain": film_bg_night_rain,
    "warm-dusk": film_bg_warm_dusk,
    "vinyl-lounge": film_bg_vinyl_lounge,
    "sakura-breeze": film_bg_sakura_breeze,
    "forest-mist": film_bg_forest_mist,
    "arcade-bokeh": film_bg_arcade_bokeh,
}


# ---------------------------------------------------------------------------
# Bespoke Profile Content Assets (Avatar, 506+100 Artwork Split, Favorite Cover, Screenshots)
# ---------------------------------------------------------------------------

def make_avatar_mrt():
    """Richer 64x64 -> 192x192 16-bit pixel-art portrait of a hooded retro desert mechanic at dusk."""
    N = 64
    arr = bayer_dither_grad(N, N, [
        (0.0, (28, 22, 24)),
        (0.55, (74, 46, 34)),
        (0.82, (118, 66, 36)),
        (1.0, (32, 22, 18)),
    ])
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    # Soft dusk sun disc behind hood
    d.ellipse([14, 10, 56, 52], fill=(138, 82, 44))
    d.ellipse([20, 16, 52, 48], fill=(168, 102, 52))
    # Field jacket shoulders + backpack strap + collar shading
    d.polygon([(4, 64), (13, 44), (51, 44), (60, 64)], fill=(48, 54, 40))
    d.polygon([(14, 44), (24, 54), (40, 54), (50, 44)], fill=(36, 40, 30))
    d.line([(16, 45), (22, 64)], fill=(68, 76, 54), width=3) # left strap
    d.line([(48, 45), (42, 64)], fill=(34, 38, 28), width=3)
    d.line([(50, 45), (58, 63)], fill=(198, 132, 74), width=2) # warm rim highlight
    # Layered woven terracotta scarf with folds
    d.rounded_rectangle([18, 41, 46, 49], radius=3, fill=(142, 62, 36))
    d.line([(20, 43), (44, 43)], fill=(196, 98, 54), width=2)
    d.line([(21, 46), (43, 46)], fill=(108, 46, 26), width=1)
    # Scarf tail
    d.polygon([(36, 48), (44, 48), (48, 60), (40, 62)], fill=(134, 58, 34))
    # Outer hood silhouette with subtle fold highlights
    d.ellipse([15, 10, 49, 44], fill=(42, 36, 34))
    d.polygon([(14, 28), (18, 44), (46, 44), (50, 28)], fill=(42, 36, 34))
    d.arc([16, 11, 48, 42], 290, 42, fill=(214, 148, 86), width=2) # right rim light
    # Hood interior deep shadow
    d.ellipse([19, 17, 45, 42], fill=(24, 19, 18))
    # Face with jaw angle, cheek shade & nose bridge
    d.polygon([(23, 24), (41, 24), (41, 34), (36, 41), (28, 41), (23, 34)], fill=(192, 144, 108))
    d.polygon([(23, 24), (31, 24), (31, 41), (28, 41), (23, 34)], fill=(166, 120, 88)) # shadow half
    d.rectangle([31, 28, 33, 34], fill=(208, 162, 124)) # nose light
    d.line([(29, 37), (35, 37)], fill=(122, 82, 62)) # calm mouth
    # Aviator brass goggles resting on brow of hood
    d.line([(16, 19), (48, 19)], fill=(68, 52, 36), width=2)
    d.rounded_rectangle([20, 15, 30, 23], radius=2, fill=(94, 74, 48), outline=(38, 30, 22))
    d.rounded_rectangle([34, 15, 44, 23], radius=2, fill=(94, 74, 48), outline=(38, 30, 22))
    d.rectangle([22, 17, 28, 21], fill=(182, 148, 86))
    d.rectangle([36, 17, 42, 21], fill=(182, 148, 86))
    d.point([(23, 18), (37, 18)], fill=(244, 226, 172)) # lens glint
    # Calm shaded eyes + brows
    d.line([(25, 28), (29, 28)], fill=(54, 38, 30))
    d.line([(35, 28), (39, 28)], fill=(54, 38, 30))
    d.rectangle([26, 30, 28, 32], fill=(32, 24, 20))
    d.rectangle([36, 30, 38, 32], fill=(32, 24, 20))
    d.point([(27, 30), (37, 30)], fill=(224, 204, 182)) # eye catchlight
    return im.resize((192, 192), Image.NEAREST)


def make_artwork_split():
    """Continuous 320x136 pixel-art dusk canyon campfire diorama sliced cleanly into 506+100 Steam panels."""
    W, H = 320, 136
    arr = bayer_dither_grad(H, W, [
        (0.0, (22, 22, 34)),
        (0.45, (64, 38, 36)),
        (0.72, (148, 78, 42)),
        (0.78, (38, 26, 20)),
        (1.0, (18, 13, 11)),
    ])
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    # Crisp twilight stars
    rng = np.random.default_rng(42)
    for _ in range(42):
        sx, sy = int(rng.integers(2, W-2)), int(rng.integers(2, 54))
        d.point((sx, sy), fill=(238, 222, 192))
    # Pale crescent moon positioned so it sits near the right 100px strip
    d.ellipse([278, 16, 300, 38], fill=(232, 214, 184))
    d.ellipse([284, 14, 306, 36], fill=(32, 26, 36))
    # Layered canyon ridges spanning BOTH panels continuously!
    d.polygon([(0, 98), (48, 78), (92, 92), (144, 72), (198, 88), (242, 74), (284, 82), (320, 68), (320, 136), (0, 136)], fill=(42, 28, 22))
    d.polygon([(0, 108), (82, 98), (168, 106), (256, 94), (320, 100), (320, 136), (0, 136)], fill=(24, 17, 14))
    # Left stone outpost silhouette + parked tank + warm campfire
    d.rectangle([28, 78, 58, 106], fill=(34, 24, 20))
    d.rectangle([38, 88, 46, 94], fill=(236, 174, 74)) # warm window
    # Campfire glow on cliff ledge
    d.ellipse([108, 98, 118, 106], fill=(238, 146, 46))
    d.ellipse([110, 100, 116, 105], fill=(252, 224, 132))
    # Tiny traveler silhouette beside fire
    d.rectangle([98, 92, 103, 105], fill=(20, 14, 12))
    d.ellipse([98, 88, 103, 93], fill=(20, 14, 12))
    # Distant aqueduct bridge spanning right across the 506|100 seam!
    d.line([(204, 90), (318, 90)], fill=(54, 38, 28), width=3)
    for ax in range(214, 314, 20):
        d.rectangle([ax, 90, ax+4, 108], fill=(42, 28, 22))
    out = glow_radial(np.array(im), 113, 102, 42, (242, 146, 48), 0.44)
    out = glow_radial(out, 286, 26, 34, (232, 214, 184), 0.24)
    full = Image.fromarray(upscale_pixel_art(out, 2)) # 640x272
    # Exact Steam 506 : 100 continuous slice with ~1.5% seam gap skipped
    main_w = int(640 * 0.818)
    strip_x = int(640 * 0.834)
    art_main = full.crop((0, 0, main_w, 272))
    art_strip = full.crop((strip_x, 0, 640, 272))
    return art_main, art_strip


def make_fav_game_cover():
    """Crisp 160x100 -> 320x200 16-bit pixel-art cover scene (SV-001 mini-tank & desert palms at golden dusk)."""
    W, H = 160, 100
    arr = bayer_dither_grad(H, W, [
        (0.0, (48, 28, 24)),
        (0.55, (164, 86, 42)),
        (0.72, (218, 152, 62)),
        (0.75, (52, 34, 22)),
        (1.0, (24, 16, 12)),
    ])
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    # Desert hills & dusk sun
    d.ellipse([104, 38, 138, 72], fill=(246, 208, 114))
    d.polygon([(0, 74), (36, 58), (82, 68), (124, 56), (160, 64), (160, 100), (0, 100)], fill=(44, 28, 19))
    # Palm silhouette left
    d.line([(20, 74), (24, 30)], fill=(26, 18, 14), width=3)
    for (dx, dy) in [(-16, 6), (-12, -6), (14, -4), (18, 8)]:
        d.line([(24, 30), (24+dx, 30+dy)], fill=(26, 18, 14), width=3)
    # Compact olive SV-001 hero tank centered-left
    d.rectangle([52, 62, 108, 80], fill=(72, 82, 54))
    d.rectangle([62, 50, 92, 63], fill=(92, 104, 68))
    d.rectangle([66, 52, 88, 56], fill=(122, 134, 92))
    d.rectangle([92, 54, 126, 59], fill=(72, 82, 54))
    d.rectangle([124, 53, 130, 60], fill=(116, 122, 92))
    d.rectangle([48, 76, 112, 86], fill=(32, 34, 26))
    for wx in range(56, 108, 12):
        d.ellipse([wx-4, 77, wx+4, 85], fill=(64, 68, 52))
    out = glow_radial(np.array(im), 121, 55, 38, (242, 182, 78), 0.30)
    return Image.fromarray(upscale_pixel_art(out, 2))


def make_shot_hero():
    """Crisp 240x135 -> 480x270 retro action diorama screenshot (stone bridge + sunset ruins)."""
    W, H = 240, 135
    arr = bayer_dither_grad(H, W, [
        (0.0, (36, 26, 32)),
        (0.45, (118, 58, 36)),
        (0.66, (186, 114, 52)),
        (0.70, (44, 30, 22)),
        (1.0, (18, 14, 12)),
    ])
    im = Image.fromarray(arr)
    d = ImageDraw.Draw(im)
    # Stone bridge spanning frame
    d.rectangle([0, 96, 240, 108], fill=(62, 48, 38))
    d.line([(0, 96), (240, 96)], fill=(122, 94, 68), width=2)
    for px in range(20, 240, 48):
        d.rectangle([px, 108, px+14, 135], fill=(42, 32, 26))
    # Ruined temple pillar right
    d.rectangle([188, 42, 212, 96], fill=(54, 40, 32))
    # Small olive tank rolling across bridge
    d.rectangle([58, 82, 96, 94], fill=(74, 84, 56))
    d.rectangle([66, 74, 86, 83], fill=(96, 108, 72))
    d.rectangle([86, 77, 108, 80], fill=(74, 84, 56))
    # Warm muzzle glint
    out = glow_radial(np.array(im), 114, 78, 18, (252, 204, 104), 0.55)
    return Image.fromarray(upscale_pixel_art(out, 2))


def main():
    frame_uris = {}
    for fid, fn in FRAME_BUILDERS.items():
        im = fn(256)
        p1 = os.path.join(PUB_FRAMES, f"{fid}.webp")
        p2 = os.path.join(SRV_FRAMES, f"{fid}.webp")
        im.save(p1, format="WEBP", quality=88, method=6)
        im.save(p2, format="WEBP", quality=88, method=6)
        frame_uris[fid] = to_data_uri(im, "WEBP", quality=88)
        print(f"Frame {fid}: {os.path.getsize(p1)/1024:.1f} KB")

    total_bg = 0
    total_mini = 0
    total_ban = 0
    for bid, fn in BG_BUILDERS.items():
        arr = fn()
        im = Image.fromarray(arr)
        p1 = os.path.join(PUB_BGS, f"{bid}.webp")
        p2 = os.path.join(SRV_BGS, f"{bid}.webp")
        im.save(p1, format="WEBP", quality=76, method=6)
        im.save(p2, format="WEBP", quality=76, method=6)
        sz = os.path.getsize(p1)
        total_bg += sz
        print(f"BG {bid}: {sz/1024:.1f} KB")

        # Dedicated 480x220 mini-profile card composition (balanced center crop + left readability scrim)
        stem = bid[3:] if bid.startswith("bg-") else bid
        mid = f"mini-{stem}"
        w, h = im.size
        target_ratio = 480.0 / 220.0
        crop_h = min(h, int(round(w / target_ratio)))
        top = max(0, (h - crop_h) // 2)
        mini = im.crop((0, top, w, top + crop_h)).resize((480, 220), Image.Resampling.LANCZOS).convert("RGBA")
        grad = np.zeros((220, 480, 4), dtype=np.uint8)
        xs = np.linspace(0.0, 1.0, 480, dtype=np.float32)
        alpha = np.clip((1.0 - xs * 1.15) * 0.62, 0.08, 0.62)
        grad[:, :, 0] = 10
        grad[:, :, 1] = 10
        grad[:, :, 2] = 12
        grad[:, :, 3] = (alpha * 255.0).astype(np.uint8)
        mini_comp = Image.alpha_composite(mini, Image.fromarray(grad, mode="RGBA")).convert("RGB")
        mp1 = os.path.join(PUB_MINI, f"{mid}.webp")
        mp2 = os.path.join(SRV_MINI, f"{mid}.webp")
        mini_comp.save(mp1, format="WEBP", quality=74, method=6)
        mini_comp.save(mp2, format="WEBP", quality=74, method=6)
        msz = os.path.getsize(mp1)
        total_mini += msz
        print(f"MINI {mid}: {msz/1024:.1f} KB")

        # Dedicated 960x260 wide profile header banner (right behind PFP/username/level/XP)
        ban_id = f"ban-{stem}"
        bh = min(h, 260)
        b_top = max(0, int((h - bh) * 0.42))
        ban = im.crop((0, b_top, w, b_top + bh))
        if ban.size != (960, 260):
            ban = ban.resize((960, 260), Image.Resampling.LANCZOS)
        ban_rgba = ban.convert("RGBA")
        xs_b = np.linspace(0.0, 1.0, 960, dtype=np.float32)[None, :]
        ys_b = np.linspace(0.0, 1.0, 260, dtype=np.float32)[:, None]
        # Left readability behind PFP/username (~0.58), gentle center (~0.16), right behind Level/Edit (~0.40)
        h_left = np.clip((0.40 - xs_b) / 0.40, 0.0, 1.0) ** 1.35 * 0.44
        h_right = np.clip((xs_b - 0.68) / 0.32, 0.0, 1.0) ** 1.35 * 0.26
        # Bottom edge behind XP bar (~0.48)
        v_bot = np.clip((ys_b - 0.62) / 0.38, 0.0, 1.0) ** 1.3 * 0.34
        b_alpha = np.clip(0.14 + h_left + h_right + v_bot, 0.14, 0.68)
        b_grad = np.zeros((260, 960, 4), dtype=np.uint8)
        b_grad[:, :, 0] = 10
        b_grad[:, :, 1] = 10
        b_grad[:, :, 2] = 12
        b_grad[:, :, 3] = (b_alpha * 255.0).astype(np.uint8)
        ban_comp = Image.alpha_composite(ban_rgba, Image.fromarray(b_grad, mode="RGBA")).convert("RGB")
        bp1 = os.path.join(PUB_BANNERS, f"{ban_id}.webp")
        bp2 = os.path.join(SRV_BANNERS, f"{ban_id}.webp")
        ban_comp.save(bp1, format="WEBP", quality=76, method=6)
        ban_comp.save(bp2, format="WEBP", quality=76, method=6)
        bsz = os.path.getsize(bp1)
        total_ban += bsz
        print(f"BANNER {ban_id}: {bsz/1024:.1f} KB")

    # Emit inline frame art modules for instant offline / standalone / website rendering
    ts_path = os.path.join(REPO_ROOT, "src", "shared", "profile-frame-art.ts")
    os.makedirs(os.path.dirname(ts_path), exist_ok=True)
    with open(ts_path, "w", encoding="utf-8") as f:
        f.write("// Generated by scripts/gen-profile-art.py — do not edit by hand\n")
        f.write("export const PROFILE_FRAME_ART: Record<string, string> = ")
        f.write(json.dumps(frame_uris, indent=2))
        f.write(";\n")

    js_path = os.path.join(REPO_ROOT, "server", "public", "profile-frame-art.js")
    with open(js_path, "w", encoding="utf-8") as f:
        f.write("// Generated by scripts/gen-profile-art.py — do not edit by hand\n")
        f.write("window.MRTCADE_FRAME_ART = ")
        f.write(json.dumps(frame_uris))
        f.write(";\n")

    print(f"TOTAL frame data URIs: {sum(len(v) for v in frame_uris.values())/1024:.1f} KB")
    print(f"TOTAL bg WebP size: {total_bg/1024:.1f} KB")
    print(f"TOTAL mini WebP size: {total_mini/1024:.1f} KB")
    print(f"TOTAL banner WebP size: {total_ban/1024:.1f} KB")


if __name__ == "__main__":
    main()
