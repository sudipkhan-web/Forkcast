import { auth } from '../firebase';

/** Fired on window (detail: AiPause) when the monthly or daily usage limit pauses AI. */
export const AI_PAUSED_EVENT = 'ai-paused';

export interface AiPause {
  code: 'free_limit_reached' | 'daily_ceiling';
  message: string;
  /** True for recipe pictures, which load by themselves: they must not bring back a banner the user closed. */
  background?: boolean;
}

const STILL_WORKS = 'Your saved recipes, pantry and plans still work';

export function monthlyPause(resetsOn?: string): AiPause {
  const back = resetsOn
    ? new Date(`${resetsOn}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    : 'the 1st of next month';
  return { code: 'free_limit_reached', message: `You've reached this month's AI limit. ${STILL_WORKS}, and new AI recipes, photos and voice are back on ${back}.` };
}
const DAILY_PAUSE: AiPause = {
  code: 'daily_ceiling',
  message: `The AI is taking a break until tomorrow. ${STILL_WORKS} in the meantime.`,
};

/** Thrown by apiFetch when a usage limit refused the call. Its message is written for the user. */
export class UsageLimitError extends Error {
  /** bannerShown: the monthly or daily banner already tells the user, so no extra message is needed. */
  constructor(message: string, public readonly bannerShown = false) {
    super(message);
  }
}

/**
 * fetch() for our own /api endpoints.
 * Attaches the signed-in user's Firebase ID token so the server can verify
 * who is calling. The server rejects AI requests without a valid token.
 * If a usage limit refuses the call, it throws UsageLimitError; for the monthly and daily
 * limits it also fires AI_PAUSED_EVENT so the app can show a banner.
 */
/** Give up on our own API after this long so the UI never shows an endless spinner. */
export const API_TIMEOUT_MS = 120_000;

export async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  const timeout = AbortSignal.timeout(API_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  const res = await fetch(url, { ...init, headers, signal });
  if (res.status === 402 || res.status === 429 || res.status === 503) {
    const body = await res.clone().json().catch(() => ({}));
    if (body?.code === 'too_many_requests') throw new UsageLimitError(body.error);
    const pause = body?.code === 'free_limit_reached' ? monthlyPause(body.resetsOn) : body?.code === 'daily_ceiling' ? DAILY_PAUSE : null;
    if (pause) {
      window.dispatchEvent(new CustomEvent(AI_PAUSED_EVENT, { detail: { ...pause, background: url.endsWith('/generate-image') } }));
      throw new UsageLimitError(pause.message, true);
    }
  }
  return res;
}
