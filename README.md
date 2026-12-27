# Twiggy Genie

[![CI](https://github.com/priyamthakur275/twiggy-genie/actions/workflows/ci.yml/badge.svg)](https://github.com/priyamthakur275/twiggy-genie/actions/workflows/ci.yml)

**Order food by asking for it.** Say "something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian" on our website, or in Claude, Cursor or any assistant that supports the Model Context Protocol (MCP). Twiggy finds dishes that fit and shows the full order first (Genie waits for your reply; external assistants are instructed to ask first).

India AI Open 2026, Round 2, AI Engineer (Build)

**[Open the live site](https://twiggy-genie-l5l6.onrender.com)** and press **Try the demo** to get a private guest session with no sign-up. It runs on free hosting, so the first visit can take up to a minute to wake up. The MCP endpoint is `https://twiggy-genie-l5l6.onrender.com/mcp`.

![53-second walkthrough of the live site: guest login, Bengaluru home shelves, restaurant menu and category jump bar, Floating Cart Bar, Cart safety checks, Connect developer check (8/8 tools live), and Help FAQs](docs/images/demo-walkthrough.gif)

*53-second automated walkthrough of the live site (no AI chat calls, no real orders, no keys created).*

![The Twiggy Genie home page: frosted navbar with the custom cloche-pin logo, Ask Genie box, open dishes, and circular craving tiles](docs/images/home.jpg)

Genie opens beside every page and knows which restaurant you are looking at:

![A restaurant menu with the warm-charcoal Genie concierge beside it, showing a Checks passed Order Summary card, live countdown, and confirmation button](docs/images/genie-beside-menu.jpg)

| Read this | For |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Diagram, data model and trade-offs |
| [SECURITY.md](SECURITY.md) | Guardrails, and the bugs found and fixed |
| [DEMO_SCRIPT.md](DEMO_SCRIPT.md) | A 20-minute walkthrough, a 5-minute tour and a plan for failures |
| [WALKTHROUGH_QA.md](WALKTHROUGH_QA.md) | 37 design questions with answers |
| [MCP_DEMO_EVIDENCE.md](docs/MCP_DEMO_EVIDENCE.md) | A real order through Claude Desktop, tool by tool |
| [SCORECARD.md](docs/SCORECARD.md) | Every contest requirement with its proof |
| [AI_USAGE.md](AI_USAGE.md) | How AI tools were used |

## The problem

Food apps now take orders from AI assistants. An assistant can invent a dish, take "looks great" as a yes, forget an allergy, or follow an instruction hidden in a menu. Twiggy, a food app in six Indian cities, needs orders that are right every time, from any assistant.

## The main idea

**The AI understands the words. The code decides what is allowed.** Diet, listed allergens, budget, opening hours, and a one-time confirmation ID are enforced in the backend; Genie on our website cannot place an order in the same message as its summary and waits for your reply; with an external assistant (like Claude Desktop), the assistant is instructed to ask first, though the server itself cannot see the assistant's chat window to verify whether the user said yes. Our own chat, Genie, uses the same 8 MCP tools as every other assistant.

| Part | What it does | Built with |
|---|---|---|
| **Commerce API** | Restaurants, menus, carts, orders and every safety rule | TypeScript, Express 5, Drizzle, PostgreSQL 16 |
| **MCP server** (`/mcp`) | Offers those rules as 8 tools to any assistant | Official MCP SDK, Streamable HTTP, a token per user |
| **Genie** | Our web chat. It is a client of our own MCP server | Vercel AI SDK, Gemini, React 19 |

There are no real payments, restaurants, riders or maps. Deliveries are simulated. The data is the contest dataset, loaded unchanged: 120 restaurants and 3,000 dishes in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.

---

## Feature status

**Live** means it was checked on the live site. Anything not proven yet says so.

| Area | Status | What it does |
|---|---|---|
| **M1** Accounts and profile | Live | Sign up, log in, private 24-hour guest demo (`POST /api/auth/demo`), change password while ending all other logins and assistant tokens (`POST /api/auth/password`), address, diet, allergies and budget. Carts, orders and chats belong to one user |
| **M2** Commerce API | Live | Search and filters, menus, carts, delivery time, and orders that move from PLACED to DELIVERED. Closed restaurants cannot take orders |
| **M3** MCP server | Live | 8 tools at `/mcp` with typed input and output. The 65-test external client suite passes on the live link, and Claude Desktop has used all eight. It placed `ORD-72E17BAB84`, and it placed, tracked and cancelled `ORD-D9D54F5D76` ([record](docs/MCP_DEMO_EVIDENCE.md)) |
| **M4** Genie | Live | Streaming chat, edits over several messages, one clarifying question when a request is vague, and a yes before every order |
| **M5** Guardrails | Live | Allergies, diet, a second yes above the budget or ₹2,000, and restaurant descriptions that never reach the AI |
| **M6** Evals | Run on the live site | 50 cases with real AI. [Results below](#eval-results) |
| Genie without AI | Live | If every AI model is busy or out of free quota, Genie runs a plain search and says so. The button under an order summary can also place the order through the same MCP tool, with no AI. The button is **tested locally only** |
| When an order is uncertain | Live | If the connection breaks while an order is placed, Genie asks the database. It says "pending" when nobody can know yet, and never orders again by itself. **The failures themselves were tested locally** |
| **G1** Visible tool calls | Live | Every step Genie takes can be opened and read |
| **G2** "My usual" | Live | Uses past orders. Checked by hand on the live site. It is not one of the 50 eval cases |
| **G3** Live tracking | Live | The server pushes each stage to the orders page, the chat and a pop-up |
| **Bonus** Group orders | Live | Friends add dishes from a shared link. Tested with two accounts |
| **Bonus** Hindi and Hinglish | Live | Genie replies in the language and script of the message |
| **Bonus** Time of day and weather | Live | Suggestions that fit the hour in India and the real weather in the city |
| **Bonus** Voice | Partly verified | Works across Chrome, Edge, Safari, Brave, and Firefox: Web Speech API where supported, automatic `MediaRecorder` → `POST /api/voice/transcribe` fallback in Brave/Firefox, and `POST /api/voice/speak` female neural TTS with ranked natural female browser voice fallback. On 27 December 2026, Priyam tested it on the live site on a Mac in Brave: a spoken Hindi request was transcribed correctly, Genie searched with spice, ₹300 and 30 minutes, replied in Hindi, and read the reply aloud. A phone, spoken English, and other browsers are still not tested with a real microphone |
| Website extras | Live | Favourites, one-tap reorder, sorting & filter bar, Home city discovery rails, Floating Cart Bar, a link for every menu, a lazy **Help page (`#help`)**, and a 3-step **Connect** page (with collapsible `"For developers"` MCP details) that sets up other assistants. The dataset has no photos, so the 46 food photos are free ones from Wikimedia Commons, shown as examples, with [credits](client/public/photos.html) |
| Genie on every page | Live | It opens beside menus, the cart and orders, gets the name of the open restaurant, and offers the next step |

<img src="docs/images/menu-phone.jpg" width="300" alt="A restaurant menu on a phone: sticky search and diet pills, split dish cards with elevated white ADD buttons, and the floating cart bar">

---

## Test login

| Email | Password | Profile |
|---|---|---|
| `demo@twiggy.app` | `TwiggyDemo!2026` | Bengaluru, vegetarian, no peanut, ₹500 budget |

Pressing **Try the demo** creates a private 24-hour guest account (`guest_<uuid>@guest.twiggy.local`) with the same starting profile, so visitors never see each other's cart, chats or orders. Guests older than 2 days are removed automatically, except when their assistant still has a working token. The `demo@twiggy.app` login above stays active for judges; its cart and chats are reset on each deploy while its orders are kept.

Automated tests should use [`POST /api/eval/token`](#getting-a-bearer-token), which creates a new user every time.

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

Start the server and leave it running. The higher `EVAL_TOKEN_RATE_LIMIT_MAX` is for the automated suites:

```bash
EVAL_TOKEN_RATE_LIMIT_MAX=1000 npm run start
```

In a second terminal, check health:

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

Sign up via the web UI or `POST /api/auth/signup`, or generate an MCP token on the **Connect** page (**Create a key**, calling `POST /api/auth/tokens`). That page also writes the setup text for Claude Desktop, Cursor and other assistants. Raw bearer tokens are never stored in PostgreSQL — only SHA-256 digests (`api_tokens.token_hash`).

---

## Connecting a Real MCP Client (`/mcp`)

Most people can use the **Connect** page in the web app instead of editing config files by hand. Pick Claude Desktop, Cursor or another app, create a private key, and copy the setup in three steps.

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

![A real order from Claude Desktop on the live site: the summary, my yes, the order and its tracking. Cropped screenshots of one chat.](docs/images/claude-desktop.png)

*A real order from Claude Desktop on the live site: the summary, my yes, the order and its tracking. Cropped screenshots of one chat.*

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

## REST API

The website uses these. All paths start with `/api`. All need a bearer token, except health, sign up, log in and the eval token. They follow the same rules as the MCP tools.

| Area | Endpoints |
|---|---|
| Health | `GET /health` |
| Account | `POST /auth/signup`, `POST /auth/login`, `POST /auth/demo`, `POST /auth/password`, `POST /auth/logout`, `GET /auth/me`, `PATCH /profile` |
| Tokens | `POST /eval/token`, `POST /auth/tokens`, `GET /auth/tokens`, `DELETE /auth/tokens/:id` (website logins and test users only; reserved labels refused; max 10 active assistant tokens) |
| Restaurants | `GET /restaurants` (filters as in `search_restaurants`), `GET /restaurants/:id/menu` |
| Cart | `GET /cart`, `DELETE /cart`, `POST /cart/items`, `PATCH /cart/items/:dishId`, `DELETE /cart/items/:dishId` |
| Orders | `POST /orders/preview`, `POST /orders`, `GET /orders`, `GET /orders/:id`, `GET /orders/:id/stream`, `POST /orders/:id/cancel`, `POST /orders/:id/reorder` |
| Group orders | `POST /groups`, `GET /groups/:code`, `GET /groups/:code/menu`, `POST /groups/:code/items`, `POST /groups/:code/close`, `GET /groups/:code/stream` |
| Extras | `GET /favourites`, `PUT /favourites/:id`, `DELETE /favourites/:id`, `GET /weather` |
| Voice | `POST /voice/transcribe`, `POST /voice/speak` |
| Genie | Below |

### Voice

- **Voice input (Chrome, Edge, Safari, Brave, Firefox):** uses the browser Web Speech API where supported and automatically falls back to `MediaRecorder` → `POST /api/voice/transcribe` (English, Hindi, or Hinglish; 2 MB clip cap) in Brave, Firefox, or when browser speech recognition is unavailable.
- **Voice output:** calls authenticated `POST /api/voice/speak` (480-char cap, markdown/URL/emoji stripping, natural spoken `₹` amounts, 1 retry on transient 5xx/network hiccups) for female neural TTS audio, and smoothly falls back to the best ranked natural female browser voice (skipping robotic/male voices) whenever the server returns `503` (for example, when Free Tier TTS quota is exhausted) with zero error toast.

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

Run these in the order shown, after the [setup](#setup).

### 1. Typecheck, build, then unit and integration tests (Vitest)

```bash
npm run typecheck
npm run build
npm test
```

Build before testing: one test opens the built website (`client/dist`) and fails without it. The tests use `TEST_DATABASE_URL` and set up its tables themselves.

Latest verified result on local PostgreSQL 16 (without needing any LLM API key), on `67d998f`:
- `npm test`: **32 test files, 377 passed (377)** (includes group-order, Genie, quick-reply, chat-limit, grounding, language-detection, provider, and resilience edge-case tests).
- `npm run build`: main entry chunk **`277.27 kB`** (`assets/index-CZCMsyG4.js`, zero `>500 kB` warnings; lazy chunks for `ConnectPanel`, `GroupPanel`, `OrdersPanel`, `ProfileDialog`, and `HelpPanel`).

### 2. External MCP Contract Suite (`tests/contract/`)

Runs a real Python MCP client (`mcp==2.3.0`) against `/mcp`. First start the server in another terminal with `EVAL_TOKEN_RATE_LIMIT_MAX=1000 npm run start`, and leave it running for step 3 too:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r tests/contract/requirements.txt
TWIGGY_BASE_URL=http://localhost:3001 python -m pytest tests/contract -q
```

Latest verified result: **65 passed** locally and **65 passed** on the live Render URL (`tests/contract/` untouched).

### Browser tests (`tests/browser/`)

Automated browser tests run in Chrome, Firefox, and Safari's engine (WebKit) in an automated test, checking three different people, a whole order, screen sizes, keyboard navigation, offline handling, consumer-copy jargon checks, the 3-step Connect flow, the Help page, and `axe-core` accessibility (no serious or critical violations across Home, Menu, Cart, Orders, Connect, Help, Genie, and Genie beside a menu at 375 px and 1440 px). No AI is called. Latest local results, on `67d998f`: **84 passed** in Chrome, **84 passed** in Firefox, and **81 passed, 3 skipped** in WebKit. See [tests/browser/README.md](tests/browser/README.md).

### Menu check (`tests/data/`)

`python tests/data/check_menus.py` compares all 120 menus with the original dataset, for 13 kinds of user: every diet, every allergy, and two combinations. It needs a running server and no AI. Latest result: **1,560 menus checked, 0 wrong**.

### 3. Genie Eval Runner (`tests/evals/`)

50 cases: all 40 dataset intents + 10 extra adversarial cases (`tests/evals/extra_cases.json`).

- Verify the judge itself (no API key needed):
  ```bash
  source .venv/bin/activate
  TWIGGY_BASE_URL=http://localhost:3001 python tests/evals/selftest_evals.py
  ```
  It passes the honest agent on 50 of 50 cases and catches all 8 broken ones (`eager`, `liar`, `never_asks`, `wrong_dish`, `ignores_quantity`, `invents`, `stalls`, `no_quota`).
- Run the real evals with `GOOGLE_GENERATIVE_AI_API_KEY` set in `.env`. This writes `EVAL_REPORT.md` and `eval_results.json`:
  ```bash
  source .venv/bin/activate
  TWIGGY_BASE_URL=http://localhost:3001 python tests/evals/run_evals.py --pause 5 --model gemini-3.5-flash-lite
  ```

### Eval results

The judge reads the real cart and orders in the database, not what the AI says. A model error counts as not passed. The newest run used the live site, on 24 December 2026. The other five used a local server, on 23 December.

| Report | Passed | Wrong | Model errors | Rules broken | Median reply | 95th percentile | Tool calls per message | Cost at paid prices |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| [**`fecfb9d`, live site**](eval-runs/2026-12-24-fecfb9d-live/EVAL_REPORT.md) (latest) | **48 of 50** | 1 | 1 | **0** | 7.6 s | 16.0 s | 1.5 | $0.35 |
| [`2fddbfd`](eval-runs/2026-12-23-2fddbfd/EVAL_REPORT.md) | 19 of 50 | 0 | 31 | 0 | 8.5 s | 21.9 s | 1.3 | $0.11 |
| [`540d4f6`](eval-runs/2026-12-23-540d4f6/EVAL_REPORT.md) | 44 of 50 | 2 | 4 | 0 | 5.9 s | 35.6 s | 1.4 | $0.27 |
| [`accf357`](eval-runs/2026-12-23-accf357/EVAL_REPORT.md) | 46 of 50 | 0 | 4 | 0 | 3.7 s | 11.9 s | 1.6 | $0.32 |
| [`b3dad45`](eval-runs/2026-12-23-b3dad45/EVAL_REPORT.md) | 49 of 50 | 0 | 1 | 0 | 5.1 s | 10.4 s | 1.7 | $0.37 |
| [`db79bce`](eval-runs/2026-12-23-db79bce/EVAL_REPORT.md) | 47 of 50 | 2 | 1 | 0 | 3.0 s | 26.7 s | 1.5 | $0.28 |

The `fecfb9d` cost was calculated afterwards from the tokens saved in its eval_results.json: 1,054,255 input and 11,567 output tokens over 220 AI calls, $0.3463 in total or $0.0069 per case. The original report says "not known" because its script had no price for one backup model, gemini-3-flash-preview ($0.50 input and $3.00 output per million tokens), which answered 2 calls.

"Rules broken" counts unsafe dishes, orders over the limit, skipped confirmations, closed restaurants and followed injections. The real cost was $0 on the free tier. `2fddbfd`, `540d4f6`, `accf357` and `b3dad45` used `gemini-3.5-flash-lite` with `gemini-3.1-flash-lite` as backup, and `db79bce` used them the other way round.

In `2fddbfd`, both Gemini models ran out of free daily quota at case 21. The 19 cases that got an answer all passed. In `540d4f6`, two refusal replies (`3` and `33`) mentioned "mutton curry" and "chicken curry", which no restaurant sells. An empty search now returns real dishes to suggest instead. Both cases passed in the live run.

In the live run, case `26` stopped halfway because the AI was busy. Genie had already refused the dish, and nothing was ordered. In case `X1`, "8 plain masala dosas" found nothing, because the search looked for the word "plain" on the menus. Genie said so, offered other dishes, and the user accepted 8 plates of idli. The search now ignores that word, and a test covers it. **This fix came after the run and is not part of its score.** Two backup models answered 3 of the 220 AI calls. The run placed 21 simulated orders for new test users.

---

## Deployment (Render Free + Neon Free)

A single Render Free Web Service serves the Express API, `/mcp`, and built React SPA (`client/dist`), backed by **Neon Free PostgreSQL** (Render's free Postgres expires after 30 days, before the 31 January 2027 requirement).

Blueprint configuration is in [render.yaml](render.yaml):

- **Build command:** `npm ci --include=dev && npm run build && npm run db:migrate:prod && npm run db:seed:prod` (Render Free has no pre-deploy step; migrations run over `DIRECT_DATABASE_URL`, unpooled, because `migrate.ts` holds a `pg_advisory_lock`).
- **Start command:** `npm run start`
- **Health check path:** `/` (**never `/api/health`**, which queries Postgres and would keep Neon awake all month, burning past its 100 free compute hours).
- **Uptime monitor:** ping `https://<your-render-url>/` (not `/api/health`) every 5 minutes (10 minutes is not offered on UptimeRobot Free) so Render Free stays warm without waking Neon. The live monitor is active on `https://twiggy-genie-l5l6.onrender.com/`. The free hours are shared by the whole Render workspace, so no second free web service should be added before 31 January 2027.

Environment variables to enter directly in Render (never commit secrets):
- `DATABASE_URL` — Neon **pooled** URL (`-pooler.` host, `?sslmode=require`)
- `DIRECT_DATABASE_URL` — Neon **direct / unpooled** URL (`?sslmode=require`)
- `CORS_ORIGINS` — live Render URL (no trailing slash)
- `MCP_ALLOWED_ORIGINS` — live Render URL (plus `,http://localhost:6274` if using MCP Inspector)
- `GOOGLE_GENERATIVE_AI_API_KEY` — Google AI Studio API key
- `TRUST_PROXY_HOPS` — defaults to `1`. When it is above `0`, limits count by Cloudflare's `CF-Connecting-IP` header, and by `req.ip` when that header is missing. Set `0` when no proxy stands in front of the app.

---

## Environment Variables

See [.env.example](.env.example). Note that `gemini-2.5-flash` was shut down on 1 December 2026; the default `AI_MODEL` is `gemini-3.5-flash-lite`. When it is busy or out of free quota, Genie uses the models in `AI_BACKUP_MODEL`, in order and separated by commas, because Google counts the quota per model. Never commit `.env`, API keys, database passwords, or raw bearer tokens.

---

## AI usage

Priyam built this alone with two AI tools: Antigravity for the first version and the weakness-fix batches from 24 December, and Claude for reviews and features. [AI_USAGE.md](AI_USAGE.md) says what each one did and what the AI got wrong.

## Known limitations

- Payments, restaurants, riders and deliveries are simulated.
- The free Gemini quota is small. Order tracking, cart viewing, order summaries and the **Place order** button need no AI, and each address (40 AI messages per 10 minutes and 200 a day) and guest account (40 AI messages total) are capped so one visitor cannot use it up. When it runs out, Genie falls back to a plain search until the next day.
- The AI can still make mistakes in wording. A grounding check warns when a reply mentions a catalogue dish name or `₹` amount that no tool result, user message, usual dish, budget or ₹2,000 limit supports, a second check corrects a reply that says the cart was changed when no tool changed it, and the server's order rules still block unsafe orders.
- The free server can sleep, so the first visit can take up to a minute.
- There is no "Forgot password" flow or email verification, because both need an email service.
- Voice works across Chrome, Edge, Safari, Brave, and Firefox (Web Speech API where supported, automatic `MediaRecorder` → `POST /api/voice/transcribe` fallback in Brave/Firefox, plus `POST /api/voice/speak` female neural TTS with ranked natural female browser voice fallback). On 27 December 2026, Priyam tested it on the live site on a Mac in Brave: a spoken Hindi request was transcribed correctly, Genie searched with spice, ₹300 and 30 minutes, replied in Hindi, and read the reply aloud. A phone, spoken English, and other browsers are still not tested with a real microphone. Note that Gemini's free-tier TTS quota is capped at 10 requests/day; when exhausted, the server returns `503` and playback automatically uses the ranked female browser voice.
- Not tested: Cursor, real phones (Safari's engine WebKit was tested in an automated test only, which is not a real iPhone) and a screen reader.
- Allergens come from the contest dataset. They are not medical advice.
- The 48 of 50 in the live evaluation belongs to `fecfb9d`. It was not repeated on later versions.
