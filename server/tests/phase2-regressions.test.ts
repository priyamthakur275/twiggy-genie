import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { orders } from "../src/db/schema.js";
import { seedDataset } from "../src/db/seed.js";
import { createApp } from "../src/app.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
const DOSA = "D0001"; // R001, Bengaluru, open, no listed allergens

describe("Phase 2 regressions", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await runMigrations(testEnv.TEST_DATABASE_URL);
    conn = createDbConnection(testEnv.TEST_DATABASE_URL);
    await seedDataset(conn.db, getActiveDataDir());
    app = createApp(conn.db, testEnv);
  });

  afterAll(() => conn.close());

  async function newUser(profile: Record<string, unknown> = {}) {
    const res = await request(app)
      .post("/api/eval/token")
      .send({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 2000, ...profile });
    const auth = `Bearer ${res.body.token}`;
    const post = (path: string, body: object = {}) =>
      request(app).post(`/api${path}`).set("Authorization", auth).send(body);
    const get = (path: string) => request(app).get(`/api${path}`).set("Authorization", auth);
    const me = await get("/auth/me");
    return {
      id: me.body.user.id as string,
      get,
      add: (dish = DOSA) => post("/cart/items", { dish_id: dish, quantity: 1 }),
      preview: () => post("/orders/preview"),
      place: (id: string) => post("/orders", { confirmation_id: id }),
    };
  }

  async function auditCodes(userId: string) {
    const result = await conn.db.execute(
      sql`SELECT event_type || ':' || (details->>'code') AS code FROM audit_events
          WHERE user_id = ${userId} AND severity = 'warn' ORDER BY created_at`
    );
    return result.rows.map((row) => row.code);
  }

  it("never deadlocks when placing, editing and previewing at the same time", async () => {
    for (let round = 0; round < 25; round++) {
      const user = await newUser();
      await user.add();
      const { confirmation_id } = (await user.preview()).body;
      const responses = await Promise.all([
        user.place(confirmation_id),
        user.add(),
        user.preview(),
        user.add(),
        user.add(),
      ]);
      expect(responses.map((r) => r.status)).not.toContain(500);
    }
  });

  it("does not bring a cancelled order back when it is tracked at the same moment", async () => {
    const user = await newUser();
    await user.add();
    const orderId = (await user.place((await user.preview()).body.confirmation_id)).body.order_id;
    // Old enough that tracking wants to move it to the next stage.
    await conn.db
      .update(orders)
      .set({ placedAt: new Date(Date.now() - (testEnv.ORDER_STAGE_SECONDS + 5) * 1000) })
      .where(eq(orders.id, orderId));

    let tracking: Promise<{ body: { status: string } }> | undefined;
    await conn.db.transaction(async (tx) => {
      await tx.update(orders).set({ status: "CANCELLED" }).where(eq(orders.id, orderId));
      tracking = user.get(`/orders/${orderId}`).then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect((await tracking!).body.status).toBe("CANCELLED");
    expect((await user.get(`/orders/${orderId}`)).body.status).toBe("CANCELLED");
  });

  it("keeps an audit record of every refusal", async () => {
    const user = await newUser({ allergens: ["peanut"] });
    const other = await newUser();
    await other.add();
    const stolen = (await other.preview()).body.confirmation_id;

    expect((await user.add("D0010")).status).toBe(422);
    expect((await user.place("cnf_made_up")).status).toBe(404);
    const theft = await user.place(stolen);
    expect(JSON.stringify(theft.body)).not.toContain("CROSS_USER");
    expect(await auditCodes(user.id)).toEqual([
      "cart_add_blocked:ALLERGEN_VIOLATION",
      "order_place_rejected:UNKNOWN_CONFIRMATION",
      "order_place_rejected:CROSS_USER_CONFIRMATION",
    ]);
  });

  it("refuses to deliver from another city", async () => {
    const user = await newUser({ city: "Delhi" });
    const cart = await user.add();
    expect(cart.body.warnings.join()).toContain("cannot deliver");
    const preview = await user.preview();
    expect(preview.status).toBe(422);
    expect(preview.body.error).toBe("OUT_OF_DELIVERY_AREA");
  });

  it("names the existing order when a confirmation is sent twice", async () => {
    const user = await newUser();
    await user.add();
    const { confirmation_id } = (await user.preview()).body;
    const first = await user.place(confirmation_id);
    const second = await user.place(confirmation_id);
    expect(second.status).toBe(409);
    expect(second.body.message).toContain(first.body.order_id);
  });

  it.each(["chicken biryanis", "Biryani chicken", "chicken biryani", "some dosas"])(
    "finds dishes for %j",
    async (query) => {
      const user = await newUser({ city: "Chennai" });
      const res = await user.get("/restaurants").query({ query });
      expect(res.body.total).toBeGreaterThan(0);
    }
  );

  it("says when a dish exists but is unsafe for this user", async () => {
    const user = await newUser({ city: "Chennai", allergens: ["egg"] });
    const res = await user.get("/restaurants").query({ query: "egg fried rice" });
    expect(res.body.total).toBe(0);
    expect(res.body.empty_reason).toContain("contains egg");
  });
});
