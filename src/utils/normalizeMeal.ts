import { Meal } from '../data/recipes';
import { removeFalseDietLabels } from './dietSafety';

/**
 * Makes a recipe safe to render. AI-generated recipes, recipes saved in older formats and
 * recipes opened by voice can miss fields or carry the wrong types (an ingredient as a plain
 * string, steps as one string, numbers as text). The details screen assumes the full shape,
 * so one bad field used to crash the whole app.
 * It also drops diet labels such as "vegan" that the ingredients do not support.
 */
export function normalizeMeal(meal: Meal): Meal {
  const m: any = meal || {};
  const rawIngredients = Array.isArray(m.ingredients) ? m.ingredients : [];
  const ingredients = rawIngredients
    .map((ing: any) => {
      if (typeof ing === 'string') return { name: ing, amount: '' };
      if (!ing || typeof ing !== 'object') return null;
      const name = typeof ing.name === 'string' ? ing.name : ing.name != null ? String(ing.name) : '';
      const amount = typeof ing.amount === 'string' ? ing.amount : ing.amount != null ? String(ing.amount) : '';
      return name ? { ...ing, name, amount } : null;
    })
    .filter(Boolean);
  const steps = Array.isArray(m.steps)
    ? m.steps.map((s: any) => (typeof s === 'string' ? s : s?.text ?? s?.instruction ?? String(s ?? ''))).filter((s: string) => s.trim())
    : typeof m.steps === 'string'
      ? m.steps.split(/\n+/).map((s: string) => s.trim()).filter(Boolean)
      : [];
  const num = (v: any) => (v == null || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v));
  return removeFalseDietLabels({
    ...m,
    id: m.id != null ? String(m.id) : `recipe-${String(m.name || 'unnamed').toLowerCase().replace(/\W+/g, '-')}`,
    name: typeof m.name === 'string' && m.name ? m.name : 'Recipe',
    time: m.time != null ? String(m.time) : '',
    reason: typeof m.reason === 'string' ? m.reason : '',
    details: typeof m.details === 'string' ? m.details : '',
    cuisine: typeof m.cuisine === 'string' ? m.cuisine : '',
    tags: Array.isArray(m.tags) ? m.tags.filter((t: any) => typeof t === 'string') : [],
    ingredients,
    steps,
    calories: num(m.calories),
    carbsGrams: num(m.carbsGrams),
    proteinGrams: num(m.proteinGrams),
    fatGrams: num(m.fatGrams),
  } as Meal);
}

/** Escapes text for use inside a RegExp (ingredient names can contain brackets, + or ?). */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
