# Twiggy Genie

Order food from any AI assistant, safely and verifiably, over **Model Context Protocol (MCP)**.

India AI Open 2026 · Round 2 · AI Engineer (Build)

---

## Current Status

| Phase | Status | Details |
|---|---|---|
| Phase 0 & 1 | Complete | Monorepo scaffold, 14-table Postgres schema, idempotent seed (120 restaurants, 3,000 dishes), auth, `POST /api/eval/token` |
| Phase 2 | Complete | Shared deterministic commerce layer (`server/src/commerce/`), REST API, two-step confirmations, lifecycle simulator, H-06 fixes |
| Phase 3 | Complete (review pending) | Stateless Streamable HTTP MCP server at `/mcp`, 8 typed tools, compact responses, `source: "mcp"` audit trail |
| Phase 4–9 | Upcoming | Genie web agent, red-team evals, full React UI, live deployment, walkthrough docs |

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full system design and trade-offs.

---

## Quick Start (Local Development)

### Prerequisites
- Node.js `>= 20`
- PostgreSQL 16 running locally (or a Neon PostgreSQL connection string)
- Python 3 + `venv` (only for running the external contract suite)

### Setup

```bash
cp .env.example .env
# Edit .env with your DATABASE_URL and TEST_DATABASE_URL

createdb twiggy_genie
createdb twiggy_genie_test

npm install
npm run db:migrate
npm run db:seed
npm run build
```

Start the server (use a higher eval rate limit when running automated suites):

```bash
EVAL_TOKEN_RATE_LIMIT_MAX=1000 npm run start
```

Verify health:

```bash
curl http://localhost:3001/api/health
```

---

## Getting a Bearer Token

### Option 1 — Evaluation token contract (`POST /api/eval/token`)

Creates a fresh, isolated user with the submitted profile and returns a bearer token usable for both REST and `/mcp`:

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

Accepted `diet` values: `veg`, `jain`, `eggetarian`, `nonveg`.  
Accepted `city` values: `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`.

### Option 2 — Signup / API token

```bash
curl -s -X POST http://localhost:3001/api/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "Priyam",
    "email": "priyam@example.com",
    "password": "StrongPassword!123",
    "city": "Bengaluru",
    "diet": "veg",
    "allergens": ["peanut"],
    "default_budget": 500
  }'
```

Use the returned `token` (or create a named MCP token via `POST /api/auth/tokens`). Raw tokens are never stored in PostgreSQL — only SHA-256 hashes are persisted.

---

## Connecting a Real MCP Client (`/mcp`)

- **Endpoint:** `http://localhost:3001/mcp` (or `<live-url>/mcp`)
- **Transport:** Streamable HTTP (stateless mode; `POST` only, `GET`/`DELETE` return `405`)
- **Auth:** `Authorization: Bearer <token>` (checked fresh on every request, including reloading the user's profile)
- **Allowed browser origins:** configured via `MCP_ALLOWED_ORIGINS` (includes `http://localhost:6274` for MCP Inspector)

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

1. Set **Transport Type** to `Streamable HTTP`.
2. Set **URL** to `http://localhost:3001/mcp`.
3. Under **Authentication / Custom Headers**, add:
   - Header: `Authorization`
   - Value: `Bearer twg_...`
4. Click **Connect** → **List Tools** to inspect and invoke all 8 tools.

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

### Claude Desktop (via `mcp-remote` bridge)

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

Every tool exposes a description, typed Zod input schema, and typed `outputSchema`, returning both `structuredContent` and the same JSON as text. Refusals return `isError: true` with `{ error, message }`. Restaurant `description` fields are omitted from all responses to prevent prompt injection.

| Tool | Purpose | Key Inputs |
|---|---|---|
| `search_restaurants` | Search open restaurants & safe dishes filtered by user diet/allergens. Default compact cap: 5 restaurants × 3 dishes + `more_available`. | `city?`, `cuisine?`, `query?`, `veg_only?`, `diet?`, `max_price?`, `min_rating?`, `max_eta_minutes?`, `spice_min?`, `spice_max?`, `limit?` |
| `get_menu` | Full safe menu for a restaurant (preserves original `dish_id`s). | `restaurant_id` |
| `add_to_cart` | Add or edit a dish by `dish_id`. `mode="add"` (default) increments and refuses `0`; `mode="set"` sets exact qty and removes on `0`. | `dish_id`, `quantity`, `mode?`, `replace_cart?` |
| `view_cart` | Current cart, totals, ETA, delivery address, warnings, and safety receipt. | *(none)* |
| `preview_order` | Validates cart and issues a single-use expiring `confirmation_id` bound to items, total, address, diet, and allergens. | *(none)* |
| `place_order` | Places order inside a `FOR UPDATE` transaction. Above saved budget or ₹2,000, the first call places **nothing** and returns a second `confirmation_id`. | `confirmation_id` |
| `track_order` | Tracks simulated persistent order lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` or `CANCELLED`). Defaults to latest order. | `order_id?` |
| `cancel_order` | Cancels an order during `PLACED` or `ACCEPTED`. | `order_id`, `reason?` |

---

## Testing

### Unit & Integration Suite (Vitest)

```bash
npm run typecheck
npm test
npm run build
```

### External MCP Contract Suite (pytest + real MCP client)

Start the server with `EVAL_TOKEN_RATE_LIMIT_MAX=1000`, then run:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r tests/contract/requirements.txt
TWIGGY_BASE_URL=http://localhost:3001 python -m pytest tests/contract -q
```

---

## Deployment (Render + Neon)

A single Render Web Service hosts the Express API, `/mcp` Streamable HTTP endpoint, and built React SPA (`client/dist`), backed by **Neon PostgreSQL** (do not use Render's free Postgres — it expires after 30 days).

A ready-to-use Blueprint is included in [render.yaml](render.yaml):

- **Build command:** `npm ci --include=dev && npm run build && npm run db:migrate:prod && npm run db:seed:prod` (the free plan has no pre-deploy step; migrations use `DIRECT_DATABASE_URL`)
- **Start command:** `npm run start`
- **Health check path:** `/`, which does not touch the database, so Neon can sleep and stay within its free compute hours
- **Plan:** Render Free. It sleeps after 15 idle minutes, so an uptime monitor requests the home page (`/`, not `/api/health`) every 10 minutes

Required secrets/URLs to enter directly in the Render dashboard (never commit them):
- `DATABASE_URL` — Neon **pooled** connection string (`-pooler.` host, `sslmode=require`)
- `DIRECT_DATABASE_URL` — Neon **direct / unpooled** connection string (`sslmode=require`)
- `CORS_ORIGINS` — your Render URL (e.g. `https://twiggy-genie.onrender.com`)
- `MCP_ALLOWED_ORIGINS` — your Render URL + MCP Inspector if desired (e.g. `https://twiggy-genie.onrender.com,http://localhost:6274`)
- `GOOGLE_GENERATIVE_AI_API_KEY` — from Google AI Studio (for Phase 4 Genie)

---

## Environment Variables

See [.env.example](.env.example). Never commit `.env`, API keys, database passwords, or raw bearer tokens.
