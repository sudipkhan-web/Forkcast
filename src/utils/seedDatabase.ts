import { doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { ALL_MEALS } from '../data/recipes';

export const seedDatabase = async () => {
  try {
    const promises = ALL_MEALS.map(async (meal) => {
      await setDoc(doc(db, 'recipes', meal.id), {
        ...meal,
        image: meal.image || ''
      }, { merge: true });
    });
    
    // We can just fire and forget or await it
    // Let's fire and forget so we don't break signup speed
    Promise.all(promises).catch(console.error);
  } catch (error) {
    console.error("Error seeding database:", error);
  }
};
