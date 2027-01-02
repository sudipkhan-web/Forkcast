import { useEffect, useState } from 'react';
import { apiFetch, AI_PAUSED_EVENT, monthlyPause, type AiPause } from '../utils/apiFetch';

/**
 * Whether AI is paused for the signed-in user by a usage limit. Checked once on sign-in
 * (GET /api/usage) and set whenever an API call is refused because of the monthly or daily limit.
 */
export function useAiPause(userId: string | null | undefined): AiPause | null {
  const [pause, setPause] = useState<AiPause | null>(null);

  useEffect(() => {
    setPause(null);
    if (!userId) return;
    let cancelled = false;
    apiFetch('/api/usage')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.locked) setPause(monthlyPause(data.resetsOn));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    const onPause = (e: Event) => {
      const next = (e as CustomEvent<AiPause>).detail;
      setPause((prev) => (prev && next.background ? prev : next));
    };
    window.addEventListener(AI_PAUSED_EVENT, onPause);
    return () => window.removeEventListener(AI_PAUSED_EVENT, onPause);
  }, []);

  return pause;
}
