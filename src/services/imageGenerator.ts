import { set, get } from "idb-keyval";
import { apiFetch } from '../utils/apiFetch';

const inFlight = new Map<string, Promise<string | null>>();

/** After a failure, wait before asking again, so a broken picture is not requested on every screen change. */
const RETRY_AFTER_MS = 10 * 60 * 1000;
const failedAt = new Map<string, number>();

/**
 * Generates a recipe picture through our server and caches it in IndexedDB. Returns null when no picture
 * could be made: RecipeImage then shows a plain placeholder. There is deliberately no outside backup
 * service, because we could not vouch for how its pictures are marked as AI.
 * Callers asking for the same recipe at the same time share one request.
 */
export const getOrGenerateRecipeImage = (recipeId: string, recipeName: string, cuisine: string = '', details: string = ''): Promise<string | null> => {
  const existing = inFlight.get(recipeId);
  if (existing) return existing;
  const p = loadOrGenerateRecipeImage(recipeId, recipeName, cuisine, details).finally(() => inFlight.delete(recipeId));
  inFlight.set(recipeId, p);
  return p;
};

const loadOrGenerateRecipeImage = async (recipeId: string, recipeName: string, cuisine: string, details: string): Promise<string | null> => {
  const cacheKey = `recipe_img_${recipeId}`;
  try {
    const cached = await get(cacheKey);
    // Older versions also cached links to an outside picture service: ignore those.
    if (typeof cached === 'string' && cached.startsWith('data:image')) return cached;
  } catch {
    // No local cache (e.g. private browsing): generate instead.
  }

  if (Date.now() - (failedAt.get(recipeId) ?? -Infinity) < RETRY_AFTER_MS) return null;

  try {
    const res = await apiFetch("/api/recipes/generate-image", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ recipeName, cuisine, details })
    });
    const data = res.ok ? await res.json() : null;
    if (data?.base64) {
      const dataUrl = `data:image/jpeg;base64,${data.base64}`;
      await set(cacheKey, dataUrl).catch(() => {});
      failedAt.delete(recipeId);
      return dataUrl;
    }
  } catch {
    // Network error, timeout or quota: fall through to the placeholder.
  }
  failedAt.set(recipeId, Date.now());
  return null;
};
