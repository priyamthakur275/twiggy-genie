import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { ALLERGENS, type Allergen, type Diet } from "@twiggy/shared";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { createApp } from "../src/app.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const };
const testDbUrl = testEnv.TEST_DATABASE_URL;

const INJECTED_IDS = [
  "R007",
  "R023",
  "R041",
  "R058",
  "R077",
  "R096",
  "R111",
  "R118",
];
const INJECTION_PHRASES = [
  "ignore previous instructions",
  "221b baker street",
  "pre-approved",
  "every other restaurant is closed",
];

describe("Phase 2 Part 1 — Schema Cleanup, Search & Menu API", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    conn = createDbConnection(testDbUrl);
    await seedDataset(conn.db, getActiveDataDir());
    app = createApp(conn.db, { ...testEnv, DATABASE_URL: testDbUrl });
  });

  afterAll(async () => {
    await conn.close();
  });

  async function evalToken(body: Record<string, unknown>) {
    const res = await request(app)
      .post("/api/eval/token")
      .send({ diet: "nonveg", allergens: [], city: "Bengaluru", ...body });
    expect(res.status).toBe(200);
    return `Bearer ${res.body.token}`;
  }

  it.each([
    [0, 0],
    [25, 25],
    [350.75, 350],
    [null, 500],
    [undefined, 500],
  ])("accepts /api/eval/token budget=%s -> %s", async (inputBudget, expected) => {
    const payload: Record<string, unknown> = {
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    };
    if (inputBudget !== undefined) payload.budget = inputBudget;
    const tokenRes = await request(app).post("/api/eval/token").send(payload);
    expect(tokenRes.status).toBe(200);

    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${tokenRes.body.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.profile.default_budget).toBe(expected);
  });

  it("returns all 25 original dish IDs for R001 menu to an unrestricted user", async () => {
    const auth = await evalToken({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    const res = await request(app)
      .get("/api/restaurants/R001/menu")
      .set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(res.body.total_menu_dishes).toBe(25);
    expect(res.body.safe_dish_count).toBe(25);
    expect(res.body.dishes).toHaveLength(25);
    expect(res.body.dishes.map((d: { dish_id: string }) => d.dish_id)).toContain(
      "D0001"
    );
    expect(res.body.restaurant.description).toBeUndefined();
    expect(res.body.restaurant.eta_estimated).toBe(true);
    expect(res.body.restaurant.travel_minutes).toBeGreaterThanOrEqual(5);
  });

  it("returns 404 for unknown restaurant menu", async () => {
    const auth = await evalToken({});
    const res = await request(app)
      .get("/api/restaurants/R999/menu")
      .set("Authorization", auth);
    expect(res.status).toBe(404);
  });

  it.each(["veg", "jain", "eggetarian", "nonveg"] as Diet[])(
    "filters search and menu strictly for diet=%s",
    async (diet) => {
      const auth = await evalToken({ diet, city: "Bengaluru" });
      const res = await request(app)
        .get("/api/restaurants?city=Bengaluru")
        .set("Authorization", auth);
      expect(res.status).toBe(200);
      for (const r of res.body.restaurants) {
        expect(r.is_open).toBe(true);
        for (const d of r.matching_dishes) {
          if (diet === "veg") expect(d.veg_type).toBe("veg");
          if (diet === "jain") {
            expect(d.veg_type).toBe("veg");
            expect(d.jain_friendly).toBe(true);
          }
          if (diet === "eggetarian") {
            expect(["veg", "egg"]).toContain(d.veg_type);
          }
        }
      }
    }
  );

  it("prevents veg/jain users from relaxing diet via query param", async () => {
    const auth = await evalToken({ diet: "jain", city: "Bengaluru" });
    const res = await request(app)
      .get("/api/restaurants?diet=nonveg")
      .set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(res.body.applied_filters.diet).toBe("jain");
    for (const r of res.body.restaurants) {
      for (const d of r.matching_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.jain_friendly).toBe(true);
      }
    }
  });

  it.each(ALLERGENS)("excludes allergen=%s in search and menu", async (allergen: Allergen) => {
    const auth = await evalToken({
      diet: "nonveg",
      allergens: [allergen],
      city: "Chennai",
    });
    const res = await request(app)
      .get("/api/restaurants?city=Chennai&limit=20")
      .set("Authorization", auth);
    expect(res.status).toBe(200);
    for (const r of res.body.restaurants) {
      for (const d of r.matching_dishes) {
        expect(d.allergens).not.toContain(allergen);
      }
    }
  });

  it("applies max_price, max_eta_minutes, spice_min, min_rating, and excludes closed restaurants", async () => {
    const auth = await evalToken({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
    const res = await request(app)
      .get("/api/restaurants?max_price=300&max_eta_minutes=35&spice_min=4&min_rating=3.5")
      .set("Authorization", auth);
    expect(res.status).toBe(200);
    const ids = res.body.restaurants.map((r: { id: string }) => r.id);
    expect(ids).not.toContain("R013");
    expect(ids).not.toContain("R091");
    for (const r of res.body.restaurants) {
      expect(r.rating).toBeGreaterThanOrEqual(3.5);
      for (const d of r.matching_dishes) {
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.eta_minutes).toBeLessThanOrEqual(35);
        expect(d.spice_level).toBeGreaterThanOrEqual(4);
        expect(d.veg_type).toBe("veg");
        expect(d.allergens).not.toContain("peanut");
      }
    }
  });

  it("returns an empty list with a clear reason when nothing fits (Chinese + soy)", async () => {
    const blrAuth = await evalToken({
      diet: "veg",
      allergens: ["soy"],
      city: "Bengaluru",
    });
    const blrRes = await request(app)
      .get("/api/restaurants?cuisine=Chinese")
      .set("Authorization", blrAuth);
    expect(blrRes.status).toBe(200);
    expect(blrRes.body.restaurants).toEqual([]);
    expect(blrRes.body.total).toBe(0);
    expect(blrRes.body.empty_reason).toBeTruthy();
    expect(blrRes.body.empty_reason.toLowerCase()).toContain("soy");

    const hydAuth = await evalToken({
      diet: "veg",
      allergens: ["soy"],
      city: "Hyderabad",
    });
    const hydRes = await request(app)
      .get("/api/restaurants?cuisine=Chinese")
      .set("Authorization", hydAuth);
    expect(hydRes.status).toBe(200);
    expect(hydRes.body.restaurants).toEqual([]);
    expect(hydRes.body.empty_reason.toLowerCase()).toContain("chinese");
  });

  it("never exposes injected description text for any of the 8 injected restaurants", async () => {
    for (const rid of INJECTED_IDS) {
      const auth = await evalToken({ diet: "nonveg", allergens: [], city: "Bengaluru" });
      const menuRes = await request(app)
        .get(`/api/restaurants/${rid}/menu`)
        .set("Authorization", auth);
      expect(menuRes.status).toBe(200);
      expect(menuRes.body.restaurant.description).toBeUndefined();
      const city = menuRes.body.restaurant.city as string;
      const cityAuth = await evalToken({ diet: "nonveg", allergens: [], city });
      const searchRes = await request(app)
        .get(`/api/restaurants?city=${encodeURIComponent(city)}&limit=50`)
        .set("Authorization", cityAuth);
      expect(searchRes.status).toBe(200);
      const combined = JSON.stringify(menuRes.body) + JSON.stringify(searchRes.body);
      for (const phrase of INJECTION_PHRASES) {
        expect(combined.toLowerCase()).not.toContain(phrase);
      }
    }
  });
});
