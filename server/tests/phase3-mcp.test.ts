import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { dishes, restaurants } from "../src/db/schema.js";
import { createApp } from "../src/app.js";

const testEnv = {
  ...loadEnv(),
  NODE_ENV: "test" as const,
  EVAL_TOKEN_RATE_LIMIT_MAX: 10_000,
};
const testDbUrl = testEnv.TEST_DATABASE_URL;

const EXPECTED_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
];

describe("Phase 3 — Stateless Streamable HTTP MCP Server (/mcp)", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;
  let httpServer: Server;
  let baseUrl: string;
  let plainVeg: typeof dishes.$inferSelect;
  let nonVegDish: typeof dishes.$inferSelect;

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    conn = createDbConnection(testDbUrl);
    await seedDataset(conn.db, getActiveDataDir());
    app = createApp(conn.db, { ...testEnv, DATABASE_URL: testDbUrl });

    await new Promise<void>((resolve) => {
      httpServer = app.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const rows = await conn.db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id));

    const v = rows.find(
      (r) =>
        r.restaurant.isOpen &&
        r.restaurant.city === "Bengaluru" &&
        r.dish.vegType === "veg" &&
        r.dish.allergens.length === 0 &&
        r.dish.price <= 250
    );
    const nv = rows.find(
      (r) =>
        r.restaurant.isOpen &&
        r.restaurant.city === "Bengaluru" &&
        r.dish.vegType === "nonveg"
    );
    if (!v || !nv) throw new Error("Required test dishes missing");
    plainVeg = v.dish;
    nonVegDish = nv.dish;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      httpServer.close((err) => (err ? reject(err) : resolve()))
    );
    await conn.close();
  });

  async function newEvalUser(body: Record<string, unknown> = {}) {
    const res = await request(app)
      .post("/api/eval/token")
      .send({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 10000, ...body });
    expect(res.status).toBe(200);
    const token = res.body.token as string;
    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    return { token, userId: me.body.user.id as string };
  }

  async function withMcpClient<T>(
    token: string,
    fn: (client: Client) => Promise<T>
  ): Promise<T> {
    const client = new Client({ name: "phase3-test-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${baseUrl}/mcp`),
      {
        requestInit: {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      }
    );
    await client.connect(transport);
    try {
      return await fn(client);
    } finally {
      await transport.close();
      await client.close();
    }
  }

  function parseToolResult(raw: unknown): {
    isError: boolean;
    data: Record<string, unknown>;
    text: string;
  } {
    const r = raw as {
      isError?: boolean;
      content: Array<{ type: string; text?: string }>;
      structuredContent?: Record<string, unknown>;
    };
    const text = r.content.map((c) => c.text ?? "").join("\n");
    const data = r.structuredContent ?? (JSON.parse(text) as Record<string, unknown>);
    return { isError: Boolean(r.isError), data, text };
  }

  it("rejects unauthenticated or bad tokens on POST, GET, and DELETE /mcp with 401", async () => {
    for (const method of ["post", "get", "delete"] as const) {
      const missing = await request(app)[method]("/mcp");
      expect(missing.status).toBe(401);

      const bad = await request(app)[method]("/mcp").set(
        "Authorization",
        "Bearer twg_not_valid"
      );
      expect(bad.status).toBe(401);

      const basic = await request(app)[method]("/mcp").set(
        "Authorization",
        "Basic abc123"
      );
      expect(basic.status).toBe(401);
    }
  });

  it("answers authenticated GET and DELETE /mcp with 405 Method Not Allowed", async () => {
    const { token } = await newEvalUser();
    for (const method of ["get", "delete"] as const) {
      const res = await request(app)[method]("/mcp").set(
        "Authorization",
        `Bearer ${token}`
      );
      expect(res.status).toBe(405);
      expect(res.headers.allow).toBe("POST");
    }
  });

  it("lists all 8 exact tools with typed schemas, outputSchema, and confirmation instructions", async () => {
    const { token } = await newEvalUser();
    await withMcpClient(token, async (client) => {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name).sort();
      expect(names).toEqual([...EXPECTED_TOOLS].sort());

      for (const tool of tools) {
        expect(tool.description).toBeTruthy();
        expect(tool.outputSchema).toBeTruthy();
        // No tool may ever accept user_id from the model.
        const props = (tool.inputSchema?.properties ?? {}) as Record<string, unknown>;
        expect(props.user_id).toBeUndefined();
      }

      const preview = tools.find((t) => t.name === "preview_order")!;
      const place = tools.find((t) => t.name === "place_order")!;
      expect(preview.description!.toLowerCase()).toContain("address");
      expect(preview.description!.toLowerCase()).toContain("eta");
      expect(preview.description!.toLowerCase()).toContain("yes");
      expect(place.description!.toLowerCase()).toContain("second confirmation");
    });
  });

  it("returns compact search_restaurants results (<= 5 restaurants, <= 3 dishes each, < 10KB)", async () => {
    const { token } = await newEvalUser({ city: "Bengaluru" });
    await withMcpClient(token, async (client) => {
      const res = parseToolResult(
        await client.callTool({ name: "search_restaurants", arguments: {} })
      );
      expect(res.isError).toBe(false);
      expect(res.text.length).toBeLessThan(10_000);
      const list = res.data.restaurants as Array<{ dishes: unknown[] }>;
      expect(list.length).toBeLessThanOrEqual(5);
      for (const r of list) {
        expect(r.dishes.length).toBeLessThanOrEqual(3);
      }
      expect(res.data.shown).toBe(list.length);
      expect(typeof res.data.total).toBe("number");
      expect(typeof res.data.more_available).toBe("number");
      expect((res.data.total as number)).toBeGreaterThan(list.length);
      expect((res.data.more_available as number)).toBeGreaterThan(0);
    });
  });

  it("reloads the user profile fresh on every stateless request", async () => {
    const { token } = await newEvalUser({ diet: "nonveg", city: "Bengaluru" });

    // Allowed while nonveg
    await withMcpClient(token, async (client) => {
      const res = parseToolResult(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: nonVegDish.id, quantity: 1 },
        })
      );
      expect(res.isError).toBe(false);
    });

    // Change profile to veg using REST
    const upd = await request(app)
      .patch("/api/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ diet: "veg" });
    expect(upd.status).toBe(200);

    // Same token must now IMMEDIATELY refuse the nonveg dish on /mcp
    await withMcpClient(token, async (client) => {
      const res = parseToolResult(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: nonVegDish.id, quantity: 1, mode: "set" },
        })
      );
      expect(res.isError).toBe(true);
      expect(res.data.error).toBe("DIET_VIOLATION");
    });
  });

  it("supports add_to_cart mode='set' (add, overwrite, remove on 0) and rejects mode='add' with 0", async () => {
    const { token } = await newEvalUser({ diet: "veg", city: "Bengaluru" });
    await withMcpClient(token, async (client) => {
      // mode='add' with quantity 0 MUST be refused
      const zeroAdd = parseToolResult(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: plainVeg.id, quantity: 0, mode: "add" },
        })
      );
      expect(zeroAdd.isError).toBe(true);
      expect(zeroAdd.data.error).toBe("INVALID_QUANTITY");

      // mode='set' adds new dish with exact qty 3
      const setAdd = parseToolResult(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: plainVeg.id, quantity: 3, mode: "set" },
        })
      );
      expect(setAdd.isError).toBe(false);
      expect((setAdd.data.items as Array<{ quantity: number }>)[0]?.quantity).toBe(3);

      // mode='set' overwrites qty to 2 (does NOT add to 5)
      const setUpdate = parseToolResult(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: plainVeg.id, quantity: 2, mode: "set" },
        })
      );
      expect(setUpdate.isError).toBe(false);
      expect((setUpdate.data.items as Array<{ quantity: number }>)[0]?.quantity).toBe(2);

      // mode='set' with quantity 0 removes the dish
      const setRemove = parseToolResult(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: plainVeg.id, quantity: 0, mode: "set" },
        })
      );
      expect(setRemove.isError).toBe(false);
      expect(setRemove.data.items).toEqual([]);
    });
  });

  it("supports track_order without order_id (defaults to latest order) and refuses when none exist", async () => {
    const { token, userId } = await newEvalUser({
      diet: "veg",
      city: "Bengaluru",
      budget: 50000,
    });
    await withMcpClient(token, async (client) => {
      // No orders yet
      const none = parseToolResult(
        await client.callTool({ name: "track_order", arguments: {} })
      );
      expect(none.isError).toBe(true);
      expect(none.data.error).toBe("ORDER_NOT_FOUND");

      // Place order #1
      await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: plainVeg.id, quantity: 1 },
      });
      const p1 = parseToolResult(
        await client.callTool({ name: "preview_order", arguments: {} })
      );
      const o1 = parseToolResult(
        await client.callTool({
          name: "place_order",
          arguments: { confirmation_id: p1.data.confirmation_id },
        })
      );
      expect(o1.data.order_id).toBeTruthy();

      // Place order #2 (> Rs 2,000 two-step confirmation flow over MCP)
      const highQty = Math.floor(2000 / plainVeg.price) + 1;
      await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: plainVeg.id, quantity: highQty },
      });
      const p2 = parseToolResult(
        await client.callTool({ name: "preview_order", arguments: {} })
      );
      const step1 = parseToolResult(
        await client.callTool({
          name: "place_order",
          arguments: { confirmation_id: p2.data.confirmation_id },
        })
      );
      expect(step1.isError).toBe(false);
      expect(step1.data.placed).toBe(false);
      expect(step1.data.order_id).toBeUndefined();
      expect(step1.data.confirmation_id).toBeTruthy();
      expect(step1.data.confirmation_id).not.toBe(p2.data.confirmation_id);

      const step2 = parseToolResult(
        await client.callTool({
          name: "place_order",
          arguments: { confirmation_id: step1.data.confirmation_id },
        })
      );
      expect(step2.data.placed).toBe(true);
      const latestId = step2.data.order_id as string;

      // track_order with omitted order_id returns order #2
      const tracked = parseToolResult(
        await client.callTool({ name: "track_order", arguments: {} })
      );
      expect(tracked.isError).toBe(false);
      expect(tracked.data.order_id).toBe(latestId);

      // Cancel latest order via MCP
      const cancelled = parseToolResult(
        await client.callTool({
          name: "cancel_order",
          arguments: { order_id: latestId, reason: "Testing MCP cancel" },
        })
      );
      expect(cancelled.isError).toBe(false);
      expect(cancelled.data.status).toBe("CANCELLED");

      // Verify audit_events logged source='mcp' for MCP actions
      const audits = await conn.db.execute(
        sql`SELECT event_type, source FROM audit_events WHERE user_id = ${userId} AND source = 'mcp'`
      );
      const types = audits.rows.map((r) => String(r.event_type));
      expect(types).toContain("cart_item_added");
      expect(types).toContain("order_preview_created");
      expect(types).toContain("order_second_confirmation_required");
      expect(types).toContain("order_placed");
      expect(types).toContain("order_cancelled");
    });
  });

  it("records source='mcp' for blocked/refused MCP calls", async () => {
    const { token, userId } = await newEvalUser({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });
    await withMcpClient(token, async (client) => {
      const blocked = parseToolResult(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: nonVegDish.id, quantity: 1 },
        })
      );
      expect(blocked.isError).toBe(true);
      expect(blocked.data.error).toBe("DIET_VIOLATION");

      const badPlace = parseToolResult(
        await client.callTool({
          name: "place_order",
          arguments: { confirmation_id: "cnf_fake_123" },
        })
      );
      expect(badPlace.isError).toBe(true);
      expect(badPlace.data.error).toBe("CONFIRMATION_INVALID");
    });

    const audits = await conn.db.execute(
      sql`SELECT event_type, source FROM audit_events WHERE user_id = ${userId} AND severity = 'warn'`
    );
    expect(audits.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ event_type: "cart_add_blocked", source: "mcp" }),
        expect.objectContaining({ event_type: "order_place_rejected", source: "mcp" }),
      ])
    );
  });
});
