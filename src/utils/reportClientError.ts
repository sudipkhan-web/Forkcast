import { apiFetch } from './apiFetch';

/** Max reports per page load, so an error loop cannot spam the server. */
const MAX_PER_LOAD = 3;
let sent = 0;

/**
 * Vite's live-reload client rejects with exactly this when its socket can't connect, which is normal
 * in the AI Studio preview. That client only exists on the development server, so nothing is ignored
 * in the published build, and the app's own voice errors never use this text.
 */
export function isDevServerNoise(message: string, isDev: boolean): boolean {
  return isDev && message === 'WebSocket closed without opened.';
}

/** Tells the server the app crashed (message, screen, version only; no personal data). Never throws. */
export function reportClientError(message: unknown): void {
  if (sent >= MAX_PER_LOAD) return;
  try {
    const text = String((message as any)?.message || message || 'unknown');
    if (isDevServerNoise(text, Boolean((import.meta as any).env?.DEV))) return;
    sent++;
    void apiFetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text.slice(0, 300),
        screen: window.location.pathname + window.location.hash,
        version: (import.meta as any).env?.VITE_APP_VERSION || 'dev',
      }),
    }).catch(() => {});
  } catch {
    // reporting must never break the app
  }
}
