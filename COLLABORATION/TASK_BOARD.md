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
| T-14 | Apply the Phase 2 fixes (H-06) | Antigravity | REVIEW_REQUIRED | see patch | T-05 | 117 tests pass, three runs in a row | 3x `npm test`: Run 1 `8 passed (8) / 117 passed (117)` (`5.93s`), Run 2 `8 passed (8) / 117 passed (117)` (`5.09s`), Run 3 `8 passed (8) / 117 passed (117)` (`4.94s`) |
| T-06 | Phase 3: MCP server (H-03) | Antigravity | REVIEW_REQUIRED | `server/src/mcp/` | T-14 | Contract suite: 65 passed | Contract suite (`TWIGGY_BASE_URL=http://localhost:3001 .venv/bin/python -m pytest tests/contract -q`): Run 1 `65 passed in 4.52s`, Run 2 `65 passed in 4.29s` (zero edits to `tests/contract/`). `npm test`: `Test Files 9 passed (9) / Tests 125 passed (125)` (`5.81s`). `npm run typecheck`: exit 0. `npm run build`: exit 0 (`vite build` `✓ built in 395ms`). Note: MCP Inspector screenshot in `docs/` still pending. |
| T-07 | Phase 4: Genie, plus a scriptable chat endpoint (H-04, H-05) | Antigravity | BACKLOG | `server/src/agent/` | T-06 | H-04 filled in | |
| T-08 | Eval script for the 40 intents, checking the real cart and orders | Claude | BLOCKED | `tests/evals/` | T-07 | One command writes `EVAL_REPORT.md` | |
| T-09 | Deploy as soon as `/mcp` works, before UI polish (H-08) | Antigravity | BACKLOG | deploy config | T-06 | Contract suite: 65 passed on the live URL | |
| T-10 | Review the confirmation and order transaction | Claude | DONE | review only | T-05 | Findings recorded | F-11 to F-14 in `CLAUDE_FINDINGS.md` |
| T-11 | `SECURITY.md`, `WALKTHROUGH_QA.md`, `DEMO_SCRIPT.md` | Claude | BLOCKED | docs | T-06 | Every statement points to real code | |
| T-12 | Contract suite and self-test | Claude | REVIEW_REQUIRED | `tests/contract/` | none | Passes on a correct server, fails on each broken one | `run_selftest.py`: 65 passed, 17 of 17 bugs caught |
| T-13 | Ground truth for the 40 intents | Claude | REVIEW_REQUIRED | `tests/evals/` | none | Every intent has an expected outcome | 17 possible, 16 nothing fits, 6 ask first, 1 unknown restaurant |

**Critical bugs:** order placement can deadlock, and a cancelled order can be revived. Both are fixed by T-14.
