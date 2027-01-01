import { ALL_MEALS, type Meal } from '../../data/recipes';
import type { Group, InventoryItem, PantryLog, PersonProfile, PlannedMeal } from '../../types';
import { filterSafeMeals, hasDietLimits } from '../../utils/dietSafety';
import { isAiRecipe } from '../../utils/aiLabels';
import { getActiveConstraints, resolveMemberIds } from '../recommendationEngine';
import { DIGEST_TIME_ZONE } from './digestConfig';

/**
 * Decides what one person's weekly email says. Fixed rules, no AI.
 * Left out on purpose: nutrition targets, body data, health conditions, other household members.
 */

export interface DigestInput {
  household: PersonProfile[];
  groups: Group[];
  selectedGroupId: string;
  inventory: InventoryItem[];
  favorites: Meal[];
  plannedMeals: PlannedMeal[];
  pantryLogs: PantryLog[];
  trainingLogs: { date: string; dayType?: string | null; trainingFeeling?: string | null }[];
}

export interface DigestDay { label: string; training: string; cooked: boolean }
export interface DigestRecipe { id: string; name: string; time: string; why: string; ai: boolean }
export interface Digest {
  kind: 'active' | 'quiet' | 'first';
  subject: string;
  preview: string;
  period: string;
  headline: string;
  intro: string;
  days: DigestDay[];
  kitchen: string;
  useFirst: { name: string; by: string }[];
  recipe: DigestRecipe | null;
  race: string;
}

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const NUMBERS = ['No', 'One', 'Two', 'Three'];
const TRAINING: Record<string, { label: string; session: string }> = {
  Rest: { label: 'Rest', session: '' },
  Easy: { label: 'Easy', session: 'easy session' },
  Long: { label: 'Long', session: 'long session' },
  'Speed/Interval': { label: 'Speed', session: 'speed session' },
  Brick: { label: 'Brick', session: 'brick session' },
  'Race Day': { label: 'Race', session: 'race' },
};

const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: DIGEST_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
/** YYYY-MM-DD in Vienna. */
export const viennaDate = (d: Date) => localDate.format(d);
const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * DAY_MS).toISOString().slice(0, 10);
/** 0 = Monday. */
const weekdayIndex = (date: string) => (new Date(date).getUTCDay() + 6) % 7;
const weekday = (date: string) => WEEKDAYS[weekdayIndex(date)];
const dayMonth = (date: string) => `${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Monday of the week a digest sent now covers: this week on a Sunday, otherwise the last full week. */
export function digestWeek(now: Date): string {
  const today = viennaDate(now);
  const i = weekdayIndex(today);
  return addDays(today, i === 6 ? -6 : -i - 7);
}

const foodKey = (name: unknown) =>
  String(name ?? '').toLowerCase().replace(/\b(?:fresh|dried|ripe|large|small|organic|whole)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .split(' ').map(w => w.replace(/ies$/, 'y').replace(/oes$/, 'o').replace(/([^su])s$/, '$1')).join(' ');

function pickRecipe(input: DigestInput, useFirst: InventoryItem[], cookedLately: Set<string>): DigestRecipe | null {
  // No household means nobody's diet is known, so no recipe may be suggested.
  if (input.household.length === 0) return null;
  const constraints = getActiveConstraints(resolveMemberIds(input.selectedGroupId, input.groups, input.household), input.household);
  const have = new Set(input.inventory.filter(i => i.quantity > 0).map(i => foodKey(i.name)));
  const soon = new Set(useFirst.map(i => foodKey(i.name)));

  const ranked = filterSafeMeals([...input.favorites, ...ALL_MEALS], constraints)
    .filter(m => !cookedLately.has(m.name) && Array.isArray(m.ingredients))
    .map(meal => {
      const names = meal.ingredients.map(i => i.name).filter(n => have.has(foodKey(n)));
      const expiring = names.filter(n => soon.has(foodKey(n)));
      return { meal, names, expiring, score: expiring.length * 3 + names.length };
    })
    .filter(r => r.expiring.length > 0 || r.names.length >= 3)
    .sort((a, b) => b.score - a.score || (a.meal.timeMinutes || 99) - (b.meal.timeMinutes || 99));
  const best = ranked[0];
  if (!best) return null;

  const named = (best.expiring.length ? best.expiring : best.names).slice(0, 4).map(n => n.toLowerCase());
  const fits = hasDietLimits(constraints);
  const why = best.expiring.length
    ? `Uses your ${list(named)}${fits ? ', and fits the food preferences in your profile' : ''}.`
    : `You already have the ${list(named)}.${fits ? ' It fits the food preferences in your profile.' : ''}`;
  return { id: best.meal.id, name: best.meal.name, time: best.meal.timeMinutes ? `${best.meal.timeMinutes} minutes` : best.meal.time || '', why, ai: isAiRecipe(best.meal) };
}

function raceLine(person: PersonProfile | undefined, today: string): string {
  if (!person?.raceType || !person.raceDate || person.raceType === 'Not training for a race') return '';
  const date = person.raceDate.slice(0, 10);
  const days = Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);
  if (!(days > 0)) return '';
  const race = /marathon|triathlon/i.test(person.raceType) ? person.raceType.toLowerCase() : person.raceType;
  return `${days >= 14 ? plural(Math.floor(days / 7), 'week') : plural(days, 'day')} to your ${race} on ${dayMonth(date)}.`;
}

/** Returns null when there is nothing useful to say: then no email goes out. */
export function buildDigest(input: DigestInput, now: Date): Digest | null {
  const today = viennaDate(now);
  const start = digestWeek(now);
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const person = input.household[0];
  const name = person?.name && !/^(me|you|myself)$/i.test(person.name.trim()) ? person.name.trim() : '';
  const period = `${start.slice(0, 7) === week[6].slice(0, 7) ? Number(start.slice(8)) : dayMonth(start)} to ${dayMonth(week[6])}`;

  const cookedOn = (m: PlannedMeal) => (m.cookedAt ? viennaDate(new Date(m.cookedAt)) : '');
  const cookedIn = (days: string[]) => input.plannedMeals.filter(m => days.includes(cookedOn(m)));
  const cooked = cookedIn(week);
  const cookedBefore = cookedIn(week.map(d => addDays(d, -7))).length;
  const cookedDays = new Set(cooked.map(cookedOn));
  const logs = new Map(input.trainingLogs.map(l => [l.date, l]));
  const trainingDays = week.filter(d => { const t = logs.get(d)?.dayType; return t && t !== 'Rest'; });
  const cookedTrainingDays = trainingDays.filter(d => cookedDays.has(d)).length;

  const expiring = input.inventory
    .filter(i => i.quantity > 0 && i.expiresAt && i.expiresAt.slice(0, 10) >= today && i.expiresAt.slice(0, 10) <= addDays(today, 4))
    .sort((a, b) => a.expiresAt!.localeCompare(b.expiresAt!))
    .slice(0, 3);
  const useFirst = expiring.map(i => {
    const date = i.expiresAt!.slice(0, 10);
    return { name: i.name, by: date === today ? 'today' : `by ${weekday(date)}` };
  });
  const lastBy = useFirst.length ? useFirst[useFirst.length - 1].by : '';
  const useFirstText = `${NUMBERS[useFirst.length]?.toLowerCase()} ${useFirst.length === 1 ? 'thing' : 'things'} in your kitchen to use ${lastBy}`;
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

  const recent = new Set(input.plannedMeals.filter(m => cookedOn(m) >= addDays(today, -7)).map(m => m.recipeName));
  const recipe = pickRecipe(input, expiring, recent);
  const base = { period, days: [] as DigestDay[], kitchen: '', useFirst, recipe, race: '' };

  if (cooked.length || trainingDays.length) {
    const noun = cooked.every(m => m.mealType === 'Dinner') ? 'dinner' : 'meal';
    const hello = name ? `, ${name}.` : '.';
    const headline = !cooked.length
      ? `You logged ${plural(trainingDays.length, 'training day')}${hello}`
      : trainingDays.length > 1 && cookedTrainingDays === trainingDays.length
        ? `You cooked on all ${trainingDays.length} of your training days${hello}`
        : `You cooked ${plural(cooked.length, noun)}${hello}`;
    const more = cooked.length - cookedBefore;
    const intro = cookedBefore > 0 && more > 0 ? `That's ${plural(more, `more home-cooked ${noun}`, `more home-cooked ${noun}s`)} than last week.` : '';

    const used = new Set(input.pantryLogs
      .filter(l => l.action === 'consume' && l.reason?.startsWith('Cooked ') && week.includes(viennaDate(new Date(l.timestamp))))
      .map(l => foodKey(l.itemName))).size;
    const strong = [...trainingDays].reverse().find(d => logs.get(d)?.trainingFeeling === 'strong');
    const kitchen = [
      used && cooked.length ? `Your cooking used ${plural(used, 'thing')} you already had at home.` : '',
      strong ? `You marked ${weekday(strong)}'s ${TRAINING[logs.get(strong)!.dayType!]?.session || 'session'} as strong.` : '',
    ].filter(Boolean).join(' ');

    return {
      ...base, kind: 'active', headline, intro, kitchen, race: raceLine(person, today),
      subject: cooked.length ? `You cooked ${plural(cooked.length, noun)} this week` : 'Your week in Kondivore',
      preview: useFirst.length ? `Plus ${useFirstText}.` : recipe ? `And an idea for what to cook next.` : 'A short look back.',
      days: week.map(d => ({ label: weekday(d).slice(0, 3), training: TRAINING[logs.get(d)?.dayType || '']?.label || '', cooked: cookedDays.has(d) })),
    };
  }

  const everActive = input.plannedMeals.some(m => m.cookedAt) || input.trainingLogs.some(l => l.dayType);
  if (!everActive) {
    const pantry = input.inventory.filter(i => i.quantity > 0).length;
    const saved = input.favorites.length;
    const did = [pantry ? `added ${plural(pantry, 'thing')} to your pantry` : '', saved ? `saved ${plural(saved, 'recipe')}` : ''].filter(Boolean);
    if (!did.length) return null;
    return {
      ...base, kind: 'first',
      subject: 'Your first week in Kondivore',
      preview: recipe ? 'Here is a recipe that uses what you have.' : 'Here is where you are so far.',
      headline: name ? `Good start, ${name}.` : 'Good start.',
      intro: `You ${did.join(' and ')}. Cook one this week and the next email will show how your cooking lines up with your training.`.replace('Cook one', recipe || saved ? 'Cook a recipe' : 'Cook something'),
    };
  }

  if (!useFirst.length) return null;
  return {
    ...base, kind: 'quiet',
    subject: cap(useFirstText),
    preview: recipe ? `And a recipe that helps: ${recipe.name}.` : 'A short, useful list.',
    headline: 'A quiet week in Kondivore.',
    intro: 'Nothing was logged, so here is just the useful part.',
  };
}
