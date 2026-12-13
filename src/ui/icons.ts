/**
 * Custom geometric SVG icon library for mrtcade UI (zero OS emojis).
 * All icons share a 24x24 viewBox, 1.75px stroke weight, and currentColor inheritance.
 */

export type IconName =
  | 'close'
  | 'lock'
  | 'eye'
  | 'user'
  | 'users'
  | 'volume-on'
  | 'volume-mute'
  | 'star-fill'
  | 'star-outline'
  | 'shuffle'
  | 'bolt'
  | 'disc'
  | 'knight'
  | 'crown'
  | 'heart'
  | 'omega'
  | 'arcade'
  | 'key'
  | 'server'
  | 'sparkles'
  | 'play'
  | 'gamepad'
  | 'trophy'
  | 'folder'
  | 'download'
  | 'plus'
  | 'trash'
  | 'refresh'
  | 'upload'
  | 'chevron-right'
  | 'chevron-left'
  | 'check'
  | 'ps-cross'
  | 'ps-circle'
  | 'ps-square'
  | 'ps-triangle';

const ICON_BODY: Record<IconName, string> = {
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
  eye: '<path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 19.5a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9.5" r="2.5"/><path d="M16.5 14.5a5 5 0 0 1 5 5"/>',
  'volume-on': '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  'volume-mute': '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M16 9l5 6M21 9l-5 6"/>',
  'star-fill': '<path fill="currentColor" stroke="currentColor" d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.4 6.8 19.2l1-5.8-4.2-4.1 5.8-.8L12 3.2z"/>',
  'star-outline': '<path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.4 6.8 19.2l1-5.8-4.2-4.1 5.8-.8L12 3.2z"/>',
  shuffle: '<path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/>',
  bolt: '<path d="M13 2L4.5 13.5H12L11 22l8.5-11.5H12L13 2z"/>',
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3"/>',
  knight: '<path d="M7 20h10M8 17l1-5-3-1 2-5 4-2 3 2 2 4-2 2 1 5H8z"/><circle cx="12" cy="8.5" r="0.8" fill="currentColor"/>',
  crown: '<path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z"/>',
  heart: '<path d="M12 20.2s-7.5-4.7-9-9.4C1.9 7.2 4.4 4.2 7.8 4.2c1.9 0 3.3 1 4.2 2.4.9-1.4 2.3-2.4 4.2-2.4 3.4 0 5.9 3 4.8 6.6-1.5 4.7-9 9.4-9 9.4z"/>',
  omega: '<path d="M4 19h5v-2a7 7 0 1 1 6 0v2h5"/>',
  arcade: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><rect x="7" y="6" width="10" height="7" rx="1"/><circle cx="9.5" cy="16.5" r="1.1" fill="currentColor"/><path d="M13.5 16.5h3"/>',
  key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M17 12v3M20 12v2.5"/>',
  server: '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><circle cx="7" cy="7" r="1" fill="currentColor"/><circle cx="7" cy="17" r="1" fill="currentColor"/><path d="M11 7h6M11 17h6"/>',
  sparkles: '<path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3z"/><path d="M19 3l.7 2.1L21.8 5.8l-2.1.7L19 8.6l-.7-2.1-2.1-.7 2.1-.7L19 3z"/>',
  play: '<path fill="currentColor" stroke="none" d="M7 5.5v13l11-6.5L7 5.5z"/>',
  gamepad: '<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M7.5 10v4M5.5 12h4"/><circle cx="15.5" cy="11" r="0.9" fill="currentColor"/><circle cx="17.5" cy="13" r="0.9" fill="currentColor"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v5M8.5 19h7"/>',
  folder: '<path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H10l2 2.5h6.5A2.5 2.5 0 0 1 21 9v8.5A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-11z"/>',
  download: '<path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 19h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.1 5.4"/><path d="M20 4v7h-7"/>',
  upload: '<path d="M12 15V3m0 0l-4 4m4-4l4 4"/><path d="M4 19h16"/>',
  'chevron-right': '<path d="M9 6l6 6-6 6"/>',
  'chevron-left': '<path d="M15 6l-6 6 6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  'ps-cross': '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  'ps-circle': '<circle cx="12" cy="12" r="7"/>',
  'ps-square': '<rect x="5.5" y="5.5" width="13" height="13" rx="1.5"/>',
  'ps-triangle': '<path d="M12 5l7.5 13h-15L12 5z"/>',
};

export function svgIcon(name: IconName, className = 'i', size?: number): string {
  const body = ICON_BODY[name] || ICON_BODY.sparkles;
  const dim = size ? ` width="${size}" height="${size}"` : '';
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${dim}>${body}</svg>`;
}

export function avatarIconName(id: string): IconName {
  switch (id) {
    case 'bolt': return 'bolt';
    case 'disc': return 'disc';
    case 'star': return 'star-fill';
    case 'knight': return 'knight';
    case 'crown': return 'crown';
    case 'heart': return 'heart';
    case 'omega': return 'omega';
    default: return 'arcade';
  }
}
