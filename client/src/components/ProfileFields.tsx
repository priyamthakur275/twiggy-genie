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

const chip =
  "flex min-h-10 cursor-pointer items-center rounded-xl border border-line bg-white px-3.5 text-sm font-semibold text-ink hover:border-ink/35 has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink";

/** Diet, allergies, budget and address. Used by sign-up and by the profile window. */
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
        <legend className="mb-1.5 font-semibold">What do you eat?</legend>
        <div className="flex flex-wrap gap-2">
          {DIETS.map((diet) => (
            <label key={diet} className={chip}>
              <input type="radio" name="diet" checked={value.diet === diet} onChange={() => set({ diet })} className="sr-only" />
              {DIET_NAMES[diet]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 font-semibold">Allergies</legend>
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
        <p className="mt-1.5 text-[0.95rem] text-soft">Dishes that list these can never be added to your cart.</p>
      </fieldset>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block font-semibold">City</span>
          <select
            value={value.city}
            // A saved street does not exist in the new city, so ask for the address again.
            onChange={(e) => set({ city: e.target.value as City, ...(addressRequired && { address: "" }) })}
            className={field}
          >
            {CITIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block font-semibold">Usual budget (₹)</span>
          <input
            type="number"
            required
            min={50}
            max={50000}
            inputMode="numeric"
            value={value.budget}
            onChange={(e) => set({ budget: e.target.value })}
            className={field}
          />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block font-semibold">Delivery address{!addressRequired && " (optional)"}</span>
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
