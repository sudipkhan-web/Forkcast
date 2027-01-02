/**
 * Free-tier AI cost cap — all the numbers live here.
 *
 * How it works: every Gemini call reports how many tokens it used. The server
 * converts that to euros with the price table below and keeps a running total
 * per user per calendar month (UTC). When a free user's total reaches the cap,
 * the app locks until the 1st of next month and offers the subscription waitlist.
 * Pilot testers (Firestore collection `pilotTesters`, document ID = their email
 * in lowercase) are exempt.
 */

/**
 * Master switch for the cap. While false (pilot phase, until charging goes live),
 * every user is treated as a pilot tester: usage is still metered and recorded in
 * Firestore aiUsage/{uid}, but nobody is locked out. Set to true when the
 * subscription/payment flow is activated.
 */
export const CAP_ENFORCED = false;

/**
 * Server-wide daily ceiling on AI spend, across all users (guards the prepaid credits
 * against many throwaway accounts). Pilot phase: wired in but switched off. Set
 * DAILY_CEILING_ENFORCED to true when real users arrive; the day resets at 00:00 UTC.
 */
export const DAILY_CEILING_ENFORCED = false;
export const DAILY_CEILING_EUR = 2;

/** Monthly AI allowance per free user, in euros (applies only when CAP_ENFORCED is true). */
export const FREE_TIER_MONTHLY_CAP_EUR = 0.5;

/** Approximate USD→EUR rate used to convert Google's USD prices. Update occasionally. */
export const USD_TO_EUR = 0.92;

/**
 * Voice sessions (Gemini Live) stream straight from the browser, so the server
 * can't see their token counts. Each voice session is charged this flat estimate.
 */
export const VOICE_SESSION_ESTIMATE_EUR = 0.03;

/**
 * Model that makes the recipe pictures: US$0.034 each (checked 2027-01-02). To go back to the previous,
 * better but twice as expensive model, use 'gemini-3.1-flash-image' and set the estimate below to 0.07.
 */
export const RECIPE_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';

/**
 * Small, low-stakes lookups (sorting groceries, meal types, staples, cuisine and dish names): a fifth of the
 * input price and a third of the output price of SAFETY_MODEL, and it barely spends any thinking tokens.
 */
export const LIGHT_MODEL = 'gemini-3.5-flash-lite';

/**
 * Anything that touches what a person must not eat, or their nutrition figures: recipes, photo scans,
 * nutrition estimates, and suggestions for diets, excluded foods and health conditions. Do not move these
 * to LIGHT_MODEL to save money without checking the results against real diets first.
 */
export const SAFETY_MODEL = 'gemini-3.6-flash';

/** One generated recipe image, charged as a flat estimate (about 1,120 image tokens plus the prompt). */
export const IMAGE_GENERATION_ESTIMATE_EUR = 0.035;

type Price = { inputPerMillionUsd: number; outputPerMillionUsd: number };

/**
 * Gemini API paid-tier prices (USD per 1M tokens), from ai.google.dev/gemini-api/docs/pricing
 * (checked 2026-09-25). Each model lists prices with the date they take effect.
 * Thinking tokens are billed as output. Image-model output is image tokens
 * (roughly 1,300 tokens ≈ US$0.08 per generated image).
 */
const PRICES: Record<string, { from: string; price: Price }[]> = {
  'gemini-3.6-flash': [
    { from: '2000-01-01', price: { inputPerMillionUsd: 0.75, outputPerMillionUsd: 3.75 } },
    { from: '2027-01-01', price: { inputPerMillionUsd: 1.5, outputPerMillionUsd: 7.5 } },
  ],
  'gemini-3.5-flash-lite': [
    { from: '2000-01-01', price: { inputPerMillionUsd: 0.3, outputPerMillionUsd: 2.5 } },
  ],
  'gemini-3.1-flash-lite-image': [
    { from: '2000-01-01', price: { inputPerMillionUsd: 0.25, outputPerMillionUsd: 30 } },
  ],
  'gemini-3.1-flash-image': [
    { from: '2000-01-01', price: { inputPerMillionUsd: 0.5, outputPerMillionUsd: 60 } },
  ],
};

/** Used for any model missing from the table — deliberately on the expensive side. */
const UNKNOWN_MODEL_PRICE: Price = { inputPerMillionUsd: 1.5, outputPerMillionUsd: 7.5 };

function priceFor(model: string, when: Date): Price {
  const entries = PRICES[model];
  if (!entries) return UNKNOWN_MODEL_PRICE;
  const day = when.toISOString().slice(0, 10);
  let current = entries[0].price;
  for (const e of entries) if (e.from <= day) current = e.price;
  return current;
}

/** Cost in euros of one Gemini call. */
export function geminiCallCostEur(model: string, inputTokens: number, outputTokens: number, when = new Date()): number {
  const p = priceFor(model, when);
  const usd = (inputTokens * p.inputPerMillionUsd + outputTokens * p.outputPerMillionUsd) / 1_000_000;
  return usd * USD_TO_EUR;
}
