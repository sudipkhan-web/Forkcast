import test from 'node:test';
import assert from 'node:assert/strict';
import { getEatenMeals } from '../src/utils/eatenMeals';
import { getTodayMacros, getProgressStats } from '../src/utils/progressUtils';

const day = new Date().toISOString().slice(0, 10);
const opened = (name: string, n = 0) => ({ recipeId: '1', name, carbsGrams: 50, loggedAt: `${day}T10:00:0${n}Z` });
const cook = (recipeName: string) => ({ id: 'c', date: day, mealType: 'Dinner' as const, recipeName, cookedAt: `${day}T18:00:00Z` });
const names = (meals: any[]) => meals.map(m => m.name);

test('a recipe that was only opened does not count', () => {
  assert.deepEqual(getEatenMeals([opened('Soup'), opened('Pasta')], day, []), []);
  const logs = [{ date: day, dayType: 'Easy', acceptedMeals: getEatenMeals([opened('Soup')], day, []) }];
  assert.equal(getProgressStats(logs).weeklyCoverage, 0);
  assert.equal(getTodayMacros(logs[0].acceptedMeals, {}).carbs.current, 0);
});

test('cooked, photographed and typed-in meals count', () => {
  const meals = [{ name: 'A', source: 'cooked' }, { name: 'B', source: 'photo-log' }, { name: 'C', source: 'manual-log' }, { name: 'D', image: null }];
  assert.deepEqual(names(getEatenMeals(meals, day, [])), ['A', 'B', 'C', 'D']);
});

test('an old entry counts once when that recipe was cooked the same day', () => {
  assert.equal(getEatenMeals([opened('Soup'), opened('Soup', 1)], day, [cook('Soup')]).length, 1);
  assert.equal(getEatenMeals([opened('Soup')], '2026-01-01', [cook('Soup')]).length, 0);
});

test('a new cooked entry is not doubled by an old opened one', () => {
  assert.equal(getEatenMeals([opened('Soup'), { name: 'Soup', source: 'cooked' }], day, [cook('Soup')]).length, 1);
});

test('missing data is an empty day', () => assert.deepEqual(getEatenMeals(undefined, day, []), []));
