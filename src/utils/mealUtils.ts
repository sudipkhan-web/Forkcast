import { RecipeIngredient, Meal } from '../data/recipes';
import { InventoryItem, PersonProfile } from '../types';
import { getActiveConstraints, getExpiringIngredients, Substitution } from '../services/recommendationEngine';

export const getPrimaryPerson = (household: PersonProfile[]) => household[0];

/**
 * Generates an array of Date objects for the next `numDays` days.
 * @param {number} numDays - The number of days to generate.
 * @returns {Date[]} An array of Date objects starting from today.
 */
export const getNextDays = (numDays: number) => {
  const days = [];
  const today = new Date();
  for (let i = 0; i < numDays; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    days.push(d);
  }
  return days;
};

/**
 * Scales ingredient amounts to the group size. Names stay as they are: recipes have already passed the
 * diet check, and swapping words here once turned "coconut milk" into "coconut almond milk".
 * @param {RecipeIngredient[]} ingredients - The original recipe ingredients.
 * @param {string[]} memberIds - The IDs of the members the meal is being planned for.
 * @returns {RecipeIngredient[]} An array of adjusted ingredients.
 */
export const getAdjustedIngredients = (ingredients: RecipeIngredient[], memberIds: string[]) => {
  if (!ingredients) return [];
  const numPeople = memberIds.length || 1;

  return ingredients.map(ing => {
    let amount = ing.amount;

    // Adjust amount based on numPeople
    const match = amount.match(/^([\d.]+)\s*(.*)$/);
    if (match) {
      const num = parseFloat(match[1]);
      const unit = match[2];
      if (!isNaN(num)) {
        amount = `${(num * numPeople).toFixed(1).replace(/\.0$/, '')} ${unit}`.trim();
      }
    } else {
      const fractionMatch = amount.match(/^(\d+)\/(\d+)\s*(.*)$/);
      if (fractionMatch) {
        const num = parseInt(fractionMatch[1]) / parseInt(fractionMatch[2]);
        const unit = fractionMatch[3];
        amount = `${(num * numPeople).toFixed(1).replace(/\.0$/, '')} ${unit}`.trim();
      }
    }

    return { name: ing.name, amount, originalName: ing.name };
  });
};

/**
 * Calculates a confidence score (0-99) indicating how well a meal fits the current context.
 * Factors include available ingredients, expiring items, dietary preferences, and liked tags.
 * @param {Meal} meal - The meal to evaluate.
 * @param {number} availableCount - The number of ingredients the user already has.
 * @param {number} totalCount - The total number of ingredients required.
 * @param {Substitution[]} substitutions - An array of applied substitutions.
 * @param {InventoryItem[]} inventory - The user's inventory.
 * @param {string[]} activeMemberIds - The IDs of the active members.
 * @param {PersonProfile[]} household - The household members.
 * @param {Record<string, number>} likedTags - The user's liked tags.
 * @returns {number} The calculated confidence score.
 */
export const calculateConfidence = (
  meal: Meal, 
  availableCount: number, 
  totalCount: number, 
  substitutions: Substitution[] = [],
  inventory: InventoryItem[],
  activeMemberIds: string[],
  household: PersonProfile[],
  likedTags: Record<string, number>
) => {
  let confidence = 50; // Base confidence
  
  // Ingredients factor (up to 30%)
  if (totalCount > 0) {
    confidence += Math.round(((availableCount + substitutions.length) / totalCount) * 30);
  }
  
  // Expiring ingredients factor (up to 10%)
  const expiringIngredients = getExpiringIngredients(inventory);
  const usesExpiring = expiringIngredients.some(item => 
    meal.ingredients?.some(i => i.name.toLowerCase() === item.name.toLowerCase()) ||
    substitutions.some(sub => sub.substitute.toLowerCase() === item.name.toLowerCase())
  );
  if (usesExpiring) confidence += 10;
  
  // Preferences factor (up to 10%)
  const { favoriteCuisines } = getActiveConstraints(activeMemberIds, household);
  if (favoriteCuisines.includes(meal.cuisine)) confidence += 5;
  
  // Liked tags factor
  let tagScore = 0;
  meal.tags?.forEach(tag => {
    if (likedTags[tag]) tagScore += 1;
  });
  confidence += Math.min(5, tagScore);
  
  return Math.max(0, Math.min(99, confidence)); // Cap between 0 and 99%
};
