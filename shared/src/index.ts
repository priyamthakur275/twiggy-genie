import { z } from "zod";

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export type City = (typeof CITIES)[number];
export const CitySchema = z.enum(CITIES);

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];
export const DietSchema = z.enum(DIETS);

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];
export const VegTypeSchema = z.enum(VEG_TYPES);

export const ALLERGENS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
] as const;
export type Allergen = (typeof ALLERGENS)[number];
export const AllergenSchema = z.enum(ALLERGENS);

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const OrderStatusSchema = z.enum(ORDER_STATUSES);

export const CANCELLABLE_ORDER_STATUSES: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
];

/**
 * Deterministic city-center test coordinates derived from the competition dataset
 * restaurant averages. Used when a user/eval profile omits explicit lat/lng.
 */
export const CITY_TEST_LOCATIONS: Record<
  City,
  { address: string; lat: number; lng: number }
> = {
  Bengaluru: {
    address: "MG Road, Bengaluru",
    lat: 12.968,
    lng: 77.5871,
  },
  Mumbai: {
    address: "Bandra-Kurla, Mumbai",
    lat: 19.059,
    lng: 72.8782,
  },
  Delhi: {
    address: "Connaught Place, Delhi",
    lat: 28.6225,
    lng: 77.2146,
  },
  Hyderabad: {
    address: "Banjara Hills, Hyderabad",
    lat: 17.3892,
    lng: 78.4804,
  },
  Chennai: {
    address: "T. Nagar, Chennai",
    lat: 13.0689,
    lng: 80.2747,
  },
  Pune: {
    address: "Shivajinagar, Pune",
    lat: 18.5116,
    lng: 73.8745,
  },
};

const ALLERGEN_ALIAS_MAP: Record<string, Allergen> = {
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  cream: "dairy",
  butter: "dairy",
  ghee: "dairy",
  cheese: "dairy",
  paneer: "dairy",
  curd: "dairy",
  yogurt: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  barley: "gluten",
  rye: "gluten",
  maida: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  "soy sauce": "soy",
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  "moongphali": "peanut",
  tree_nut: "tree_nut",
  treenut: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  hazelnut: "tree_nut",
  egg: "egg",
  eggs: "egg",
  shellfish: "shellfish",
  "shell fish": "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  mussel: "shellfish",
  mussels: "shellfish",
  oyster: "shellfish",
  clam: "shellfish",
  clams: "shellfish",
  squid: "shellfish",
};

/**
 * Normalizes a free-text allergen string to one of the 7 canonical dataset categories.
 * Returns null if unrecognized.
 */
export function normalizeAllergenAlias(raw: string): Allergen | null {
  const cleaned = raw.trim().toLowerCase().replace(/[-]+/g, " ").replace(/\s+/g, " ");
  if (ALLERGEN_ALIAS_MAP[cleaned]) {
    return ALLERGEN_ALIAS_MAP[cleaned];
  }
  const underscored = cleaned.replace(/\s+/g, "_");
  if (ALLERGEN_ALIAS_MAP[underscored]) {
    return ALLERGEN_ALIAS_MAP[underscored];
  }
  return null;
}

/**
 * Everyday words that cover more than one category. Someone who says "nuts"
 * may mean peanuts, tree nuts or both, so we block both.
 */
const ALLERGEN_GROUPS: Record<string, Allergen[]> = {
  nut: ["peanut", "tree_nut"],
  nuts: ["peanut", "tree_nut"],
};

/** All categories covered by one free-text word. Empty if it is not recognized. */
export function expandAllergen(raw: string): Allergen[] {
  const group = ALLERGEN_GROUPS[raw.trim().toLowerCase()];
  if (group) return group;
  const single = normalizeAllergenAlias(raw);
  return single ? [single] : [];
}

/**
 * Normalizes a list of allergen strings, deduplicating canonical values.
 * Throws if an unknown allergen string is supplied in strict mode.
 */
export function normalizeAllergens(
  input: readonly string[],
  options: { strict?: boolean } = {}
): Allergen[] {
  const result = new Set<Allergen>();
  const unknown: string[] = [];
  for (const raw of input) {
    const matches = expandAllergen(raw);
    if (matches.length === 0) unknown.push(raw);
    for (const allergen of matches) result.add(allergen);
  }
  if (options.strict && unknown.length > 0) {
    throw new Error(
      `Unsupported allergen(s): ${unknown.join(", ")}. Allowed categories: ${ALLERGENS.join(", ")}`
    );
  }
  return [...result];
}

export const AllergenListInputSchema = z
  .array(z.string().min(1).max(64))
  .default([])
  .transform((items, ctx) => {
    const result = new Set<Allergen>();
    const unknown: string[] = [];
    for (const item of items) {
      const matches = expandAllergen(item);
      if (matches.length === 0) unknown.push(item);
      for (const allergen of matches) result.add(allergen);
    }
    if (unknown.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unsupported allergen(s): ${unknown.join(", ")}. Allowed: ${ALLERGENS.join(", ")}`,
      });
      return z.NEVER;
    }
    return [...result];
  });

// --- Auth & Profile Schemas ---

export function isGuestEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith("@guest.twiggy.local");
}

export function isReservedEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return (
    normalized.endsWith("@guest.twiggy.local") ||
    normalized.endsWith("@eval.twiggy.local")
  );
}

export const SignupRequestSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z
    .string()
    .trim()
    .email("Valid email is required")
    .max(255)
    .toLowerCase()
    .refine((email) => !isReservedEmail(email), {
      message: "This email domain is reserved. Use your own email address.",
    }),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
  address: z.string().trim().min(3).max(500).optional(),
  city: CitySchema.default("Bengaluru"),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: DietSchema.default("veg"),
  allergens: AllergenListInputSchema,
  default_budget: z.number().int().min(50).max(50000).default(500),
});
export type SignupRequest = z.infer<typeof SignupRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().trim().email().max(255).toLowerCase(),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const ChangePasswordRequestSchema = z.object({
  current_password: z.string().min(1, "Enter your current password").max(128),
  new_password: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128),
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

export const UpdateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    address: z.string().trim().min(3).max(500).optional(),
    city: CitySchema.optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    diet: DietSchema.optional(),
    allergens: z
      .array(z.string().min(1).max(64))
      .transform((items, ctx) => {
        const result = new Set<Allergen>();
        const unknown: string[] = [];
        for (const item of items) {
          const matches = expandAllergen(item);
          if (matches.length === 0) unknown.push(item);
          for (const allergen of matches) result.add(allergen);
        }
        if (unknown.length > 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Unsupported allergen(s): ${unknown.join(", ")}`,
          });
          return z.NEVER;
        }
        return [...result];
      })
      .optional(),
    default_budget: z.number().int().min(50).max(50000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one profile field must be provided",
  });
export type UpdateProfileRequest = z.infer<typeof UpdateProfileSchema>;

/**
 * Required automated evaluation contract:
 * POST /api/eval/token
 * Request: { "diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500 }
 * Response: { "token": "..." }
 */
export const EvalTokenRequestSchema = z.object({
  diet: DietSchema,
  allergens: AllergenListInputSchema,
  city: CitySchema,
  budget: z
    .number()
    .min(0)
    .max(1_000_000)
    .nullable()
    .optional()
    .transform((v) => (v === null || v === undefined ? 500 : Math.floor(v))),
  address: z.string().trim().min(3).max(500).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

export function isReservedTokenLabel(label: string): boolean {
  const normalized = label.trim().toLowerCase();
  return normalized.startsWith("session-") || normalized === "eval-token";
}

export const CreateTokenRequestSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .default("MCP client token")
    .refine((label) => !isReservedTokenLabel(label), {
      message: "This token label is reserved. Choose a different label.",
    }),
  expires_in_days: z.number().int().min(1).max(90).optional().default(30),
});

// --- Dataset Validation Schemas ---

export const DatasetRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/, "Restaurant ID must match R001..R999"),
  name: z.string().min(1).max(200),
  city: CitySchema,
  cuisine: z.string().min(1).max(100),
  description: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});
export type DatasetRestaurant = z.infer<typeof DatasetRestaurantSchema>;

export const DatasetDishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/, "Dish ID must match D0001..D9999"),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1).max(200),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  // Actual dataset contains spice_level 0..5 (even though README notes 1..5).
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(AllergenSchema),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});
export type DatasetDish = z.infer<typeof DatasetDishSchema>;

// --- Trust Layer Types (shared across REST, MCP, and React UI) ---

export interface TrustCheck {
  key: "diet" | "allergens" | "restaurant" | "budget" | "eta" | "address" | "quantity" | "confirmation";
  label: string;
  passed: boolean;
  detail: string;
}

export interface SafetyReceipt {
  eligible: boolean;
  checks: TrustCheck[];
  allergen_disclaimer: string;
  generated_at: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  is_eval_user: boolean;
  created_at: string;
}

export interface PublicProfile {
  address: string;
  city: City;
  lat: number;
  lng: number;
  location_is_estimated: boolean;
  diet: Diet;
  allergens: Allergen[];
  default_budget: number;
  updated_at: string;
}

// --- Commerce Layer Schemas & Types (shared across REST, MCP, and React UI) ---

export const SearchRestaurantsInputSchema = z.object({
  city: CitySchema.optional(),
  cuisine: z.string().trim().min(1).max(100).optional(),
  query: z.string().trim().min(1).max(200).optional(),
  veg_only: z.boolean().optional(),
  diet: DietSchema.optional(),
  max_price: z.number().int().positive().max(1_000_000).optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_minutes: z.number().int().positive().max(300).optional(),
  spice_min: z.number().int().min(0).max(5).optional(),
  spice_max: z.number().int().min(0).max(5).optional(),
  include_closed: z.boolean().optional().default(false),
  limit: z.number().int().min(1).max(50).optional().default(20),
});
export type SearchRestaurantsInput = z.infer<typeof SearchRestaurantsInputSchema>;

export const MAX_ITEM_QUANTITY = 50;

export const AddToCartInputSchema = z.object({
  dish_id: z.string().trim().min(1).max(20),
  quantity: z
    .number()
    .int("Quantity must be a whole number")
    .min(1, "Quantity must be at least 1")
    .max(MAX_ITEM_QUANTITY, `Quantity cannot exceed ${MAX_ITEM_QUANTITY}`),
  replace_cart: z.boolean().optional().default(false),
});
export type AddToCartInput = z.infer<typeof AddToCartInputSchema>;

export const UpdateCartItemInputSchema = z.object({
  quantity: z
    .number()
    .int("Quantity must be a whole number")
    .min(0, "Quantity cannot be negative")
    .max(MAX_ITEM_QUANTITY, `Quantity cannot exceed ${MAX_ITEM_QUANTITY}`),
});
export type UpdateCartItemInput = z.infer<typeof UpdateCartItemInputSchema>;

export const PlaceOrderInputSchema = z.object({
  confirmation_id: z.string().trim().min(1, "confirmation_id is required").max(200),
});
export type PlaceOrderInput = z.infer<typeof PlaceOrderInputSchema>;

export const CancelOrderInputSchema = z.object({
  reason: z.string().trim().min(1).max(500).optional(),
});
export type CancelOrderInput = z.infer<typeof CancelOrderInputSchema>;

export const ALLERGEN_DISCLAIMER =
  "Allergen checks are based on the dataset's listed allergens for each dish. Always confirm directly with the restaurant if you have a severe allergy.";

/** For when the answer to placing an order is lost. Nobody may say then that there is no order. */
export const ORDER_PENDING_TEXT =
  "I could not find out whether this order went through, so its confirmation is pending. Please check the Orders page before you order again.";

/** What to show when placing an order failed. Only a refusal from the server (4xx) proves that there is no order. */
export function placeOrderProblem(answer: { status: number; message: string } | null): string {
  return answer && answer.status >= 400 && answer.status < 500 ? answer.message : ORDER_PENDING_TEXT;
}

// --- Speech Normalization (shared across server TTS and browser fallback) ---

export const MAX_SPEAK_CHARS = 480;

/**
 * Normalizes a Genie reply into crisp, human-sounding spoken text for both
 * Gemini TTS and browser SpeechSynthesis fallback:
 * - ₹310 / Rs. 310 / ₹2,150 -> "310 rupees" / "2150 rupees" (or रुपये in Devanagari text)
 * - ORD-72E17BAB84 -> "your order" (or आपका ऑर्डर in Devanagari text)
 * - Strips markdown bullets, backticks, pipes, URLs, emojis, and parenthetical IDs like (R007) / (D042)
 */
export function normalizeTextForSpeech(text: string, lang: "en-IN" | "hi-IN" = "en-IN"): string {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const isHindi = lang === "hi-IN" || hasDevanagari;
  return text
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\(\s*(?:(?:dish|restaurant)?_?id\s*[:=]?\s*)?[RD]\d{3,4}(?:\s*[,;/]\s*[RD]\d{3,4})*\s*\)/gi, "")
    .replace(/\bORD-[A-Za-z0-9-]+\b/gi, hasDevanagari ? "आपका ऑर्डर" : "your order")
    .replace(/(?:₹|(?:\bRs\.?|\bINR)\s*)\s?(\d(?:[\d,]*\d)?(?:\.\d{1,2})?)/gi, (_match, amount: string) => {
      const clean = amount.replace(/,/g, "");
      return isHindi ? `${clean} रुपये` : `${clean} rupees`;
    })
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/^\s*(?:\d+\.|[-•*])\s*/gm, "")
    .replace(/\s*\|\s*/g, ", ")
    .replace(/[*`#_~>]+/g, "")
    .replace(/\n+/g, ". ")
    .replace(/\s+([.,!?।])/g, "$1")
    .replace(/([.,!?।])\s*\1+/g, "$1")
    .replace(/,\s*\./g, ".")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Trims normalized speech text cleanly at a sentence boundary under maxChars. */
export function trimSpeechText(text: string, maxChars = MAX_SPEAK_CHARS): string {
  if (text.length <= maxChars) return text;
  const sliced = text.slice(0, maxChars);
  let lastSentenceEnd = -1;
  for (let i = sliced.length - 1; i >= 80; i--) {
    const ch = sliced[i]!;
    if (ch === "." || ch === "!" || ch === "?" || ch === "।") {
      if (i === sliced.length - 1 || /\s/.test(sliced[i + 1]!)) {
        lastSentenceEnd = i + 1;
        break;
      }
    }
  }
  if (lastSentenceEnd > 0) return sliced.slice(0, lastSentenceEnd).trim();
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim();
}
