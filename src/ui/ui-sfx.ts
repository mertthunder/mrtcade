/**
 * Modern Console-Grade Tactile UI Click & Navigation SFX Engine (v3.4.0).
 * Replaces raw oscillator beeps with filtered percussive noise transients +
 * warm harmonic bodies inspired by PS5, Nintendo Switch, and Steam Deck.
 */

import { markUiAudioContext } from '../audio-tracker';

export type UiSfxKind = 'move' | 'select' | 'back' | 'tab';
export type UiSfxPack = 'console-glass' | 'tactile-mech' | 'soft-wood' | 'minimal';

const noiseCache = new WeakMap<AudioContext, AudioBuffer>();
let sharedCtx: AudioContext | null = null;

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const hit = noiseCache.get(ctx);
  if (hit) return hit;
  const len = Math.max(128, Math.floor(ctx.sampleRate * 0.032));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    // Softly tapered white noise for crisp click transients without harsh hiss
    const env = Math.pow(1 - i / len, 1.8);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  noiseCache.set(ctx, buf);
  return buf;
}

function playNoiseTick(
  ctx: AudioContext,
  when: number,
  durSec: number,
  filterType: BiquadFilterType,
  freqStart: number,
  freqEnd: number,
  q: number,
  peakGain: number
): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const flt = ctx.createBiquadFilter();
  flt.type = filterType;
  flt.Q.setValueAtTime(q, when);
  flt.frequency.setValueAtTime(freqStart, when);
  if (freqEnd !== freqStart) {
    flt.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), when + durSec);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), when + 0.0018);
  g.gain.exponentialRampToValueAtTime(0.0001, when + durSec);
  src.connect(flt).connect(g).connect(ctx.destination);
  src.start(when);
  src.stop(when + durSec + 0.008);
}

function playSoftTone(
  ctx: AudioContext,
  when: number,
  durSec: number,
  type: OscillatorType,
  freqStart: number,
  freqEnd: number,
  lpFreq: number,
  peakGain: number
): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, when);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), when + durSec);
  }
  const flt = ctx.createBiquadFilter();
  flt.type = 'lowpass';
  flt.frequency.setValueAtTime(lpFreq, when);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), when + 0.0025);
  g.gain.exponentialRampToValueAtTime(0.0001, when + durSec);
  osc.connect(flt).connect(g).connect(ctx.destination);
  osc.start(when);
  osc.stop(when + durSec + 0.012);
}

export function playUiSfx(
  ctx: AudioContext,
  kind: UiSfxKind,
  volumePct = 70,
  pack: UiSfxPack = 'console-glass'
): void {
  const now = ctx.currentTime;
  const master = Math.max(0.012, Math.min(0.16, 0.11 * (Math.max(0, Math.min(100, volumePct)) / 100)));

  if (pack === 'tactile-mech') {
    if (kind === 'move') {
      playNoiseTick(ctx, now, 0.016, 'bandpass', 3400, 2600, 3.0, master * 0.72);
      playSoftTone(ctx, now, 0.018, 'triangle', 1100, 620, 2200, master * 0.34);
    } else if (kind === 'select') {
      playNoiseTick(ctx, now, 0.014, 'bandpass', 3800, 2900, 3.4, master * 0.85);
      playNoiseTick(ctx, now + 0.016, 0.022, 'bandpass', 1450, 980, 2.2, master * 0.55);
      playSoftTone(ctx, now + 0.008, 0.042, 'triangle', 880, 1180, 2800, master * 0.36);
    } else if (kind === 'tab') {
      playNoiseTick(ctx, now, 0.014, 'bandpass', 2600, 1800, 2.6, master * 0.65);
      playNoiseTick(ctx, now + 0.022, 0.02, 'bandpass', 3200, 2200, 2.8, master * 0.6);
    } else {
      playNoiseTick(ctx, now, 0.02, 'bandpass', 1600, 900, 2.2, master * 0.7);
      playSoftTone(ctx, now, 0.048, 'sine', 380, 210, 1100, master * 0.45);
    }
    return;
  }

  if (pack === 'soft-wood') {
    if (kind === 'move') {
      playNoiseTick(ctx, now, 0.014, 'lowpass', 1400, 800, 1.4, master * 0.38);
      playSoftTone(ctx, now, 0.03, 'sine', 520, 410, 1400, master * 0.55);
    } else if (kind === 'select') {
      playSoftTone(ctx, now, 0.045, 'sine', 587, 540, 1800, master * 0.62);
      playSoftTone(ctx, now + 0.022, 0.075, 'sine', 784, 760, 2100, master * 0.48);
      playNoiseTick(ctx, now, 0.012, 'bandpass', 1300, 900, 1.8, master * 0.25);
    } else if (kind === 'tab') {
      playSoftTone(ctx, now, 0.032, 'sine', 480, 430, 1300, master * 0.48);
      playSoftTone(ctx, now + 0.024, 0.045, 'sine', 640, 590, 1600, master * 0.44);
    } else {
      playSoftTone(ctx, now, 0.068, 'sine', 440, 290, 1000, master * 0.58);
      playNoiseTick(ctx, now, 0.016, 'lowpass', 900, 450, 1.2, master * 0.28);
    }
    return;
  }

  if (pack === 'minimal') {
    const m = master * 0.55;
    if (kind === 'move') {
      playNoiseTick(ctx, now, 0.012, 'highpass', 2800, 2200, 1.2, m * 0.5);
    } else if (kind === 'select') {
      playNoiseTick(ctx, now, 0.013, 'bandpass', 3000, 2400, 2.5, m * 0.68);
      playSoftTone(ctx, now, 0.045, 'sine', 740, 988, 2400, m * 0.28);
    } else if (kind === 'tab') {
      playNoiseTick(ctx, now, 0.022, 'bandpass', 1800, 2600, 2.0, m * 0.48);
    } else {
      playNoiseTick(ctx, now, 0.016, 'bandpass', 1400, 800, 1.8, m * 0.5);
      playSoftTone(ctx, now, 0.036, 'sine', 340, 240, 900, m * 0.26);
    }
    return;
  }

  // Default: 'console-glass' (PS5 / Nintendo Switch inspired)
  if (kind === 'move') {
    playNoiseTick(ctx, now, 0.018, 'bandpass', 2500, 1900, 3.2, master * 0.52);
    playSoftTone(ctx, now, 0.024, 'sine', 920, 640, 2400, master * 0.36);
  } else if (kind === 'select') {
    playNoiseTick(ctx, now, 0.014, 'bandpass', 2800, 2100, 3.0, master * 0.56);
    playSoftTone(ctx, now, 0.11, 'sine', 659.25, 659.25, 3200, master * 0.46); // E5
    playSoftTone(ctx, now + 0.018, 0.13, 'triangle', 987.77, 987.77, 3200, master * 0.32); // B5
  } else if (kind === 'tab') {
    playNoiseTick(ctx, now, 0.038, 'bandpass', 900, 2000, 2.2, master * 0.42);
    playSoftTone(ctx, now, 0.03, 'sine', 520, 500, 2000, master * 0.32);
    playSoftTone(ctx, now + 0.02, 0.04, 'sine', 698.46, 680, 2200, master * 0.3);
  } else {
    playNoiseTick(ctx, now, 0.02, 'lowpass', 1300, 650, 1.5, master * 0.42);
    playSoftTone(ctx, now, 0.095, 'sine', 420, 280, 1300, master * 0.5);
  }
}

export function playGlobalUiSfx(
  kind: UiSfxKind,
  volumePct: number,
  muted: boolean,
  enabled: boolean,
  pack: UiSfxPack = 'console-glass'
): void {
  if (!enabled || muted) return;
  try {
    if (!sharedCtx || sharedCtx.state === 'closed') {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      sharedCtx = new AC();
      markUiAudioContext(sharedCtx);
    }
    if (sharedCtx.state === 'suspended') void sharedCtx.resume();
    playUiSfx(sharedCtx, kind, volumePct, pack);
  } catch {}
}
