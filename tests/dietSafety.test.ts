// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_MEALS, Meal } from '../src/data/recipes';
import { checkMeal, filterSafeMeals, isIngredientSafe, isMealSafe, removeFalseDietLabels, DietConstraints } from '../src/utils/dietSafety';
import { generateVirtualVariations, getExplorationMeals, getSmartSubstitutions, getTopMeals, resolveMemberIds } from '../src/services/recommendationEngine';
import { getCuratedFallbackRecipes } from '../src/services/geminiServer';
import { InventoryItem, PersonProfile } from '../src/types';

const recipe = (ingredients: string[], extra: Partial<Meal> = {}): Meal => ({
  id: 'r', name: 'Test dish', image: '', time: '', timeMinutes: 20, difficulty: 'Beginner', cuisine: '', reason: '', details: '',
  ingredients: ingredients.map(name => ({ name, amount: '1' })), steps: [], tags: [], ...extra,
});
const person = (id: string, extra: Partial<PersonProfile> = {}): PersonProfile => ({ id, name: id, dietary: [], dislikedIngredients: [], favoriteCuisines: [], ...extra });
const passes = (diet: string, ...ingredients: string[]) =>
  ingredients.forEach(i => assert.equal(checkMeal(recipe([i]), { dietary: [diet] }).reason, undefined, `${i} should pass ${diet}`));
const fails = (diet: string, ...ingredients: string[]) =>
  ingredients.forEach(i => assert.equal(isMealSafe(recipe([i]), { dietary: [diet] }), false, `${i} should fail ${diet}`));
const topMeals = (household: PersonProfile[], shared: Meal[] = [], favorites: Meal[] = []) =>
  getTopMeals(50, [], household.map(p => p.id), shared, household, {}, {}, { favoriteCuisines: [] }, [], favorites);

test('vegan', () => {
  fails('Vegan', 'Chicken Breast', 'Turkey', 'Salmon Fillets', 'Bacon', 'Anchovies', 'Eggs', 'Honey', 'Parmesan', 'Feta', 'Ghee', 'Greek Yogurt', 'Crème fraîche', 'Half & Half',
    'Mayonnaise', 'Gelatin', 'Fish Sauce', 'Whey protein', 'Milk or Water', 'Vegan butter or ghee', 'Coconut milk or cream', 'Curry Paste', 'Chicken stock', 'Stock cube', 'Granola', 'Worcestershire sauce');
  passes('Vegan', 'Coconut Milk', 'Oat milk', 'Peanut Butter', 'Almond butter', 'Vegan Butter', 'Butter (vegan)', 'Dairy-free yogurt, plant-based', 'Eggplant', 'Butternut Squash', 'Butter beans', 'Kidney Beans',
    'Flax egg', 'Oyster Mushrooms', 'Vegan curry paste', 'Vegetable Broth', 'Cream of tartar', 'Nutritional yeast', 'Firm Tofu', 'Honeydew melon', 'Cocoa butter');
  assert.equal(isMealSafe(recipe(['Dairy-free chicken pie filling']), { dietary: ['Vegan'] }), false, 'a dairy label says nothing about meat');
});

test('vegetarian and pescatarian', () => {
  fails('Vegetarian', 'Shrimp', 'Tuna', 'Pancetta', 'Beef mince', 'Oyster sauce', 'Lard');
  passes('Vegetarian', 'Eggs', 'Goat cheese', 'Buffalo mozzarella', 'Veggie sausage', 'Cauliflower steaks');
  fails('Pescatarian', 'Chicken thighs', 'Ham');
  passes('Pescatarian', 'Salmon', 'Shrimp');
});

test('gluten-free', () => {
  fails('Gluten-Free', 'Pasta', 'Sourdough Bread', 'Flour', 'All-purpose flour', 'Soy Sauce', 'Couscous', 'Breadcrumbs', 'Pizza Dough', 'Flour tortillas', 'Beer', 'Seitan', 'Rolled Oats', 'Vegetable Broth', 'Taco Seasoning', 'Egg noodles', 'Teriyaki sauce');
  passes('Gluten-Free', 'Gluten-free pasta', 'Pasta (gluten-free)', 'Almond Flour', 'Rice noodles', 'Buckwheat', 'Corn tortillas', 'Tamari', 'Certified gluten-free oats', 'Gluten-free soy sauce (tamari)', 'Rice', 'Quinoa', 'Potatoes', 'Cornstarch');
});

test('dairy-free, nut-free, halal, kosher, keto', () => {
  fails('Dairy-Free', 'Butter', 'Cheddar Cheese', 'Lactose-free milk', 'Pesto');
  passes('Dairy-Free', 'Almond Milk', 'Eggs', 'Coconut cream');
  fails('Nut-Free', 'Almond Milk', 'Peanut Butter', 'Pesto', 'Mixed nuts', 'Pine nuts', 'Granola', 'Vegan cheese');
  passes('Nut-Free', 'Nutmeg', 'Coconut Milk', 'Butternut squash', 'Water chestnuts');
  fails('Halal', 'Pork Chops', 'White Wine', 'Bacon', 'Mirin', 'Sausage');
  passes('Halal', 'Apple cider vinegar', 'Red wine vinegar', 'Turkey bacon', 'Lamb', 'Graham flour');
  assert.equal(isMealSafe(recipe(['Beef', 'Cheddar Cheese']), { dietary: ['Kosher'] }), false);
  assert.equal(isMealSafe(recipe(['Beef', 'Onion']), { dietary: ['Kosher'] }), true);
  fails('Keto', 'White Rice', 'Pasta', 'Sugar', 'Potatoes');
  passes('Keto', 'Cauliflower rice', 'Almond flour', 'Salmon', 'Green beans');
});

test('excluded foods cover their relatives, but not lookalikes', () => {
  const ok = (excluded: string, food: string) => isMealSafe(recipe([food]), { dislikedIngredients: [excluded] });
  for (const [excluded, food] of [
    ['Seafood', 'Salmon'], ['Seafood', 'Shrimp'], ['Mushrooms', 'Shiitake'], ['Tomatoes', 'Marinara Sauce'], ['Tomatoes', 'Cherry Tomatoes'], ['Onions', 'Red Onion'], ['Spicy Food', 'Chili Flakes'],
    ['Cilantro', 'Coriander'], ['Bell Peppers', 'Red pepper'], ['Eggplant', 'Aubergine'], ['Olives', 'Kalamata Olives'], ['Mayonnaise', 'Aioli'], ['kiwi', 'Kiwis'], ['berries', 'Strawberries'],
    ['allergic to peanuts', 'Satay sauce'], ['mushrooms and olives', 'Olives'], ['Salmon', 'Smoked salmon'], ['Coconut milk', 'Coconut Milk'],
  ]) assert.equal(ok(excluded, food), false, `"${excluded}" should block ${food}`);
  for (const [excluded, food] of [['Olives', 'Olive Oil'], ['Bell Peppers', 'Black Pepper'], ['Salmon', 'Tuna'], ['Almonds', 'Walnuts'], ['Coconut milk', 'Milk'], ['none', 'Milk']])
    assert.equal(ok(excluded, food), true, `"${excluded}" should allow ${food}`);
});

test('the name and the steps are checked, and tags are not trusted', () => {
  const vegan = { dietary: ['Vegan'] };
  assert.equal(isMealSafe(recipe(['Pasta', 'Garlic'], { steps: ['Finish with a knob of butter.'] }), vegan), false);
  assert.equal(isMealSafe(recipe(['Rice', 'Garlic'], { name: 'Chicken rice', tags: ['vegan'] }), vegan), false);
  assert.equal(isMealSafe(recipe(['Butter', 'Garlic'], { name: 'Vegan rice', tags: ['vegan'] }), vegan), false);
  assert.equal(isMealSafe(recipe(['Oat milk', 'Vegan cheddar cheese', 'Macaroni'], { name: 'Vegan Mac and Cheese', steps: ['Warm the milk, then stir in the cheese.'] }), vegan), true);
  assert.equal(isMealSafe(recipe(['Gluten-free pasta', 'Pine nuts'], { steps: ['Boil the pasta.', 'Toast the pine nuts.'] }), { dietary: ['Gluten-Free'] }), true);
  assert.equal(isMealSafe(recipe([]), vegan), false, 'nothing to check means not safe');
  assert.equal(isMealSafe(recipe([]), {}), true);
});

test('medical conditions and unknown diets only allow recipes made for them', () => {
  for (const limits of [{ healthConditions: ['Coeliac disease'] }, { healthConditions: ['Diabetes (Diabetic Friendly)'] }, { dietary: ['Low FODMAP'] }] as DietConstraints[]) {
    assert.deepEqual(filterSafeMeals(ALL_MEALS, limits), []);
    assert.deepEqual(getCuratedFallbackRecipes(12, limits.dietary, [], [], [], undefined, limits.healthConditions), []);
  }
  const coeliac = { healthConditions: ['Coeliac disease'] };
  assert.equal(isMealSafe(recipe(['Rice'], { generatedFor: ['coeliac disease'] }), coeliac), true);
  assert.equal(isMealSafe(recipe(['Pasta'], { generatedFor: ['coeliac disease'] }), coeliac), false);
  assert.equal(isMealSafe(recipe(['Rice'], { generatedFor: ['gout'] }), coeliac), false);
  assert.equal(filterSafeMeals(ALL_MEALS, { healthConditions: ['None'] }).length, ALL_MEALS.length);
});

test('built-in recipes: a reviewed list per diet', () => {
  const ids = (...dietary: string[]) => filterSafeMeals(ALL_MEALS, { dietary }).map(m => m.id);
  assert.deepEqual(ids('Vegan'), ['12', '16']);
  assert.deepEqual(ids('Gluten-Free'), ['7', '9', '18', '26']);
  assert.deepEqual(ids('Vegan', 'Gluten-Free'), []);
  assert.equal(ids().length, ALL_MEALS.length);
});

test('server backup recipes are never topped up with unsafe ones', () => {
  assert.equal(getCuratedFallbackRecipes(12, ['Vegan']).length, 2);
  assert.deepEqual(getCuratedFallbackRecipes(12, ['Vegan', 'Gluten-Free']), []);
  assert.equal(getCuratedFallbackRecipes(12).length, 12);
});

test('menu and swipe queues only get safe recipes, also from other users and saved ones', () => {
  const unsafe = recipe(['Chicken'], { id: 'shared', name: 'Lemon dish', tags: ['vegan', 'gluten-free'] });
  for (const extra of [{ dietary: ['Vegan'] }, { dietary: ['Gluten-Free'] }, { dietary: ['Nut-Free'], dislikedIngredients: ['Onions', 'Seafood'] }]) {
    const p = person('a', extra);
    const shown = topMeals([p], [unsafe], [unsafe]);
    assert.ok(shown.length > 0);
    shown.forEach(m => assert.equal(checkMeal(m, p).reason, undefined, m.name));
    getExplorationMeals(50, [], ['a'], [unsafe], [p], {}, {}, { favoriteCuisines: [] }, [], []).forEach(m => assert.ok(isMealSafe(m, p), m.name));
  }
  assert.ok(!topMeals([person('a', { dietary: ['Vegan'] })], [unsafe]).some(m => m.id.startsWith('shared')));
});

test('no automatic "Vegan ..." versions, and false diet labels are removed', () => {
  assert.ok(!generateVirtualVariations(ALL_MEALS).some(m => /^(vegan|vegetarian|gluten-free|keto) /i.test(m.name)));
  const fixed = removeFalseDietLabels(recipe(['Butter', 'Rice'], { name: 'Vegan Butter Rice', tags: ['vegan', 'quick'] }));
  assert.equal(fixed.name, 'Butter Rice');
  assert.deepEqual(fixed.tags, ['quick']);
  const honest = recipe(['Rice', 'Tofu'], { name: 'Vegan Rice Bowl', tags: ['vegan'] });
  assert.equal(removeFalseDietLabels(honest), honest);
});

test('swaps from the pantry respect the diet', () => {
  const pantry = [{ id: '1', name: 'Butter', quantity: 1, location: 'fridge', category: '' }] as InventoryItem[];
  assert.equal(getSmartSubstitutions(['Coconut oil'], pantry, ['Coconut oil'], {}).length, 1);
  assert.equal(getSmartSubstitutions(['Coconut oil'], pantry, ['Coconut oil'], { dietary: ['Vegan'] }).length, 0);
  assert.equal(isIngredientSafe('Parmesan', { dietary: ['Vegan'] }), false);
});

test('"Just Me" uses my diet, and an empty or unknown group uses everyone\'s', () => {
  const household = [person('me'), person('kid')];
  const groups = [{ id: 'g', name: 'Kid', memberIds: ['kid'] }, { id: 'empty', name: 'New', memberIds: ['gone'] }];
  assert.deepEqual(resolveMemberIds('', groups, household), ['me']);
  assert.deepEqual(resolveMemberIds('g', groups, household), ['kid']);
  assert.deepEqual(resolveMemberIds('empty', groups, household), ['me', 'kid']);
  assert.deepEqual(resolveMemberIds('g1', groups, household), ['me', 'kid']);
});
