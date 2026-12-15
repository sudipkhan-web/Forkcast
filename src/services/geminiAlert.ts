import { sendAlertEmail } from './feedbackServer';

/**
 * Emails the founder (once per 24 hours per server instance) when Gemini refuses
 * calls because prepaid credits or the monthly spend cap ran out. Without this,
 * voice and recipes just stop for every user and nobody notices.
 *
 * Only billing/quota-type errors count. A plain per-minute rate limit (HTTP 429)
 * is NOT an alert.
 */
const BILLING_ERROR = /prepay|credits? (are |is )?(depleted|exhausted)|depleted|spend cap|spending cap|billing|exceeded your current quota|quota exceeded|free.?tier/i;
const DAY_MS = 24 * 60 * 60 * 1000;
let lastAlertAt = 0;

export function isGeminiBillingError(err: unknown): boolean {
  const text = [
    (err as any)?.message,
    (err as any)?.error?.message,
    (err as any)?.statusText,
    typeof err === 'string' ? err : '',
  ].filter(Boolean).join(' ');
  return BILLING_ERROR.test(text);
}

/**
 * The key itself rejected (deleted, revoked, cut short, or an old-format key Google no longer accepts).
 * In Dec 2026 this silently broke voice for weeks while recipes fell back to the built-in ones.
 */
const KEY_ERROR = /API_KEY_INVALID|ACCESS_TOKEN_TYPE_UNSUPPORTED|API key not valid|API key expired|API_KEY_SERVICE_BLOCKED/i;
let lastKeyAlertAt = 0;

export function isGeminiKeyError(err: unknown): boolean {
  const text = [
    (err as any)?.message,
    (err as any)?.error?.message,
    typeof err === 'string' ? err : '',
  ].filter(Boolean).join(' ');
  return KEY_ERROR.test(text);
}

function notifyIfGeminiKeyError(err: unknown, now: number): boolean {
  if (!isGeminiKeyError(err)) return false;
  if (now - lastKeyAlertAt < DAY_MS) return true;
  lastKeyAlertAt = now;
  const detail = String((err as any)?.message || err).slice(0, 600);
  void sendAlertEmail(
    '[Kondivore alert] Google rejected the Gemini API key',
    [
      'Gemini refused a request because the API key is not valid. Until this is fixed, voice and recipe generation fail for all users, and recipes silently fall back to the built-in ones.',
      '',
      'What to do:',
      '1. Open https://aistudio.google.com/apikey, click Create API key, open the new key and use Copy key (the list shows a shortened key that will not work).',
      '2. In AI Studio, open the Kondivore app, Settings, Secrets, and paste it into GEMINI_API_KEY.',
      '3. Republish, then test voice once.',
      '',
      `Time: ${new Date(now).toISOString()}`,
      `Error: ${detail}`,
      '',
      'You get at most one of these emails per day.',
    ].join('\n'),
  );
  return true;
}

/** Emails on billing/credit errors and on a rejected API key (each at most once a day). */
export function notifyIfGeminiBillingError(err: unknown, now = Date.now()): boolean {
  if (notifyIfGeminiKeyError(err, now)) return true;
  if (!isGeminiBillingError(err)) return false;
  if (now - lastAlertAt < DAY_MS) return true;
  lastAlertAt = now;
  const detail = String((err as any)?.message || err).slice(0, 600);
  void sendAlertEmail(
    '[Kondivore alert] Gemini AI stopped working (spend cap or credits)',
    [
      'Gemini refused a request because the prepaid credits or the monthly spend cap ran out.',
      'Until this is fixed, voice and recipe generation fail for all users, and recipes silently fall back to the built-in ones.',
      '',
      'What to do:',
      '1. Open ai.studio, project ChefsPlate, Spend page.',
      '2. Raise the monthly spend cap ("Edit spend cap") or top up credits. The cap resets on the 1st of each month (PST).',
      '',
      `Time: ${new Date(now).toISOString()}`,
      `Error: ${detail}`,
      '',
      'You get at most one of these emails per day.',
    ].join('\n'),
  );
  return true;
}
