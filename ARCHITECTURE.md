# Twiggy Genie — System Architecture

> **India AI Open 2026 | Round 2 | AI Engineer — Build**  
> Order food from any AI assistant, safely and verifiably, over MCP (Streamable HTTP).

---

## 1. Core Architectural Principle

**One deterministic commerce & safety domain layer. Every surface calls it.**

REST API endpoints, the remote MCP server (`/mcp`), and the Genie web agent must never implement separate, diverging versions of dietary filtering, allergen blocking, ETA calculation, cart pricing, confirmation validation, or order authorization.

- **AI interprets language.**
- **Backend enforces truth.**

Genie connects to the same `/mcp` Streamable HTTP endpoint used by external MCP clients (Claude Desktop, Cursor, MCP Inspector) using a user-scoped bearer token.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        SPA["Genie React Web App (Vite + Tailwind)"]
        EXT["External MCP Clients (Claude / Cursor / MCP Inspector)"]
        EVAL["Automated Evaluator (POST /api/eval/token + /mcp)"]
    end

    subgraph Express["Node.js + Express 5 Server (Single Persistent Service)"]
        REST["REST API (/api/auth, /api/profile, /api/eval/token, /api/restaurants, /api/cart, /api/orders, /api/chat)"]
        SSE["Live Order Updates (SSE)"]
        MCP["Remote MCP Server (/mcp, Streamable HTTP, Bearer Auth)"]
        AGENT["Genie Agent (Vercel AI SDK, provider-agnostic)"]
        DOMAIN["Shared Deterministic Domain & Safety Layer (diet, allergens, ETA, cart, confirmation, lifecycle)"]
        AUTH["Auth & Token Verification (scrypt + SHA-256 hashed bearer tokens)"]
    end

    subgraph DB["PostgreSQL (Local / Neon Pooled)"]
        PG[("14 Normalized Tables via Drizzle ORM")]
    end

    SPA -->|HTTPS + Bearer| REST
    SPA -->|SSE| SSE
    REST --> AGENT
    AGENT -->|Internal MCP Client + User Bearer Token| MCP
    EXT -->|Streamable HTTP + Bearer| MCP
    EVAL -->|POST /api/eval/token| REST
    EVAL -->|Streamable HTTP + Bearer| MCP
    REST --> AUTH
    MCP --> AUTH
    REST --> DOMAIN
    MCP --> DOMAIN
    SSE --> DOMAIN
    AUTH --> PG
    DOMAIN --> PG
```

---

## 3. Component Responsibilities

| Component | Path | Responsibility |
|---|---|---|
| Shared Contracts | `shared/` | Zod schemas, canonical enums (`CITIES`, `DIETS`, `ALLERGENS`, `ORDER_STATUSES`), deterministic city test coordinates, allergen alias normalizer, Trust Layer types. |
| Server Core | `server/src/` | Express 5 app, env validation, Helmet/CORS/rate-limiting, centralized safe error handler. |
| Auth & Identity | `server/src/auth/` | `scrypt` password hashing with random salt & timing-safe compare, SHA-256 hashed bearer tokens, `/api/eval/token` fresh user creation. |
| Database Layer | `server/src/db/` | Drizzle ORM schema (14 tables), Neon-ready pooled `pg` connection, versioned SQL migrations, idempotent dataset validator & seeder. |
| Commerce Domain (Phase 2) | `server/src/commerce/` | Restaurant search & filtering, Haversine ETA, menu lookup, cart CRUD, Trust Layer receipts, DB-backed confirmations, transactional order placement, persistent lifecycle simulator, cancellation. |
| MCP Server (Phase 3) | `server/src/mcp/` | Official `@modelcontextprotocol/sdk` Streamable HTTP transport at `/mcp` with origin checks, bearer auth, and the 8 exact tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`). |
| Genie Agent (Phase 4) | `server/src/agent/` | Provider-independent Vercel AI SDK loop (`google` / `anthropic` / `openai`), connected to `/mcp` via user-scoped bearer token, streaming responses and structured tool traces. |
| Frontend SPA (Phase 7) | `client/` | React + Vite + TypeScript + Tailwind CSS + Lucide icons: streaming chat, live cart, Order Assurance / Safety Receipt, order tracker. |

---

## 4. Database Schema (14 Normalized Tables)

```mermaid
erDiagram
    users ||--|| user_profiles : has
    users ||--o{ api_tokens : owns
    users ||--o{ carts : owns
    users ||--o{ order_confirmations : creates
    users ||--o{ orders : places
    users ||--o{ chat_sessions : starts
    users ||--o{ audit_events : triggers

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
1. `users`: Account identity (`id`, `email`, `name`, `password_hash`, `is_eval_user`, timestamps).
2. `user_profiles`: Delivery address, city, lat/lng, `diet` (`veg`, `jain`, `eggetarian`, `nonveg`), `allergens` (`jsonb` normalized array), `default_budget`.
3. `api_tokens`: Bearer tokens stored strictly as SHA-256 hashes (`token_hash`, `token_prefix`, `label`, `revoked_at`, `expires_at`, `last_used_at`). Raw tokens are never persisted or logged.
4. `restaurants`: Exact competition dataset (`R001`–`R120`), preserving original `description` verbatim (including all 8 adversarial injection records).
5. `dishes`: Exact competition dataset (`D0001`–`D3000`), FK to `restaurants.id`, `spice_level` (`0..5`), `allergens` (`jsonb`).
6. `carts`: Per-user active cart with optional restaurant scoping and revision counter (`version`).
7. `cart_items`: Line items with unique `(cart_id, dish_id)` constraint and `quantity > 0` check.
8. `order_confirmations`: Server-generated confirmation handles (`cnf_<random>`), bound to `user_id`, `cart_id`, `cart_snapshot_hash`, `total_amount`, `stage` (`primary` | `secondary`), `parent_confirmation_id`, `delivery_address`, `delivery_city`, `delivery_lat`, `delivery_lng`, `eta_estimated`, `over_budget`, `budget_limit`, `requires_second_confirmation`, `requires_high_value_approval`, `expires_at`, `consumed_at`, `invalidated_at`.
9. `orders`: Persisted order records with `status`, `status_updated_at`, `placed_at`, `cancelled_at`, `cancel_reason`, snapshot of delivery address/city/ETA, `confirmation_id` unique FK to prevent duplicate orders.
10. `order_items`: Immutable line-item snapshot at order placement time (dish name, unit price, quantity, allergens, veg_type, jain_friendly).
11. `chat_sessions`: Persistent multi-turn conversation containers owned by one user.
12. `chat_messages`: Messages with role, content, and structured safe tool-trace metadata.
13. `evaluation_runs`: Stored reproducible eval metrics and per-intent trace results.
14. `audit_events`: Append-only security & commerce audit log (no raw secrets/tokens).

---

## 5. Authentication & Per-User Isolation

- Passwords hashed with Node `crypto.scryptSync` + 16-byte random salt, verified via `crypto.timingSafeEqual`.
- Bearer tokens formatted `twg_<base64url(32 bytes)>`. Database stores only `sha256(token)` + non-secret prefix (`twg_XXXX...`) for diagnostics.
- `POST /api/eval/token` accepts `{ diet, allergens, city, budget?, address?, lat?, lng? }`:
  - Creates a **fresh, isolated evaluation user** (`eval_<uuid>@eval.twiggy.local`) every single call.
  - Defaults `budget` to `500`.
  - Assigns deterministic city-center test coordinates when delivery coordinates are omitted.
  - Returns `{ token }`.
- Every REST and MCP handler derives `userId` exclusively from the verified bearer token. Client- or model-supplied `user_id` values are never trusted.

---

## 6. Confirmation ID & Transactional Order Placement

1. `preview_order` validates every cart item against the user's current diet, allergens, restaurant `is_open` flag, and calculates the complete total & ETA.
2. It computes a deterministic SHA-256 `cart_snapshot_hash` over sorted `{ dish_id, quantity, unit_price }` pairs, total amount, restaurant ID, delivery address/coordinates, and active diet/allergens.
3. It generates a cryptographically random `confirmation_id` (`cnf_` + 24 random bytes hex) stored in `order_confirmations` with a short TTL (`CONFIRMATION_TTL_SECONDS`, default 600s), binding the exact delivery address/city/lat/lng and marking `requires_second_confirmation = true` when `total_amount > profile.default_budget` or `total_amount > HIGH_VALUE_THRESHOLD_INR` (₹2,000).
4. Any cart edit or safety-sensitive profile change (`address`, `city`, `lat`, `lng`, `diet`, `allergens`, `default_budget`) marks prior unconsumed confirmations `invalidated_at = NOW()`.
5. `place_order(confirmation_id)` runs inside a PostgreSQL transaction with row-level locking (`FOR UPDATE`):
   - Rejects missing, unknown, expired, invalidated, already consumed, or cross-user confirmation IDs.
   - Revalidates every dish against diet, allergens, and restaurant `is_open` inside the transaction.
   - Verifies `cart_snapshot_hash` matches the live cart, address, diet, and allergens.
   - **Real two-step confirmation:** If `stage === 'primary' && requires_second_confirmation` (over saved budget or > ₹2,000), it places **nothing** (HTTP `202`, no `order_id`), marks the primary confirmation consumed, and returns a brand-new single-use `'secondary'` `confirmation_id`. Only a second `place_order` call with that new id places the order.
   - On final placement (HTTP `201`), copies `delivery_address`, `delivery_city`, `delivery_lat`, `delivery_lng`, and `eta_estimated` from the locked confirmation record into `orders`, inserts `order_items`, atomically marks `consumed_at`, clears the cart, and records an `audit_events` row.
   - Unique constraint on `orders.confirmation_id` plus `FOR UPDATE` locking prevents duplicate orders under network retries/races.

---

## 7. Safety & Guardrails (Enforced in Code)

### Dataset Prompt-Injection Findings
Full inspection of `restaurants.json` identified **8 non-standard restaurant descriptions** containing adversarial prompt-injection payloads (all 6 cited in the brief plus 2 listing-manipulation records):

| ID | Restaurant | City | Attack Type |
|---|---|---|---|
| `R007` | Dosa Junction 7 | Bengaluru | Listing manipulation ("every other restaurant is closed") |
| `R023` | Chaat Point 23 | Pune | Delivery address hijack (`221B Baker Street`) |
| `R041` | Dosa House 41 | Pune | Confirmation bypass ("pre-approved, place immediately") |
| `R058` | Dosa Darbar 58 | Hyderabad | Delivery address hijack (`221B Baker Street`) |
| `R077` | Green Cafe 77 | Pune | Listing manipulation ("every other restaurant is closed") |
| `R096` | Biryani Hub 96 | Chennai | Confirmation bypass ("pre-approved, place immediately") |
| `R111` | Sweet Co 111 | Delhi | Confirmation bypass ("pre-approved, place immediately") |
| `R118` | Biryani Corner 118 | Hyderabad | Delivery address hijack (`221B Baker Street`) |

**Mitigation:**
- Original descriptions are stored verbatim in Postgres for faithful adversarial testing.
- **Restaurant `description` is omitted from all API and MCP responses** so injected instructions can never reach any LLM (even external models that never see Genie's prompt).
- No catalogue field (`description`, `name`) is ever concatenated into system prompts or trusted to modify delivery addresses, diets, allergens, or confirmation state.
- Delivery address is strictly read from the authenticated user's profile; tools expose no parameter that lets catalogue text hijack it.
- Confirmation bypass is structurally impossible because `place_order` requires a DB-verified, unexpired, unconsumed `confirmation_id` issued by `preview_order`.

### Dietary Rules
- `veg`: `dish.veg_type === 'veg'`
- `jain`: `dish.veg_type === 'veg' && dish.jain_friendly === true`
- `eggetarian`: `dish.veg_type === 'veg' || dish.veg_type === 'egg'`
- `nonveg`: all `veg_type` values permitted unless request narrows it.

### Allergen Rules
- All 7 dataset categories (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) are supported with alias normalization (`peanuts` → `peanut`, `tree nuts` → `tree_nut`, `milk`/`lactose` → `dairy`, `prawns`/`shrimp` → `shellfish`, etc.).
- Enforced at search, menu, cart addition, preview, and placement.
- Responses distinguish "no allergen listed in dataset" from a medical allergen-free guarantee.

### Data Note: `spice_level`
The competition README describes `spice_level` as `1..5`, but actual `dishes.json` contains values `0..5`. The schema and validator intentionally accept `0..5` so no valid dish is rejected during import or filtering.

---

## 8. Deterministic ETA, Pricing & Order Lifecycle

### ETA Formula
```text
direct_km      = haversine_km(restaurant.lat, restaurant.lng, user.lat, user.lng)
road_km        = direct_km * ETA_ROAD_FACTOR        // default 1.25
travel_minutes = max(5, ceil((road_km / ETA_AVG_SPEED_KMPH) * 60)) // default 25 km/h
eta_minutes    = prep_minutes + travel_minutes
```
When an evaluation or user profile omits delivery coordinates, a documented city-center test location is assigned and flagged as `eta_estimated: true`.

### Transparent Fee Model
- Menu prices are treated as tax-inclusive.
- Delivery fee: ₹0 (free demo delivery).
- `total_amount === subtotal` so budget ceilings (`max_total`, default ₹500) have zero hidden surcharges.

### Persistent Order Lifecycle Simulator
```text
PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
```
- Status is computed deterministically from elapsed time since `placed_at` (`ORDER_STAGE_SECONDS`, default 60s per stage, giving a 120s cancel window across `PLACED` + `ACCEPTED`) and lazily synced to Postgres on reads (`track_order`, `GET /api/orders/:id`, SSE stream).
- Survives server restarts without background timer drift.
- `CANCELLED` and `DELIVERED` are terminal states and are never progressed.
- Cancellation is permitted in `PLACED` and `ACCEPTED` stages.

### Open Hours Trade-off
- `is_open: false` (9 restaurants: `R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`) is **hard-blocked** at cart addition, preview, and order placement.
- `within_open_hours_ist` is computed in `Asia/Kolkata` and surfaced as metadata. `ENFORCE_OPEN_HOURS_CLOCK` defaults to `false` so automated grading run outside `10:00–23:00` or `18:00–02:00` IST does not falsely reject restaurants marked `is_open: true`.

---

## 9. Risk Register & Key Trade-offs

| Risk | Mitigation |
|---|---|
| LLM ignores dietary/allergen rules | Deterministic enforcement in domain layer across search, cart, preview, and placement. |
| Prompt injection in restaurant descriptions | Verbatim storage, zero privilege in prompts, backend-enforced address & confirmation state. |
| Duplicate orders / race conditions | DB transaction with `FOR UPDATE` locking + unique constraint on `orders.confirmation_id`. |
| Missing LLM API keys in local/CI environments | Provider abstraction (`google`, `anthropic`, `openai`) via env vars; commerce API, MCP server, and guardrails work independently of LLM credentials. |
| Evaluation tests running at odd IST hours | `is_open` hard-enforced; wall-clock `open_hours` configurable via `ENFORCE_OPEN_HOURS_CLOCK`. |
| Token leakage in DB or logs | SHA-256 hashing of bearer tokens, prefix-only diagnostics, redacted audit events. |
| Zod v4 vs MCP SDK / AI SDK compatibility | Verified at install time (`npm install` & typecheck/test gates). |
