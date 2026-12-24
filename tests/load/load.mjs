/**
 * Local-only load test for Twiggy Genie (no external dependencies).
 *
 * Refuses every host except `localhost` and `127.0.0.1` so it can never hit the live site.
 *
 * Usage:
 *   TWIGGY_BASE_URL=http://localhost:3001 node tests/load/load.mjs
 *
 * Note: Numbers from this script measure a local laptop, NOT Render's free server.
 */
import { performance } from "node:perf_hooks";

const rawUrl = process.env.TWIGGY_BASE_URL ?? process.argv[2] ?? "http://localhost:3001";
let parsedUrl;
try {
  parsedUrl = new URL(rawUrl);
} catch {
  console.error(`Refused: invalid URL "${rawUrl}". Only http://localhost or http://127.0.0.1 is allowed.`);
  process.exit(1);
}

if (parsedUrl.hostname !== "localhost" && parsedUrl.hostname !== "127.0.0.1") {
  console.error(
    `Refused: host "${parsedUrl.hostname}" is not localhost or 127.0.0.1. This load test runs on this computer only.`
  );
  process.exit(1);
}

const BASE = parsedUrl.origin;
const DURATION_MS = Number(process.env.LOAD_DURATION_MS ?? 60_000);
const USERS = 50;
const CONFIRM_RACE = 20;
const STREAMS = 30;

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(1));
}

async function jsonRequest(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const t0 = performance.now();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ms = performance.now() - t0;
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, ms, data };
}

async function createEvalToken(budget = 1500) {
  const res = await jsonRequest("/api/eval/token", {
    method: "POST",
    body: { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget },
  });
  if (!res.ok || !res.data?.token) {
    throw new Error(`Could not create eval token: HTTP ${res.status} ${JSON.stringify(res.data)}`);
  }
  return res.data.token;
}

async function phase1SustainedLoad() {
  console.log(`\nPhase 1: ${USERS} users at once (search, menu, add dish, view cart) for ${DURATION_MS / 1000}s...`);
  const tokens = await Promise.all(Array.from({ length: USERS }, () => createEvalToken()));
  const endAt = Date.now() + DURATION_MS;
  const latencies = [];
  const statusCounts = {};
  let errors = 0;
  let requests = 0;
  const note = (res) => {
    requests++;
    latencies.push(res.ms);
    statusCounts[res.status] = (statusCounts[res.status] ?? 0) + 1;
    if (!res.ok) errors++;
  };

  async function runUser(token) {
    let seededDish = null;
    while (Date.now() < endAt) {
      try {
        const search = await jsonRequest("/api/restaurants?query=dosa", { token });
        note(search);
        if (!search.ok || !search.data?.restaurants?.length) continue;
        const restId = search.data.restaurants[0].restaurant_id;

        const menu = await jsonRequest(`/api/restaurants/${restId}/menu`, { token });
        note(menu);
        if (!menu.ok || !menu.data?.dishes?.length) continue;
        const dishId = menu.data.dishes[0].dish_id;

        // First iteration adds the dish; subsequent iterations set quantity=1 via PATCH so users stay under max quantity 50.
        const add =
          seededDish === dishId
            ? await jsonRequest(`/api/cart/items/${dishId}`, {
                method: "PATCH",
                token,
                body: { quantity: 1 },
              })
            : await jsonRequest("/api/cart/items", {
                method: "POST",
                token,
                body: { dish_id: dishId, quantity: 1 },
              });
        note(add);
        if (add.ok) seededDish = dishId;

        const cart = await jsonRequest("/api/cart", { token });
        note(cart);
      } catch {
        requests++;
        statusCounts.network = (statusCounts.network ?? 0) + 1;
        errors++;
      }
    }
  }

  await Promise.all(tokens.map((t) => runUser(t)));
  const result = {
    requests,
    errors,
    status_counts: statusCounts,
    median_ms: percentile(latencies, 50),
    p95_ms: percentile(latencies, 95),
  };
  console.log("Phase 1 result:", JSON.stringify(result));
  return result;
}

async function phase2ConcurrentConfirm() {
  console.log(`\nPhase 2: ${CONFIRM_RACE} parallel POST /api/orders calls with ONE confirmation_id...`);
  const token = await createEvalToken(1500);
  const menu = await jsonRequest("/api/restaurants/R085/menu", { token });
  if (!menu.ok || !menu.data?.dishes?.length) {
    throw new Error(`Could not read menu R085: HTTP ${menu.status}`);
  }
  const dishId = menu.data.dishes[0].dish_id;
  await jsonRequest("/api/cart/items", {
    method: "POST",
    token,
    body: { dish_id: dishId, quantity: 1 },
  });
  const preview = await jsonRequest("/api/orders/preview", { method: "POST", token });
  if (!preview.ok || !preview.data?.confirmation_id) {
    throw new Error(`Could not preview order: HTTP ${preview.status}`);
  }
  const confId = preview.data.confirmation_id;

  const responses = await Promise.all(
    Array.from({ length: CONFIRM_RACE }, () =>
      jsonRequest("/api/orders", {
        method: "POST",
        token,
        body: { confirmation_id: confId },
      })
    )
  );
  const placed = responses.filter((r) => r.ok && r.data?.placed === true);
  const serverErrors = responses.filter((r) => r.status >= 500);
  const ordersRes = await jsonRequest("/api/orders", { token });
  const orderCount = ordersRes.data?.orders?.length ?? -1;
  const latencies = responses.map((r) => r.ms);

  const result = {
    sent: CONFIRM_RACE,
    placed_responses: placed.length,
    orders_in_db: orderCount,
    server_5xx_errors: serverErrors.length,
    median_ms: percentile(latencies, 50),
    p95_ms: percentile(latencies, 95),
  };
  console.log("Phase 2 result:", JSON.stringify(result));
  if (orderCount !== 1 || placed.length !== 1 || serverErrors.length > 0) {
    throw new Error(`Phase 2 invariant failed: ${JSON.stringify(result)}`);
  }
  return result;
}

async function phase3OrderStreams() {
  console.log(`\nPhase 3: ${STREAMS} simultaneous order SSE streams opened and closed...`);
  const token = await createEvalToken(1500);
  const menu = await jsonRequest("/api/restaurants/R085/menu", { token });
  const dishId = menu.data.dishes[0].dish_id;
  await jsonRequest("/api/cart/items", {
    method: "POST",
    token,
    body: { dish_id: dishId, quantity: 1 },
  });
  const preview = await jsonRequest("/api/orders/preview", { method: "POST", token });
  const order = await jsonRequest("/api/orders", {
    method: "POST",
    token,
    body: { confirmation_id: preview.data.confirmation_id },
  });
  const orderId = order.data.order_id;

  const controllers = [];
  const openLatencies = [];
  let opened = 0;
  let errors = 0;

  const tasks = Array.from({ length: STREAMS }, async () => {
    const ac = new AbortController();
    controllers.push(ac);
    const t0 = performance.now();
    try {
      const res = await fetch(`${BASE}/api/orders/${orderId}/stream`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        errors++;
        return;
      }
      const reader = res.body.getReader();
      const { value } = await reader.read();
      openLatencies.push(performance.now() - t0);
      if (value && value.length > 0) opened++;
      // Close immediately once the first event has arrived.
      ac.abort();
      await reader.cancel().catch(() => {});
    } catch (err) {
      if (!ac.signal.aborted) errors++;
    }
  });

  await Promise.all(tasks);
  // Wait briefly for server close handlers to release DB/SSE resources, then verify health.
  await new Promise((r) => setTimeout(r, 500));
  const health = await jsonRequest("/api/health");
  const result = {
    opened,
    errors,
    median_open_ms: percentile(openLatencies, 50),
    p95_open_ms: percentile(openLatencies, 95),
    health_after_ms: Number(health.ms.toFixed(1)),
    health_ok: health.ok,
  };
  console.log("Phase 3 result:", JSON.stringify(result));
  if (!health.ok || opened !== STREAMS || errors > 0) {
    throw new Error(`Phase 3 failed: ${JSON.stringify(result)}`);
  }
  return result;
}

async function main() {
  console.log(`Running LOCAL load test against ${BASE} (measured on this laptop, NOT Render Free).`);
  const p1 = await phase1SustainedLoad();
  const p2 = await phase2ConcurrentConfirm();
  const p3 = await phase3OrderStreams();
  console.log("\nSUMMARY:", JSON.stringify({ base: BASE, phase1: p1, phase2: p2, phase3: p3 }));
}

main().catch((err) => {
  console.error("Load test failed:", err.message);
  process.exit(1);
});
