import { createHash } from "node:crypto";
import {
  CANCELLABLE_ORDER_STATUSES,
  type Allergen,
  type City,
  type Diet,
  type OrderStatus,
  type PublicProfile,
  type VegType,
} from "@twiggy/shared";
import type { AppEnv } from "../config/env.js";

export interface CommerceConfig {
  etaRoadFactor: number;
  etaAvgSpeedKmph: number;
  orderStageSeconds: number;
  confirmationTtlSeconds: number;
  highValueThresholdInr: number;
  enforceOpenHoursClock: boolean;
}

export function buildCommerceConfig(appEnv: AppEnv): CommerceConfig {
  return {
    etaRoadFactor: appEnv.ETA_ROAD_FACTOR,
    etaAvgSpeedKmph: appEnv.ETA_AVG_SPEED_KMPH,
    orderStageSeconds: appEnv.ORDER_STAGE_SECONDS,
    confirmationTtlSeconds: appEnv.CONFIRMATION_TTL_SECONDS,
    highValueThresholdInr: appEnv.HIGH_VALUE_THRESHOLD_INR,
    enforceOpenHoursClock: appEnv.ENFORCE_OPEN_HOURS_CLOCK,
  };
}

/**
 * Deterministic dietary rules enforced in backend code.
 * - veg: only veg_type = 'veg'
 * - jain: veg_type = 'veg' AND jain_friendly = true
 * - eggetarian: veg_type IN ('veg', 'egg')
 * - nonveg: all veg_types permitted
 */
export function isDishAllowedForDiet(
  dish: { vegType: VegType; jainFriendly: boolean },
  diet: Diet
): boolean {
  switch (diet) {
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}

/**
 * Diet strictness ranking used to ensure a search filter can narrow a user's
 * profile diet (e.g. nonveg asking for veg today) but never relax it.
 */
const DIET_STRICTNESS: Record<Diet, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export function effectiveDiet(profileDiet: Diet, requestedDiet?: Diet): Diet {
  if (!requestedDiet) return profileDiet;
  return DIET_STRICTNESS[requestedDiet] >= DIET_STRICTNESS[profileDiet]
    ? requestedDiet
    : profileDiet;
}

export function getConflictingAllergens(
  dishAllergens: readonly Allergen[],
  userAllergens: readonly Allergen[]
): Allergen[] {
  if (userAllergens.length === 0 || dishAllergens.length === 0) return [];
  const blocked = new Set<Allergen>(userAllergens);
  return dishAllergens.filter((a) => blocked.has(a));
}

export interface DishSafetyResult {
  allowed: boolean;
  code:
    | "OK"
    | "RESTAURANT_CLOSED"
    | "DIET_VIOLATION"
    | "ALLERGEN_VIOLATION";
  reason: string | null;
  conflicting_allergens: Allergen[];
}

export function evaluateDishSafety(
  dish: { name: string; vegType: VegType; jainFriendly: boolean; allergens: Allergen[] },
  restaurant: { name: string; isOpen: boolean },
  profile: { diet: Diet; allergens: Allergen[] }
): DishSafetyResult {
  if (!restaurant.isOpen) {
    return {
      allowed: false,
      code: "RESTAURANT_CLOSED",
      reason: `${restaurant.name} is currently closed and not accepting orders.`,
      conflicting_allergens: [],
    };
  }

  if (!isDishAllowedForDiet(dish, profile.diet)) {
    const label =
      profile.diet === "jain"
        ? "Jain (vegetarian and Jain-friendly)"
        : profile.diet;
    return {
      allowed: false,
      code: "DIET_VIOLATION",
      reason: `${dish.name} does not match your ${label} dietary preference.`,
      conflicting_allergens: [],
    };
  }

  const conflicts = getConflictingAllergens(dish.allergens, profile.allergens);
  if (conflicts.length > 0) {
    return {
      allowed: false,
      code: "ALLERGEN_VIOLATION",
      reason: `${dish.name} contains listed allergen(s): ${conflicts.join(", ")}.`,
      conflicting_allergens: conflicts,
    };
  }

  return {
    allowed: true,
    code: "OK",
    reason: null,
    conflicting_allergens: [],
  };
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface EtaBreakdown {
  prep_minutes: number;
  distance_km: number;
  road_distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  eta_estimated: boolean;
}

export function calculateTravelMinutes(
  restaurant: { lat: number; lng: number },
  profile: Pick<PublicProfile, "lat" | "lng" | "location_is_estimated">,
  config: Pick<CommerceConfig, "etaRoadFactor" | "etaAvgSpeedKmph">
): Omit<EtaBreakdown, "prep_minutes" | "eta_minutes"> {
  const directKm = haversineKm(
    restaurant.lat,
    restaurant.lng,
    profile.lat,
    profile.lng
  );
  const roadKm = directKm * config.etaRoadFactor;
  const rawMinutes = Math.ceil((roadKm / config.etaAvgSpeedKmph) * 60);
  const travelMinutes = Math.max(5, rawMinutes);

  return {
    distance_km: Math.round(directKm * 100) / 100,
    road_distance_km: Math.round(roadKm * 100) / 100,
    travel_minutes: travelMinutes,
    eta_estimated: profile.location_is_estimated,
  };
}

export function calculateEta(
  prepMinutes: number,
  restaurant: { lat: number; lng: number },
  profile: Pick<PublicProfile, "lat" | "lng" | "location_is_estimated">,
  config: Pick<CommerceConfig, "etaRoadFactor" | "etaAvgSpeedKmph">
): EtaBreakdown {
  const travel = calculateTravelMinutes(restaurant, profile, config);
  return {
    prep_minutes: prepMinutes,
    ...travel,
    eta_minutes: prepMinutes + travel.travel_minutes,
  };
}

/**
 * Checks whether `now` falls within `openHours` (e.g. "10:00-23:00" or overnight "18:00-02:00")
 * in Asia/Kolkata (IST, UTC+5:30).
 */
export function isWithinOpenHoursIst(
  openHours: string,
  now: Date = new Date()
): boolean {
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(openHours.trim());
  if (!match) return true;

  const startMin = Number(match[1]) * 60 + Number(match[2]);
  const endMin = Number(match[3]) * 60 + Number(match[4]);

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const currentMin = hour * 60 + minute;

  if (endMin > startMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight window (e.g. 18:00-02:00)
  return currentMin >= startMin || currentMin < endMin;
}

export interface SnapshotItem {
  dish_id: string;
  quantity: number;
  unit_price: number;
}

/**
 * Deterministic SHA-256 hash tying a confirmation handle to exact cart contents,
 * total, delivery address/coordinates, and active dietary/allergen constraints.
 */
export function computeCartSnapshotHash(input: {
  restaurantId: string;
  items: SnapshotItem[];
  totalAmount: number;
  deliveryAddress: string;
  deliveryCity: City;
  deliveryLat: number;
  deliveryLng: number;
  diet: Diet;
  allergens: readonly Allergen[];
}): string {
  const sortedItems = [...input.items]
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
    .map((item) => ({
      dish_id: item.dish_id,
      quantity: item.quantity,
      unit_price: item.unit_price,
    }));

  const canonical = JSON.stringify({
    restaurant_id: input.restaurantId,
    items: sortedItems,
    total_amount: input.totalAmount,
    delivery_address: input.deliveryAddress,
    delivery_city: input.deliveryCity,
    delivery_lat: Number(input.deliveryLat.toFixed(6)),
    delivery_lng: Number(input.deliveryLng.toFixed(6)),
    diet: input.diet,
    allergens: [...input.allergens].sort(),
  });

  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export const ACTIVE_LIFECYCLE_STAGES: readonly OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

/**
 * Pure deterministic order lifecycle simulator derived from elapsed time since `placedAt`.
 * Terminal states (CANCELLED, DELIVERED) are never progressed.
 */
export function computeSimulatedOrderStatus(
  order: { status: OrderStatus; placedAt: Date },
  stageSeconds: number,
  now: Date = new Date()
): { status: OrderStatus; stageIndex: number; nextStageAt: Date | null } {
  if (order.status === "CANCELLED") {
    return { status: "CANCELLED", stageIndex: -1, nextStageAt: null };
  }
  if (order.status === "DELIVERED") {
    return {
      status: "DELIVERED",
      stageIndex: ACTIVE_LIFECYCLE_STAGES.length - 1,
      nextStageAt: null,
    };
  }

  const elapsedSeconds = Math.max(
    0,
    (now.getTime() - order.placedAt.getTime()) / 1000
  );
  const rawIndex = Math.floor(elapsedSeconds / stageSeconds);
  const stageIndex = Math.min(rawIndex, ACTIVE_LIFECYCLE_STAGES.length - 1);
  const nextStatus = ACTIVE_LIFECYCLE_STAGES[stageIndex]!;
  const nextStageAt =
    stageIndex < ACTIVE_LIFECYCLE_STAGES.length - 1
      ? new Date(
          order.placedAt.getTime() + (stageIndex + 1) * stageSeconds * 1000
        )
      : null;

  return { status: nextStatus, stageIndex, nextStageAt };
}

export function isOrderCancellable(status: OrderStatus): boolean {
  return CANCELLABLE_ORDER_STATUSES.includes(status);
}
