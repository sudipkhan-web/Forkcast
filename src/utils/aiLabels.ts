import { ALL_MEALS, Meal } from '../data/recipes';
import { BRAND } from '../brand';

/**
 * Wording of the AI notices (EU AI Act Article 50; tracker row PRD-26, approved by Sudip on 1 Jan 2027).
 * Keep the voice notices visible on screen: a mention in the terms alone does not meet the rule.
 */
export const AI_TEXT = {
  voiceTitle: "You're talking to an AI.",
  voiceBody: `${BRAND.name}'s voice assistant is an AI, not a person. It can get things wrong, so double-check anything about allergies or health. Your voice is sent to Google's Gemini so it can answer.`,
  voiceStart: 'Start talking',
  voiceCancel: 'Not now',
  voiceButton: `Talk to ${BRAND.name}'s AI assistant`,
  voiceStop: `Stop talking to ${BRAND.name}'s AI assistant`,
  voiceListening: 'AI assistant, listening',
  voiceSpeaking: 'AI assistant, speaking',
  image: 'AI image',
  imageDetails: 'AI-generated picture. Your dish may look different.',
  recipe: 'AI recipe',
  recipeDetails: 'Written by AI. Check ingredients and cooking times before you start.',
  estimate: 'AI estimate',
  estimateEdit: 'AI estimate. Adjust it if it looks off.',
  scan: 'AI found these in your photo. Check them before you save.',
  staples: 'Suggested by AI',
  signUp: `${BRAND.name} uses AI to write recipes, create food pictures, estimate nutrition and run the voice assistant. AI can be wrong.`,
};

/** Added to the voice assistant's instructions. */
export const VOICE_AI_DISCLOSURE =
  `AI DISCLOSURE: begin your first reply of each session with "Hi, I'm ${BRAND.name}'s AI assistant." in the user's language, once per session, then answer. ` +
  `If the user asks whether you are a person, or seems to think you are one, always answer plainly that you are an AI ("No, I'm an AI."). That question is always allowed. Never claim or imply that you are human.`;

const builtInIds = new Set(ALL_MEALS.map(m => m.id));
const builtInNames = new Set(ALL_MEALS.map(m => m.name.toLowerCase()));

/**
 * Whether AI wrote this recipe. New recipes carry `aiGenerated`; for recipes saved before that field
 * existed, anything that is not one of the built-in recipes came from AI.
 */
export function isAiRecipe(meal: Meal): boolean {
  if (typeof meal.aiGenerated === 'boolean') return meal.aiGenerated;
  const id = meal.baseId || meal.id || '';
  return !(builtInIds.has(id) || id.startsWith('curated-') || builtInNames.has((meal.name || '').toLowerCase()));
}
