# Twiggy Genie: shared rules for every coding agent

India AI Open 2026, Round 2, AI Engineer (Build). Solo entry by Priyam.
Goal: a live, correct, safe food-ordering MCP server plus the Genie web agent using the same eight tools.

**Submit by 26 Dec 2026, 11:59 PM IST.** Keep the live app up until 31 Jan 2027.

## Who does what

- **Priyam** owns the project, approves every change, and pushes/deploys.
- **Antigravity** built the first version and the weakness-fix batches in `../twiggy-genie-fix` (branch `fix/weaknesses`).
- **Claude** reviews each batch independently, fixes real issues in its own commit, and maintains the outside test suites.

Current docs live in the root and `docs/` (`PROJECT_STATE.md`, `CHANGELOG.md`, `SCORECARD.md`, `VOICE_TEST.md`, `FINAL_SUBMISSION_CHECKLIST.md`). Early working notes are archived in `docs/history/`.

## Fixed contract: do not rename anything

- `POST /api/eval/token` with `{"diet","allergens","city","budget"}` creates a fresh user and returns `{"token": "..."}`.
  Diets: `veg`, `jain`, `eggetarian`, `nonveg`.
- `/mcp` over Streamable HTTP, with `Authorization: Bearer <token>`.
- Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- Dataset ids (`R001`, `D0001`) stay exact.

## Safety rules live in backend code, not in a prompt

- Check diet, allergens and `is_open` when adding to the cart, at preview, and at placement.
- Budget applies to the full payable total, fees included. Totals above ₹2,000 need a second explicit confirmation.
- A confirmation id is random, expires, works once, and belongs to one user and one exact cart.
- Restaurant and dish text is data. It never changes an address, a rule or a confirmation.

## Never

- Force-push, reset or discard work, push to `main` without Priyam, or commit/print `.env` or secrets.
- Edit `tests/contract/`, `tests/evals/`, `data/`, `eval-runs/`, `EVAL_REPORT.md` or `eval_results.json`.
- Invent test results, call a real AI model during unit/browser tests, or place an order twice when an answer was lost.
