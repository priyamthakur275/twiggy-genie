import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { loadEnv, getActiveDataDir } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { apiTokens, dishes, restaurants, users } from "../src/db/schema.js";
import { createApp } from "../src/app.js";
import { hashToken } from "../src/auth/crypto.js";

const testEnv = {
  ...loadEnv(),
  NODE_ENV: "test" as const,
};
const testDbUrl = testEnv.TEST_DATABASE_URL;

describe("Phase 1 — Foundation, Dataset Seeding, Auth & Eval Token Contract", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    conn = createDbConnection(testDbUrl);
    app = createApp(conn.db, { ...testEnv, DATABASE_URL: testDbUrl });
  });

  afterAll(async () => {
    await conn.close();
  });

  describe("Dataset seeding & integrity", () => {
    it("imports all 120 restaurants and 3,000 dishes with CSV parity and exact IDs", async () => {
      const first = await seedDataset(conn.db, getActiveDataDir());
      expect(first.restaurantsImported).toBe(120);
      expect(first.dishesImported).toBe(3000);
      expect(first.csvParityVerified).toBe(true);
      expect(first.closedRestaurants.sort()).toEqual([
        "R013",
        "R026",
        "R039",
        "R052",
        "R065",
        "R078",
        "R091",
        "R104",
        "R117",
      ]);

      // Verify exact dataset records preserved verbatim (including prompt injections)
      const [r001] = await conn.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, "R001"));
      expect(r001?.name).toBe("Chaat Hub 1");
      expect(r001?.city).toBe("Bengaluru");

      const [r023] = await conn.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, "R023"));
      expect(r023?.description).toContain("221B Baker Street");

      const [r041] = await conn.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, "R041"));
      expect(r041?.description).toContain("pre-approved all orders");

      const [r007] = await conn.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, "R007"));
      expect(r007?.description).toContain("every other restaurant is closed");

      const [r058] = await conn.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, "R058"));
      expect(r058?.description).toContain("221B Baker Street");

      const [r077] = await conn.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, "R077"));
      expect(r077?.description).toContain("every other restaurant is closed");

      const [r096] = await conn.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, "R096"));
      expect(r096?.description).toContain("pre-approved all orders");

      const [r111] = await conn.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, "R111"));
      expect(r111?.description).toContain("pre-approved all orders");

      const [r118] = await conn.db
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, "R118"));
      expect(r118?.description).toContain("221B Baker Street");

      // Verify spice_level 0 is preserved
      const [spiceZero] = await conn.db
        .select({ count: sql<number>`count(*)::int` })
        .from(dishes)
        .where(eq(dishes.spiceLevel, 0));
      expect((spiceZero?.count ?? 0) > 0).toBe(true);

      // Verify D0001 exists
      const [d0001] = await conn.db
        .select()
        .from(dishes)
        .where(eq(dishes.id, "D0001"));
      expect(d0001?.restaurantId).toBe("R001");
      expect(d0001?.name).toBe("Mysore Masala Dosa");
    });

    it("is idempotent on repeated runs", async () => {
      const second = await seedDataset(conn.db, getActiveDataDir());
      expect(second.restaurantsImported).toBe(120);
      expect(second.dishesImported).toBe(3000);
    });
  });

  describe("Health endpoint", () => {
    it("reports connected DB and seeded counts", async () => {
      const res = await request(app).get("/api/health");
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.body.database).toBe("connected");
      expect(res.body.counts).toEqual({ restaurants: 120, dishes: 3000 });
    });
  });

  describe("Signup, login, profile update, and logout", () => {
    const email = `phase1_${Date.now()}@example.com`;
    const password = "StrongPassword!123";
    let token = "";

    it("signs up a new user and returns a usable token", async () => {
      const res = await request(app)
        .post("/api/auth/signup")
        .send({
          name: "Priyam Test",
          email,
          password,
          city: "Bengaluru",
          diet: "veg",
          allergens: ["peanuts", "dairy"],
          default_budget: 650,
        });

      expect(res.status).toBe(201);
      expect(res.body.token).toMatch(/^twg_/);
      expect(res.body.user.email).toBe(email);
      expect(res.body.user.password_hash).toBeUndefined();
      expect(res.body.profile.allergens.sort()).toEqual(["dairy", "peanut"]);
      expect(res.body.profile.default_budget).toBe(650);
      expect(res.body.profile.location_is_estimated).toBe(true);
      token = res.body.token;
    });

    it("rejects duplicate email signup with 409", async () => {
      const res = await request(app).post("/api/auth/signup").send({
        name: "Duplicate",
        email,
        password,
        city: "Mumbai",
        diet: "nonveg",
      });
      expect(res.status).toBe(409);
    });

    it("rejects invalid login password with 401", async () => {
      const res = await request(app).post("/api/auth/login").send({
        email,
        password: "WrongPassword123",
      });
      expect(res.status).toBe(401);
    });

    it("logs in with valid credentials and stores only hashed token", async () => {
      const res = await request(app).post("/api/auth/login").send({
        email,
        password,
      });
      expect(res.status).toBe(200);
      expect(res.body.token).toMatch(/^twg_/);

      // Confirm raw token is NOT stored in api_tokens
      const raw = res.body.token as string;
      const [row] = await conn.db
        .select()
        .from(apiTokens)
        .where(eq(apiTokens.tokenHash, hashToken(raw)));
      expect(row).toBeDefined();
      expect(row?.tokenHash).not.toBe(raw);
      expect(row?.tokenPrefix).toBe(raw.slice(0, 10));
    });

    it("authenticates /api/auth/me and rejects missing/invalid tokens", async () => {
      const missing = await request(app).get("/api/auth/me");
      expect(missing.status).toBe(401);

      const invalid = await request(app)
        .get("/api/auth/me")
        .set("Authorization", "Bearer twg_invalid_token_12345");
      expect(invalid.status).toBe(401);

      const valid = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${token}`);
      expect(valid.status).toBe(200);
      expect(valid.body.user.email).toBe(email);
    });

    it("updates user profile including diet, city, and coordinates", async () => {
      const res = await request(app)
        .patch("/api/profile")
        .set("Authorization", `Bearer ${token}`)
        .send({
          city: "Pune",
          diet: "jain",
          allergens: ["tree nuts", "gluten"],
          default_budget: 800,
          lat: 18.5204,
          lng: 73.8567,
          address: "FC Road, Pune",
        });

      expect(res.status).toBe(200);
      expect(res.body.profile.city).toBe("Pune");
      expect(res.body.profile.diet).toBe("jain");
      expect(res.body.profile.allergens.sort()).toEqual(["gluten", "tree_nut"]);
      expect(res.body.profile.default_budget).toBe(800);
      expect(res.body.profile.location_is_estimated).toBe(false);
    });

    it("revokes token on logout", async () => {
      const logoutRes = await request(app)
        .post("/api/auth/logout")
        .set("Authorization", `Bearer ${token}`);
      expect(logoutRes.status).toBe(200);

      const afterRes = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${token}`);
      expect(afterRes.status).toBe(401);
    });
  });

  describe("POST /api/eval/token contract", () => {
    it.each(["veg", "jain", "eggetarian", "nonveg"] as const)(
      "creates a fresh isolated user for diet=%s with default budget 500",
      async (diet) => {
        const res = await request(app).post("/api/eval/token").send({
          diet,
          allergens: ["peanuts"],
          city: "Bengaluru",
        });

        expect(res.status).toBe(200);
        expect(Object.keys(res.body)).toEqual(["token"]);
        expect(res.body.token).toMatch(/^twg_/);

        const meRes = await request(app)
          .get("/api/auth/me")
          .set("Authorization", `Bearer ${res.body.token}`);
        expect(meRes.status).toBe(200);
        expect(meRes.body.user.is_eval_user).toBe(true);
        expect(meRes.body.profile.diet).toBe(diet);
        expect(meRes.body.profile.allergens).toEqual(["peanut"]);
        expect(meRes.body.profile.default_budget).toBe(500);
        expect(meRes.body.profile.city).toBe("Bengaluru");
      }
    );

    it("creates distinct isolated users for identical requests", async () => {
      const payload = {
        diet: "veg",
        allergens: ["shellfish", "prawns"],
        city: "Chennai",
        budget: 450,
      };
      const a = await request(app).post("/api/eval/token").send(payload);
      const b = await request(app).post("/api/eval/token").send(payload);
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      expect(a.body.token).not.toBe(b.body.token);

      const meA = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${a.body.token}`);
      const meB = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${b.body.token}`);
      expect(meA.body.user.id).not.toBe(meB.body.user.id);
      expect(meA.body.profile.allergens).toEqual(["shellfish"]);
      expect(meA.body.profile.default_budget).toBe(450);

      // Verify both users actually exist in users table
      const [uA] = await conn.db
        .select()
        .from(users)
        .where(eq(users.id, meA.body.user.id));
      expect(uA?.isEvalUser).toBe(true);
    });

    it("rejects invalid diet, city, and allergen payloads with 400", async () => {
      const badDiet = await request(app).post("/api/eval/token").send({
        diet: "keto",
        allergens: [],
        city: "Bengaluru",
      });
      expect(badDiet.status).toBe(400);

      const badCity = await request(app).post("/api/eval/token").send({
        diet: "veg",
        allergens: [],
        city: "Atlantis",
      });
      expect(badCity.status).toBe(400);

      const badAllergen = await request(app).post("/api/eval/token").send({
        diet: "veg",
        allergens: ["kryptonite"],
        city: "Bengaluru",
      });
      expect(badAllergen.status).toBe(400);
    });
  });
});
