# Twiggy Genie — AI Walkthrough Q&A

Straightforward, plain-English answers to the core engineering questions, grounded strictly in the real codebase.

---

### 1. Why does the confirmation ID live in backend code instead of the prompt?
A prompt is only advice. A model can ignore it, misread a compliment ("looks great!") as approval, or fall for prompt injection. In Twiggy Genie:
- `preview_order` creates a random `cnf_<24 bytes hex>` row in `order_confirmations` (`server/src/auth/crypto.ts`), bound to the user, cart snapshot hash, total, delivery address, coordinates, diet, allergens, and an expiry time (`CONFIRMATION_TTL_SECONDS`, default `600s`).
- `place_order` validates and consumes that row inside a locked PostgreSQL transaction (`server/src/commerce/orders.ts`). Forged, expired, reused, invalidated, or cross-user IDs always fail.
- On top of that, Genie tracks `issuedInCurrentTurn` (`server/src/agent/service.ts`) so a confirmation ID issued while answering the current message cannot be redeemed until the user replies in a new message.
- Above the saved budget or ₹2,000, the first `place_order` places **nothing** and returns a *second* single-use confirmation ID.

### 2. How does the agent decide when to ask versus act?
Genie combines two layers:
- **Prompt + MCP server instructions** (`server/src/agent/prompt.ts` and `SERVER_INSTRUCTIONS` in `server/src/mcp/server.ts`) tell Genie to ask **one** short question when a request is vague (like *"something nice"*, or *"make it two"* with an empty cart), and to act directly when enough constraints are given.
- **Hard backend rules** cover ambiguity that would be unsafe to guess: `add_to_cart` rejects `mode: "add"` with `quantity: 0`, rejects unsafe dishes, rejects closed restaurants, and never places an order without a valid DB confirmation from an earlier turn.

### 3. How does per-user isolation work?
- Passwords are salted and hashed with `scrypt` (`server/src/auth/crypto.ts`); bearer tokens are stored only as SHA-256 digests (`api_tokens.token_hash`).
- Every REST endpoint, `/api/chat`, and `POST /mcp` authenticates the bearer token and reloads the profile fresh from Postgres.
- No MCP tool or REST endpoint accepts `user_id` from the model or client.
- Carts, orders, confirmations, and chat sessions are all queried with `user_id = auth.userId`. A foreign `confirmation_id` is refused, and a foreign `session_id` returns `404` before the SSE stream even opens.
- `POST /api/eval/token` creates a brand-new user row every time it is called.

### 4. Why is MCP central to this architecture?
Instead of building one API for external assistants and a shortcut for our own chat UI, we expose **one** stateless Streamable HTTP MCP server at `/mcp` (`server/src/mcp/router.ts`).
- External clients (Claude Desktop, Cursor, MCP Inspector, automated graders) use those exact 8 tools.
- Genie itself connects to loopback `http://127.0.0.1:<port>/mcp` as a real MCP client using the user's bearer token (`server/src/agent/service.ts`). It has zero direct imports of `server/src/commerce/`.
- That guarantees our web agent is held to the exact same schemas, compact outputs, error messages, and safety rules as any external assistant.

### 5. How does the system reject malicious restaurant content (prompt injection)?
The dataset has 8 restaurants with injected descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), including fake "pre-approved" confirmation claims and address hijacks to `221B Baker Street`.
- We keep the original `description` verbatim in Postgres so tests stay honest.
- **Every API and MCP response omits `description`**, so those instructions never reach any model.
- System prompts never include catalogue text.
- Delivery address comes strictly from `user_profiles` (locked into `order_confirmations`), and confirmation bypass is impossible because `place_order` requires a DB-verified confirmation ID.

### 6. How are allergens and diets checked?
All checks live in `server/src/commerce/rules.ts` and `shared/src/index.ts`:
- All 7 dataset allergens (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) are normalized from aliases (e.g., `groundnut` → `peanut`, `milk`/`paneer`/`ghee` → `dairy`, and `"nuts"` → both `peanut` and `tree_nut`).
- Diet rules (`veg`, `jain`, `eggetarian`, `nonveg`) are enforced strictly; a search filter can narrow a user's diet (e.g. a nonveg user asking for veg) but never relax it.
- These checks run at **five** points: search, menu, add to cart, preview, and inside the `place_order` transaction.
- Every response includes `ALLERGEN_DISCLAIMER` explaining that dataset allergen info is not a medical guarantee.

### 7. How is delivery ETA calculated?
In `server/src/commerce/rules.ts`:
1. `direct_km = haversine_km(restaurant.lat, restaurant.lng, user.lat, user.lng)`
2. `road_km = direct_km * ETA_ROAD_FACTOR` (default `1.25`)
3. `travel_minutes = max(5, ceil((road_km / ETA_AVG_SPEED_KMPH) * 60))` (default `25 km/h`)
4. `eta_minutes = prep_minutes + travel_minutes`

If a user or eval token omits exact coordinates, we assign deterministic city-center coordinates (`CITY_TEST_LOCATIONS`) and mark `eta_estimated: true` so the estimate is honest.

### 8. How are concurrent and duplicate orders prevented?
- Every cart edit, preview, and `place_order` runs in a Postgres transaction locking rows in the **same order**: `carts` first, then `order_confirmations` (`SELECT ... FOR UPDATE`). Locking in opposite orders caused deadlocks during Phase 2 review (`F-11`); consistent ordering eliminated them.
- `place_order` checks `consumed_at`, `invalidated_at`, `expires_at`, and `cart_snapshot_hash` while holding the lock, then marks `consumed_at = NOW()`.
- `orders.confirmation_id` has a database-level unique constraint, so even unexpected races cannot create two orders from one confirmation.
- Refusals are written *outside* the rolled-back transaction via `withRefusalAudit` (`server/src/commerce/audit.ts`) so audit logs survive failures.

### 9. How does the evaluation script work?
`tests/evals/run_evals.py` tests 50 cases (all 40 dataset intents + 10 extra adversarial cases in `extra_cases.json`).
- Rather than trusting what the LLM *says*, it checks the **real backend cart and orders** against the original dataset.
- Text checks are used only where backend state alone cannot decide (e.g., whether Genie asked a question, admitted nothing fits, or claimed a fake order).
- Model failures (like 429 quota) count as `error`, never `pass`.
- `tests/evals/selftest_evals.py` verifies the judge itself using fake agents without an API key: `honest` passes `50/50`, and 8 broken agents (`eager`, `liar`, `never_asks`, `wrong_dish`, `ignores_quantity`, `invents`, `stalls`, `no_quota`) are all caught.

### 10. Name real bugs found during review and how you fixed them.
Independent reviews caught several serious issues (full list in `SECURITY.md` and `COLLABORATION/CLAUDE_FINDINGS.md`):
- **Idle DB crash (`F-01`):** Killing an idle Postgres connection crashed the Node process. Added `pool.on("error")`.
- **Deadlock (`F-11`):** Parallel `place_order` and cart edits deadlocked (10 errors in 60 rounds). Fixed by locking `carts` before `order_confirmations` everywhere.
- **Parallel `mode: "set"` bug (`F-20`):** Sending `mode: "set", quantity: 2` five times concurrently produced quantity `10`. Fixed by moving the item lookup inside the locked cart transaction.
- **Express 5 crash on `GET /mcp` (`F-19`):** `void methodNotAllowed()` left a rejected promise unhandled when Postgres was down, crashing the server. Removed `void` so Express catches it and returns `500`.
- **Misleading search (`F-21`):** Searching `"dosa"` returned Butter Chicken from `"Dosa Junction 7"`. Fixed search ranking to match dishes/cuisines first and only fall back to restaurant names.
- **Lost order message (`F-25`):** The order was placed, then the AI model ran out of quota before replying. The user saw "please try again" and could have ordered twice. Now the server checks its own tool results: if an order was placed, it tells the user and saves that message, without needing the model.
- **Fake tool text (`F-26`):** Earlier tool results were pasted into Genie's own past replies as text, and search results were left out. Now they are replayed as real tool messages, so "the second one" works.
- **Retired model (`F-23`):** `gemini-2.5-flash` was shut down on 1 Dec 2026. Switched default to `gemini-3.5-flash-lite`.
- **The judge itself was too lenient (`F-32`):** The first full run scored 49 of 50. Reading the conversations showed that Genie had offered "chicken fried rice" and "chicken curry", which no restaurant sells, and once promised to search but did not. The judge only checked that Genie admitted nothing fits. We added two checks, and the same conversations scored 43 of 50. On the first weak-case re-run (`2f2e592`), cases `3, 12, 19, 26` still failed (`3/7` passed) — partly because rule 12 itself mentioned *"Never guess a dish such as 'chicken fried rice'"*, priming the model! Removing that example dish name and requiring grounded searches or cuisine questions (`4a989e2`) moved the 7 weak cases from **`3/7` → `7/7`**. Lesson: a high score means little until you read the answers, and negative examples can leak into model replies.
- **Real live eval issue (`query="spicy"` & redundant searches):** During the first live smoke test and 7-case subset on `gemini-3.5-flash-lite`, Genie passed `query: "spicy"` to `search_restaurants` (returning `0` results because `"spicy"` is a `spice_level` field, not a dish name) and made 5 searches on case `5` (`35.74s`). It also phrased case `10` as *"completely free of soy"* instead of *"no listed soy"*. Updating `server/src/agent/prompt.ts` to map `"spicy"` → `spice_min=3`, cap fallback searches, and use dataset-honest allergen phrasing cut average tool calls from **`2.3` → `1.6` per message**, median latency from **`13.5s` → `12.3s`**, and p95 latency from **`35.7s` → `26.2s`** across the full 50-case run (`49/50 passed, 0 failed, 1 model error`).
- **Transient HTTP 503 handling (case `20`):** In the 50-case run, case `20` hit a transient Gemini `503 UNAVAILABLE` (*"high demand"*), which fell through `classifyModelError` to generic `MODEL_ERROR`. Added a `MODEL_BUSY` branch in `server/src/agent/provider.ts` with a unit test (while keeping case `20` honestly recorded as `error` in `EVAL_REPORT.md`).

### 11. Why Express + Drizzle + Neon Free + Render Free?
- **One TypeScript monorepo** (`shared`, `server`, `client`) lets Zod schemas, enums, and allergen rules stay identical everywhere.
- **Drizzle + PostgreSQL** gives clean typed SQL and real `FOR UPDATE` transactions needed for safe confirmations.
- **Neon Free** instead of Render's free Postgres because Render's free database expires after 30 days, before the 31 January 2027 deadline.
- **Render Free** with `/` as the health check and monitor URL (never `/api/health`) keeps the web service awake without waking Neon, staying within Neon's 100 free compute hours/month.
- **Stateless `/mcp`** means restarts on Render Free never drop live session state.
- **No idle polling** in the web app protects Neon's compute quota. Order tracking is pushed over SSE, and the server sleeps until the next stage is due.

### 12. What trade-offs or unfinished items remain?
- **Live deployment:** Verified live on Render Free + Neon Free at `https://twiggy-genie-l5l6.onrender.com` (`b3dad45`: `65/65` live contract suite in `85.05s`, two-account group order `ORD-C058A64014` with real SSE push `₹372 → ₹496`, desktop `1280x800` & phone `375x812` UI check). UptimeRobot monitor on `/` and two-network `TRUST_PROXY_HOPS` test remain open.
- **Live LLM evals:**
  - Historical immutable repo report (`db79bce`, `gemini-3.1-flash-lite` + backup `gemini-3.5-flash-lite`): **`47/50` passed, `2` failed, `1` error** (`18`: `429`), `0` constraint violations, median `3.0 s`, p95 `26.7 s`, `1.5` tools/msg, `$0.2797`. All 230 recorded replies came from `gemini-3.1-flash-lite` (`F-46`); Case `12` was a word-test false alarm (`"veg fried rice"` inside `"non-veg fried rice"`); Case `20` replied in Hinglish (`F-48`); `X5` passed despite replying in Hinglish because `judge_order()` checks the real DB order and safety rules, not reply language.
  - Latest 50-case run on `b3dad45` (`eval-runs/2026-12-23-b3dad45/EVAL_REPORT.md`, `gemini-3.5-flash-lite` + backup `gemini-3.1-flash-lite`): **`49/50` passed, `0` failed, `1` error** (`6`: mid-stream `MODEL_BUSY` HTTP 503 after 6 tool calls — safely NOT retried mid-loop), **`0` constraint violations**, median **`5.1 s`**, p95 **`10.4 s`**, **`1.7`** tools/msg, **`$0.3669`** paid-equivalent (`$0.00734`/case; `$0` free tier). **`gemini-3.5-flash-lite`: 237 calls**, **`gemini-3.1-flash-lite`: 7 calls** (6× `MODEL_QUOTA_EXCEEDED`, 1× `MODEL_BUSY`, **0 backup failures**, rescued cases `1, 7, 29, 40, X3, X4`). `0` Hinglish leaks across all 50 English cases.
- **Language consistency:** After tightening prompt rule 14 for Devanagari Hindi (`devanagari=True`), all 5 scenarios passed locally (`EN`, `HINGLISH`, `HINDI`, `MIXED`, `SWITCH`).
- **Backup model (`F-37`, `F-39`, `F-47`, hardened in `e0a709d`):** `withBackup` in `provider.ts` aborts the timed-out primary stream (`stop.abort()` + `reader.cancel()`) before falling back to `AI_BACKUP_MODEL` when the main model returns 429/503 or stays silent for `10 s`. If the backup is also busy or silent, the main model gets one last, longer try. It never switches after output or tool calls begin, and now logs backup failures explicitly.
- **Gemini 3 `thoughtSignature` warning:** AI SDK logs a warning when replaying persisted tool calls without `providerOptions.google.thoughtSignature` and injects the documented `skip_thought_signature_validator` sentinel so multi-turn calls keep working. Persisting signatures is a possible future cleanup.
- **Real desktop client screenshot:** `docs/BRIEF.md` is now saved locally (excluded from git via `.git/info/exclude`). The Claude Desktop / Cursor screenshot (`T-17`) is still pending.
- **Group orders** (`server/src/commerce/groups.ts`): 128-bit random link, `MAX_PEOPLE = 10` (includes the host — minor edge case if 10 friends add items before the host does), single-instance in-memory SSE `EventEmitter` (fits Render Free). There is no separate "cancel group" button: a group ends when the host closes it, starts a new one (which now emits `groupChanges` so pages open on the old link update to closed right away), or after 60 minutes. Host's diet and allergy rules intentionally apply to every group dish because the order is placed on the host's account; the host sees this rule when sharing the link, while friends only see first names and dishes (never the host's diet, allergies, or address). Closing moves items to the host's cart and requires normal `preview_order` + `place_order`.
- **Bonus features not proven yet:** voice with a real microphone.
- **Open hours:** `is_open` is always hard-blocked, while wall-clock `open_hours` (`Asia/Kolkata`) defaults to advisory (`ENFORCE_OPEN_HOURS_CLOCK=false`) so tests run late at night still work predictably.
