/**
 * Anonymous presence heartbeat so the website "online" counter reflects real app sessions
 * (one per signed-in account, otherwise one per install) instead of NAT-merged IPs.
 */
const CLIENT_ID_KEY = 'mrtcade.clientId.v1';

export function getClientId(): string {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY) || '';
    if (!/^[A-Za-z0-9_-]{16,48}$/.test(id)) {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

export function detectPlatform(): string {
  const w = window as any;
  if (w.__TAURI__ || w.__TAURI_INTERNALS__) return 'rust';
  if (w.Capacitor?.isNativePlatform?.()) return 'android';
  if (new URLSearchParams(window.location.search).get('mode') === 'exe') return 'windows';
  return 'web';
}

let timer: number | null = null;

export function startPresence(getBase: () => string, getToken: () => string): void {
  if (timer !== null) return;
  const beat = () => {
    if (document.visibilityState === 'hidden') return;
    const base = (getBase() || '').replace(/\/+$/, '');
    if (!base) return;
    void fetch(`${base}/api/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: getClientId(), platform: detectPlatform(), authToken: getToken() || undefined }),
      cache: 'no-store',
    }).catch(() => {});
  };
  beat();
  timer = window.setInterval(beat, 25000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') beat();
  });
}
