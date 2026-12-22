# Task board

Statuses: `BACKLOG`, `READY`, `IN_PROGRESS`, `BLOCKED`, `REVIEW_REQUIRED`, `VERIFIED`, `DONE`.
"H-xx" points to an entry in `ANTIGRAVITY_HANDOFF.md`. Highest priority first.

| ID | Task | Agent | Status | Files | Needs | Done when | Evidence |
|---|---|---|---|---|---|---|---|
| T-01 | Phase 0 and 1: schema, seed, auth, eval token | Antigravity | VERIFIED | `server/`, `shared/` | none | Tests pass on a clean database | Claude, `8da7ff0`: 16 passed. Follow-ups in T-04 |
| T-02 | Save the "Read full brief" text as `docs/BRIEF.md` | Priyam | READY | `docs/BRIEF.md` | none | Mandatory items, tool arguments and bonus list are in the repo | |
| T-03 | Ask the organisers whether the deadline is 26 or 27 Dec | Priyam | READY | none | none | Written answer | |
| T-04 | Apply the Phase 1 fixes (H-01) | Antigravity | REVIEW_REQUIRED | see patch | none | 26 server tests pass | `npm test`: `Test Files 2 passed (2) / Tests 26 passed (26)` (phase1-regressions 10, phase1 16) |
| T-05 | Phase 2: commerce layer (H-02) | Antigravity | REVIEW_REQUIRED | `server/src/commerce/` | T-04 | REST tests cover every rule in H-02 | `npm run typecheck`: exit 0 (`shared`, `server`, `client`). `npm test`: `Test Files 7 passed (7) / Tests 107 passed (107)` (`3.99s`). `npm run build`: exit 0 (`vite build` `✓ built in 369ms`). |
| T-06 | Phase 3: MCP server (H-03) | Antigravity | BACKLOG | `server/src/mcp/` | T-05 | Contract suite: 65 passed | |
| T-07 | Phase 4: Genie, plus a scriptable chat endpoint (H-04, H-05) | Antigravity | BACKLOG | `server/src/agent/` | T-06 | H-04 filled in | |
| T-08 | Eval script for the 40 intents, checking the real cart and orders | Claude | BLOCKED | `tests/evals/` | T-07 | One command writes `EVAL_REPORT.md` | |
| T-09 | Deploy as soon as `/mcp` works, before UI polish | Antigravity | BACKLOG | deploy config | T-06 | Contract suite: 65 passed on the live URL | |
| T-10 | Review the confirmation and order transaction | Claude | BLOCKED | review only | T-05 | Findings recorded | |
| T-11 | `SECURITY.md`, `WALKTHROUGH_QA.md`, `DEMO_SCRIPT.md` | Claude | BLOCKED | docs | T-06 | Every statement points to real code | |
| T-12 | Contract suite and self-test | Claude | REVIEW_REQUIRED | `tests/contract/` | none | Passes on a correct server, fails on each broken one | `run_selftest.py`: 65 passed, 17 of 17 bugs caught |
| T-13 | Ground truth for the 40 intents | Claude | REVIEW_REQUIRED | `tests/evals/` | none | Every intent has an expected outcome | 17 possible, 16 nothing fits, 6 ask first, 1 unknown restaurant |

**Critical bug:** the server exits when the database drops an idle connection. Fixed by T-04.
