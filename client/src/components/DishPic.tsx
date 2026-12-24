/**
 * Real photos of each kind of food, by the people named on /photos.html.
 * They are examples: the restaurants come from the contest dataset, which has no photos.
 */
const FILES = import.meta.glob<string>("../photos/*.webp", { eager: true, query: "?url", import: "default" });

/** The dish that stands for a cuisine. */
export const CUISINE_DISH: Record<string, string> = {
  Biryani: "Paneer Biryani",
  Chinese: "Veg Hakka Noodles",
  Desserts: "Gulab Jamun",
  Healthy: "Quinoa Salad",
  "North Indian": "Paneer Butter Masala",
  Seafood: "Fish Fry",
  "South Indian": "Masala Dosa",
  "Street Food": "Pani Puri",
};

/** "Rasmalai (Large)" is a size of "Rasmalai". */
export const baseName = (dish: string) => dish.replace(/ \(.*/, "");

const slug = (dish: string) => baseName(dish).toLowerCase().replaceAll(" ", "-");

/** Deterministically picks variant 1 or 2 for a restaurant so the same restaurant always shows the same photo. */
function pickVariant(key: string, restaurantId?: string): string {
  const second = FILES[`../photos/${key}-2-s.webp`];
  if (!second || !restaurantId) return key;
  let sum = 0;
  for (let i = 0; i < restaurantId.length; i++) sum += restaurantId.charCodeAt(i);
  return sum % 2 === 1 ? `${key}-2` : key;
}

/** One photo. It never carries information that is not in the text next to it, so it has no description. */
export function DishPic({
  name,
  big = false,
  now = false,
  restaurantId,
  className = "",
}: {
  name: string;
  big?: boolean;
  now?: boolean;
  restaurantId?: string;
  className?: string;
}) {
  const key = pickVariant(slug(name), restaurantId);
  const small = FILES[`../photos/${key}-s.webp`];
  if (!small) return <span aria-hidden="true" className={`block bg-steel ${className}`} />;
  return (
    <img
      src={big ? FILES[`../photos/${key}.webp`] : small}
      alt=""
      loading={now ? "eager" : "lazy"}
      decoding="async"
      className={`block bg-steel object-cover ${className}`}
    />
  );
}
