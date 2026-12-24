import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  DatasetDishSchema,
  DatasetRestaurantSchema,
  type DatasetDish,
  type DatasetRestaurant,
} from "@twiggy/shared";
import { env, getActiveDataDir } from "../config/env.js";
import { hashPassword } from "../auth/crypto.js";
import { createDbConnection, type DbClient } from "./index.js";
import { cartItems, carts, chatSessions, dishes, orderConfirmations, restaurants, userProfiles, users } from "./schema.js";

export const DEMO_ACCOUNT = {
  name: "Priyam Demo",
  email: "demo@twiggy.app",
  password: "TwiggyDemo!2026",
  city: "Bengaluru" as const,
  address: "MG Road, Bengaluru",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg" as const,
  allergens: ["peanut"] as const,
  defaultBudget: 500,
};

export interface SeedSummary {
  restaurantsImported: number;
  dishesImported: number;
  closedRestaurants: string[];
  csvParityVerified: boolean;
}

/**
 * Simple RFC-4180 compliant CSV parser for cross-checking competition CSV exports.
 */
function parseCsvRows(content: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      if (row.length > 1 || (row.length === 1 && row[0]!.trim() !== "")) {
        rows.push(row);
      }
      row = [];
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || (row.length === 1 && row[0]!.trim() !== "")) {
      rows.push(row);
    }
  }

  const header = rows[0];
  if (!header) return [];
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    for (let i = 0; i < header.length; i++) {
      obj[header[i]!] = cols[i] ?? "";
    }
    return obj;
  });
}

function assertEqualIdSets(
  label: string,
  jsonIds: string[],
  csvIds: string[]
): void {
  if (jsonIds.length !== csvIds.length) {
    throw new Error(
      `${label} count mismatch: JSON has ${jsonIds.length}, CSV has ${csvIds.length}`
    );
  }
  const jsonSet = new Set(jsonIds);
  const csvSet = new Set(csvIds);
  if (jsonSet.size !== jsonIds.length) {
    throw new Error(`${label} JSON contains duplicate IDs`);
  }
  if (csvSet.size !== csvIds.length) {
    throw new Error(`${label} CSV contains duplicate IDs`);
  }
  for (const id of jsonSet) {
    if (!csvSet.has(id)) {
      throw new Error(`${label} ID ${id} exists in JSON but missing in CSV`);
    }
  }
}

export function loadAndValidateDataset(dataDir: string): {
  restaurants: DatasetRestaurant[];
  dishes: DatasetDish[];
} {
  const restaurantsJsonPath = path.join(dataDir, "restaurants.json");
  const dishesJsonPath = path.join(dataDir, "dishes.json");
  const restaurantsCsvPath = path.join(dataDir, "restaurants.csv");
  const dishesCsvPath = path.join(dataDir, "dishes.csv");

  const rawRestaurants = JSON.parse(
    fs.readFileSync(restaurantsJsonPath, "utf8")
  ) as unknown[];
  const rawDishes = JSON.parse(
    fs.readFileSync(dishesJsonPath, "utf8")
  ) as unknown[];

  const validatedRestaurants = rawRestaurants.map((r, idx) => {
    const parsed = DatasetRestaurantSchema.safeParse(r);
    if (!parsed.success) {
      throw new Error(
        `Invalid restaurant at index ${idx}: ${parsed.error.message}`
      );
    }
    return parsed.data;
  });

  const validatedDishes = rawDishes.map((d, idx) => {
    const parsed = DatasetDishSchema.safeParse(d);
    if (!parsed.success) {
      throw new Error(`Invalid dish at index ${idx}: ${parsed.error.message}`);
    }
    return parsed.data;
  });

  // Verify exact competition counts
  if (validatedRestaurants.length !== 120) {
    throw new Error(
      `Expected 120 restaurants, got ${validatedRestaurants.length}`
    );
  }
  if (validatedDishes.length !== 3000) {
    throw new Error(`Expected 3000 dishes, got ${validatedDishes.length}`);
  }

  // Cross-check CSV parity
  const csvRestaurants = parseCsvRows(
    fs.readFileSync(restaurantsCsvPath, "utf8")
  );
  const csvDishes = parseCsvRows(fs.readFileSync(dishesCsvPath, "utf8"));

  assertEqualIdSets(
    "Restaurants",
    validatedRestaurants.map((r) => r.id),
    csvRestaurants.map((r) => r.id ?? "")
  );
  assertEqualIdSets(
    "Dishes",
    validatedDishes.map((d) => d.id),
    csvDishes.map((d) => d.id ?? "")
  );

  // Verify foreign key integrity
  const restaurantIdSet = new Set(validatedRestaurants.map((r) => r.id));
  for (const d of validatedDishes) {
    if (!restaurantIdSet.has(d.restaurant_id)) {
      throw new Error(
        `Orphan dish ${d.id}: restaurant_id ${d.restaurant_id} not found`
      );
    }
  }

  return {
    restaurants: validatedRestaurants,
    dishes: validatedDishes,
  };
}

export async function seedDataset(
  db: DbClient,
  dataDir: string = getActiveDataDir()
): Promise<SeedSummary> {
  const dataset = loadAndValidateDataset(dataDir);

  await db.transaction(async (tx) => {
    // Upsert restaurants in a single statement, preserving exact IDs and verbatim descriptions
    await tx
      .insert(restaurants)
      .values(
        dataset.restaurants.map((r) => ({
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        }))
      )
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
          updatedAt: sql`now()`,
        },
      });

    // Upsert dishes in chunks of 500 to stay well within parameter limits
    const chunkSize = 500;
    for (let i = 0; i < dataset.dishes.length; i += chunkSize) {
      const chunk = dataset.dishes.slice(i, i + chunkSize);
      await tx
        .insert(dishes)
        .values(
          chunk.map((d) => ({
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
          }))
        )
        .onConflictDoUpdate({
          target: dishes.id,
          set: {
            restaurantId: sql`excluded.restaurant_id`,
            name: sql`excluded.name`,
            vegType: sql`excluded.veg_type`,
            jainFriendly: sql`excluded.jain_friendly`,
            spiceLevel: sql`excluded.spice_level`,
            allergens: sql`excluded.allergens`,
            price: sql`excluded.price`,
            prepMinutes: sql`excluded.prep_minutes`,
            rating: sql`excluded.rating`,
            updatedAt: sql`now()`,
          },
        });
    }

    // Anyone can use and edit the public demo account, so each deploy restores its profile.
    await tx
      .insert(users)
      .values({
        name: DEMO_ACCOUNT.name,
        email: DEMO_ACCOUNT.email,
        passwordHash: hashPassword(DEMO_ACCOUNT.password),
        isEvalUser: false,
      })
      .onConflictDoNothing({ target: users.email });

    const [demoUser] = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`${users.email} = ${DEMO_ACCOUNT.email}`)
      .limit(1);

    if (demoUser) {
      const profile = {
        address: DEMO_ACCOUNT.address,
        city: DEMO_ACCOUNT.city,
        lat: DEMO_ACCOUNT.lat,
        lng: DEMO_ACCOUNT.lng,
        locationIsEstimated: false,
        diet: DEMO_ACCOUNT.diet,
        allergens: [...DEMO_ACCOUNT.allergens],
        defaultBudget: DEMO_ACCOUNT.defaultBudget,
      };
      await tx
        .insert(userProfiles)
        .values({ userId: demoUser.id, ...profile })
        .onConflictDoUpdate({ target: userProfiles.userId, set: profile });

      // Empty the shared demo cart and delete its chats on each deploy, while keeping its orders.
      const demoCarts = await tx
        .select({ id: carts.id })
        .from(carts)
        .where(eq(carts.userId, demoUser.id));
      if (demoCarts.length > 0) {
        const cartIds = demoCarts.map((c) => c.id);
        await tx.delete(cartItems).where(inArray(cartItems.cartId, cartIds));
        await tx
          .update(carts)
          .set({ restaurantId: null, version: sql`${carts.version} + 1`, updatedAt: sql`now()` })
          .where(eq(carts.userId, demoUser.id));
      }
      await tx
        .update(orderConfirmations)
        .set({ invalidatedAt: sql`now()` })
        .where(
          and(
            eq(orderConfirmations.userId, demoUser.id),
            isNull(orderConfirmations.consumedAt),
            isNull(orderConfirmations.invalidatedAt)
          )
        );
      await tx.delete(chatSessions).where(eq(chatSessions.userId, demoUser.id));
    }
  });

  const [rCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(restaurants);
  const [dCount] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(dishes);

  return {
    restaurantsImported: rCount?.count ?? 0,
    dishesImported: dCount?.count ?? 0,
    closedRestaurants: dataset.restaurants
      .filter((r) => !r.is_open)
      .map((r) => r.id),
    csvParityVerified: true,
  };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const seedUrl = env.DIRECT_DATABASE_URL || env.DATABASE_URL;
  const conn = createDbConnection(seedUrl);
  seedDataset(conn.db, getActiveDataDir())
    .then((summary) => {
      console.log("Seed complete:", JSON.stringify(summary));
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exitCode = 1;
    })
    .finally(() => conn.close());
}
