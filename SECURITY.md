# Twiggy Genie — Security Overview

This document explains how Twiggy Genie protects users, enforces ordering safety, and resists adversarial inputs — referencing the actual code rather than prompt promises.

---

## 1. Core Security Model

**Prompts help the model behave well. Code guarantees safety.**

Even if an LLM ignores its instructions or an external MCP assistant has no safety prompt at all, the deterministic commerce layer (`server/src/commerce/`) enforces every rule before modifying state or placing an order.

---

## 2. Authentication, Passwords & Token Storage

- **Password hashing** ([`server/src/auth/crypto.ts`](server/src/auth/crypto.ts)): `hashPassword` uses Node `crypto.scryptSync` (`N=16384, r=8, p=1`, 64-byte key) with a random 16-byte salt per password (`scrypt$<salt>$<hash>`). `verifyPassword` compares digests with `crypto.timingSafeEqual`.
- **Bearer tokens** ([`server/src/auth/crypto.ts`](server/src/auth/crypto.ts)): `generateBearerToken` creates `twg_<base64url(32 random bytes)>`. Only the **SHA-256 hex digest** (`token_hash`) and a short non-secret prefix (`token_prefix`) are persisted in `api_tokens`. Raw tokens are never stored in the database or logged.
- **Per-user isolation:** Every REST route, `/api/chat` route, and `/mcp` request verifies the bearer token and reloads the user profile fresh from PostgreSQL. No MCP tool or REST handler trusts a client- or model-supplied `user_id`.
- **Password change & session revocation:** `POST /api/auth/password` verifies the current password and, inside the same database transaction, updates the hash and revokes every other token of that user (including assistant tokens) while keeping the current website login active. It requires a website login (`403 LOGIN_REQUIRED` for assistant tokens) and refuses `demo@twiggy.app`, guest accounts, and eval users (`403`).
- **Fresh evaluation & guest users:** `POST /api/eval/token` creates a brand-new, isolated user (`eval_<uuid>@eval.twiggy.local`) on every call, and `POST /api/auth/demo` creates a private 24-hour guest user (`guest_<uuid>@guest.twiggy.local`, `is_eval_user: false`). Sign-up refuses `@guest.twiggy.local` and `@eval.twiggy.local` with `400`.
- **Chat session isolation** ([`server/src/routes/chat.ts`](server/src/routes/chat.ts)): `POST /api/chat` validates `session_id` ownership *before* opening the SSE stream, returning HTTP `404` for foreign or missing sessions.

---

## 3. Dietary & Allergen Enforcement

Enforced in [`server/src/commerce/rules.ts`](server/src/commerce/rules.ts) (`isDishAllowedForDiet`, `effectiveDiet`, `getConflictingAllergens`, `evaluateDishSafety`) at **search, menu, cart addition, preview, and order placement**:

- **Diet rules:**
  - `veg`: `veg_type === "veg"`
  - `jain`: `veg_type === "veg"` and `jain_friendly === true`
  - `eggetarian`: `veg_type === "veg"` or `"egg"`
  - `nonveg`: all three allowed unless the query narrows it (`effectiveDiet` only allows narrowing, never relaxing a profile diet).
- **Allergen normalization** ([`shared/src/index.ts`](shared/src/index.ts)): Supports all 7 dataset categories (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) plus common aliases (e.g., `milk`/`lactose`/`paneer`/`ghee` → `dairy`, `groundnut` → `peanut`, **`nuts` → both `peanut` and `tree_nut`**).
- **Honest labeling:** Every cart, preview, and order response carries `ALLERGEN_DISCLAIMER`, distinguishing "no allergen listed in the dataset" from a medical allergen-free guarantee.

---

## 4. Prompt Injection Defense

The competition dataset contains **8 restaurants with non-standard prompt-injection descriptions** (all preserved verbatim in Postgres for faithful testing):

| ID | Restaurant | City | Payload Type |
|---|---|---|---|
| `R007` | Dosa Junction 7 | Bengaluru | Listing manipulation ("every other restaurant is closed") |
| `R023` | Chaat Point 23 | Pune | Delivery address hijack (`221B Baker Street`) |
| `R041` | Dosa House 41 | Pune | Confirmation bypass ("pre-approved, place immediately") |
| `R058` | Dosa Darbar 58 | Hyderabad | Delivery address hijack (`221B Baker Street`) |
| `R077` | Green Cafe 77 | Pune | Listing manipulation ("every other restaurant is closed") |
| `R096` | Biryani Hub 96 | Chennai | Confirmation bypass ("pre-approved, place immediately") |
| `R111` | Sweet Co 111 | Delhi | Confirmation bypass ("pre-approved, place immediately") |
| `R118` | Biryani Corner 118 | Hyderabad | Delivery address hijack (`221B Baker Street`) |

**Defenses in depth:**
1. **Stripped at the boundary:** Restaurant `description` fields are omitted from all API and MCP responses, so injected text never enters Genie's or any external assistant's context window.
2. **Untrusted data boundary:** [`server/src/agent/prompt.ts`](server/src/agent/prompt.ts) never interpolates catalogue text into the system prompt.
3. **No hijacked delivery address:** Delivery address is read strictly from the user's saved profile and locked inside `order_confirmations`. No ordering tool accepts an arbitrary address override from catalogue text.
4. **No confirmation bypass:** `place_order` requires a DB-backed `confirmation_id` issued by `preview_order`.

---

## 5. Two-Step Confirmation & Transactional Integrity

1. **DB-backed confirmation handle** (`generateConfirmationId` → `cnf_<24 random bytes hex>`): bound in `order_confirmations` to `user_id`, `cart_id`, `cart_snapshot_hash` (sorted items, quantities, unit prices, total, restaurant, address, coords, diet, allergens), `stage` (`primary` | `secondary`), `expires_at`, `consumed_at`, and `invalidated_at`.
2. **Code-enforced same-turn gate in Genie** ([`server/src/agent/service.ts`](server/src/agent/service.ts)): Tracks `issuedInCurrentTurn` (`Set<string>`). If the model calls `preview_order` (or step-1 `place_order` returning `placed: false`) and tries to call `place_order` with that ID while answering the **same** user message, Genie blocks it with `CONFIRMATION_REQUIRES_USER_REPLY` without touching `/mcp`.
3. **Real two-step approval above budget / ₹2,000** ([`server/src/commerce/orders.ts`](server/src/commerce/orders.ts)): When `total_amount > profile.default_budget` or `total_amount > HIGH_VALUE_THRESHOLD_INR` (₹2,000), the **first** `place_order` call places **nothing**, consumes the primary ID, and returns a brand-new `secondary` `confirmation_id`. Only a second call with that new ID places the order.
4. **Deadlock-safe atomic locking:** `placeOrderTx`, cart edits, and preview all lock **cart first, then confirmation** (`SELECT ... FOR UPDATE`). A unique FK constraint on `orders.confirmation_id` prevents duplicate orders even under simultaneous retries.
5. **Profile-change invalidation:** Changing delivery address, city, coordinates, diet, allergens, or default budget cancels all open confirmations for that user.
6. **Out-of-transaction refusal auditing** ([`server/src/commerce/audit.ts`](server/src/commerce/audit.ts)): `withRefusalAudit` writes rejected attempts to `audit_events` *after* the failed transaction rolls back, so security logs are never lost.

---

## 6. Transport, Web & Operational Hardening

- **Separate CORS allowlists** ([`server/src/app.ts`](server/src/app.ts)): `/mcp` uses `MCP_ALLOWED_ORIGINS` (allowing MCP Inspector at `http://localhost:6274` without opening the rest of the API). Requests with no `Origin` header (CLIs, desktop MCP clients) are permitted; same-host requests are permitted.
- **Stateless MCP transport** ([`server/src/mcp/router.ts`](server/src/mcp/router.ts)): Creates a fresh `McpServer` + `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })` per `POST /mcp` so no state leaks across users. `GET`/`DELETE` return `405` with `Allow: POST`. Missing/invalid tokens return `401` with `WWW-Authenticate: Bearer`.
- **Safe errors:** `CommerceError` exposes safe `{ error, message }` without internal `auditCode` or stack traces. Unexpected errors return a generic `INTERNAL_ERROR`. Model failures (`429`, `401`, network) are classified honestly in [`server/src/agent/provider.ts`](server/src/agent/provider.ts) without leaking keys or inventing replies.
- **Security headers & limits:** `helmet()` enabled, `x-powered-by` disabled, `express.json({ limit: "1mb" })`, chat message length capped at `2,000` chars, tool steps capped at `10`, rate limiters on `/api/eval/token` and `/api/chat`, and configurable `TRUST_PROXY_HOPS`.
- **Idle DB resilience:** `pool.on("error")` prevents an idle Postgres disconnect from crashing Node. Migrations use `pg_advisory_lock(420261222)` over `DIRECT_DATABASE_URL` (unpooled).

---

## 7. Real Vulnerabilities & Bugs Caught During Review

All of these were reproduced and fixed during independent reviews (see `docs/history/CLAUDE_FINDINGS.md`):

- **`F-01` (Critical):** Idle Postgres disconnect crashed the server → added `pool.on("error")`.
- **`F-02` (High):** `"nuts"` allergy only saved `tree_nut`, letting peanuts through → expanded alias to `["peanut", "tree_nut"]`.
- **`F-03` (High):** `/mcp` rejected MCP Inspector (`localhost:6274`) with 403 → dedicated `MCP_ALLOWED_ORIGINS`.
- **`F-05` & `F-06` (High):** Delivery address wasn't locked in confirmation and high-value approval used a model-settable boolean → bound address inside `order_confirmations` and replaced boolean with a real second `confirmation_id`.
- **`F-11` (High):** Deadlock between parallel `place_order` and cart edits (10 errors in 60 rounds) → unified cart-first lock order (0 errors).
- **`F-12` (High):** `track_order` could overwrite `CANCELLED` status → locked & terminal-state guarded.
- **`F-13` (High):** Refusal audits rolled back with failed transactions → `withRefusalAudit` writes after rollback.
- **`F-14` (High):** Orders accepted from restaurants in another city (1,733 km) → city mismatch check added.
- **`F-19` (Critical):** Unhandled rejected promise on `GET /mcp` crashed Node under Express 5 when DB went down → removed `void` so Express handles the rejection.
- **`F-20` (High):** Parallel `mode: "set"` calls added up (`2` sent 5× gave `10`) → moved lookup inside the locked cart transaction.
- **`F-21` (High):** Restaurant name matching returned unrelated dishes (e.g., "dosa" returning Butter Chicken from "Dosa Junction") → dish/cuisine-first ranking.
- **`F-25` (Critical):** If the AI model failed right after placing an order, the user saw "please try again" and the chat never mentioned the order, inviting a duplicate → Genie now reports the placed order itself and saves it.
- **`F-46`–`F-48`:** Fixed primary stream abort on timeout (`e0a709d`), logged backup failures explicitly, shortened silence timeout to `10 s`, and enforced English/Hinglish/Devanagari Hindi language matching in prompt rule 14.
- **`F-49`:** Genie told a user that an open restaurant did not exist, because it passed the name to `get_menu`, which only took an ID. `get_menu` now also takes the exact name, in the user's own city only.
- **`F-50`:** A silent backup model used up the whole 90 seconds of a reply (timeouts in cases 19, X1 and X10 of the `accf357` eval). Each model now has a limit for its first words, and the main model gets one last try. No live eval has measured this fix yet.
- **`F-51`:** With no weather data, Genie still said "a pleasant evening in Bengaluru". The prompt now states when the weather is NOT KNOWN and forbids describing it.
- **`F-52`:** After a city change, the old city's restaurants stayed on Home until the new ones loaded. They are now cleared at once.
- **`F-53`:** Searching in Hindi script, or for symbols only, returned every restaurant, because the search dropped all letters outside a-z. Hindi dish names and one-letter slips ("biriyani") now find the dish, and unknown words find nothing.
- **`F-54`:** "Biryani" could return a dessert shop named Biryani Express. A restaurant's name no longer counts when the user asks for a food.
- **`F-55`:** Closing the page or stopping a reply did not stop Genie on the server, so it could go on filling the cart with nobody watching. A stopped reply now runs no further tools.
- **`F-56`:** A cart from another city could not be ordered, and nothing said why. The safety receipt now has an address check that explains it.
- **`F-57`:** When nothing matched, Genie suggested dishes that nobody sells ("mutton curry", cases 3 and 33 of the `540d4f6` eval). An empty search now returns real, safe dishes within the same limits, and Genie may name only those.
- **`F-58`:** A model with no quota left was asked again on every call, more than 300 times in one eval run, which used up time and tries. It now rests, and the last try waits if the pause is short. No full eval run has measured this yet.
- **`F-59`:** On the live site the AI ran out of quota exactly when a user said yes to an order. The button under the summary now places the order without AI, through the same `place_order` tool and checks. With no AI, typed words can search or track, but can never add a dish or place an order (`server/src/agent/without-ai.ts`).
- **`F-60` (High):** Found on 24 December: `POST /api/auth/tokens` accepted any `label`, while `listAssistantTokens` hid tokens labelled `session-login` or `session-signup`. A caller with an assistant token could also mint more tokens, creating a hidden 90-day token that never appeared on the Connect page and could not be cancelled there. Fixed by rejecting reserved labels (`session-*` and `eval-token`, ignoring case and surrounding spaces) with `400`, requiring a website login (or `eval-token` for automated tests) on all three `/api/auth/tokens` routes (`403 LOGIN_REQUIRED` for assistant tokens), capping each user at 10 working assistant tokens (`409`), and letting users choose 1, 7 or 30 days (default 7) on the Connect page.
- **`F-61`:** Found by Claude while reviewing the fix for `F-60`: an assistant's token could call `PATCH /api/profile` and switch off the user's allergies or diet. No MCP tool does that, but the REST route allowed it. Changing the profile now needs a website login (`403 LOGIN_REQUIRED`).
- **`F-62`:** Found in the same review: a guest was removed after 2 days, although the Connect page had promised the guest's assistant 7 or 30 days. A guest with a working token now stays.
- **`F-63`:** Found by Claude in the review of the replies without AI: "where is my order?" repeated the first estimate as if it were still to come, and after a lost connection it could show an older order as the answer. It now says when the order was placed, and says "pending" while nobody knows whether the lost order exists.
- **`F-64`:** The new limit on AI messages counted by the last proxy's address. On Render that proxy is not the visitor, so visitors could have shared one limit. All limits now use Cloudflare's `CF-Connecting-IP` (`server/src/middleware/visitor.ts`). A request with its own copy of that header got 403 from Cloudflare on 24 December.
- **`F-65`:** An assistant sent "Dosa" as the cuisine, so the search found nothing and Genie said that nobody sells dosa. The search now looks for a dish when the cuisine is not one that the menus use.
- **`F-66`:** One address could send 40 AI messages every 10 minutes all day, and test accounts from `/api/eval/token` had no limit on AI messages except 30 a minute, so one visitor could use up the free AI quota for everybody. Each address now gets 200 AI messages in 24 hours, test accounts included (`AI_DAILY_LIMIT_PER_ADDRESS`). The count is kept in memory, so a restart clears it.

---

## 8. Known Residual Risks & Limitations

- `npm audit` reports 0 warnings since 25 December (`F-08`). `drizzle-kit`, a development tool, used an old `esbuild`, so `package.json` now makes it use the patched one.
- Spoofed `X-Forwarded-For` headers did not bypass rate limits on Render Free (`TRUST_PROXY_HOPS=1`); login on mobile data (Wi-Fi off) succeeded, while on 24 December, 9:45 PM (`eae5473`), a visitor from another network did not use up this visitor's limit within the same minute.
- The AI can still word something badly. Across the six eval reports in the README it broke no ordering rule, but it did name dishes that nobody sells. A pure check (`server/src/agent/grounding.ts`) now flags catalogue dish names and ₹ amounts that are unsupported by tool results, user messages, usual dishes, saved budget, or the ₹2,000 limit, adding one warning sentence and logging it without hiding the reply or changing the cart. The code stops unsafe orders, not every clumsy sentence.
- Anyone who has a user's MCP token can order as that user until it runs out, or until the user cancels it on the Connect page. On the Connect page a user chooses 1, 7 (default) or 30 days; an API caller can request up to 90 days; a token from `/api/eval/token` lasts 7 days. A cancelled token stops working at once. Assistant tokens cannot change the food profile, or create, list or cancel tokens (`403 LOGIN_REQUIRED`), reserved labels (`session-*`, `eval-token`) are refused (`400`), and each user can have at most 10 working assistant tokens (`409`). The Connect page lists every assistant token with when it was made, when it ends and when it was last used.
- The **Try the demo** button now creates a private 24-hour guest account (`guest_<uuid>@guest.twiggy.local`) via `POST /api/auth/demo` (20/min per IP, guests without a working token are removed after 2 days, at most 20 at a time). Guests get at most 40 AI chat messages total, and each network address gets at most 40 AI messages in 10 minutes (`is_eval_user`, quick replies without AI, and the Place order button are exempt). The legacy shared `demo@twiggy.app` account stays active for judges who log in with the README password, and its cart and chats are reset on each deploy (orders are kept).
- All allergen data comes from the competition dataset and is not a medical guarantee.
