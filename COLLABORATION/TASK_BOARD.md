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
| T-15 | Apply the Phase 3 fixes (H-09) | Antigravity | REVIEW_REQUIRED | see patch | T-06 | 130 tests pass, contract suite 65 | `npm test`: `Test Files 10 passed (10) / Tests 130 passed (130)` (`5.53s`). Contract suite: `65 passed in 4.83s`. `npm run typecheck` & `npm run build`: exit 0. |
| T-16 | Approve the public repo, create Neon and hosting accounts, get a model key | Priyam | READY | none | none | Repo is public, keys are in the host and in local `.env` only | |
| T-17 | Connect one real assistant (Claude Desktop or Cursor) and save a screenshot in `docs/` | Priyam | READY | `docs/` | T-15 | Screenshot shows a preview and an order | |
| T-07 | Phase 4: Genie agent and `/api/chat` (H-10, H-05) | Antigravity | READY | `server/src/agent/` | T-09 | See H-10 | |
| T-08 | Eval runner for the 40 intents, checking the real cart and orders | Claude | READY | `tests/evals/` | none | One command writes `EVAL_REPORT.md` | |
| T-09 | Deploy the API and `/mcp` (H-08) | Antigravity | IN_PROGRESS | deploy config | T-15, T-16 | Contract suite: 65 passed on the live URL | Public repo `priyamthakur275/twiggy-genie` created; `render.yaml`, `DIRECT_DATABASE_URL` migrations, SPA static serving pushed (`npm test`: 131 passed, local contract suite: 65 passed). Waiting on live Render URL to run contract suite. |
| T-10 | Review the confirmation and order transaction | Claude | DONE | review only | T-05 | Findings recorded | F-11 to F-14 in `CLAUDE_FINDINGS.md` |
| T-11 | `SECURITY.md`, `WALKTHROUGH_QA.md`, `DEMO_SCRIPT.md` | Claude | READY | docs | T-06 | Every statement points to real code | |
| T-12 | Contract suite and self-test | Claude | REVIEW_REQUIRED | `tests/contract/` | none | Passes on a correct server, fails on each broken one | `run_selftest.py`: 65 passed, 17 of 17 bugs caught |
| T-13 | Ground truth for the 40 intents | Claude | REVIEW_REQUIRED | `tests/evals/` | none | Every intent has an expected outcome | 17 possible, 16 nothing fits, 6 ask first, 1 unknown restaurant |

**Critical bug:** `GET /mcp` can shut the server down when the database is unreachable. Fixed by T-15.
