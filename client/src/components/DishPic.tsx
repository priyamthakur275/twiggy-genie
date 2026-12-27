import { memo, useLayoutEffect, useRef, useState } from "react";

/**
 * Real photos of each kind of food, by the people named on /photos.html.
 * They are examples: the restaurants come from the sample dataset, which has no photos.
 */
const FILES = import.meta.glob<string>("../photos/*.webp", { eager: true, query: "?url", import: "default" });
const LOADED_SRCS = new Set<string>();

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

/** Deterministic non-negative hash so cover choices stay diverse across adjacent cards and stable across pages. */
export function deterministicHash(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Some foods have two photos. The name of the restaurant decides, because every page knows it, so one restaurant always shows the same one. */
function pickVariant(key: string, restaurant?: string): string {
  const second = FILES[`../photos/${key}-2-s.webp`];
  if (!second || !restaurant) return key;
  let sum = 0;
  for (let i = 0; i < restaurant.length; i++) sum += restaurant.charCodeAt(i);
  return sum % 2 === 1 ? `${key}-2` : key;
}

/** One photo. It never carries information that is not in the text next to it, so it has no description. */
export const DishPic = memo(function DishPic({
  name,
  big = false,
  now = false,
  priority,
  restaurant,
  className = "",
}: {
  name: string;
  big?: boolean;
  now?: boolean;
  priority?: "high" | "low";
  restaurant?: string;
  className?: string;
}) {
  const key = pickVariant(slug(name), restaurant);
  const small = FILES[`../photos/${key}-s.webp`];
  const src = big ? FILES[`../photos/${key}.webp`] : small;
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(() => (src ? LOADED_SRCS.has(src) : true));

  useLayoutEffect(() => {
    if (!src) return;
    if (LOADED_SRCS.has(src)) {
      setLoaded(true);
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      LOADED_SRCS.add(src);
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  if (!small || !src) return <span aria-hidden="true" className={`block bg-steel ${className}`} />;
  const eager = now || priority === "high";
  return (
    <img
      ref={imgRef}
      src={src}
      alt=""
      loading={eager ? "eager" : "lazy"}
      fetchPriority={priority === "high" ? "high" : priority === "low" ? "low" : undefined}
      decoding="async"
      onLoad={() => {
        LOADED_SRCS.add(src);
        setLoaded(true);
      }}
      onError={() => setLoaded(true)}
      className={`block bg-steel object-cover object-center transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${loaded ? "opacity-100" : "opacity-0"} ${className}`}
    />
  );
});
