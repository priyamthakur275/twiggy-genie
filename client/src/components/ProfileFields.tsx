import { Check } from "lucide-react";
import { ALLERGENS, CITIES, DIETS, type Allergen, type City, type Diet, type PublicProfile } from "@twiggy/shared";
import { allergenName, DIET_NAMES, field } from "./ui";

export interface FoodProfile {
  city: City;
  address: string;
  diet: Diet;
  allergens: Allergen[];
  budget: string;
}

export const toFoodProfile = (p: PublicProfile): FoodProfile => ({
  city: p.city,
  address: p.address,
  diet: p.diet,
  allergens: p.allergens,
  budget: String(p.default_budget),
});

const DIET_HINTS: Record<Diet, string> = {
  veg: "Plant & dairy only",
  jain: "No onion, garlic, or roots",
  eggetarian: "Vegetarian plus egg",
  nonveg: "All menu options",
};

const chip =
  "flex min-h-10 cursor-pointer items-center rounded-xl border border-line bg-white px-3.5 text-sm font-semibold text-ink hover:border-ink/35 has-checked:border-obsidian has-checked:bg-obsidian has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink";

/** Tactile 2×2 diet cards, allergen chips, city, budget and address. Used by sign-up and ProfileDialog. */
export function ProfileFields({
  value,
  onChange,
  addressRequired = false,
}: {
  value: FoodProfile;
  onChange: (next: FoodProfile) => void;
  addressRequired?: boolean;
}) {
  const set = (change: Partial<FoodProfile>) => onChange({ ...value, ...change });
  return (
    <>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-ink">What do you eat?</legend>
        <div className="grid grid-cols-2 gap-2.5">
          {DIETS.map((diet) => {
            const active = value.diet === diet;
            return (
              <label
                key={diet}
                className={`flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${
                  active
                    ? "border-obsidian bg-obsidian text-white shadow-sm"
                    : "border-line bg-white text-ink hover:border-ink/35"
                }`}
              >
                <input
                  type="radio"
                  name="diet"
                  checked={active}
                  onChange={() => set({ diet })}
                  className="sr-only"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-bold">{DIET_NAMES[diet]}</span>
                  <span className={`block text-xs ${active ? "text-stone-300" : "text-soft"}`}>
                    {DIET_HINTS[diet]}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    active ? "border-emerald-400 bg-emerald-500 text-white" : "border-stone-300"
                  }`}
                >
                  {active && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold text-ink">Allergies</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => (
            <label key={a} className={`${chip} capitalize`}>
              <input
                type="checkbox"
                checked={value.allergens.includes(a)}
                onChange={(e) => set({ allergens: e.target.checked ? [...value.allergens, a] : value.allergens.filter((x) => x !== a) })}
                className="sr-only"
              />
              {allergenName(a)}
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-soft">Dishes that list these can never be added to your cart.</p>
      </fieldset>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">City</span>
          <select
            value={value.city}
            onChange={(e) => set({ city: e.target.value as City, ...(addressRequired && { address: "" }) })}
            className={field}
          >
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Usual budget (₹)</span>
          <input
            type="number"
            required
            min={50}
            max={50000}
            inputMode="numeric"
            value={value.budget}
            onChange={(e) => set({ budget: e.target.value })}
            className={`${field} num`}
          />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">Delivery address{!addressRequired && " (optional)"}</span>
        <input
          autoComplete="street-address"
          required={addressRequired}
          minLength={3}
          placeholder={addressRequired ? `Your address in ${value.city}` : "Leave empty to use the city centre"}
          value={value.address}
          onChange={(e) => set({ address: e.target.value })}
          className={field}
        />
      </label>
    </>
  );
}
