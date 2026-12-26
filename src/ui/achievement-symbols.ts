/**
 * Bespoke SVG Symbol Library for all 250 mrtcade Achievements.
 * Pure inline SVG geometry (viewBox 0 0 24 24), zero OS emojis, XSS-safe static definitions.
 * Shared between Desktop/Web/Android app and website (bundled via scripts/sync-achievement-symbols.mjs).
 */

export type AchFrameStyle =
  | 'none'
  | 'ring'
  | 'double'
  | 'corner'
  | 'diamond'
  | 'hex'
  | 'dots'
  | 'rays'
  | 'laurel'
  | 'shield';

export interface AchSymbolSpec {
  /** Base geometric glyph key from GLYPHS */
  g: string;
  /** Optional subtle outer motif */
  f?: AchFrameStyle;
  /** Optional short crisp micro-badge (e.g. "S2", "20K", "80", "240") */
  b?: string;
}

const GLYPHS: Record<string, string> = {
  // === Core / Social / System ===
  rocket: '<path d="M12 3c3.2 2.2 4.5 5.8 4.5 9.5L12 16l-4.5-3.5C7.5 8.8 8.8 5.2 12 3z"/><circle cx="12" cy="9.5" r="1.4" fill="currentColor" stroke="none"/><path d="M7.5 12.5L5 15l2.5 1M16.5 12.5L19 15l-2.5 1M10.2 17.8L12 21l1.8-3.2"/>',
  plug: '<path d="M9 3v5M15 3v5M7 8h10v3.5a5 5 0 0 1-10 0V8zM12 16.5V21"/>',
  network: '<circle cx="12" cy="5.5" r="2.2"/><circle cx="5.5" cy="17.5" r="2.2"/><circle cx="18.5" cy="17.5" r="2.2"/><path d="M10.6 7.3L6.8 15.6M13.4 7.3l3.8 8.3M7.7 17.5h8.6"/>',
  stopwatch: '<path d="M9.5 2.5h5M12 2.5v3"/><circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M12 13.5l2.8 2M17.5 6.8l1.6-1.6"/>',
  consoleGrid: '<rect x="3.5" y="4" width="7" height="7" rx="1.4"/><rect x="13.5" y="4" width="7" height="7" rx="1.4"/><rect x="3.5" y="14" width="7" height="7" rx="1.4"/><rect x="13.5" y="14" width="7" height="7" rx="1.4"/><circle cx="7" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="17" cy="17.5" r="1" fill="currentColor" stroke="none"/>',
  megaphone: '<path d="M4 10.5v3h3.2L15 18V6l-7.8 4.5H4z"/><path d="M7.2 13.5l1.3 5h2.2l-.9-4"/><path d="M18 9.2a3.8 3.8 0 0 1 0 5.6"/>',
  bugTarget: '<rect x="8.5" y="7" width="7" height="10.5" rx="3.5"/><path d="M10 7V5M14 7V5M5 10.5h3.5M15.5 10.5H19M5 14.5h3.5M15.5 14.5H19M12 7v10.5"/>',
  squad: '<circle cx="12" cy="7.5" r="2.8"/><path d="M7 18.5a5 5 0 0 1 10 0"/><circle cx="5.5" cy="10" r="2"/><path d="M2.5 18.5a3.5 3.5 0 0 1 3.5-3.3"/><circle cx="18.5" cy="10" r="2"/><path d="M21.5 18.5a3.5 3.5 0 0 0-3.5-3.3"/>',
  shieldLock: '<path d="M12 2.8l7.5 3v6c0 4.8-3.2 8-7.5 9.6-4.3-1.6-7.5-4.8-7.5-9.6v-6L12 2.8z"/><rect x="9.5" y="11" width="5" height="4.2" rx="1"/><path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11"/>',
  coffee: '<path d="M4.5 9.5h11.5v5.5a4.5 4.5 0 0 1-4.5 4.5H9a4.5 4.5 0 0 1-4.5-4.5V9.5z"/><path d="M16 10.8h2a2.2 2.2 0 0 1 0 4.4h-2"/><path d="M8 6.5c0-1.2 1-1.5 1-2.8M11.5 6.5c0-1.2 1-1.5 1-2.8M4 21h12.5"/>',

  // === Skill & RAM ===
  konamiPad: '<path d="M7 4v4M5.3 5.7L7 4l1.7 1.7M11.5 4v4M9.8 5.7L11.5 4l1.7 1.7"/><rect x="3" y="11" width="18" height="9" rx="4"/><path d="M7 15.5h3M8.5 14v3"/><circle cx="15" cy="16.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="17.8" cy="14.5" r="1.1" fill="currentColor" stroke="none"/>',
  noSave: '<path d="M5 4.5h11l3 3v12H5z"/><path d="M8.5 4.5v5h6v-5"/><path d="M4 20L20 4"/>',
  rewind: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v3.5H8"/><path d="M12.5 9.2L9.5 12l3 2.8M15.8 9.2L12.8 12l3 2.8"/>',
  coin1up: '<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="4.5" ry="6"/><path d="M12 8.2v7.6M10.4 9.5L12 8.2"/>',
  rapidTap: '<rect x="5" y="12.5" width="14" height="6.5" rx="3"/><path d="M9 12.5l3-4 3 4"/><path d="M12 3.5v2.2M7.2 5.4l1.5 1.6M16.8 5.4l-1.5 1.6"/>',
  keyboard: '<rect x="2.5" y="6.5" width="19" height="11" rx="2"/><path d="M6 10h1.5M9.5 10H11M13 10h1.5M16.5 10H18M6.5 14h11"/>',
  touchScreen: '<rect x="6" y="2.8" width="12" height="18.4" rx="2.4"/><path d="M10.5 18h3"/><circle cx="12" cy="10.5" r="2.2"/><path d="M12 6.5v1.2M8 10.5h1.2M14.8 10.5H16"/>',
  lowPing: '<path d="M4 17v-3M8.5 17v-6M13 17V8M17.5 17V4.5"/><path d="M3 20h18"/>',
  oceanWave: '<path d="M2.5 9.5c2-2 4 2 6 0s4 2 6 0 4 2 6 0"/><path d="M2.5 14c2-2 4 2 6 0s4 2 6 0 4 2 6 0"/><path d="M2.5 18.5c2-2 4 2 6 0s4 2 6 0 4 2 6 0"/>',
  duoPad: '<rect x="2.5" y="4.5" width="12" height="7" rx="3"/><circle cx="11.5" cy="8" r="0.8" fill="currentColor" stroke="none"/><path d="M5.5 8h2.5M6.75 6.8v2.4"/><rect x="9.5" y="13" width="12" height="7" rx="3"/><circle cx="18.5" cy="16.5" r="0.8" fill="currentColor" stroke="none"/><path d="M12.5 16.5H15M13.75 15.3v2.4"/>',
  binoculars: '<circle cx="7.5" cy="15.5" r="3.5"/><circle cx="16.5" cy="15.5" r="3.5"/><path d="M5.2 12.6L8 5.5h2.5v4.5h3V5.5H16l2.8 7.1"/>',
  shovel: '<path d="M14.5 3.5l6 6-2 2-6-6 2-2z"/><path d="M14 7.5L7.5 14"/><path d="M6.2 12.7l5.1 5.1c-1.5 2.4-4.5 3.8-7.3 3.2-.6-2.8.8-5.8 2.2-8.3z"/>',
  goldSplit: '<path d="M12 2.5l3 6.2 6.8 1-4.9 4.7 1.2 6.6-6.1-3.2L5.9 21l1.2-6.6L2.2 9.7l6.8-1 3-6.2z"/><path d="M12 7.5v5l3 2" stroke="currentColor"/>',
  pbCrown: '<path d="M4 17l-1-8 5 3.5L12 5l4 7.5L21 9l-1 8H4z"/><path d="M5 20h14"/>',

  // === Secrets & Features ===
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/><circle cx="16.5" cy="5.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="19.5" cy="8.5" r="0.7" fill="currentColor" stroke="none"/>',
  sunrise: '<path d="M3 17h18M7 17a5 5 0 0 1 10 0"/><path d="M12 5v3M6.2 8.2l1.8 1.8M17.8 8.2L16 10M4 13h2M18 13h2"/>',
  fridayNeon: '<path d="M5 5h14v11H5z"/><path d="M9 10h6M12 7.5v5M8 19h8"/>',
  handshake: '<path d="M3 10.5l4-4 4 3 3-3 7 4-4 6-3-2-2.5 2.5L9 14.5l-2 2-4-6z"/>',
  timeWarp: '<path d="M5.5 4h13M5.5 20h13"/><path d="M7 4c0 4.5 5 5 5 8s-5 3.5-5 8M17 4c0 4.5-5 5-5 8s5 3.5 5 8"/>',
  crtTv: '<rect x="3" y="5" width="18" height="13" rx="3"/><path d="M6.5 9h11M6.5 12h11M6.5 15h11M8.5 20.5h7"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7.5 5v14M16.5 5v14M3 9.5h4.5M3 14.5h4.5M16.5 9.5H21M16.5 14.5H21"/>',
  tvStand: '<rect x="2.5" y="4.5" width="19" height="12.5" rx="2"/><path d="M8.5 20h7M12 17v3"/>',
  sakura: '<circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M12 4.5c2 0 3 2.5 1.8 4.8-1.2-0.5-2.4-0.5-3.6 0C9 7 10 4.5 12 4.5zM19.1 9.7c.6 1.9-1.4 3.6-4 3.2.1-1.3-.3-2.5-1.1-3.4 2-1.8 4.5-1.7 5.1.2zM16.4 18c-1.6 1.2-3.9-.2-4.3-2.7 1.3-.3 2.3-1 2.9-2 2.4 1.3 3 3.5 1.4 4.7zM7.6 18c-1.6-1.2-1-3.4 1.4-4.7.6 1 1.6 1.7 2.9 2-.4 2.5-2.7 3.9-4.3 2.7zM4.9 9.7c.6-1.9 3.1-2 5.1-.2-.8.9-1.2 2.1-1.1 3.4-2.6.4-4.6-1.3-4-3.2z"/>',
  atom: '<circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9" ry="3.8"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(120 12 12)"/>',
  clapper: '<path d="M3.5 9.5h17v10a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-10z"/><path d="M3.5 9.5L19 5l1.2 4.2-16.7.3zM8 5.5l2 3.8M13 4.3l2 3.8"/>',
  castScreen: '<path d="M3 16a5 5 0 0 1 5 5M3 12a9 9 0 0 1 9 9"/><circle cx="4" cy="20" r="1" fill="currentColor" stroke="none"/><path d="M3 8V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/>',
  bracket: '<path d="M3.5 6.5h4v4h-4M3.5 13.5h4v4h-4M7.5 8.5h4v7h-4M11.5 12h4"/><path d="M15.5 8.5h5v7h-5z"/>',
  raMedal: '<path d="M8.5 3l3.5 5 3.5-5"/><circle cx="12" cy="14" r="6"/><path d="M12 10.6l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3 1-2.1z"/>',
  camera: '<path d="M4 8.5h3l1.5-2.5h7L17 8.5h3a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 20 20H4a1.5 1.5 0 0 1-1.5-1.5V10A1.5 1.5 0 0 1 4 8.5z"/><circle cx="12" cy="14" r="3.4"/>',
  reelCam: '<rect x="3" y="7" width="12.5" height="10" rx="2"/><path d="M15.5 10.5l5.5-3v9l-5.5-3v-3z"/><circle cx="7.5" cy="10.5" r="1" fill="currentColor" stroke="none"/>',
  ghost: '<path d="M6 19.5V11a6 6 0 1 1 12 0v8.5l-2.2-2-1.9 2-1.9-2-1.9 2-1.9-2L6 19.5z"/><circle cx="9.8" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.2" cy="10.5" r="1" fill="currentColor" stroke="none"/>',
  cable: '<path d="M4 7h4v10H4zM16 7h4v10h-4z"/><path d="M8 12c2.5 0 2.5-3.5 4-3.5s1.5 7 4 7"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="3.8" ry="8.5"/><path d="M4 9.5h16M4 14.5h16"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.6 0 2.4-.9 2.4-2 0-.6-.3-1.1-.3-1.7 0-1 .9-1.8 2-1.8h1.5a3 3 0 0 0 3-3A8.5 8.5 0 0 0 12 3.5z"/><circle cx="8" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="11.5" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="14" r="1" fill="currentColor" stroke="none"/>',
  gifFrame: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M6.5 14.5l3-3.5 2.5 2.5 3.5-4.5 2.5 5.5"/><circle cx="7.5" cy="8.8" r="1.2" fill="currentColor" stroke="none"/>',
  folderScan: '<path d="M3 6.5A2 2 0 0 1 5 4.5h4.5l2 2H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11z"/><circle cx="12" cy="13" r="2.6"/><path d="M14 15l2 2"/>',
  steamGear: '<circle cx="12" cy="12" r="8"/><circle cx="14.6" cy="9.6" r="2.2"/><path d="M5.5 14.2l5.2 1.8a1.9 1.9 0 0 0 2.2-.8l1.2-3.4"/>',
  keyLink: '<circle cx="7.5" cy="12" r="3.5"/><path d="M11 12h9.5M16.5 12v3M19.5 12v2.4"/>',

  // === NES Legends ===
  rifle: '<path d="M2.5 13h15l4-1.5v2.5l-4 .5H12l-2 4.5H7.5l1.2-4.5H2.5z"/><path d="M10 10.5h6"/>',
  starCross: '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/>',
  mushroom: '<path d="M4.5 12.5a7.5 7.5 0 0 1 15 0H4.5z"/><path d="M9 12.5v5.5a2.5 2.5 0 0 0 2.5 2.5h1A2.5 2.5 0 0 0 15 18v-5.5"/><circle cx="9.2" cy="9.2" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.8" cy="9.2" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="6.8" r="1" fill="currentColor" stroke="none"/>',
  leaf: '<path d="M19.5 4.5c-8.5 0-14 4.5-14 13.5 9 0 14-5 14-13.5z"/><path d="M5.5 18l9-9M10 13.5H7.5M12.5 11v-2.5"/>',
  triforce: '<path d="M12 3.5l4.2 7.5H7.8L12 3.5zM7.8 11l4.2 7.5H3.6L7.8 11zM16.2 11l4.2 7.5H12L16.2 11z"/>',
  helmet: '<path d="M5 13a7 7 0 0 1 14 0v2.5c0 2.2-2.2 4-7 4s-7-1.8-7-4V13z"/><rect x="8.5" y="12.2" width="7" height="3.2" rx="1.2"/><path d="M12 6v3"/>',
  bat: '<path d="M2.5 9.5C5.5 9 7 11 8.5 12.5L10.5 9l1.5 1.8L13.5 9l2 3.5C17 11 18.5 9 21.5 9.5c-.5 3.5-2.8 5.2-5 5.2-1.5 0-2.5 1.8-4.5 3.3-2-1.5-3-3.3-4.5-3.3-2.2 0-4.5-1.7-5-5.2z"/>',
  metroid: '<path d="M4.5 13a7.5 7.5 0 0 1 15 0c-1.5 1.5-3 1.5-4.5.5-1.5 1.5-4.5 1.5-6 0-1.5 1-3 1-4.5-.5z"/><path d="M7.5 14l-1.5 5M16.5 14l1.5 5M10 14.5l-.8 3.5M14 14.5l.8 3.5"/><circle cx="9.5" cy="9.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.5" cy="9.5" r="1.2" fill="currentColor" stroke="none"/>',
  shuriken: '<path d="M12 2.5l2.5 6.8L21.5 12l-7 2.7L12 21.5l-2.5-6.8L2.5 12l7-2.7L12 2.5z"/><circle cx="12" cy="12" r="1.8"/>',
  glove: '<path d="M7 14.5V9a2.5 2.5 0 0 1 2.5-2.5h5A4 4 0 0 1 18.5 10.5v3a4 4 0 0 1-4 4H9a2 2 0 0 1-2-2z"/><path d="M8.5 17.5V20h6v-2.5M10.5 6.5V12"/>',
  moonCoin: '<circle cx="12" cy="12" r="8"/><path d="M12 7v10M9.8 9.2h3.4a1.6 1.6 0 0 1 0 3.2h-2.4a1.6 1.6 0 0 0 0 3.2h3.6"/>',
  dragon: '<path d="M5 17c1-4 3-9.5 8.5-11.5L15 8l4-1-1.5 3.5c-2.5 1-3.5 3.5-3.5 6.5"/><path d="M5 17h13M9 12.5l2 2"/>',
  fist: '<path d="M6.5 11.5V8a1.5 1.5 0 0 1 3 0v2M9.5 10V7a1.5 1.5 0 0 1 3 0v3M12.5 10V7.5a1.5 1.5 0 0 1 3 0v3M15.5 10.5V9a1.5 1.5 0 0 1 3 0v6a5.5 5.5 0 0 1-5.5 5.5H10a4.5 4.5 0 0 1-4.5-4.5v-3.5a1.5 1.5 0 0 1 3 0"/>',
  puffball: '<circle cx="12" cy="12.5" r="7.5"/><circle cx="9.6" cy="10.8" r="0.9" fill="currentColor" stroke="none"/><circle cx="14.4" cy="10.8" r="0.9" fill="currentColor" stroke="none"/><path d="M10.5 14.2a1.8 1.8 0 0 0 3 0M5 12c-1.5-.8-2-2.2-1-3s2-.2 2.5.8M19 12c1.5-.8 2-2.2 1-3s-2-.2-2.5.8"/>',
  moto: '<circle cx="6.5" cy="16.5" r="3.2"/><circle cx="17.5" cy="16.5" r="3.2"/><path d="M6.5 16.5l4-6.5h4.5l2.5 6.5M10 16.5h5.5M13.5 7l2.5 3"/>',
  balloon: '<path d="M12 3.5a5.8 5.8 0 0 1 5.8 5.8c0 3.7-3.4 6.5-5.8 7.5-2.4-1-5.8-3.8-5.8-7.5A5.8 5.8 0 0 1 12 3.5z"/><path d="M12 16.8V21M10.5 16.8h3"/>',
  tetromino: '<path d="M4.5 12.5h5v5h-5zM9.5 12.5h5v5h-5zM14.5 12.5h5v5h-5zM9.5 7.5h5v5h-5z"/>',
  bomb: '<circle cx="10.8" cy="14" r="6"/><path d="M14.8 9.2l1.8-1.8M16.6 5.2l1.2-1.2M19.5 7.5h-1.8M15 3.5v1.6"/>',
  bubble: '<circle cx="10.5" cy="13.5" r="5.5"/><circle cx="17.5" cy="7.5" r="2.8"/><path d="M8.5 11.2a3 3 0 0 1 2.2-1.2"/>',

  // === SNES Legends ===
  egg: '<path d="M12 3.5c3.8 0 6.8 5.2 6.8 10A6.8 6.8 0 0 1 5.2 13.5c0-4.8 3-10 6.8-10z"/><circle cx="9.8" cy="12" r="1.4"/><circle cx="14.5" cy="14.5" r="1.2"/><circle cx="12.5" cy="8.5" r="1"/>',
  barrel: '<ellipse cx="12" cy="5.5" rx="6" ry="2.2"/><path d="M6 5.5c-1.5 4.2-1.5 8.8 0 13 0 1.2 2.7 2.2 6 2.2s6-1 6-2.2c1.5-4.2 1.5-8.8 0-13"/><path d="M5.4 10h13.2M5.4 14.5h13.2"/>',
  crystal: '<path d="M12 2.8L18.5 8l-2 10.5L12 21.2 7.5 18.5 5.5 8 12 2.8z"/><path d="M12 2.8v18.4M5.5 8h13"/>',
  sword: '<path d="M19.5 4.5l-9.5 9.5M14.5 4.5h5v5"/><path d="M7.5 12.5l4 4M6 18l-2 2M8.5 15.5L5 19"/>',
  wheel: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.2"/><path d="M12 4v5.8M5 16l5-2.8M19 16l-5-2.8"/>',
  jet: '<path d="M12 3l3.2 8.5L21 15l-5.8.8L12 21l-3.2-5.2L3 15l5.8-3.5L12 3z"/>',
  whip: '<path d="M5 19l4.5-4.5"/><path d="M9.5 14.5c4-4 1-9.5 6.5-9.5 3.5 0 4 4.5 1 6.5"/>',
  skull: '<path d="M6.5 13a5.5 5.5 0 1 1 11 0c0 2-1 3.5-2.3 4.3V19.5H8.8v-2.2C7.5 16.5 6.5 15 6.5 13z"/><circle cx="10" cy="12.5" r="1.3" fill="currentColor" stroke="none"/><circle cx="14" cy="12.5" r="1.3" fill="currentColor" stroke="none"/><path d="M11 19.5v-1.8M13 19.5v-1.8"/>',
  shell: '<path d="M4.5 15.5a7.5 7.5 0 0 1 15 0c0 1.8-1.5 2.5-7.5 2.5s-7.5-.7-7.5-2.5z"/><path d="M9 11l3-2 3 2-1.2 4h-3.6L9 11z"/>',
  worm: '<path d="M4.5 15.5c2 0 2.5-6 5-6s2.5 6 5 6 2.5-8 5-8"/><circle cx="19.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/>',
  knight: '<path d="M7 20h10M8.5 17l1-5-3-1 2-5 4-2 3 2 2 4-2 2 1 5h-8z"/><circle cx="12" cy="8.5" r="0.8" fill="currentColor" stroke="none"/>',

  // === GBA Legends ===
  pokeball: '<circle cx="12" cy="12" r="8.2"/><path d="M3.8 12h5.5M14.7 12h5.5"/><circle cx="12" cy="12" r="2.6"/>',
  hatCap: '<path d="M4 15.5c1.5-5 5-8.5 11.5-9.5-1 3.5-2.5 7-4 9.5"/><path d="M3 16.5c4-1 10-1 18 0-2 2.5-6 3.5-10 3.5s-6.5-1-8-3.5z"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M18.5 5.5l-1.9 1.9M7.4 16.6l-1.9 1.9"/>',
  crest: '<path d="M12 3l6.5 3.5v6c0 4.5-3 7.5-6.5 8.5-3.5-1-6.5-4-6.5-8.5v-6L12 3z"/><path d="M12 6.8l2 3.8 3.2 1.2-3.2 1.2-2 3.8-2-3.8-3.2-1.2 3.2-1.2 2-3.8z"/>',
  tank: '<rect x="5" y="12" width="14" height="5.5" rx="2.7"/><path d="M8.5 12V8.8h6.5V12M15 9.8h5.5"/><circle cx="8" cy="14.8" r="0.9" fill="currentColor" stroke="none"/><circle cx="12" cy="14.8" r="0.9" fill="currentColor" stroke="none"/><circle cx="16" cy="14.8" r="0.9" fill="currentColor" stroke="none"/>',
  mirror: '<ellipse cx="12" cy="10.5" rx="5.5" ry="7"/><path d="M12 17.5v3.5M9 21h6M9.5 8l3-2.5"/>',
  coins: '<ellipse cx="12" cy="8" rx="6" ry="2.5"/><path d="M6 8v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V8M6 12v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-4"/>',
  saber: '<path d="M6 18l3-3"/><path d="M9 15l9.5-9.5"/><path d="M14 5l5 5" opacity="0.35"/><path d="M4.5 19.5l2.5-2.5"/>',
  chip: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3"/><path d="M10 10h4v4h-4z"/>',
  drill: '<path d="M4.5 19.5L13 5l6.5 6.5-15 8z"/><path d="M8.5 11.5l4.5 4.5M11.2 8.2l5 5"/>',
  turnip: '<path d="M12 20c4 0 6.5-3 6.5-6.5S15.5 8 12 8s-6.5 2-6.5 5.5S8 20 12 20z"/><path d="M12 8c0-3-2-4.5-4-4.5M12 8c0-3 2-4.5 4-4.5M12 8V3.5"/>',
  sprout: '<path d="M12 20v-8"/><path d="M12 12c0-4 3.5-6.5 7.5-6.5 0 4-3 6.5-7.5 6.5z"/><path d="M12 14c0-3.5-3-5.5-6.5-5.5 0 3.5 2.5 5.5 6.5 5.5z"/>',

  // === Sega Legends ===
  ring: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="4"/>',
  bolt: '<path d="M13.5 2.8L4.8 13.5h6.5L10.5 21.2l8.7-10.7h-6.5l.8-7.7z"/>',
  axe: '<path d="M12 20.5V4"/><path d="M12 5.5c3.5 0 6.5 1.2 8 3.5-1.5 2.3-4.5 3.5-8 3.5M12 5.5c-3.5 0-6.5 1.2-8 3.5 1.5 2.3 4.5 3.5 8 3.5"/>',
  claw: '<path d="M5.5 18.5C7 12.5 9.5 8 12 5M10.5 19.5c1.5-6 4-10.5 6.5-13.5M15.5 19.5c1-4 2.5-7.5 4.5-10"/>',
  comet: '<circle cx="16.5" cy="7.5" r="3.2"/><path d="M13.5 9.5L4.5 18.5M14.5 12L7.5 19M11.5 8.5L5 15"/>',
  pen: '<path d="M15.5 4l4.5 4.5-10 10-5 1 1-5 9.5-10.5z"/><path d="M13.5 6l4.5 4.5"/>',
  orbot: '<circle cx="12" cy="12" r="6"/><circle cx="9.8" cy="11" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.2" cy="11" r="1.1" fill="currentColor" stroke="none"/><path d="M9.5 14.5h5M12 6V3.5M4.5 12h1.5M18 12h1.5"/>',
  dolphin: '<path d="M4.5 15.5c2-5.5 6.5-8.5 12-7.5 1.5.3 3 1.5 4 3-2.5-.2-4.5.8-6 2.5s-4 2.5-7 2l-3 2v-2z"/><circle cx="15.5" cy="10.2" r="0.8" fill="currentColor" stroke="none"/>',
  shootingStar: '<path d="M16.5 4l1.4 3 3.1.4-2.3 2.2.6 3.1-2.8-1.5-2.8 1.5.6-3.1L12 7.4l3.1-.4 1.4-3z"/><path d="M10.5 11.5L3.5 18.5M12 14l-5.5 5.5M9 9.5L3.5 15"/>',
  flag: '<path d="M6 20.5V4M6 5h12l-2 4 2 4H6"/><path d="M10 5v8M14 5v8M6 9h10"/>',
  vinyl: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/><path d="M7.5 7.5a6.5 6.5 0 0 1 9 0"/>',
  cowboyHat: '<path d="M7.5 13l1.2-5.5L12 9l3.3-1.5L16.5 13"/><path d="M3 14.5c3-1.2 15-1.2 18 0-1.5 2.5-4.5 3.5-9 3.5s-7.5-1-9-3.5z"/>',

  // === PS1 Legends ===
  dogtag: '<rect x="7.5" y="6" width="9" height="13.5" rx="2.5"/><circle cx="12" cy="9" r="1"/><path d="M12 6V3.5M9.5 13h5M9.5 15.8h3.5"/>',
  biohazard: '<circle cx="12" cy="12" r="2.1"/><path d="M12 9.8A3.8 3.8 0 1 1 15.5 5.5M10 13a3.8 3.8 0 1 1-4.8 4.8M14 13a3.8 3.8 0 1 0 4.8 4.8"/>',
  flashlight: '<path d="M6 17l7.5-7.5M13.5 9.5l3.5-3.5 2 2-3.5 3.5-2-2z"/><path d="M18.5 3.5l2 0M20 6l1.5 1M17 3V1.5"/>',
  busterSword: '<path d="M5.5 18.5l2.5-2.5"/><path d="M8 16L18.5 3.5l2 2L10 18l-2-2z"/><path d="M6.8 14.8l2.4 2.4"/>',
  gunblade: '<path d="M4.5 17.5l3-3 1.5 1.5-2 3.5-2.5-2z"/><path d="M9 13l11-9-1 4-8 7z"/>',
  castle: '<path d="M4 20.5V9.5h3V7h2v2.5h6V7h2v2.5h3v11H4z"/><path d="M10 20.5v-4.5a2 2 0 0 1 4 0v4.5"/><path d="M12 7V3.5M12 3.5l3 1.2-3 1.2"/>',
  wumpa: '<circle cx="12" cy="13.5" r="6"/><path d="M12 7.5c0-2.5 1.8-4 4-4M12 7.5c-1.8-1-3-1.5-4.5-1"/><path d="M9.5 12c.8-1 2.2-1.5 3.5-1.2"/>',
  flame: '<path d="M12 3c2 3.2 5.8 5.2 5.8 10.2a5.8 5.8 0 1 1-11.6 0c0-2.2 1.2-4 2.4-5.2-.1 1.6.8 2.6 1.8 2.6C10.5 8 10.8 5.2 12 3z"/>',
  compass: '<circle cx="12" cy="12" r="8.2"/><path d="M15.8 8.2l-2.3 5.3-5.3 2.3 2.3-5.3 5.3-2.3z"/>',
  skateboard: '<rect x="3.5" y="10.5" width="17" height="3.2" rx="1.6" transform="rotate(-18 12 12)"/><circle cx="8" cy="16.2" r="1.4"/><circle cx="16.5" cy="13.5" r="1.4"/>',
  dino: '<path d="M5 17.5c1-4 3.5-7 7.5-7.5l3-4.5 4 1-1.5 3.2-2.5.5v4.5M8 17.5v-3M14 17.5v-3M5 17.5h12"/>',
  helix: '<path d="M7.5 3.5c0 4 9 4 9 8.5s-9 4.5-9 8.5M16.5 3.5c0 4-9 4-9 8.5s9 4.5 9 8.5M8.5 7.5h7M8.5 16.5h7"/>',
  mecha: '<path d="M7 10l2-5h6l2 5v5l-3 4h-4l-3-4v-5z"/><path d="M9.5 11h5M12 5V2.8M4.5 12h2.5M17 12h2.5"/>',
  net: '<circle cx="15.5" cy="8.5" r="4.8"/><path d="M12.2 11.8L4.5 19.5M13.5 5.5l4.5 4.5M12 7.5l4.5 4.5"/>',
  taser: '<path d="M4 11.5h10l2 3.5H7.5l-1 4H4z"/><path d="M14 11.5l3.5-2.5M15 13.5l4-1M17.5 8l1-1.5"/>',

  // === PS2 & Xbox Legends ===
  blades: '<path d="M5 19L16 6l3-1-1 3L7 21l-2-2zM19 19L8 6 5 5l1 3 11 13 2-2z"/>',
  dualPistols: '<path d="M3 10.5h7v2.5H6.5L5.5 17H3.5l.8-4H3zM21 10.5h-7v2.5h3.5l1 4h2l-.8-4H21z"/><path d="M12 6v2M12 18v2"/>',
  colossus: '<path d="M7 20.5V12l2-7h6l2 7v8.5M9.5 12h5M9.5 16h5M4.5 13h2.5M17 13h2.5"/>',
  snake: '<path d="M6.5 18.5c0-3 4.5-3 4.5-6s-4.5-3-4.5-6a3 3 0 0 1 6 0c0 3 5 3 5 6.5s-3 5.5-6.5 5.5"/>',
  palm: '<path d="M12 20.5V10"/><path d="M12 10c-2-3.5-5.5-4-8-2.5 2 0 4 1 5.5 2.5M12 10c2-3.5 5.5-4 8-2.5-2 0-4 1-5.5 2.5M12 10c0-3.5-1.5-5.5-3.5-6.5M12 10c0-3.5 1.5-5.5 3.5-6.5M7 20.5h10"/>',
  keyblade: '<circle cx="6.5" cy="12" r="3"/><path d="M9.5 12h11M17.5 12v3.5M20 12v2.5M9.5 9v6"/>',
  mask: '<path d="M5 6.5h14v6.5c0 4.5-3.2 7.5-7 8.5-3.8-1-7-4-7-8.5V6.5z"/><path d="M8 11h2.8M13.2 11H16M9.5 16c1.5 1.2 3.5 1.2 5 0"/>',
  blitzOrb: '<circle cx="12" cy="12" r="8"/><path d="M4.5 10c4.5 2.5 10.5 2.5 15 0M4.5 14.5c4.5-2.5 10.5-2.5 15 0M12 4v16"/>',
  plagas: '<circle cx="12" cy="11" r="4"/><path d="M9 14l-3 6M15 14l3 6M12 15v5.5M8.5 9L5 6M15.5 9L19 6"/>',
  schoolCrest: '<path d="M12 3L4.5 6.5v5c0 4.8 3.2 8 7.5 9.5 4.3-1.5 7.5-4.7 7.5-9.5v-5L12 3z"/><path d="M9 10.5h6M9 13.5h4"/>',
  precursor: '<circle cx="12" cy="12" r="7"/><path d="M7.5 9.5c2 2 7 2 9 0M8.5 15c2-1.5 5-1.5 7 0"/>',
  wrench: '<path d="M14.5 4.5a4.5 4.5 0 0 0-5.4 5.9L4.2 15.3a2 2 0 0 0 2.8 2.8l4.9-4.9a4.5 4.5 0 0 0 5.9-5.4L15 10.6l-2.6-2.6 2.1-3.5z"/>',
  raccoonMask: '<path d="M3.5 11.5c2.5-3 6-4 8.5-2 2.5-2 6-1 8.5 2-1 4-4.5 6-8.5 4.2-4 1.8-7.5-.2-8.5-4.2z"/><circle cx="8.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
  flameCar: '<path d="M4 15.5l2-5.5h12l2 5.5v3H4v-3z"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/><path d="M9 7.5c1-2 2-2.5 3-3.5 1 1 2 1.5 3 3.5"/>',
  spartan: '<path d="M6.5 10a5.5 5.5 0 0 1 11 0v4.5L15 18l-3 1.5L9 18l-2.5-3.5V10z"/><path d="M8 11.5h8l-1.5 2.5h-5L8 11.5z"/>',
  haloRing: '<ellipse cx="12" cy="12" rx="9" ry="4.5" transform="rotate(-22 12 12)"/><path d="M6.2 12.2a7 7 0 0 1 11.6-.4" stroke-dasharray="2 2"/>',
  nvg: '<circle cx="7" cy="14" r="2.6"/><circle cx="17" cy="14" r="2.6"/><circle cx="12" cy="9.5" r="2.6"/><path d="M9 12.5l1.4-1.5M15 12.5l-1.4-1.5"/>',
  bullet: '<path d="M6 12c0-2.5 3-3.5 7-3.5h5v7h-5c-4 0-7-1-7-3.5z"/><path d="M15.5 8.5v7M3 10.2h2M3 13.8h2"/>',

  // === Arcade / Fighters / Shmups ===
  hmg: '<path d="M3 11h14l4 1v2l-4 1H11l-2 4H6.5l1.2-4H3z"/><circle cx="12.5" cy="16.5" r="1.8"/>',
  flameFist: '<path d="M7.5 14.5l4-7.5 4 7.5"/><path d="M8 14.5h8v3.5a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-3.5z"/><path d="M12 3v2"/>',
  wolf: '<path d="M5 10l2-5.5 3 2.5h4l3-2.5 2 5.5-2.5 6.5L12 19.5l-4.5-3L5 10z"/><circle cx="9.8" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.2" cy="11.5" r="1" fill="currentColor" stroke="none"/>',
  katana: '<path d="M4.5 19.5l4-4M7.2 13.8l3 3M9.5 14.5L20 4"/><path d="M15 5l4 4" opacity="0.4"/>',
  hyperBurst: '<path d="M12 2.5l2.2 6L20 6l-2.5 5.8L21.5 14l-6 1.5L14 21.5l-4-4.8-5.5 1.8 2.2-5.5-4.2-3.5 6-.5L12 2.5z"/>',
  moonFang: '<path d="M17 4.5a7.5 7.5 0 1 0 2.5 13A6 6 0 0 1 17 4.5z"/><path d="M15.5 10.5l1 2.2 1.2-2"/>',
  twinSwords: '<path d="M5 19l12-12M19 19L7 7M4.5 15.5l4 4M15.5 19.5l4-4"/>',
  ringOut: '<rect x="4" y="6" width="16" height="12" rx="1.5"/><path d="M4 12h16M8 6v12M16 6v12"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3.2v2.4M12 18.4v2.4M3.2 12h2.4M18.4 12h2.4M5.8 5.8l1.7 1.7M16.5 16.5l1.7 1.7M18.2 5.8l-1.7 1.7M7.5 16.5l-1.7 1.7"/>',
  energyWave: '<circle cx="7" cy="12" r="3.2"/><path d="M11.5 9.5a5 5 0 0 1 0 5M14.8 7a8.5 8.5 0 0 1 0 10M18.2 4.5a12 12 0 0 1 0 15"/>',
  cadillac: '<path d="M3 14.5l2.5-4h13l2.5 4v3H3v-3z"/><path d="M7.5 10.5l1.5-2.5h6l1.5 2.5M6.5 17.5h2M15.5 17.5h2"/>',
  pacman: '<path d="M18.5 15.8A7.5 7.5 0 1 1 18.5 8.2L12 12l6.5 3.8z"/><circle cx="12.5" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="19.5" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
  invader: '<path d="M6 9h12v6H6zM4 11h2v3H4zM18 11h2v3h-2zM7.5 6.5l1.5 2.5M16.5 6.5L15 9M8 15v2.5M16 15v2.5"/><circle cx="9.8" cy="11.8" r="0.9" fill="currentColor" stroke="none"/><circle cx="14.2" cy="11.8" r="0.9" fill="currentColor" stroke="none"/>',
  vicViper: '<path d="M3.5 12l6.5-4 10.5 4-10.5 4-6.5-4z"/><path d="M10 8V5.5M10 16v2.5M13.5 12h4"/>',
  forcePod: '<circle cx="15" cy="12" r="4"/><path d="M4 12h7M6 8.5l4 1.5M6 15.5l4-1.5M19 9.5l2-1.5M19 14.5l2 1.5"/>',
  yinYang: '<circle cx="12" cy="12" r="8.2"/><path d="M12 3.8a4.1 4.1 0 0 1 0 8.2 4.1 4.1 0 0 0 0 8.2"/><circle cx="12" cy="7.9" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="16.1" r="1.1"/>',
  basketball: '<circle cx="12" cy="12" r="8.2"/><path d="M3.8 12h16.4M12 3.8v16.4M6.2 6.2a8.5 8.5 0 0 1 0 11.6M17.8 6.2a8.5 8.5 0 0 0 0 11.6"/>',
  soccer: '<circle cx="12" cy="12" r="8.2"/><path d="M12 8.2l3.4 2.5-1.3 4h-4.2l-1.3-4L12 8.2zM12 8.2V3.8M15.4 10.7l4.2-1.2M14.1 14.7l2.5 3.6M9.9 14.7l-2.5 3.6M8.6 10.7l-4.2-1.2"/>',
  puyo: '<circle cx="8.5" cy="14" r="4"/><circle cx="15.5" cy="10" r="4"/><circle cx="7.4" cy="13.2" r="0.8" fill="currentColor" stroke="none"/><circle cx="14.4" cy="9.2" r="0.8" fill="currentColor" stroke="none"/>',

  // === Flash / Nostalgia ===
  fireWater: '<path d="M8.5 5.5c2 2.5 3.5 4.2 3.5 7a3.5 3.5 0 1 1-7 0c0-2.8 1.5-4.5 3.5-7z"/><path d="M16 9.5c1.8 2.2 3 3.8 3 5.8a3 3 0 1 1-6 0c0-2 1.2-3.6 3-5.8z"/>',
  pencilSwirl: '<path d="M4 17c3-4 6 4 9 0s4-6 7-8"/><path d="M14.5 5l4.5 4.5-3 3-4.5-4.5 3-3z"/>',
  smashBall: '<circle cx="12" cy="12" r="8"/><path d="M9.2 4.3v15.4M4.3 14.2h15.4" stroke-width="2"/>',
  dart: '<path d="M4.5 19.5l13-13M13 6.5h4.5V11M4.5 19.5l2.5-5.5M4.5 19.5l5.5-2.5"/>',
  stickman: '<circle cx="12" cy="6" r="2.3"/><path d="M12 8.3v6M7.5 10.8l4.5 1.2 4.5-2.5M12 14.3l-3.5 5.2M12 14.3l3.5 5.2"/>',
  ufo: '<ellipse cx="12" cy="14" rx="8.5" ry="3.2"/><path d="M8 12.2a4 4 0 0 1 8 0"/><path d="M8.5 17.2l-1.5 2.5M12 17.2v3M15.5 17.2l1.5 2.5"/>',
  crossMask: '<circle cx="12" cy="12" r="7.5"/><path d="M12 4.5v15M4.5 12h15"/>',
  chefHat: '<path d="M6.5 14v4.5h11V14"/><path d="M6.5 14a3.2 3.2 0 0 1-.8-6.2A4 4 0 0 1 12 4.5a4 4 0 0 1 6.3 3.3 3.2 3.2 0 0 1-.8 6.2"/>',
  hazardWheel: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 4.5v5M5.5 15.8l4.3-2.5M18.5 15.8l-4.3-2.5"/>',
  chevron: '<path d="M5.5 9l6.5 4.5L18.5 9M5.5 14l6.5 4.5 6.5-4.5M5.5 4.5l6.5 4.5 6.5-4.5"/>',
  cubeSkull: '<rect x="5.5" y="5.5" width="13" height="13" rx="2"/><rect x="8.8" y="9.5" width="2" height="2" fill="currentColor" stroke="none"/><rect x="13.2" y="9.5" width="2" height="2" fill="currentColor" stroke="none"/><path d="M9.5 15h5"/>',
  tunnel: '<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="6.5" y="7" width="11" height="10" rx="1"/><rect x="9.8" y="9.8" width="4.4" height="4.4"/>',
  sled: '<path d="M3 16c4 0 8-1.5 12-5s5-4.5 6-5.5"/><path d="M7.5 11.5l3-3 3 2M6.5 19c4 0 8-1.2 12-4.2"/>',
  spearLaser: '<path d="M4 19L19 4M14 4h5v5M6 12l6 6"/>',
  penguin: '<path d="M12 4c-3.5 0-5.5 3.5-5.5 8.5 0 3.5 1.5 6.5 5.5 6.5s5.5-3 5.5-6.5C17.5 7.5 15.5 4 12 4z"/><circle cx="10.2" cy="8.5" r="0.8" fill="currentColor" stroke="none"/><circle cx="13.8" cy="8.5" r="0.8" fill="currentColor" stroke="none"/><path d="M11 10.5l1 1.2 1-1.2M8.5 19l-1.5 1.5M15.5 19l1.5 1.5"/>',
  cactus: '<path d="M12 20V5a2 2 0 0 1 4 0v15M12 13H9.5A2 2 0 0 1 7.5 11V9.5M16 11h2a2 2 0 0 0 2-2V8M7 20h10"/>',

  // === Mashups & Mastery ===
  belt: '<path d="M4 10h16v3.5H4z"/><path d="M10.5 10v9M13.5 10v9M10.5 14.5l-3.5 4M13.5 14.5l3.5 4"/>',
  book: '<path d="M5 4.5h11a2.5 2.5 0 0 1 2.5 2.5v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5z"/><path d="M5 16.5h13.5M9.5 8.5h5M9.5 11.5h3.5"/>',
  tacticsGrid: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  cassette: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="8.5" cy="11.5" r="1.8"/><circle cx="15.5" cy="11.5" r="1.8"/><path d="M6.5 18l1.2-2.5h8.6L17.5 18"/>',
  cd: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.6"/><path d="M12 3.5v2.2M12 18.3v2.2"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v5M8.5 19.5h7"/>',
  platDiamond: '<path d="M6.5 4.5h11L21 9.5 12 20.5 3 9.5l3.5-5z"/><path d="M3 9.5h18M9 4.5l3 16M15 4.5l-3 16"/>',
  chat: '<path d="M20.5 14.5a2 2 0 0 1-2 2H7.5L3.5 20V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v8.5z"/><path d="M8 9.5h8M8 12.8h5"/>',
  gamepad: '<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M7.2 10.2v3.6M5.4 12h3.6"/><circle cx="15.2" cy="11" r="0.9" fill="currentColor" stroke="none"/><circle cx="17.6" cy="13" r="0.9" fill="currentColor" stroke="none"/>',
  layers: '<path d="M12 3l9 4.8-9 4.8-9-4.8L12 3zM3 12.2l9 4.8 9-4.8M3 16.5l9 4.5 9-4.5"/>',
  shield: '<path d="M12 3l7.5 3v6c0 4.8-3.2 8-7.5 9.5-4.3-1.5-7.5-4.7-7.5-9.5V6L12 3z"/><path d="M8.8 12.2l2.2 2.2 4.5-4.5"/>',
  crown: '<path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z"/>',
  heart: '<path d="M12 20s-7.2-4.5-8.6-9C2 6.8 4.4 4 7.8 4c1.9 0 3.3 1 4.2 2.4C12.9 5 14.3 4 16.2 4c3.4 0 5.8 2.8 4.4 7-1.4 4.5-8.6 9-8.6 9z"/>',
  spark: '<path d="M12 2.8l2.5 6.4L21 12l-6.5 2.8L12 21.2l-2.5-6.4L3 12l6.5-2.8L12 2.8z"/>',
};

const FRAMES: Record<AchFrameStyle, string> = {
  none: '',
  ring: '<circle cx="12" cy="12" r="10.8" opacity="0.28" stroke-width="1.2"/>',
  double: '<circle cx="12" cy="12" r="11" opacity="0.24" stroke-width="1"/><circle cx="12" cy="12" r="9.4" opacity="0.16" stroke-width="0.9" stroke-dasharray="2 2"/>',
  corner: '<path d="M2.5 7V2.5H7M17 2.5h4.5V7M21.5 17v4.5H17M7 21.5H2.5V17" opacity="0.35" stroke-width="1.3"/>',
  diamond: '<path d="M12 1.4L22.6 12 12 22.6 1.4 12 12 1.4z" opacity="0.26" stroke-width="1.15"/>',
  hex: '<path d="M12 1.6l9 5.2v10.4l-9 5.2-9-5.2V6.8l9-5.2z" opacity="0.28" stroke-width="1.15"/>',
  dots: '<circle cx="3" cy="3" r="1" fill="currentColor" stroke="none" opacity="0.45"/><circle cx="21" cy="3" r="1" fill="currentColor" stroke="none" opacity="0.45"/><circle cx="3" cy="21" r="1" fill="currentColor" stroke="none" opacity="0.45"/><circle cx="21" cy="21" r="1" fill="currentColor" stroke="none" opacity="0.45"/>',
  rays: '<path d="M12 1v1.8M12 21.2V23M1 12h1.8M21.2 12H23M4.2 4.2l1.3 1.3M18.5 18.5l1.3 1.3M19.8 4.2l-1.3 1.3M5.5 18.5l-1.3 1.3" opacity="0.32" stroke-width="1.2"/>',
  laurel: '<path d="M5 18.5C2.8 15 2.8 9 5 5.5M19 18.5c2.2-3.5 2.2-9.5 0-13" opacity="0.38" stroke-width="1.3" stroke-dasharray="2.5 2"/>',
  shield: '<path d="M12 1.5l9.5 3.6v6.8c0 5.5-3.8 9-9.5 10.6C6.3 20.9 2.5 17.4 2.5 11.9V5.1L12 1.5z" opacity="0.24" stroke-width="1.15"/>',
};

/**
 * Explicit mapping for ALL 250 achievements in server/trophies.mjs.
 * Every entry resolves to a 100% unique SVG markup string.
 */
export const ACHIEVEMENT_SYMBOL_MAP: Record<string, AchSymbolSpec> = {
  // === Section 1: 10 Core Honors ===
  early_pioneer: { g: 'rocket', f: 'rays' },
  first_room: { g: 'plug', f: 'ring' },
  coop_regular: { g: 'network', f: 'hex' },
  marathon: { g: 'stopwatch', f: 'double' },
  multi_console: { g: 'consoleGrid', f: 'corner' },
  forum_voice: { g: 'megaphone', f: 'dots' },
  bug_hunter: { g: 'bugTarget', f: 'diamond' },
  social_circle: { g: 'squad', f: 'ring' },
  two_fa_guard: { g: 'shieldLock', f: 'hex' },
  supporter: { g: 'coffee', f: 'laurel' },

  // === Section 2: 25 Gameplay, Skill & Live-RAM Challenges ===
  sk_konami: { g: 'konamiPad', f: 'rays' },
  sk_zero_save: { g: 'noSave', f: 'shield' },
  sk_clutch_save: { g: 'rewind', f: 'ring' },
  sk_one_credit: { g: 'coin1up', f: 'double' },
  sk_button_masher: { g: 'rapidTap', f: 'rays' },
  sk_pure_gamepad: { g: 'gamepad', f: 'laurel' },
  sk_keyboard_warrior: { g: 'keyboard', f: 'corner' },
  sk_pocket_glass: { g: 'touchScreen', f: 'dots' },
  sk_contra_s2: { g: 'rifle', f: 'corner', b: 'S2' },
  sk_contra_s3: { g: 'rifle', f: 'hex', b: 'S3' },
  sk_contra_s5: { g: 'rifle', f: 'diamond', b: 'S5' },
  sk_contra_s8: { g: 'rifle', f: 'laurel', b: 'S8' },
  sk_contra_20k: { g: 'starCross', f: 'rays', b: '20K' },
  sk_mario_w2: { g: 'mushroom', f: 'corner', b: 'W2' },
  sk_mario_w4: { g: 'mushroom', f: 'hex', b: 'W4' },
  sk_mario_w8: { g: 'mushroom', f: 'laurel', b: 'W8' },
  sk_mario_50k: { g: 'coin1up', f: 'rays', b: '50K' },
  sk_tetris_25k: { g: 'tetromino', f: 'double', b: '25K' },
  sk_gold_split: { g: 'goldSplit', f: 'rays' },
  sk_pb_shattered: { g: 'pbCrown', f: 'laurel' },
  sk_low_ping: { g: 'lowPing', f: 'ring' },
  sk_high_ping: { g: 'oceanWave', f: 'dots' },
  sk_couch_duo: { g: 'duoPad', f: 'ring' },
  sk_spectate_3m: { g: 'binoculars', f: 'corner' },
  sk_winter_shovel: { g: 'shovel', f: 'rays' },

  // === Section 3: 25 Secrets & Features ===
  sec_midnight: { g: 'moon', f: 'ring' },
  sec_sunday: { g: 'sunrise', f: 'rays' },
  sec_friday: { g: 'fridayNeon', f: 'corner' },
  sec_console_wars: { g: 'handshake', f: 'hex' },
  sec_time_warp: { g: 'timeWarp', f: 'double' },
  sec_crt_nostalgic: { g: 'crtTv', f: 'corner' },
  sec_cinema: { g: 'film', f: 'dots' },
  sec_tv_lounge: { g: 'tvStand', f: 'ring' },
  sec_sakura: { g: 'sakura', f: 'ring' },
  sec_neon_core: { g: 'atom', f: 'rays' },
  sec_custom_intro: { g: 'clapper', f: 'corner' },
  sec_remote_play: { g: 'castScreen', f: 'hex' },
  sec_tourn_join: { g: 'bracket', f: 'ring' },
  sec_tourn_host: { g: 'bracket', f: 'laurel' },
  sec_ra_hunter: { g: 'raMedal', f: 'double' },
  sec_screenshot: { g: 'camera', f: 'corner' },
  sec_clip: { g: 'reelCam', f: 'dots' },
  sec_relay_ghost: { g: 'ghost', f: 'shield' },
  sec_direct_wire: { g: 'cable', f: 'hex' },
  sec_polyglot: { g: 'globe', f: 'ring' },
  sec_style_icon: { g: 'palette', f: 'rays' },
  sec_gif_wizard: { g: 'gifFrame', f: 'double' },
  sec_station_arch: { g: 'folderScan', f: 'corner' },
  sec_steam_bridge: { g: 'steamGear', f: 'hex' },
  sec_relay_pioneer: { g: 'keyLink', f: 'diamond' },

  // === Section 4A: 20 NES Legends ===
  g_nes_contra: { g: 'rifle', f: 'none' },
  g_nes_superc: { g: 'rifle', f: 'ring', b: 'SC' },
  g_nes_smb1: { g: 'mushroom', f: 'none', b: '1' },
  g_nes_smb3: { g: 'leaf', f: 'none', b: '3' },
  g_nes_zelda: { g: 'triforce', f: 'shield' },
  g_nes_megaman: { g: 'helmet', f: 'hex' },
  g_nes_castlevania: { g: 'bat', f: 'diamond' },
  g_nes_metroid: { g: 'metroid', f: 'ring' },
  g_nes_ninjagaiden: { g: 'shuriken', f: 'rays' },
  g_nes_punchout: { g: 'glove', f: 'ring' },
  g_nes_ducktales: { g: 'moonCoin', f: 'dots' },
  g_nes_doubledragon: { g: 'dragon', f: 'corner' },
  g_nes_battletoads: { g: 'fist', f: 'rays' },
  g_nes_rivercity: { g: 'fist', f: 'dots' },
  g_nes_kirby: { g: 'puffball', f: 'ring' },
  g_nes_excitebike: { g: 'moto', f: 'corner' },
  g_nes_balloon: { g: 'balloon', f: 'dots' },
  g_nes_tetris: { g: 'tetromino', f: 'corner' },
  g_nes_bomberman: { g: 'bomb', f: 'rays' },
  g_nes_bubble: { g: 'bubble', f: 'ring' },

  // === Section 4B: 20 SNES Legends ===
  g_snes_smw: { g: 'mushroom', f: 'double', b: 'W' },
  g_snes_yoshi: { g: 'egg', f: 'dots' },
  g_snes_dkc: { g: 'barrel', f: 'corner' },
  g_snes_alttp: { g: 'triforce', f: 'rays' },
  g_snes_smetroid: { g: 'metroid', f: 'double' },
  g_snes_chrono: { g: 'timeWarp', f: 'rays' },
  g_snes_ff6: { g: 'crystal', f: 'diamond' },
  g_snes_earthbound: { g: 'starCross', f: 'ring' },
  g_snes_mana: { g: 'sword', f: 'laurel' },
  g_snes_smk: { g: 'wheel', f: 'ring' },
  g_snes_fzero: { g: 'jet', f: 'hex' },
  g_snes_starfox: { g: 'jet', f: 'rays' },
  g_snes_mmx: { g: 'helmet', f: 'diamond', b: 'X' },
  g_snes_scv4: { g: 'whip', f: 'corner' },
  g_snes_contra3: { g: 'rifle', f: 'double', b: '3' },
  g_snes_sf2: { g: 'flameFist', f: 'hex' },
  g_snes_mk2: { g: 'skull', f: 'diamond' },
  g_snes_tmnt4: { g: 'shell', f: 'ring' },
  g_snes_ewj: { g: 'worm', f: 'dots' },
  g_snes_sgg: { g: 'knight', f: 'shield' },

  // === Section 4C: 20 GBA & Handheld Legends ===
  g_gba_poke_rse: { g: 'pokeball', f: 'hex' },
  g_gba_poke_frlg: { g: 'pokeball', f: 'rays' },
  g_gba_minish: { g: 'hatCap', f: 'ring' },
  g_gba_mfusion: { g: 'metroid', f: 'hex' },
  g_gba_gsun: { g: 'sun', f: 'laurel' },
  g_gba_fe: { g: 'crest', f: 'shield' },
  g_gba_awars: { g: 'tank', f: 'corner' },
  g_gba_kirby: { g: 'mirror', f: 'ring' },
  g_gba_wario: { g: 'coins', f: 'dots' },
  g_gba_mmz: { g: 'saber', f: 'diamond' },
  g_gba_mmbn: { g: 'chip', f: 'hex' },
  g_gba_aria: { g: 'bat', f: 'double' },
  g_gba_sonicadv: { g: 'ring', f: 'rays' },
  g_gba_mlss: { g: 'mushroom', f: 'hex', b: '+' },
  g_gba_mksc: { g: 'wheel', f: 'corner' },
  g_gba_ffta: { g: 'tacticsGrid', f: 'shield' },
  g_gba_mother3: { g: 'sprout', f: 'ring' },
  g_gba_hmoon: { g: 'turnip', f: 'dots' },
  g_gba_msadv: { g: 'hmg', f: 'corner' },
  g_gba_drill: { g: 'drill', f: 'hex' },

  // === Section 4D: 20 Sega Mega Drive / Genesis Legends ===
  g_sega_sonic1: { g: 'ring', f: 'none', b: '1' },
  g_sega_sonic2: { g: 'bolt', f: 'ring', b: '2' },
  g_sega_sonic3: { g: 'ring', f: 'rays', b: '3' },
  g_sega_sor1: { g: 'fist', f: 'hex', b: '1' },
  g_sega_sor2: { g: 'fist', f: 'corner', b: '2' },
  g_sega_gunstar: { g: 'starCross', f: 'hex' },
  g_sega_shinobi: { g: 'shuriken', f: 'ring' },
  g_sega_gaxe: { g: 'axe', f: 'shield' },
  g_sega_altered: { g: 'claw', f: 'diamond' },
  g_sega_pstar: { g: 'comet', f: 'double' },
  g_sega_sforce: { g: 'knight', f: 'hex' },
  g_sega_comix: { g: 'pen', f: 'corner' },
  g_sega_vector: { g: 'orbot', f: 'hex' },
  g_sega_ecco: { g: 'dolphin', f: 'ring' },
  g_sega_ristar: { g: 'shootingStar', f: 'dots' },
  g_sega_outrun: { g: 'flag', f: 'corner' },
  g_sega_hardcorps: { g: 'rifle', f: 'hex', b: 'HC' },
  g_sega_bloodlines: { g: 'whip', f: 'diamond' },
  g_sega_toejam: { g: 'vinyl', f: 'dots' },
  g_sega_sunset: { g: 'cowboyHat', f: 'ring' },

  // === Section 4E: 20 PlayStation 1 Legends ===
  g_ps1_mgs: { g: 'dogtag', f: 'shield' },
  g_ps1_re: { g: 'biohazard', f: 'ring' },
  g_ps1_sh: { g: 'flashlight', f: 'corner' },
  g_ps1_ff7: { g: 'busterSword', f: 'hex' },
  g_ps1_ff89: { g: 'gunblade', f: 'diamond' },
  g_ps1_sotn: { g: 'castle', f: 'laurel' },
  g_ps1_tekken: { g: 'glove', f: 'hex', b: '3' },
  g_ps1_crash: { g: 'wumpa', f: 'ring' },
  g_ps1_ctr: { g: 'wheel', f: 'diamond' },
  g_ps1_spyro: { g: 'flame', f: 'hex' },
  g_ps1_tomb: { g: 'compass', f: 'corner' },
  g_ps1_gt: { g: 'flag', f: 'ring' },
  g_ps1_thps: { g: 'skateboard', f: 'dots' },
  g_ps1_dino: { g: 'dino', f: 'corner' },
  g_ps1_peve: { g: 'helix', f: 'diamond' },
  g_ps1_ccross: { g: 'flame', f: 'double' },
  g_ps1_xeno: { g: 'mecha', f: 'hex' },
  g_ps1_suikoden: { g: 'starCross', f: 'laurel', b: '108' },
  g_ps1_ape: { g: 'net', f: 'ring' },
  g_ps1_syphon: { g: 'taser', f: 'shield' },

  // === Section 4F: 20 PlayStation 2 & Original Xbox Legends ===
  g_ps2_gow: { g: 'blades', f: 'shield' },
  g_ps2_dmc: { g: 'dualPistols', f: 'diamond' },
  g_ps2_sotc: { g: 'colossus', f: 'laurel' },
  g_ps2_mgs23: { g: 'snake', f: 'laurel' },
  g_ps2_gta: { g: 'palm', f: 'corner' },
  g_ps2_kh: { g: 'keyblade', f: 'rays' },
  g_ps2_persona: { g: 'mask', f: 'diamond' },
  g_ps2_ffx: { g: 'blitzOrb', f: 'ring' },
  g_ps2_re4: { g: 'plagas', f: 'hex' },
  g_ps2_sh23: { g: 'flashlight', f: 'double' },
  g_ps2_bully: { g: 'schoolCrest', f: 'shield' },
  g_ps2_jak: { g: 'precursor', f: 'ring' },
  g_ps2_ratchet: { g: 'wrench', f: 'hex' },
  g_ps2_sly: { g: 'raccoonMask', f: 'corner' },
  g_ps2_burnout: { g: 'flameCar', f: 'rays' },
  g_ps2_nfs: { g: 'flameCar', f: 'corner' },
  g_xbox_halo1: { g: 'spartan', f: 'shield', b: '1' },
  g_xbox_halo2: { g: 'haloRing', f: 'double', b: '2' },
  g_xbox_splinter: { g: 'nvg', f: 'hex' },
  g_xbox_maxpayne: { g: 'bullet', f: 'corner' },

  // === Section 4G: 20 Arcade, Fighters & Shmups Legends ===
  g_arc_mslug: { g: 'hmg', f: 'rays' },
  g_arc_kof: { g: 'flameFist', f: 'diamond' },
  g_arc_ffury: { g: 'wolf', f: 'ring' },
  g_arc_samsho: { g: 'katana', f: 'corner' },
  g_arc_mvc: { g: 'hyperBurst', f: 'rays' },
  g_arc_darkstalkers: { g: 'moonFang', f: 'diamond' },
  g_arc_soulcalibur: { g: 'twinSwords', f: 'shield' },
  g_arc_3dfight: { g: 'ringOut', f: 'corner' },
  g_arc_gg: { g: 'gear', f: 'double' },
  g_arc_dbz: { g: 'energyWave', f: 'rays' },
  g_arc_ffight: { g: 'glove', f: 'corner' },
  g_arc_cadillacs: { g: 'cadillac', f: 'hex' },
  g_arc_pacman: { g: 'pacman', f: 'ring' },
  g_arc_galaga: { g: 'invader', f: 'dots' },
  g_arc_gradius: { g: 'vicViper', f: 'corner' },
  g_arc_rtype: { g: 'forcePod', f: 'hex' },
  g_arc_shmup: { g: 'yinYang', f: 'double' },
  g_arc_nbajam: { g: 'basketball', f: 'rays' },
  g_arc_soccer: { g: 'soccer', f: 'ring' },
  g_arc_puyo: { g: 'puyo', f: 'dots' },

  // === Section 4H: 20 Flash Web & Indie Nostalgia ===
  g_fl_gunmayhem: { g: 'dualPistols', f: 'corner' },
  g_fl_fireboy: { g: 'fireWater', f: 'ring' },
  g_fl_fancypants: { g: 'pencilSwirl', f: 'dots' },
  g_fl_ssf: { g: 'smashBall', f: 'hex' },
  g_fl_bloons: { g: 'dart', f: 'ring' },
  g_fl_henry: { g: 'stickman', f: 'corner' },
  g_fl_alien: { g: 'ufo', f: 'rays' },
  g_fl_madness: { g: 'crossMask', f: 'diamond' },
  g_fl_electric: { g: 'bolt', f: 'diamond' },
  g_fl_papas: { g: 'chefHat', f: 'dots' },
  g_fl_happy: { g: 'hazardWheel', f: 'corner' },
  g_fl_sfh: { g: 'chevron', f: 'shield' },
  g_fl_boxhead: { g: 'cubeSkull', f: 'corner' },
  g_fl_run: { g: 'tunnel', f: 'dots' },
  g_fl_linerider: { g: 'sled', f: 'ring' },
  g_fl_ageofwar: { g: 'spearLaser', f: 'hex' },
  g_fl_swords: { g: 'twinSwords', f: 'laurel' },
  g_fl_learntofly: { g: 'penguin', f: 'ring' },
  g_fl_cactus: { g: 'cactus', f: 'corner' },
  g_fl_coop5: { g: 'squad', f: 'laurel', b: '5' },

  // === Section 5: 30 Thematic Genre Mashups & Capstone Honors ===
  m_dojo_regular: { g: 'belt', f: 'ring' },
  m_fighting_legend: { g: 'belt', f: 'laurel' },
  m_brawler_bro: { g: 'fist', f: 'double' },
  m_rungun_trio: { g: 'hmg', f: 'hex', b: '3' },
  m_platformer_hof: { g: 'starCross', f: 'double' },
  m_jrpg_odyssey: { g: 'book', f: 'laurel' },
  m_nightmare_fuel: { g: 'biohazard', f: 'double' },
  m_tactical_mind: { g: 'tacticsGrid', f: 'hex' },
  m_speed_drift: { g: 'wheel', f: 'laurel' },
  m_ace_squadron: { g: 'vicViper', f: 'laurel' },
  m_puzzle_brainiac: { g: 'tetromino', f: 'diamond' },
  m_flash_historian: { g: 'bolt', f: 'laurel' },
  m_nintendo_trifecta: { g: 'triforce', f: 'double', b: '3' },
  m_blast_processor: { g: 'ring', f: 'double', b: '16' },
  m_ps_legacy: { g: 'cd', f: 'hex', b: 'PS' },
  m_era_80s: { g: 'cassette', f: 'ring', b: '80' },
  m_era_90s: { g: 'cd', f: 'rays', b: '90' },
  m_era_2000s: { g: 'cd', f: 'double', b: '00' },
  m_genre_hopper: { g: 'layers', f: 'laurel' },
  m_coop_specialist: { g: 'duoPad', f: 'laurel' },
  m_master_host: { g: 'crown', f: 'hex' },
  m_century_club: { g: 'trophy', f: 'corner', b: '100' },
  m_all_nighter: { g: 'moon', f: 'laurel' },
  m_all_systems: { g: 'consoleGrid', f: 'laurel' },
  m_whisper_net: { g: 'chat', f: 'ring' },
  m_quarter_century: { g: 'trophy', f: 'ring', b: '25' },
  m_halfway_club: { g: 'trophy', f: 'hex', b: '125' },
  m_grand_comp: { g: 'trophy', f: 'double', b: '200' },
  m_plat_hunter: { g: 'platDiamond', f: 'rays', b: '5P' },
  m_ultimate_legend: { g: 'platDiamond', f: 'laurel', b: '240' },
};

const FALLBACK_BY_ICON: Record<string, string> = {
  spark: 'spark',
  gamepad: 'gamepad',
  layers: 'layers',
  clock: 'stopwatch',
  cpu: 'chip',
  chat: 'chat',
  bug: 'bugTarget',
  friends: 'squad',
  shield: 'shield',
  coffee: 'coffee',
};

export const ACHIEVEMENT_SYMBOL_IDS: string[] = Object.keys(ACHIEVEMENT_SYMBOL_MAP);

function renderBadge(label: string): string {
  const safe = label.replace(/[^A-Z0-9+]/gi, '').slice(0, 3);
  if (!safe) return '';
  const w = safe.length <= 1 ? 8 : safe.length === 2 ? 10.5 : 12.6;
  const x = 23.2 - w;
  return (
    `<rect x="${x.toFixed(1)}" y="15.2" width="${w.toFixed(1)}" height="7.6" rx="2.1" fill="#141210" stroke="currentColor" stroke-width="1"/>` +
    `<text x="${(x + w / 2).toFixed(1)}" y="20.7" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="5" font-weight="800" fill="currentColor" stroke="none">${safe}</text>`
  );
}

/**
 * Renders a crisp, unique 24x24 inline SVG emblem for an achievement ID.
 * Falls back cleanly to a generic geometric icon only for unknown IDs.
 */
export function renderAchievementSymbol(id: string, fallbackIcon?: string, size = 20): string {
  const spec = ACHIEVEMENT_SYMBOL_MAP[id];
  const glyphKey = spec?.g || FALLBACK_BY_ICON[String(fallbackIcon || '')] || 'trophy';
  const glyphBody = GLYPHS[glyphKey] || GLYPHS.trophy;
  const frameBody = spec?.f ? FRAMES[spec.f] || '' : '';
  const badgeBody = spec?.b ? renderBadge(spec.b) : '';
  const s = Math.max(10, Math.min(96, Math.round(Number(size) || 20)));
  const inner = frameBody
    ? `<g transform="translate(12 12) scale(0.76) translate(-12 -12)">${glyphBody}</g>`
    : glyphBody;
  return `<svg class="ach-sym" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${frameBody}${inner}${badgeBody}</svg>`;
}
