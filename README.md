# Twiggy Genie

Order food from any AI assistant, safely and verifiably, over **Model Context Protocol (MCP)**.

India AI Open 2026 · Round 2 · AI Engineer (Build)

- **Repository:** `https://github.com/priyamthakur275/twiggy-genie`
- **Live URL:** `https://twiggy-genie-l5l6.onrender.com` *(Render Free + Neon Free, `aws-ap-southeast-1`)*
- **Docs:** [ARCHITECTURE.md](ARCHITECTURE.md) · [SECURITY.md](SECURITY.md) · [DEMO_SCRIPT.md](DEMO_SCRIPT.md) · [WALKTHROUGH_QA.md](WALKTHROUGH_QA.md)

---

## Feature Status (Honest Snapshot)

| Area | Requirement | Status | Notes |
|---|---|---|---|
| **M1** | Auth, profile (diet, allergens, address, budget), per-user isolation | **Verified in production** | `scrypt` password hashing, SHA-256 hashed bearer tokens, `POST /api/eval/token` creates fresh isolated users |
| **M2** | Commerce API (search, filters, ETA, menu, cart, lifecycle simulator, cancel, closed-restaurant guard) | **Verified in production** | Shared deterministic layer in `server/src/commerce/`; 120 restaurants & 3,000 dishes imported verbatim |
| **M3** | Remote MCP server (`/mcp`, Streamable HTTP, 8 exact tools, typed schemas, confirmation flow) | **Verified in production** *(external Python client)* | Official `@modelcontextprotocol/sdk` v1.32.3; **`65/65` live contract suite (`82.78s`)** on `84bfbde`. Real desktop app screenshot still pending (`T-17`). |
| **M4** | Genie web agent (MCP-backed, streaming chat, clarifying questions, multi-turn edits, confirmation) | **Tested locally** | `POST /api/chat` SSE + code-enforced same-turn confirmation gate (`166/166` Vitest). Latest 50-case eval on `accf357` ([report](eval-runs/2026-12-23-accf357/EVAL_REPORT.md)): **`46/50` passed, `0` failed, `4` errors** (3× `MODEL_TIMEOUT`, 1× `MODEL_BUSY`), `0` constraint violations, backup `gemini-3.1-flash-lite` answered 36 calls across 15 cases. |
| **M5** | Guardrails in code (allergens, diet, >₹2,000 two-step confirm, prompt injection) | **Verified in production** | Enforced in backend code & DB transactions; `description` stripped from all API/MCP outputs; `0` constraint violations across evals |
| **M6** | Reproducible eval script (all 40 intents + 10 extra cases) | **Tested locally** | **Current code (`accf357`):** [eval-runs/2026-12-23-accf357/EVAL_REPORT.md](eval-runs/2026-12-23-accf357/EVAL_REPORT.md) (`46/50` passed, `0` failed, `4` errors, `0` constraint violations, median `3.7 s`, p95 `11.9 s`, `1.6` tools/msg, `$0.3211`). **Earlier runs (retained):** [b3dad45](eval-runs/2026-12-23-b3dad45/EVAL_REPORT.md) (`49/50`, `0` failed, `1` error, `$0.3669`) and [db79bce](EVAL_REPORT.md) (`47/50`, `2` failed, `1` error, `$0.2797`). |
| **G1** | Streaming replies with readable tool-call trace | **Tested locally** | SSE events (`session`, `text`, `tool_call`, `tool_result`, `done`, `error`) rendered in React UI |
| **UI** | Website: sign-up, food profile, home page, Genie chat, restaurant browser with filters/cuisines and menus, live cart, orders | **Verified in production** | React 19, Vite 6, Tailwind v4. Home page (`fc240f3`) opens after login with search, mood/cuisine categories, reorder, top-rated/under-₹150/fastest lists, and Genie suggestions; verified live on desktop (`32/32` Tab/Enter focus checks) and `375×812` phone with zero overflow. |
| **Deploy** | Live public URL staying up through 31 Jan 2027 | **Verified in production** | `https://twiggy-genie-l5l6.onrender.com` (`b3dad45` live: `65/65` contract suite, group order `ORD-C058A64014` + SSE push). UptimeRobot monitor on `/` pending Priyam. |
| **Docs** | `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DEMO_SCRIPT.md`, `WALKTHROUGH_QA.md` | **Implemented** | Based strictly on real code, verified test outputs, and real review bugs |
| **G3** | Live order & group-order tracking pushed over SSE | **Verified in production** | `GET /api/orders/:id/stream` & `GET /api/groups/:code/stream` (SSE). Verified live group-order push (`₹372 → ₹496`), all 4 Home status pop-ups (`ORD-E9A9DE58A7`: Accepted, Cooking, On the way, Delivered), and the in-chat order card countdown moving automatically (`ORD-62883D1BBE`: `Placed → Accepted`). Single-instance `EventEmitter` (fits Render Free). |
| **UI 2** | One-tap reorder, favourites, restaurant sorting, menu sections and filters, dish quantity buttons, phone cart bar, drawn dish pictures | **Verified in production** | Verified live on `4c0dce3` with a fresh throwaway account: favourites persisted across reload, all 4 sort options, all 5 menu filters + menu search, `+`/`-` steppers, order `ORD-C665D418FF` placed & reordered into cart, `"Ask Genie to pick"` real SSE reply, drawn plate SVGs, and `375×812` phone width (`0` overflow). `POST /api/orders/:id/reorder` rechecks diet and allergies and cancels any open confirmation (`server/tests/again.test.ts`). |
| **G2** | Preference memory from past orders ("my usual") | **Implemented** *(not yet live-eval tested)* | `findUsualDishes` in `server/src/agent/habits.ts`. The cart still checks diet, allergens and opening |
| **Bonus: voice** | Speak an order and hear the reply, in English or Hindi | **Implemented** *(untested on real mic)* | Browser speech features, so it needs Chrome, Edge or Safari |
| **Bonus: Hinglish & Hindi** | Genie replies in English, Hinglish, or Devanagari Hindi matching the user's message | **Tested locally** | Verified across `EN`, `HINGLISH`, `HINDI` (`devanagari=True`), `MIXED`, and `SWITCH`; `0` Hinglish leaks across all 50 English eval cases in [eval_results.json](eval-runs/2026-12-23-b3dad45/eval_results.json). |
| **Bonus: time of day** | Suggestions that fit breakfast, lunch, snacks or dinner in India | **Implemented** | `describeIndianTime` and prompt rule 16 |
| **Bonus: group orders** | Friends add items from a shared link | **Verified in production** *(new-group SSE fix tested locally)* | `commerce/groups.ts`: 128-bit link, first names only, host's diet/allergen rules intentionally apply to every dish (shown to the host when sharing, hidden from friends), `MAX_PEOPLE=10` (includes host), live SSE updates. No separate "cancel group" button: a group ends when the host closes it, starts a new one (open pages on the old link are notified), or after 60 minutes. Host closes into normal `preview_order` + `place_order`. Verified live with 2 accounts (`ORD-C058A64014`). |
| **Bonus: weather suggestions** | Suggest dishes based on weather | **Verified in production** | `server/src/weather.ts` reads Open-Meteo for the city centre, or MET Norway if that fails, at most once per city every 30 minutes. Verified live on `84bfbde`: Home showed `24°C in Bengaluru, MET Norway`, switched cleanly to `18°C in Delhi, MET Norway` with zero Bengaluru restaurants remaining, and Genie cited `24°C` accurately with real Postgres-verified dishes. |
| **Real desktop MCP client** | Screenshot from Claude Desktop or Cursor in `docs/` | **Blocked** *(pending Priyam)* | Ready to connect at `https://twiggy-genie-l5l6.onrender.com/mcp` |

---

## Test Login (Demo Account)

The database seed (`npm run db:seed` / `npm run db:seed:prod`) idempotently creates a demo account for quick manual testing in the web app:

| Field | Value |
|---|---|
| **Email** | `demo@twiggy.app` |
| **Password** | `TwiggyDemo!2026` |
| **City** | `Bengaluru` |
| **Delivery Address** | `MG Road, Bengaluru` (`12.9716, 77.5946`) |
| **Diet** | `veg` |
| **Blocked Allergens** | `peanut` |
| **Default Budget** | `₹500` |

> Automated tests should use `POST /api/eval/token` instead, which creates a fresh isolated user on every request.

---

## Quick Start (Local Development)

### Prerequisites
- Node.js `>= 22.0.0` (tested on Node `22` / `26`)
- PostgreSQL 16 running locally (or a Neon PostgreSQL connection string)
- Python 3 + `venv` (for the external MCP contract suite and eval runner)

### Setup

```bash
cp .env.example .env
# Edit .env with DATABASE_URL, TEST_DATABASE_URL, and (for live Genie) GOOGLE_GENERATIVE_AI_API_KEY

createdb twiggy_genie
createdb twiggy_genie_test

npm install
npm run db:migrate
npm run db:seed
npm run build
```

Start the server (raise `EVAL_TOKEN_RATE_LIMIT_MAX` locally when running automated suites):

```bash
EVAL_TOKEN_RATE_LIMIT_MAX=1000 npm run start
```

Check health:

```bash
curl http://localhost:3001/api/health
```

Expected: `status: "ok"`, `counts.restaurants: 120`, `counts.dishes: 3000`. Open `http://localhost:3001` in your browser and sign in with `demo@twiggy.app` / `TwiggyDemo!2026` (or sign up for a new account).

For frontend hot-reload during development, run `npm run dev` (API on `:3001`) and `npm run dev:client` (Vite on `:5173`) in separate terminals.

---

## Getting a Bearer Token

### Option 1 — Evaluation token contract (`POST /api/eval/token`)

Creates a **fresh, independently isolated user** with the submitted profile and returns a bearer token usable for REST, `/api/chat`, and `/mcp`:

```bash
curl -s -X POST http://localhost:3001/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:

```json
{
  "token": "twg_..."
}
```

- Accepted `diet` values: `veg`, `jain`, `eggetarian`, `nonveg`
- Accepted `city` values: `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`
- Optional fields: `budget` (defaults to `500`), `address`, `lat`, `lng`
- When `lat`/`lng` are omitted, a deterministic city-center test location is assigned and flagged `location_is_estimated: true` (`eta_estimated: true`).

### Option 2 — Signup / API Token

Sign up via the web UI or `POST /api/auth/signup`, or generate an MCP token via the **Your food profile** dialog (**Create a token** button, calling `POST /api/auth/tokens`). Raw bearer tokens are never stored in PostgreSQL — only SHA-256 digests (`api_tokens.token_hash`).

---

## Connecting a Real MCP Client (`/mcp`)

- **Endpoint:** `http://localhost:3001/mcp` (or `<live-url>/mcp`)
- **Transport:** Streamable HTTP (stateless mode: `POST` only; `GET`/`DELETE` return `405` with `Allow: POST`)
- **Auth:** `Authorization: Bearer <token>` (verified fresh on every request, including reloading the user's profile)
- **Browser Origin Allowlist:** `MCP_ALLOWED_ORIGINS` (includes `http://localhost:6274` for MCP Inspector)

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

1. Select **Transport Type:** `Streamable HTTP`.
2. Enter **URL:** `http://localhost:3001/mcp` (or `<live-url>/mcp`).
3. Under **Authentication / Custom Headers**, add `Authorization: Bearer twg_...`.
4. Click **Connect** → **List Tools** to inspect and call all 8 tools.

### Cursor (`~/.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3001/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN_HERE"
      }
    }
  }
}
```

### Claude Desktop (via `mcp-remote`)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://localhost:3001/mcp",
        "--header",
        "Authorization: Bearer twg_YOUR_TOKEN_HERE"
      ]
    }
  }
}
```

---

## MCP Tools (8 Exact Names)

Every tool exposes a description, safety annotations, typed Zod input schema (no `user_id` parameter accepted), and typed `outputSchema`, returning both `structuredContent` and JSON text. Refusals return `isError: true` with `{ error, message }`. Restaurant `description` text is omitted from all API and MCP responses to prevent prompt injection.

| Tool | Purpose | Key Inputs |
|---|---|---|
| `search_restaurants` | Search open restaurants & safe dishes filtered by user diet/allergens. Compact cap by default: 5 restaurants × 3 dishes + `more_available`. | `city?`, `cuisine?`, `query?`, `veg_only?`, `diet?`, `max_price?`, `min_rating?`, `max_eta_minutes?`, `spice_min?`, `spice_max?`, `limit?` |
| `get_menu` | Full safe menu for a restaurant (preserves original `dish_id`s). | `restaurant_id` (the ID, or the restaurant's exact name in the user's city) |
| `add_to_cart` | Add or edit a dish by `dish_id`. `mode="add"` (default) increments and rejects `0`; `mode="set"` sets exact quantity atomically (`0` removes the dish). | `dish_id`, `quantity`, `mode?`, `replace_cart?` |
| `view_cart` | Active cart, line totals, ETA, delivery address, warnings, and Order Assurance safety receipt. | *(none)* |
| `preview_order` | Validates the entire cart and issues a single-use expiring `confirmation_id` bound to items, total, address, diet, and allergens. | *(none)* |
| `place_order` | Places the order inside a `FOR UPDATE` transaction. Above saved budget or ₹2,000, the **first** call places **nothing** and returns a second `confirmation_id`. | `confirmation_id` |
| `track_order` | Tracks the persistent simulated lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` or `CANCELLED`). Defaults to the latest order. | `order_id?` |
| `cancel_order` | Cancels an order in `PLACED` or `ACCEPTED`. | `order_id`, `reason?` |

---

## Genie Streaming Chat API (`POST /api/chat`)

Requires `Authorization: Bearer <token>` and JSON body:

```json
{
  "message": "Find something spicy and veg under 300",
  "session_id": "optional-uuid"
}
```

Streams `text/event-stream` with these events:

| Event | Payload |
|---|---|
| `session` | `{"session_id": "..."}` |
| `text` | `{"delta": "..."}` |
| `tool_call` | `{"id": "...", "name": "...", "args": {...}}` |
| `tool_result` | `{"id": "...", "name": "...", "is_error": false, "data": {...}}` |
| `done` | `{"message": "...", "tool_calls": 2, "latency_ms": 1420}` |
| `error` | `{"code": "...", "message": "..."}` |

Session endpoints (all strictly scoped to the authenticated user; foreign `session_id` returns `404`):
- `GET /api/chat/sessions`
- `GET /api/chat/sessions/:id`
- `DELETE /api/chat/sessions/:id`

Genie connects to the server's own `/mcp` endpoint with the user's bearer token and enforces a same-turn confirmation gate in code (`server/src/agent/service.ts`): any `confirmation_id` issued during the current user message cannot be passed to `place_order` until the user replies in a new message.

---

## Testing & Evaluation

### Typecheck, Unit & Integration Tests (Vitest), Build

```bash
npm run typecheck
npm test
npm run build
```

Latest verified result on local PostgreSQL 16 (without needing any LLM API key):
- `npm test`: **16 test files, 166 passed (166)** (includes group-order, Genie, and provider tests).

### External MCP Contract Suite (`tests/contract/`)

Runs a real Python MCP client (`mcp==2.3.0`) against `/mcp` with the server running (`EVAL_TOKEN_RATE_LIMIT_MAX=1000`):

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r tests/contract/requirements.txt
TWIGGY_BASE_URL=http://localhost:3001 python -m pytest tests/contract -q
```

Latest verified result: **65 passed** (`tests/contract/` untouched).

### Genie Eval Runner (`tests/evals/`)

50 cases: all 40 dataset intents + 10 extra adversarial cases (`tests/evals/extra_cases.json`).

- Verify the judge itself (no API key needed):
  ```bash
  source .venv/bin/activate
  python tests/evals/selftest_evals.py
  ```
  Verified: `honest: 50/50`, and all 8 broken fake agents caught (`eager`, `liar`, `never_asks`, `wrong_dish`, `ignores_quantity`, `invents`, `stalls`, `no_quota`).
- Run live evals once `GOOGLE_GENERATIVE_AI_API_KEY` is set in `.env`:
  ```bash
  source .venv/bin/activate
  TWIGGY_BASE_URL=http://localhost:3001 python tests/evals/run_evals.py --only 1,4,5,10,X1,X2,X3 --pause 5
  TWIGGY_BASE_URL=http://localhost:3001 python tests/evals/run_evals.py --pause 5 --model gemini-3.5-flash-lite
  ```
  This writes `EVAL_REPORT.md` and `eval_results.json`.
- **Historical committed report (`gemini-3.1-flash-lite, backup gemini-3.5-flash-lite`, commit `db79bce`, 23 Dec 2026):** **`47 of 50` passed**, `2` failed, `1` error (`18`: `MODEL_QUOTA_EXCEEDED`). **`0` constraint violations**. Median reply **`3.0 s`**, p95 **`26.7 s`**, **`1.5`** tool calls/message. Cost: **`$0.2797`** paid-equivalent (`$0.00559`/case; `$0` on free tier) across `1,042,625` input and `12,703` output tokens (`230` calls). All 10 adversarial extra cases (`X1`–`X10`) passed. Retained unmodified in [EVAL_REPORT.md](EVAL_REPORT.md) and [eval_results.json](eval_results.json).
- **Earlier archived run (`gemini-3.5-flash-lite, backup gemini-3.1-flash-lite`, commit `b3dad45`, 23 Dec 2026):** **`49 of 50` passed**, `0` failed, `1` error (`6`: mid-stream `MODEL_BUSY` HTTP 503 after 6 tool calls — safely not retried). **`0` constraint violations**. Median reply **`5.1 s`**, p95 **`10.4 s`**, **`1.7`** tool calls/message. Cost: **`$0.3669`** paid-equivalent (`$0.00734`/case; `$0` on free tier) across `1,131,142` input and `11,849` output tokens (`237` primary calls, `7` backup calls). Backup `gemini-3.1-flash-lite` fired and succeeded **7/7 times** across cases `1, 7, 29, 40, X3, X4`. `0` Hinglish leaks across all 50 English cases. Committed in [eval-runs/2026-12-23-b3dad45/EVAL_REPORT.md](eval-runs/2026-12-23-b3dad45/EVAL_REPORT.md) and [eval-runs/2026-12-23-b3dad45/eval_results.json](eval-runs/2026-12-23-b3dad45/eval_results.json).
- **Latest run on current code (`gemini-3.5-flash-lite, backup gemini-3.1-flash-lite`, commit `accf357`, 23 Dec 2026):** **`46 of 50` passed**, `0` failed, `4` errors (`19`, `X1`, `X10`: `MODEL_TIMEOUT`; `33`: `MODEL_BUSY`). **`0` constraint violations**. Median reply **`3.7 s`**, p95 **`11.9 s`**, **`1.6`** tool calls/message. Cost: **`$0.3211`** paid-equivalent (`$0.00642`/case; `$0` on free tier) across `1,013,539` input and `10,912` output tokens (`188` primary calls, `36` backup calls). Fallback triggered `40` times on `MODEL_QUOTA_EXCEEDED` (backup answered in 15 cases; `3` backup timeouts logged cleanly). `0` Hinglish leaks across all 50 English cases. Committed in [eval-runs/2026-12-23-accf357/EVAL_REPORT.md](eval-runs/2026-12-23-accf357/EVAL_REPORT.md) and [eval-runs/2026-12-23-accf357/eval_results.json](eval-runs/2026-12-23-accf357/eval_results.json).

---

## Deployment (Render Free + Neon Free)

A single Render Free Web Service serves the Express API, `/mcp`, and built React SPA (`client/dist`), backed by **Neon Free PostgreSQL** (Render's free Postgres expires after 30 days, before the 31 January 2027 requirement).

Blueprint configuration is in [render.yaml](render.yaml):

- **Build command:** `npm ci --include=dev && npm run build && npm run db:migrate:prod && npm run db:seed:prod` (Render Free has no pre-deploy step; migrations run over `DIRECT_DATABASE_URL`, unpooled, because `migrate.ts` holds a `pg_advisory_lock`).
- **Start command:** `npm run start`
- **Health check path:** `/` (**never `/api/health`**, which queries Postgres and would keep Neon awake all month, burning past its 100 free compute hours).
- **Uptime monitor:** ping `https://<your-render-url>/` (not `/api/health`) every 10 minutes so Render Free stays warm without waking Neon.

Environment variables to enter directly in Render (never commit secrets):
- `DATABASE_URL` — Neon **pooled** URL (`-pooler.` host, `?sslmode=require`)
- `DIRECT_DATABASE_URL` — Neon **direct / unpooled** URL (`?sslmode=require`)
- `CORS_ORIGINS` — live Render URL (no trailing slash)
- `MCP_ALLOWED_ORIGINS` — live Render URL (plus `,http://localhost:6274` if using MCP Inspector)
- `GOOGLE_GENERATIVE_AI_API_KEY` — Google AI Studio API key
- `TRUST_PROXY_HOPS` — defaults to `1`; verify `req.ip` on Render and adjust (`1`–`3`) if needed so rate limits do not collapse all visitors into one IP.

---

## Environment Variables

See [.env.example](.env.example). Note that `gemini-2.5-flash` was shut down on 1 December 2026; the default `AI_MODEL` is `gemini-3.5-flash-lite`. When it is busy or out of free quota, Genie uses `AI_BACKUP_MODEL` (`gemini-3.1-flash-lite`), because Google counts the quota per model. Never commit `.env`, API keys, database passwords, or raw bearer tokens.

---

## Honest AI Usage Log

This project was built solo by Priyam with AI engineering assistance across two tools:

- **Antigravity (primary build agent):** Applied, tested and deployed every change. Scaffolded the monorepo, Drizzle schema, idempotent dataset seeder, auth, shared commerce layer, stateless Streamable HTTP MCP server, Genie agent + `/api/chat` SSE endpoint, responsive React 19 frontend, Render/Neon config, and documentation.
- **Claude (code review, adversarial testing & eval harness):** Reviewed Phases 1, 2, and 3 independently against clean databases; caught real bugs (`F-01`–`F-24`, documented in [SECURITY.md](SECURITY.md) and [WALKTHROUGH_QA.md](WALKTHROUGH_QA.md)); authored the 65-test external MCP contract suite (`tests/contract/`), the 40-intent ground truth, and the 50-case eval runner + self-test (`tests/evals/`). Later also wrote group orders, the Home page, reorder, favourites, live tracking pop-ups, weather suggestions, model fallback and drawn dish pictures, as patches that Antigravity applied and tested again.

Every AI-generated change was verified by running TypeScript checks, Vitest integration tests, production builds, and the external Python MCP contract suite against real PostgreSQL 16 databases. Unverified items (real desktop MCP client screenshot, real microphone voice test, two-network `TRUST_PROXY_HOPS` proof, and UptimeRobot monitor) are explicitly marked above rather than fabricated.
