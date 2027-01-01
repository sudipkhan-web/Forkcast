import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDigest, digestWeek, type DigestInput } from '../src/services/digest/digestContent';
import { renderConfirmation, renderDigest } from '../src/services/digest/digestTemplate';
import { ALL_MEALS } from '../src/data/recipes';

const SUNDAY = new Date('2027-01-10T17:00:00Z');
const cook = (date: string, recipeName = 'X', mealType = 'Dinner') => ({ id: date, date, mealType, recipeName, cookedAt: `${date}T18:00:00Z` }) as any;
const item = (name: string, expiresAt?: string) => ({ id: name, name, quantity: 1, expiresAt }) as any;
const input = (over: Partial<DigestInput> = {}): DigestInput => ({
  household: [{ id: 'p1', name: 'Alex', dietary: [], dislikedIngredients: [], favoriteCuisines: [] } as any],
  groups: [], selectedGroupId: '', inventory: [], favorites: [], plannedMeals: [], pantryLogs: [], trainingLogs: [], ...over,
});

test('the week is this one on a Sunday, otherwise the last full one, in Vienna time', () => {
  assert.equal(digestWeek(SUNDAY), '2027-01-04');
  assert.equal(digestWeek(new Date('2027-01-11T08:00:00Z')), '2027-01-04');
  assert.equal(digestWeek(new Date('2027-01-09T08:00:00Z')), '2026-12-28');
  assert.equal(digestWeek(new Date('2027-01-10T23:30:00Z')), '2027-01-04'); // already Monday in Vienna
});

test('active week: counts cooked meals only, and compares only when it is good news', () => {
  const d = buildDigest(input({
    plannedMeals: [cook('2027-01-05'), cook('2027-01-06'), cook('2026-12-30'), { ...cook('2027-01-07'), cookedAt: undefined }],
    trainingLogs: [{ date: '2027-01-05', dayType: 'Easy' }, { date: '2027-01-06', dayType: 'Long', trainingFeeling: 'strong' }, { date: '2027-01-07', dayType: 'Rest' }],
  }), SUNDAY)!;
  assert.equal(d.kind, 'active');
  assert.equal(d.headline, 'You cooked on all 2 of your training days, Alex.');
  assert.match(d.intro, /1 more home-cooked dinner than last week/);
  assert.match(d.kitchen, /Wednesday's long session as strong/);
  assert.equal(d.subject, 'You cooked 2 dinners this week');
  const fewer = buildDigest(input({ plannedMeals: [cook('2027-01-05'), cook('2026-12-30'), cook('2026-12-31')] }), SUNDAY)!;
  assert.equal(fewer.intro, '');
});

test('a rough session is never mentioned', () => {
  const d = buildDigest(input({ trainingLogs: [{ date: '2027-01-06', dayType: 'Long', trainingFeeling: 'rough' }] }), SUNDAY)!;
  assert.doesNotMatch(JSON.stringify(d), /rough/i);
});

test('quiet and first weeks, and no email when there is nothing to say', () => {
  const past = [cook('2026-11-30')];
  assert.equal(buildDigest(input({ plannedMeals: past }), SUNDAY), null);
  assert.equal(buildDigest(input(), SUNDAY), null);
  const quiet = buildDigest(input({ plannedMeals: past, inventory: [item('Carrots', '2027-01-12'), item('Old', '2027-01-09'), item('Later', '2027-01-20')] }), SUNDAY)!;
  assert.equal(quiet.subject, 'One thing in your kitchen to use by Tuesday');
  assert.deepEqual(quiet.useFirst, [{ name: 'Carrots', by: 'by Tuesday' }]);
  const first = buildDigest(input({ inventory: [item('Rice')] }), SUNDAY)!;
  assert.equal(first.kind, 'first');
  assert.match(first.intro, /added 1 thing to your pantry/);
});

test('the suggested recipe respects the diet, and there is none when no diet is known', () => {
  const meaty = ALL_MEALS.find(m => m.ingredients.some(i => /chicken breast/i.test(i.name)))!;
  const inventory = meaty.ingredients.map(i => item(i.name, '2027-01-12'));
  assert.ok(buildDigest(input({ inventory }), SUNDAY)!.recipe);
  const vegan = buildDigest(input({ inventory, household: [{ id: 'p1', name: 'Alex', dietary: ['Vegan'], dislikedIngredients: [], favoriteCuisines: [] } as any] }), SUNDAY)!;
  assert.notEqual(vegan.recipe?.id, meaty.id);
  const chosen = ALL_MEALS.find(m => m.id === vegan.recipe?.id);
  assert.ok(!chosen || !chosen.ingredients.some(i => /chicken|beef|egg|butter|cheese|yogurt/i.test(i.name)));
  assert.equal(buildDigest(input({ inventory, household: [] }), SUNDAY)!.recipe, null);
});

test('the email escapes names, and always has the stop link, address and privacy policy', () => {
  const d = buildDigest(input({ plannedMeals: [cook('2027-01-05')], inventory: [item('<img src=x>', '2027-01-12')], household: [{ ...input().household[0], name: '<b>Al</b>' }] }), SUNDAY)!;
  const mail = renderDigest(d, { stop: 'https://x.test/stop?token=abc' }, 'Street 1, City');
  assert.doesNotMatch(mail.html, /<img|<b>Al/);
  for (const part of [mail.html, mail.text]) {
    assert.match(part, /stop\?token=abc/);
    assert.match(part, /Street 1, City/);
    assert.match(part, /rivacy policy/);
  }
});

test('the confirmation email carries no advertising', () => {
  const mail = renderConfirmation('https://x.test/c', 'Street 1');
  assert.doesNotMatch(mail.text, /recipe|cook|training|free|try/i);
});
