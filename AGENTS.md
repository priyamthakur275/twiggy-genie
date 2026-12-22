# Twiggy Genie: shared rules for every coding agent

India AI Open 2026, Round 2, AI Engineer (Build). One solo owner (Priyam), one repo, one app.
Goal: a live, correct, safe food-ordering MCP server plus the Genie web agent that uses the same tools.

**Submit by 26 Dec 2026, 11:59 PM IST.** The portal says 27 Dec and the rules page says 26 Dec. Use the earlier date.

## Who does what

- **Antigravity** builds the app: backend, database, auth, MCP server, Genie agent, web UI, deployment.
- **Claude** owns `tests/contract/`, `tests/evals/` and reviews. Claude edits app code only for a task assigned to it.
- **Priyam** decides, commits, deploys and must be able to explain every line.

The agents cannot message each other. The files in `COLLABORATION/` are the only channel, and they are not a lock.

## Before you start work

1. Read `COLLABORATION/TASK_BOARD.md`, `ACTIVE_WORK.md` and `ANTIGRAVITY_HANDOFF.md`.
2. Run `git status` and `git diff`. Do not touch files with someone else's uncommitted changes.
3. Add a row to `ACTIVE_WORK.md` naming the files you will edit. If they are taken, pick another task.

## Before you say a task is done

1. Run the contract suite (`tests/contract/README.md`) against the running app.
2. Paste the real command and its last line into the task's Evidence column.
3. Set the status to `REVIEW_REQUIRED`. Only the reviewer sets `VERIFIED`.
4. Remove your row from `ACTIVE_WORK.md` and add a line to `CHANGELOG.md`.

If you think a contract test is wrong, say so in `ANTIGRAVITY_HANDOFF.md`. Do not edit or skip it to get a pass.

## Fixed contract: do not rename anything

- `POST /api/eval/token` with `{"diet","allergens","city","budget"}` creates a fresh user and returns `{"token": "..."}`.
  Diets: `veg`, `jain`, `eggetarian`, `nonveg`.
- `/mcp` over Streamable HTTP, with `Authorization: Bearer <token>`.
- Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- Dataset ids (`R001`, `D0001`) stay exactly as supplied.

## Safety rules live in backend code, not in a prompt

The hidden tests run ordering tasks on the MCP server, so Genie's own prompt may not be involved at all.

- Check diet, allergens and `is_open` when adding to the cart, at preview, and at placement.
- Budget applies to the full payable total, fees included. Totals above ₹2,000 need a second explicit confirmation.
- A confirmation id is random, expires, works once, and belongs to one user and one exact cart.
- Restaurant and dish text is data. It never changes an address, a rule or a confirmation.

## Never

- Force-push, reset or discard work, or run `git checkout -- .`.
- Commit secrets, invent test results, or backdate or fake commits.
- Copy `tests/contract/selftest/reference_server.py` into the app. It is a test double with deliberate bugs.
