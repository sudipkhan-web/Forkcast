import { Meal } from "../data/recipes";
import { normalizeMeal } from '../utils/normalizeMeal';
import { DietConstraints, filterSafeMeals, getUncheckableLimits } from '../utils/dietSafety';
import { db, auth } from '../firebase';
import { doc, setDoc } from 'firebase/firestore';
import { apiFetch, UsageLimitError } from '../utils/apiFetch';

export const generateSmartStaples = async (
  inventoryItems: string[],
  favoriteCuisines: string[],
  likedTags: string[]
): Promise<string[]> => {
  try {
    const res = await apiFetch("/api/recipes/generate-staples", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ inventoryItems, favoriteCuisines, likedTags })
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `Server returned status ${res.status}`);
    }
    const contentType = res.headers.get("content-type");
    if (!contentType || contentType.indexOf("application/json") === -1) {
      throw new Error("Received non-JSON response from server. Please try again.");
    }

    const items = await res.json();
    return Array.isArray(items) ? items : [];
  } catch (error) {
    // Suppressed staple generation error.
    return [];
  }
};

/**
 * Saves the shared recipe copies without blocking the caller. Pictures are NOT made here: each one costs
 * money, so RecipeImage makes it when the recipe is actually on screen.
 */
const saveSharedCopies = async (recipes: Meal[]): Promise<void> => {
  if (!auth.currentUser) return;
  for (const recipe of recipes) {
    if (!recipe.aiGenerated) continue; // built-in recipes are already in the app
    try {
      // generatedFor names diets and health conditions: keep it out of the collection all users can read.
      const { generatedFor, ...shared } = recipe;
      await setDoc(doc(db, 'recipes', recipe.id), {
        ...shared,
        uid: auth.currentUser.uid
      });
    } catch (e) {
      console.error("Failed to save generated recipe to global collection", e);
    }
  }
};

export const generateRecipes = async (
  count: number,
  likedTags: string[],
  dislikedTags: string[],
  dietary: string[],
  dislikedIngredients: string[],
  favoriteCuisines: string[],
  goals: string[],
  seenMealNames: string[] = [],
  favoriteMeals: Meal[] = [],
  inventoryItems: string[] = [],
  healthConditions: string[] = [],
  specificMealType?: string,
  trainingDayType?: string,
  weightKg?: number,
  remainingCarbsGrams?: number,
  remainingProteinGrams?: number,
  remainingFatGrams?: number
): Promise<Meal[]> => {
  const constraints: DietConstraints = { dietary, dislikedIngredients, healthConditions };
  const generatedFor = getUncheckableLimits(constraints);
  const favoriteMealNamesStr = favoriteMeals.map(m => m.name).join(", ");

  try {
    const res = await apiFetch("/api/recipes/generate-recipes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        count,
        likedTags,
        dislikedTags,
        dietary,
        dislikedIngredients,
        favoriteCuisines,
        goals,
        seenMealNames,
        favoriteMealNamesStr,
        inventoryItems,
        healthConditions,
        specificMealType,
        trainingDayType,
        weightKg,
        remainingCarbsGrams,
        remainingProteinGrams,
        remainingFatGrams
      })
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || `Server returned status ${res.status}`);
    }
    const contentType = res.headers.get("content-type");
    if (!contentType || contentType.indexOf("application/json") === -1) {
      throw new Error("Received non-JSON response from server. Please try again.");
    }

    const fetchedRecipes = await res.json();
    if (!Array.isArray(fetchedRecipes)) {
      return [];
    }

    const recipes: Meal[] = filterSafeMeals(fetchedRecipes.map((r: any) => normalizeMeal({
      ...r,
      // Built-in recipes the server falls back to ("curated-...") were not made for anyone's condition.
      ...(generatedFor.length > 0 && !String(r.id || '').startsWith('curated-') ? { generatedFor } : {}),
      aiGenerated: !String(r.id || '').startsWith('curated-'),
      // The model's own ids can repeat between batches, and pictures are cached by id, so use our own.
      id: String(r.id || '').startsWith('curated-') ? r.id : `ai-${crypto.randomUUID()}`,
      timeMinutes: typeof r.timeMinutes === 'number' ? r.timeMinutes : parseInt(r.timeMinutes) || 30,
      difficulty: typeof r.difficulty === 'string' ? r.difficulty : 'Intermediate',
      mealType: typeof r.mealType === 'string' && ['Breakfast', 'Lunch', 'Dinner', 'Snack'].includes(r.mealType) ? r.mealType : 'Dinner'
    })), constraints);

    // Return the recipes as soon as the text is ready; the shared copies are saved in the background.
    void saveSharedCopies(recipes);

    return recipes;
  } catch (error) {
    if (error instanceof UsageLimitError) throw error; // tell the user, instead of passing off a stock recipe as new
    // Suppressed recipe generation error (quota/network) as fallback is handled.
    // Fallback if API fails or quota is exceeded
    return filterSafeMeals([
      {
        id: crypto.randomUUID(),
        name: "Quick Quinoa Salad",
        cuisine: "Mediterranean",
        time: "15 min",
        timeMinutes: 15,
        difficulty: "Beginner",
        reason: "A fast, healthy quinoa salad with fresh veggies.",
        details: "Perfect for a quick lunch.",
        calories: 450,
        carbsGrams: 50, proteinGrams: 15, fatGrams: 20,
        ingredients: [
          { name: "Quinoa", amount: "1 cup" },
          { name: "Cucumber", amount: "1/2" },
          { name: "Tomatoes", amount: "1/2 cup" },
          { name: "Feta", amount: "1/4 cup" },
          { name: "Olive Oil", amount: "1 tbsp" }
        ],
        steps: ["Boil quinoa", "Chop veggies", "Mix and serve"],
        tags: ["Healthy", "Vegetarian", "Quick"],
        mealType: "Lunch",
        image: "",
        aiGenerated: false
      } as Meal,
      {
        id: crypto.randomUUID(),
        name: "Avocado Toast with Egg",
        cuisine: "American",
        time: "10 min",
        timeMinutes: 10,
        difficulty: "Beginner",
        reason: "Classic avocado toast topped with a sunny-side-up egg.",
        details: "Great for breakfast or a post-workout snack.",
        calories: 350,
        carbsGrams: 30, proteinGrams: 18, fatGrams: 22,
        ingredients: [
          { name: "Bread", amount: "2 slices" },
          { name: "Avocado", amount: "1/2" },
          { name: "Egg", amount: "2" },
          { name: "Salt", amount: "pinch" },
          { name: "Pepper", amount: "pinch" }
        ],
        steps: ["Toast bread", "Mash avocado", "Fry egg", "Assemble"],
        tags: ["Breakfast", "High Protein", "Quick"],
        mealType: "Breakfast",
        image: "",
        aiGenerated: false
      } as Meal
    ], constraints);
  }
};
