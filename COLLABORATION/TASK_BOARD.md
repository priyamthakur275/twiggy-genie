# Task board

Statuses: `BACKLOG`, `READY`, `IN_PROGRESS`, `BLOCKED`, `REVIEW_REQUIRED`, `VERIFIED`, `DONE`.
"H-xx" points to an entry in `ANTIGRAVITY_HANDOFF.md`. Highest priority first.

| ID | Task | Agent | Status | Files | Needs | Done when | Evidence |
|---|---|---|---|---|---|---|---|
| T-01 | Phase 0 and 1: schema, seed, auth, eval token | Antigravity | VERIFIED | `server/`, `shared/` | none | Tests pass on a clean database | Claude, `8da7ff0`: 16 passed. Follow-ups in T-04 |
| T-02 | Save the "Read full brief" text as `docs/BRIEF.md` | Priyam | READY | `docs/BRIEF.md` | none | Mandatory items, tool arguments and bonus list are in the repo | |
| T-03 | Ask the organisers whether the deadline is 26 or 27 Dec | Priyam | READY | none | none | Written answer | |
| T-04 | Apply the Phase 1 fixes (H-01) | Antigravity | VERIFIED | see patch | none | 26 server tests pass | Claude, `a39027d`: passes on a clean database |
| T-05 | Phase 2: commerce layer (H-02) | Antigravity | VERIFIED | `server/src/commerce/` | T-04 | REST tests cover every rule in H-02 | Claude, `a39027d`: 107 passed, core flow held under attack. Follow-ups in T-14 |
| T-14 | Apply the Phase 2 fixes (H-06) | Antigravity | VERIFIED | see patch | T-05 | 117 tests pass, three runs in a row | Claude, `6ad746c`: passes on a clean copy |
| T-06 | Phase 3: MCP server (H-03) | Antigravity | VERIFIED | `server/src/mcp/` | T-14 | Contract suite: 65 passed | Claude, `6ad746c`: 125 tests, 65 passed twice, Inspector lists 8 tools. Follow-ups in T-15 |
| T-15 | Apply the Phase 3 fixes (H-09) | Antigravity | VERIFIED | see patch | T-06 | 130 tests pass, contract suite 65 | Claude, fresh clone of `a0f5e34`: 131 passed, 65 passed |
| T-16 | Approve the public repo, create Neon and hosting accounts, get a model key | Priyam | READY | none | none | Repo is public, keys are in the host and in local `.env` only | |
| T-17 | Connect one real assistant (Claude Desktop or Cursor) and save a screenshot in `docs/` | Priyam | READY | `docs/` | T-15 | Screenshot shows a preview and an order | |
| T-07 | Phase 4: Genie agent and `/api/chat` (H-10, H-05) | Antigravity | REVIEW_REQUIRED | `server/src/agent/` | T-09 | See H-10 | Fake-model tests (no API key needed): `phase4-genie.test.ts` 6/6 passed (same-turn primary & >₹2,000 secondary gate, 404 session privacy, 429 quota SSE error, step limit, validation). Full suite: `12 passed (12) / 137 passed (137)`. Live 50-case evals waiting on `GOOGLE_GENERATIVE_AI_API_KEY`. |
| T-18 | Responsive Genie Web App & demo seed account | Antigravity | REVIEW_REQUIRED | `client/src/`, `server/src/db/seed.ts` | T-07 | Build, tests & contract suite pass | Login/signup + demo account (`demo@twiggy.app`), native `<dialog>` profile & MCP token modal, streaming chat with tool traces, live cart & Order Assurance receipt, two-step confirmation UI, orders & cancel dialog, mobile tab bar, zero idle polling. |
| T-19 | Fresh-clone verification from public GitHub repo | Antigravity | REVIEW_REQUIRED | verification only | T-11, T-18 | Fresh clone installs, builds, migrates, seeds, passes tests & contract suite | Cloned `d3a62fa` from `priyamthakur275/twiggy-genie` into `/tmp/twiggy-fresh-clone` with temp DB `twiggy_genie_fresh_check`: no `.env` tracked, `npm ci --include=dev && npm run build` ok (`934ms`), `db:migrate:prod` ok, `db:seed:prod` ok (`120`/`3000`), `npm test` `12/12` files `137/137` passed (`9.37s`), `GET /` `200`, `GET /api/health` `120`/`3000`, `GET /orders/ORD-CHECK` `200`, demo login `200`, contract suite `65 passed in 5.18s`. Cleaned up temp dir & DB. |
| T-08 | Eval runner for the 40 intents and 10 extra cases | Claude | REVIEW_REQUIRED | `tests/evals/` | none | One command writes `EVAL_REPORT.md` | `selftest_evals.py`: honest fake agent 50 of 50, all 6 bad agents caught. Not yet run on Genie |
| T-09 | Deploy the API and `/mcp` (H-08) | Antigravity | IN_PROGRESS | deploy config | T-15, T-16 | Contract suite: 65 passed on the live URL | Public repo `priyamthakur275/twiggy-genie` created; `render.yaml`, `DIRECT_DATABASE_URL` migrations, SPA static serving pushed (`npm test`: 131 passed, local contract suite: 65 passed). Waiting on live Render URL to run contract suite. |
| T-10 | Review the confirmation and order transaction | Claude | DONE | review only | T-05 | Findings recorded | F-11 to F-14 in `CLAUDE_FINDINGS.md` |
| T-11 | `SECURITY.md`, `WALKTHROUGH_QA.md`, `DEMO_SCRIPT.md` | Antigravity | REVIEW_REQUIRED | `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DEMO_SCRIPT.md`, `WALKTHROUGH_QA.md` | T-06 | Every statement points to real code | All 5 docs written/updated strictly from real code, verified test outputs, and real review bugs (`F-01`–`F-24`). Demo login (`demo@twiggy.app` / `TwiggyDemo!2026`), honest Feature Status, AI Usage Log, `/api/chat` SSE contract (exact H-10 match), and Render Free + Neon Free notes included. |
| T-12 | Contract suite and self-test | Claude | REVIEW_REQUIRED | `tests/contract/` | none | Passes on a correct server, fails on each broken one | `run_selftest.py`: 65 passed, 17 of 17 bugs caught |
| T-13 | Ground truth for the 40 intents | Claude | REVIEW_REQUIRED | `tests/evals/` | none | Every intent has an expected outcome | 17 possible, 16 nothing fits, 6 ask first, 1 unknown restaurant |

**Critical bugs:** none known.

## Manual actions for Priyam

Do NOT paste any secrets or database passwords into chat or commit them to git.

1. **Neon Free Database (`T-16` / `T-09`):**
   - Sign in at https://neon.tech → **New Project** → pick **Singapore (`aws-ap-southeast-1`)** → Postgres 16.
   - Click **Connect** and copy **both** URLs privately:
     - **Pooled** (`-pooler.` host, `?sslmode=require`) → `DATABASE_URL`
     - **Direct** (toggle Connection pooling OFF, `?sslmode=require`) → `DIRECT_DATABASE_URL`
2. **Google AI Studio API Key (`T-16`):**
   - Sign in at https://aistudio.google.com → **Get API key** → **Create API key**.
   - Paste it into your local `.env` as `GOOGLE_GENERATIVE_AI_API_KEY=...` (for Step 4 evals) and into Render's env vars.
   - Check the daily free request limit shown in AI Studio for `gemini-3.5-flash-lite`.
3. **Render Free Web Service (`T-09`):**
   - Sign in at https://render.com → **New** → **Blueprint** → select `priyamthakur275/twiggy-genie` (`main` branch).
   - Render reads `render.yaml` (`plan: free`, `healthCheckPath: /`, migrations + seed run during `buildCommand`).
   - Fill in the 5 `sync: false` env vars directly in Render:
     - `DATABASE_URL`: Neon **pooled** URL
     - `DIRECT_DATABASE_URL`: Neon **direct** URL
     - `CORS_ORIGINS`: your assigned Render URL (e.g. `https://twiggy-genie.onrender.com`, no trailing slash)
     - `MCP_ALLOWED_ORIGINS`: same Render URL (plus `,http://localhost:6274` if using MCP Inspector)
     - `GOOGLE_GENERATIVE_AI_API_KEY`: your Google AI Studio key
   - Once **Live**, share the Render URL so Antigravity/Claude can run the 65-test contract suite against it and verify `TRUST_PROXY_HOPS` (Render sometimes uses `3` proxies instead of `1`).
4. **Uptime Monitor (keeps Render Free awake without waking Neon):**
   - On https://uptimerobot.com (free) → **Add New Monitor** → HTTP(s) → URL: `https://<your-render-url>/` (**NOT `/api/health`**, which queries Neon and would burn free compute hours!) → interval **10 minutes**.
5. **Run live Genie evals once key is in `.env` (Step 4):**
   - Start server: `EVAL_TOKEN_RATE_LIMIT_MAX=1000 npm run start`
   - Subset first: `TWIGGY_BASE_URL=http://localhost:3001 .venv/bin/python tests/evals/run_evals.py --only 1,4,5,10,X1,X2,X3 --pause 5`
   - Full 50: `TWIGGY_BASE_URL=http://localhost:3001 .venv/bin/python tests/evals/run_evals.py --pause 5 --model gemini-3.5-flash-lite`
6. **Competition docs & screenshots (`T-02`, `T-03`, `T-17`):**
   - Save the official "Read full brief" text as `docs/BRIEF.md`.
   - Confirm with organisers whether deadline is 26 Dec or 27 Dec 2026.
   - Connect Claude Desktop or Cursor to `<live-url>/mcp` and save a screenshot in `docs/`.
   - Keep `https://<your-render-url>` live until **31 January 2027**.
