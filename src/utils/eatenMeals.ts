import type { PlannedMeal } from '../types';

/**
 * A day's log keeps its meals in `acceptedMeals`. Until January 2027 the app also added a recipe
 * there each time someone opened it, so "Fueled Days" and the macro totals counted recipes that were
 * only looked at. Now a meal is added when it is cooked (source "cooked"), photographed or typed in.
 *
 * This leaves out the old "only opened" entries, which have neither `source` nor `image`, unless the
 * recipe was also cooked that day. Nothing stored is changed.
 */
export function getEatenMeals(acceptedMeals: any[] | undefined, date: string, plannedMeals: PlannedMeal[]): any[] {
  if (!Array.isArray(acceptedMeals)) return [];
  // Log dates are UTC days, like cookedAt. Each time it was cooked vouches for one old entry.
  const cooked = plannedMeals.filter(m => m.cookedAt?.slice(0, 10) === date).map(m => m.recipeName);
  for (const meal of acceptedMeals) {
    if (meal?.source === 'cooked') takeOne(cooked, meal.name);
  }
  return acceptedMeals.filter(meal => meal && (meal.source || 'image' in meal || takeOne(cooked, meal.name)));
}

function takeOne(names: string[], name: string): boolean {
  const i = names.indexOf(name);
  if (i === -1) return false;
  names.splice(i, 1);
  return true;
}
