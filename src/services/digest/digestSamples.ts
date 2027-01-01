import type { Digest } from './digestContent';

/** Made-up digests the admin can send to themselves to check how the three versions look. */
const useFirst = [{ name: 'Carrots', by: 'by Tuesday' }, { name: 'Celery', by: 'by Wednesday' }, { name: 'Greek yogurt', by: 'by Wednesday' }];
const soup = { id: '12', name: 'Lentil Soup', time: '40 minutes', why: 'Uses your carrots and celery, and fits the food preferences in your profile.', ai: false };
const day = (label: string, training: string, cooked: boolean) => ({ label, training, cooked });
const base = { period: '4 to 10 January', days: [], kitchen: '', useFirst, recipe: soup, race: '' };

export const SAMPLE_DIGESTS: Digest[] = [
  {
    ...base, kind: 'active', subject: 'You cooked 4 dinners this week', preview: 'Plus three things in your kitchen to use by Wednesday.',
    headline: 'You cooked on all 4 of your training days, Alex.', intro: "That's 2 more home-cooked dinners than last week.",
    days: [day('Mon', 'Rest', false), day('Tue', 'Easy', true), day('Wed', 'Speed', true), day('Thu', 'Rest', false), day('Fri', 'Easy', true), day('Sat', 'Rest', false), day('Sun', 'Long', true)],
    kitchen: "Your cooking used 9 things you already had at home. You marked Sunday's long session as strong.",
    race: '9 weeks to your half marathon on 14 March.',
  },
  {
    ...base, kind: 'quiet', subject: 'Three things in your kitchen to use by Wednesday', preview: 'And a recipe that helps: Lentil Soup.',
    headline: 'A quiet week in Kondivore.', intro: 'Nothing was logged, so here is just the useful part.',
  },
  {
    ...base, kind: 'first', subject: 'Your first week in Kondivore', preview: 'Here is a recipe that uses what you have.', useFirst: [],
    headline: 'Good start, Alex.', intro: 'You added 12 things to your pantry and saved 2 recipes. Cook a recipe this week and the next email will show how your cooking lines up with your training.',
    recipe: { id: '1', name: 'Garlic Butter Pasta', time: '15 minutes', why: 'You already have the pasta, garlic, butter and parmesan. It fits the food preferences in your profile.', ai: false },
  },
];
