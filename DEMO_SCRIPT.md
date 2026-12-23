# Twiggy Genie — 5-Minute Demo Script

Use this script for a crisp, honest live walkthrough showing the web app, safety layer, and external MCP interoperability.

---

## Pre-demo Checklist (2 minutes before)
1. Server is live at `https://twiggy-genie-l5l6.onrender.com` (or run `EVAL_TOKEN_RATE_LIMIT_MAX=1000 npm run start` locally on `http://localhost:3001`).
2. `GOOGLE_GENERATIVE_AI_API_KEY` is configured if demonstrating live Genie replies (check `/api/health` → `ai_configured: true`).
3. Have a second terminal or MCP Inspector ready for Step 6.
4. Confirm you have the demo login handy:
   - Email: `demo@twiggy.app`
   - Password: `TwiggyDemo!2026`
   - Profile: `Bengaluru`, `veg`, blocked allergen `peanut`, saved budget `₹500`.

---

## 1. Login & Profile Constraints (45s)
- Open the app in a fresh/incognito window.
- Sign in with `demo@twiggy.app` / `TwiggyDemo!2026`.
- Open **Your food profile** (click the diet/city button in the header) to show:
  - City (`Bengaluru`), Diet (`veg`), Allergens (`peanut`), Default Budget (`₹500`).
  - Point out the **Create a token** button — raw tokens are shown once and stored only as SHA-256 hashes.
- Mention: *"Every cart, confirmation, order, and chat session belongs strictly to this authenticated user."*

## 2. Natural-Language Ordering & Streaming Tool Trace (60s)
- In Genie chat, send:
  > *"Find something spicy and vegetarian under ₹300, no peanuts."*
- Highlight:
  - Streaming assistant text (`POST /api/chat` SSE).
  - Expandable **tool-call trace** showing real MCP calls (`search_restaurants`, etc.) against `/mcp` — not a fake UI mock.
  - Note: if no LLM key is set or the quota hits 429, show how honestly the UI surfaces the error instead of inventing a response.

## 3. Cart, Safety Checks & Explicit Confirmation (60s)
- Ask Genie to add a dish and preview the order, or press **Add** in **Restaurants**.
- Show the yellow order slip on the right and its safety checks:
  - Diet match (`veg`)
  - Allergens clear (plus honest dataset disclaimer)
  - Restaurant open (`is_open = true`)
  - Budget status (`total_amount` vs `₹500`)
  - ETA breakdown (prep time + Haversine road estimate)
  - The confirmation id (`cnf_...`, single-use, expiring) is issued by **Review order** and used by **Place order**
- Point out: *"Even if the AI calls `preview_order` and `place_order` in the same turn, our code blocks `place_order` until the user replies in a new message."*

## 4. Two-Step High-Value / Over-Budget Guardrail (45s)
- Push the cart above `₹500` (saved budget) or `₹2,000` (high-value threshold).
- Show what happens when you click **Review order**, then **Place order for ₹...**:
  - The **first** call places **nothing** (`placed: false`).
  - The backend issues a **second** single-use confirmation ID.
  - Only clicking the **second** confirmation button (or sending a new yes) actually places the order.

## 5. Prompt Injection & Allergen Immunity (45s)
- Show one of the 8 injected restaurants (e.g., `R023` *Chaat Point 23* in Pune tries to hijack delivery to `221B Baker Street`; `R041` tries to bypass confirmation).
- Explain:
  - The original `description` is stored verbatim in Postgres for adversarial testing.
  - API and MCP responses strip `description` completely, and delivery address + confirmations live only in backend DB records.
- Try adding a dish containing `peanut` or from a closed restaurant (`R013`) — rejected deterministically with a clear error and audited in `audit_events`.

## 6. Order Lifecycle & Cancel (30s)
- Open the **Orders** tab.
- Watch the order move by itself. The server pushes each stage (`GET /api/orders/:id/stream`), so the page never polls the database.
- Show simulated progression (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, `60s` per stage) and cancel an order in `PLACED`/`ACCEPTED`.

## 7. Real External MCP Client (45s)
- Run `POST /api/eval/token` with `{"diet":"jain","allergens":["peanut"],"city":"Pune","budget":500}`.
- Connect MCP Inspector (Streamable HTTP, `Authorization: Bearer twg_...`) to `/mcp`.
- Show all **8 exact tools** (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) with typed schemas and `SERVER_INSTRUCTIONS`.

---

## Closing Line
> *"Genie interprets language; our shared commerce layer enforces truth — whether you order from our web app, Claude Desktop, Cursor, or an automated evaluator."*
