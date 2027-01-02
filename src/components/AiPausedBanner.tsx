import React, { useState } from 'react';
import { Hourglass, X } from 'lucide-react';
import type { AiPause } from '../utils/apiFetch';

/** Shown above the app while AI is paused by a usage limit. Once closed, it returns when the user next asks for AI. */
export function AiPausedBanner({ pause }: { pause: AiPause | null }) {
  const [dismissed, setDismissed] = useState<AiPause | null>(null);
  if (!pause || dismissed === pause) return null;
  return (
    <div role="status" className="shrink-0 flex items-start gap-3 px-4 py-3 bg-stone-800 border-b border-stone-700 text-sm text-stone-200">
      <Hourglass className="w-4 h-4 mt-0.5 shrink-0 text-[#FC5200]" aria-hidden />
      <p className="flex-1">{pause.message}</p>
      <button onClick={() => setDismissed(pause)} aria-label="Dismiss" className="shrink-0 p-1 -m-1 text-stone-400 hover:text-white">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
