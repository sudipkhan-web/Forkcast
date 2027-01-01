import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_MEALS, Meal } from '../src/data/recipes';
import { isAiRecipe } from '../src/utils/aiLabels';
import { generateVirtualVariations } from '../src/services/recommendationEngine';
import { normalizeMeal } from '../src/utils/normalizeMeal';

const ai = { ...ALL_MEALS[0], id: 'x7f3', name: 'Miso Salmon Traybake' } as Meal;

test('built-in recipes, their variations and server copies are not labelled as AI-written', () => {
  for (const m of [...ALL_MEALS, ...generateVirtualVariations(ALL_MEALS)]) assert.equal(isAiRecipe(m), false, m.name);
  assert.equal(isAiRecipe({ ...ai, id: 'curated-1-0-ab' }), false);
  assert.equal(isAiRecipe({ ...ALL_MEALS[0], id: 'ai-manual-1-0-ab' }), false);
});

test('AI recipes are labelled, with or without the saved flag, and so are their variations', () => {
  assert.equal(isAiRecipe(ai), true);
  for (const m of generateVirtualVariations([ai])) assert.equal(isAiRecipe(m), true, m.name);
  assert.equal(isAiRecipe({ ...ALL_MEALS[0], aiGenerated: true }), true);
  assert.equal(isAiRecipe({ ...ai, aiGenerated: false }), false);
  assert.equal(normalizeMeal({ ...ai, aiGenerated: false }).aiGenerated, false);
});
