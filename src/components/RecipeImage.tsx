import React, { useEffect, useRef, useState } from 'react';
import { Utensils } from 'lucide-react';
import { Meal } from '../data/recipes';
import { getOrGenerateRecipeImage } from '../services/imageGenerator';
import { AI_TEXT } from '../utils/aiLabels';

interface RecipeImageProps {
  meal: Meal;
  /** Size and position of the picture area. */
  className?: string;
  /** Extra classes for the picture itself (filters, hover effects). */
  imgClassName?: string;
  /** Text and position of the "made by AI" label. */
  label?: string;
  labelClassName?: string;
}

const isGeneratedImage = (url?: string | null): url is string => !!url && url.startsWith('data:image');

export const RecipeImage: React.FC<RecipeImageProps> = ({
  meal, className = '', imgClassName = '', label = AI_TEXT.image, labelClassName = 'bottom-2 right-2',
}) => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const placeholderRef = useRef<HTMLDivElement>(null);
  const [isOnScreen, setIsOnScreen] = useState(false);

  // Making a picture costs money, so wait until the card is on screen or about to be.
  useEffect(() => {
    const el = placeholderRef.current;
    if (isOnScreen || !el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsOnScreen(true);
      return;
    }
    const observer = new IntersectionObserver(
      entries => { if (entries.some(e => e.isIntersecting)) setIsOnScreen(true); },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isOnScreen]);

  useEffect(() => {
    if (!isOnScreen) return;
    let isMounted = true;
    setIsLoading(true);
    setImageUrl(null);

    const loadImage = async () => {
      // Only pictures made by our own AI are shown. Older recipes can hold links to outside picture
      // services in `meal.image`; those are ignored, and a plain placeholder shows if there is no picture.
      const url = isGeneratedImage(meal.image)
        ? meal.image
        : await getOrGenerateRecipeImage(meal.id, meal.name, meal.cuisine, meal.details).catch(() => null);
      if (isMounted) {
        setImageUrl(url);
        setIsLoading(false);
      }
    };

    loadImage();

    return () => {
      isMounted = false;
    };
  }, [isOnScreen, meal.id, meal.name, meal.cuisine, meal.details]);

  if (!imageUrl) {
    return (
      <div
        ref={placeholderRef}
        role="img"
        aria-label={isLoading ? `Loading picture of ${meal.name}` : `No picture of ${meal.name}`}
        className={`bg-stone-800 flex items-center justify-center text-stone-500 ${isLoading ? 'animate-pulse' : ''} ${className}`}
      >
        <Utensils className="w-8 h-8 opacity-50" />
      </div>
    );
  }

  // The label sits outside the picture's own effects and has a z-index, so the dark gradients that
  // screens lay over the picture do not hide it.
  return (
    <div className={`relative overflow-hidden ${className}`}>
      <img src={imageUrl} alt={meal.name} className={`w-full h-full object-cover ${imgClassName}`} />
      <span className={`absolute z-10 pointer-events-none bg-black/70 text-white text-[10px] leading-tight font-medium px-2 py-1 rounded-md ${labelClassName}`}>
        {label}
      </span>
    </div>
  );
};
