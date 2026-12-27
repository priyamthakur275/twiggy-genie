# Twiggy Genie — System Architecture

> **India AI Open 2026 | Round 2 | AI Engineer — Build**  
> Order food from any AI assistant, safely and verifiably, over MCP (Streamable HTTP).

---

## 1. Core Architectural Principle

**One deterministic commerce & safety domain layer. Every surface calls it.**

REST endpoints, the remote MCP server (`/mcp`), and the Genie web agent never implement separate versions of dietary filtering, allergen blocking, ETA calculation, cart pricing, confirmation validation, or order authorization.

- **AI interprets language.**
- **Backend enforces truth.**

Genie is a real MCP client. It connects to the same `/mcp` endpoint as Claude Desktop, Cursor and MCP Inspector, with the user's own bearer token. Every search, cart change and order that Genie makes goes through those 8 tools, so it has no private way in.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        SPA["Genie React 19 Web App (client/src/)"]
        EXT["External MCP Clients (Claude / Cursor / MCP Inspector)"]
        EVAL["Contract tests and eval runner"]
    end

    subgraph Service["Node.js + Express 5 Single Web Service (Render Free)"]
        STATIC["Static SPA Hosting (client/dist, GET / health check)"]
        REST["REST API (/api/auth, profile, restaurants, cart, orders, groups, favourites, weather, eval token)"]
        CHAT["Genie Chat Route (POST /api/chat SSE, /api/chat/sessions)"]
        AGENT["Genie Agent (server/src/agent/: Vercel AI SDK + confirmation gate)"]
        MCP["Stateless Streamable HTTP MCP Server (/mcp)"]
        DOMAIN["Shared Domain & Safety Layer (server/src/commerce/)"]
        AUTH["Auth & Token Service (scrypt + SHA-256 hashed tokens)"]
    end

    subgraph OUT["Outside services"]
        LLM["Gemini models: one main, then backups"]
        WX["Weather: Open-Meteo, then MET Norway"]
    end

    subgraph DB["PostgreSQL 16 (Local / Neon Free)"]
        POOLED[("Neon Pooled (DATABASE_URL): runtime traffic")]
        DIRECT[("Neon Direct (DIRECT_DATABASE_URL): build-time migrate & seed")]
    end

    SPA -->|HTTPS + Bearer| REST
    SPA -->|SSE + Bearer| CHAT
    SPA -->|GET /| STATIC
    CHAT --> AGENT
    AGENT -->|Loopback Streamable HTTP + User Bearer| MCP
    EXT -->|Streamable HTTP + Bearer| MCP
    EVAL -->|POST /api/eval/token| REST
    EVAL -->|Streamable HTTP + Bearer| MCP
    REST --> AUTH
    CHAT --> AUTH
    MCP --> AUTH
    REST --> DOMAIN
    MCP --> DOMAIN
    AUTH --> POOLED
    DOMAIN --> POOLED
    AGENT --> LLM
    AGENT --> WX
    DIRECT -.->|same database, used only while building| POOLED
```

---

## 3. Component Responsibilities

| Component | Path | Responsibility |
|---|---|---|
| Shared Contracts | `shared/src/index.ts` | Zod schemas, canonical enums (`CITIES`, `DIETS`, `ALLERGENS`, `ORDER_STATUSES`), city test coordinates, allergen alias normalizer (including `"nuts"` → `peanut` + `tree_nut`), Trust Layer types. |
| Server Core | `server/src/app.ts`, `server/src/config/env.ts` | Express 5 app, env validation (`TRUST_PROXY_HOPS`, `DIRECT_DATABASE_URL`, `AI_MODEL=gemini-3.5-flash-lite`), Helmet, separate CORS allowlists for app & `/mcp`, safe error handler, static SPA serving with `{ root: clientDist }`. |
| Auth & Identity | `server/src/auth/{crypto,service}.ts` | `scrypt` password hashing with 16-byte random salt & timing-safe compare, SHA-256 hashed bearer tokens, `POST /api/eval/token` fresh eval users, `POST /api/auth/demo` isolated 24-hour guest users (removed after 2 days, unless their assistant still has a working token), and `POST /api/auth/password` (revokes all other logins and assistant tokens atomically). |
| Database Layer | `server/src/db/{schema,index,migrate,seed}.ts` | Drizzle ORM schema (17 tables), Neon-ready pooled `pg` client with `pool.on("error")`, advisory-locked migrations over `DIRECT_DATABASE_URL`, idempotent seeder (120 restaurants, 3,000 dishes, `demo@twiggy.app`). |
| Commerce Domain | `server/src/commerce/{errors,rules,restaurants,cart,preview,orders,audit}.ts` | Dish/cuisine-first search with plural/word-order matching, Haversine ETA, cart CRUD with atomic `setCartItemQuantity`, Trust Layer receipts, DB-backed confirmations, `FOR UPDATE` transactional placement, batched `orderItems` queries in `listOrders` (no N+1 SQL), persistent lifecycle simulator, cancellation, out-of-transaction refusal auditing (`withRefusalAudit`). |
| MCP Server | `server/src/mcp/{router,server,schemas,compact}.ts` | Stateless `StreamableHTTPServerTransport` at `/mcp` (`POST` only; `405` on `GET`/`DELETE`), fresh bearer auth & profile reload per request, 8 exact tools with `SERVER_INSTRUCTIONS` and safety annotations, compact search results (default 5 restaurants × 3 dishes). |
| Genie Agent | `server/src/agent/{provider,prompt,service,habits,quick,grounding,cart-claims,without-ai,order-check}.ts`, `server/src/routes/chat.ts` | Runs the AI loop with the Vercel AI SDK (Google, Anthropic or OpenAI), over loopback `/mcp`. Whole-message shortcuts in `quick.ts` (`track_order`, `view_cart`, `preview_order`) answer without calling a model. Startup fetches the tool list, usual dishes and weather together with `Promise.all`. After each AI reply, `grounding.ts` checks catalogue dish names and ₹ amounts against tool results, user messages, usual dishes, budget and ₹2,000, adding a warning sentence when ungrounded, and `cart-claims.ts` corrects ungrounded cart-change claims. Streams each step, blocks an order in the same turn as its summary, stops after 10 steps, tries the backup models (`AI_PROVIDER`, `AI_MODEL` and `AI_BACKUP_MODEL` choose them, and only Gemini was tested with real conversations), and falls back to a plain search when no model answers. If the answer to `place_order` is lost, `order-check.ts` asks the database what happened. |
| Extras | `server/src/commerce/{again,groups,words}.ts`, `server/src/routes/voice.ts`, `server/src/weather.ts` | Reorder and favourites, group orders, Hindi and misspelled dish names, weather, and authenticated voice (`MediaRecorder` transcription + 64-entry LRU TTS cache with `503 { fallback: true }`). |
| Website | `client/src/` | React 19, Vite 6 and Tailwind v4. `App` chooses the page from the address, for example `#menu=R085`, falls back to `#home` on unknown hashes, and holds the cart and orders. One component per page: `HomePanel` (with city discovery rails), `BrowsePanel` (with sort & filter bar), `MenuPanel` (with sticky category jump bar), `ChatPanel`, `CartSide` with `CartPanel`, lazy-loaded `OrdersPanel`, `GroupPanel`, 3-step `ConnectPanel` (with collapsible `"For developers"` disclosure), `ProfileDialog`, and `HelpPanel` (`#help`), plus `FloatingCartBar`. `ChatPanel` stays in the page all the time: it is a full page or a panel beside another page, so a chat goes on when you move. `GenieStrip` puts a question box on menus, the cart and orders, and adds the restaurant's name to the message. A small service worker shows one offline page and keeps nothing else, so nobody sees an old price. The server pushes order changes, so an idle page asks for nothing. |

---

## 4. Database Schema (17 Normalized Tables)

```mermaid
erDiagram
    users ||--|| user_profiles : has
    users ||--o{ api_tokens : owns
    users ||--o{ carts : owns
    users ||--o{ order_confirmations : creates
    users ||--o{ orders : places
    users ||--o{ chat_sessions : starts
    users ||--o{ audit_events : triggers
    users ||--o{ group_orders : hosts
    group_orders ||--o{ group_order_items : collects
    users ||--o{ favourites : saves

    restaurants ||--o{ dishes : serves
    carts ||--o{ cart_items : contains
    dishes ||--o{ cart_items : references
    restaurants ||--o{ carts : scoped_to

    orders ||--o{ order_items : contains
    dishes ||--o{ order_items : references
    restaurants ||--o{ orders : fulfills
    order_confirmations ||--o| orders : authorizes
    carts ||--o{ order_confirmations : snapshots

    chat_sessions ||--o{ chat_messages : logs
```

Table summary:
1. `users`: Identity (`id`, `email`, `name`, `password_hash`, `is_eval_user`, timestamps).
2. `user_profiles`: Delivery address, city, lat/lng, `diet` (`veg`, `jain`, `eggetarian`, `nonveg`), normalized `allergens` (`jsonb`), `default_budget`.
3. `api_tokens`: Bearer tokens stored strictly as SHA-256 digests (`token_hash`, `token_prefix`, `label`, `revoked_at`, `expires_at`, `last_used_at`).
4. `restaurants`: Exact competition dataset (`R001`–`R120`), storing original `description` verbatim (including all 8 adversarial injection records).
5. `dishes`: Exact competition dataset (`D0001`–`D3000`), FK to `restaurants.id`, `spice_level` (`0..5`), `allergens` (`jsonb`).
6. `carts`: Per-user active cart with restaurant scoping and `version` counter.
7. `cart_items`: Line items with unique `(cart_id, dish_id)` and `quantity > 0`.
8. `order_confirmations`: Single-use expiring handles (`cnf_<hex>`), bound to `user_id`, `cart_id`, `cart_snapshot_hash`, `total_amount`, `stage` (`primary` | `secondary`), `parent_confirmation_id`, `delivery_address`, `delivery_city`, `delivery_lat`, `delivery_lng`, `eta_estimated`, `over_budget`, `budget_limit`, `requires_second_confirmation`, `requires_high_value_approval`, `expires_at`, `consumed_at`, `invalidated_at`.
9. `orders`: Persisted order records with unique `confirmation_id` FK, status snapshot, delivery address/city/ETA snapshot, `placed_at`, `cancelled_at`, `cancel_reason`.
10. `order_items`: Immutable line-item snapshot at placement time.
11. `chat_sessions`: Per-user conversation containers.
12. `chat_messages`: Messages (`user` / `assistant`) with structured `tool_trace` (`jsonb`) so multi-turn context preserves `confirmation_id`, `dish_id`, `restaurant_id`, and `order_id`.
13. `evaluation_runs`: Made for eval results in the first version. Not used today, because each eval report is a file in the repository.
14. `audit_events`: Append-only log of placements, invalidations, and refusals (written outside rolled-back transactions via `withRefusalAudit`).
15. `group_orders`: One shared link per row: secret code, host, restaurant, open or closed, and closing time.
16. `group_order_items`: Each friend's dishes. Closing the group adds them up into the host's cart, and nothing is ordered.
17. `favourites`: The restaurants each user has saved.

---

## 5. Genie Agent & Same-Turn Confirmation Gate

When no AI model answers, Genie still works in three small ways, by plain rules in `without-ai.ts`: it can search, it can track, and the button under an order summary can place that order. The button sends the `confirmation_id` with the message, and the order goes through the same `place_order` tool and checks. Typed words can never add a dish or place an order without the AI.

```mermaid
sequenceDiagram
    participant U as User
    participant C as POST /api/chat (SSE)
    participant G as Genie Agent
    participant M as /mcp (Streamable HTTP)
    participant D as Commerce Domain + Postgres

    U->>C: "Order spicy veg under 300"
    C->>G: runGenieTurn (session checked first, 404 if it is not yours)
    G->>M: connect + listTools (Bearer user token)
    G->>M: search_restaurants / add_to_cart / preview_order
    M->>D: validate diet, allergens, closed, city, compute ETA
    D-->>M: confirmation_id = cnf_A
    M-->>G: cnf_A (added to issuedInCurrentTurn Set)
    Note over G: If model tries place_order(cnf_A) in THIS turn,<br/>agent blocks it in code (CONFIRMATION_REQUIRES_USER_REPLY)
    G-->>C: SSE text + tool_call + tool_result + done
    C-->>U: Shows items, total, address, ETA and waits
    U->>C: "Yes, place it"
    C->>G: New turn (empty issuedInCurrentTurn Set)
    G->>M: place_order(cnf_A)
    M->>D: Lock cart -> lock conf -> revalidate -> place (or issue cnf_B if >₹2,000/over budget)
    D-->>M: order_id (or placed: false, cnf_B)
    M-->>G: result (cnf_B added to issuedInCurrentTurn if step-1)
    G-->>C: SSE confirmation / Order ID
```

---

## 6. Confirmation ID & Transactional Order Placement

1. `preview_order` validates every cart item against the user's current diet, allergens, city, and `is_open`, then computes the complete total and ETA.
2. It hashes sorted `{ dish_id, quantity, unit_price }`, total amount, restaurant ID, delivery address/coordinates, and active diet/allergens into `cart_snapshot_hash` (SHA-256).
3. It stores a cryptographically random `confirmation_id` (`cnf_` + 24 random bytes hex) with a short TTL (`CONFIRMATION_TTL_SECONDS`, default `600s`).
4. Any cart edit or safety-sensitive profile update (`address`, `city`, `lat`, `lng`, `diet`, `allergens`, `default_budget`) invalidates open confirmations (`invalidated_at = NOW()`).
5. `place_order(confirmation_id)` runs in a single Postgres transaction with consistent lock ordering (**cart first, then confirmation**) to prevent deadlocks:
   - Rejects missing, unknown, expired, invalidated, reused, or cross-user confirmation IDs.
   - Revalidates snapshot hash, diet, allergens, city, and `is_open` inside the transaction.
   - **Real two-step confirmation:** If `stage === 'primary' && requires_second_confirmation` (over saved budget or >₹2,000), it places **nothing** (`placed: false`), consumes the primary ID, and returns a new single-use `secondary` `confirmation_id`. Only a later call with that second ID places the order.
   - Unique FK constraint on `orders.confirmation_id` plus `FOR UPDATE` locking guarantees duplicate requests and races produce at most one order.
   - Refusals are written to `audit_events` *outside* the rolled-back transaction via `withRefusalAudit`.
6. **When the answer is lost** (a dropped connection, a timeout, a server fault), Genie never calls `place_order` again by itself. `checkOrder` waits for the cart lock, for 5 seconds at most, and then reads the database:
   - an order with this ID exists: the user hears about it;
   - the ID can never be used any more and has no order: "nothing was ordered" is proved;
   - anything else: the user hears that the confirmation is pending, and where to look. An outside assistant gets `ORDER_STATUS_UNKNOWN`.

---

## 7. Deterministic ETA, Pricing & Order Lifecycle

### ETA Formula (`server/src/commerce/rules.ts`)
```text
direct_km      = haversine_km(restaurant.lat, restaurant.lng, user.lat, user.lng)
road_km        = direct_km * ETA_ROAD_FACTOR             // default 1.25
travel_minutes = max(5, ceil((road_km / ETA_AVG_SPEED_KMPH) * 60)) // default 25 km/h
eta_minutes    = prep_minutes + travel_minutes
```
If delivery coordinates were omitted, deterministic city-center coordinates (`CITY_TEST_LOCATIONS`) are used and flagged `eta_estimated: true`.

### Fee Model
- Menu prices are treated as tax-inclusive.
- Delivery fee: ₹0 (free demo delivery).
- `total_amount === subtotal` so budget ceilings (`max_total`, default ₹500) have zero hidden charges.

### Persistent Order Lifecycle Simulator
```text
PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
```
- Derived deterministically from elapsed seconds since `placed_at` (`ORDER_STAGE_SECONDS`, default `60s` per stage → 120s cancel window across `PLACED` + `ACCEPTED`).
- Survives restarts without background cron jobs or Neon-waking timers.
- `CANCELLED` and `DELIVERED` are terminal states and are never progressed by reads or tracking.

---

## 8. Deployment Architecture & Key Trade-offs

| Decision | Choice | Why / Trade-off |
|---|---|---|
| Hosting | Single Render Free Web Service | Simplest ops (API + `/mcp` + built SPA on one origin). Sleeps after 15 idle min; mitigated by an external 5-min ping on **`/`** (static HTML, zero DB queries). |
| Database | Neon Free PostgreSQL | Render's free Postgres expires after 30 days (before 31 Jan 2027). Neon Free stays up, with 100 compute hrs/month — which is why **`/api/health` is never polled** and the UI has **zero idle polling**. |
| Migrations | Run in Render `buildCommand` over `DIRECT_DATABASE_URL` | Render Free has no pre-deploy step; `migrate.ts` holds `pg_advisory_lock`, which requires an unpooled direct connection so it cannot get stuck in PgBouncer. |
| MCP Mode | Stateless Streamable HTTP (`sessionIdGenerator: undefined`) | No in-memory session state to leak between users or break when Render restarts. Slightly more overhead per POST, well worth the safety and simplicity. |
| AI model | `gemini-3.5-flash-lite`, then the list in `AI_BACKUP_MODEL` | It is free, but Google limits each model per day and is sometimes busy. Several models give several limits. The cost is that a backup model may answer in a slightly different style. |
| Open Hours | `is_open` hard-enforced; wall-clock check opt-in (`ENFORCE_OPEN_HOURS_CLOCK=false`) | Avoids false rejections if automated grading runs outside `10:00–23:00` IST while still surfacing `within_open_hours_ist` metadata. |
| Data Quirk | `spice_level` accepts `0..5` | Dataset README says `1..5`, but actual `dishes.json` contains `0..5`. Schema accepts `0..5` to preserve every record verbatim. |
| Visitor address | `CF-Connecting-IP`, else `req.ip` with `TRUST_PROXY_HOPS` | On Render the last proxy is shared by visitors. Cloudflare writes this header itself and refuses a request that brings its own. |
| Maps and payments | Straight-line distance × 1.25, and no payment | A maps API and a payment gateway need keys, money and real merchants. The dataset has no real shops, so both would only look real. |
| Dish photos | 46 free photos from Wikimedia Commons (plus a second photo for 6 dishes, chosen by restaurant ID) | The dataset has no photos. Drawings were honest but not appetising. The pages say that the photos are examples, and `/photos.html` names every photographer and licence. Restaurants get no photo of their own, because they do not exist. |

---

## 9. What would change for 100,000 users

This version is one small server and one small database, which is right for a contest. These parts would have to change, in this order:

1. **AI limits.** The free daily quota runs out first. Use a paid model, and answer simple requests ("where is my order?") without a model.
2. **More than one server.** Three things live in the memory of one process: group order updates, rate limits, and the list of models that are out of quota. They would move to Redis, so that every server sees the same.
3. **Search.** One search reads the city's restaurants and dishes and ranks them in code. That is fast for 3,000 dishes. For millions, the filters move into SQL indexes or a search engine.
4. **Database.** Menus change rarely, so cache them. Orders keep their row locks, which already work with many servers because PostgreSQL holds them.
5. **Order stages.** Today they are worked out from the time since the order. With real restaurants, a worker would receive their updates.

The 8 MCP tools, the confirmation flow and the safety checks would stay as they are.

---

## 10. Risks

| Risk | What reduces it | What remains |
|---|---|---|
| The free AI quota runs out while somebody tests | Backup models, then a plain search and an order button without AI | No real conversation until the next day |
| The AI says something wrong | Rules are in code, replies are checked by evals | A clumsy or wrong sentence is still possible |
| The free server sleeps or restarts | A ping every 5 minutes. Carts, confirmations and orders are in the database, and a hard restart was tested | Up to a minute of waiting, and an open chat reply is lost |
| The database is unreachable | Clear error pages, and an uncertain order is reported as pending | No ordering until it is back |
| An order is placed twice | Row locks, single-use confirmations and a unique rule in the database | None known |
| A token is stolen | Only hashes are stored, tokens end and can be cancelled | It works until it ends or is cancelled |
| The dataset misses an allergen | A notice next to every safety check | We cannot know what the data does not say |
