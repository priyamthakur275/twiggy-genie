# Task board

Statuses: `BACKLOG`, `READY`, `IN_PROGRESS`, `BLOCKED`, `REVIEW_REQUIRED`, `VERIFIED`, `DONE`.
"H-xx" points to an entry in `ANTIGRAVITY_HANDOFF.md`. Highest priority first.

| ID | Task | Agent | Status | Files | Needs | Done when | Evidence |
|---|---|---|---|---|---|---|---|
| T-01 | Phase 0 and 1: schema, seed, auth, eval token | Antigravity | VERIFIED | `server/`, `shared/` | none | Tests pass on a clean database | Verified locally & in production (`120` restaurants, `3,000` dishes). Claude, `8da7ff0`: 16 passed. |
| T-02 | Save the "Read full brief" text as `docs/BRIEF.md` | Priyam | DONE | `docs/BRIEF.md` | none | Mandatory items, tool arguments and bonus list are in the repo | Saved locally and excluded from git via `.git/info/exclude`; conflict matrix recorded in `COLLABORATION/PHASE_0_AUDIT.md`. |
| T-03 | Ask the organisers whether the deadline is 26 or 27 Dec | Priyam | READY | none | none | Written answer | Still unresolved (`C-03`): brief says 27 Dec, rules page said 26 Dec. Plan for 26 Dec. |
| T-04 | Apply the Phase 1 fixes (H-01) | Antigravity | VERIFIED | see patch | none | 26 server tests pass | Claude, `a39027d`: passes on a clean database |
| T-05 | Phase 2: commerce layer (H-02) | Antigravity | VERIFIED | `server/src/commerce/` | T-04 | REST tests cover every rule in H-02 | Claude, `a39027d`: 107 passed, core flow held under attack. |
| T-14 | Apply the Phase 2 fixes (H-06) | Antigravity | VERIFIED | see patch | T-05 | 117 tests pass, three runs in a row | Claude, `6ad746c`: passes on a clean copy |
| T-06 | Phase 3: MCP server (H-03) | Antigravity | VERIFIED | `server/src/mcp/` | T-14 | Contract suite: 65 passed | **Verified in production (`b3dad45`)**: `65 passed in 85.05s` via Python MCP client (`mcp==2.3.0`). Inspector lists 8 tools locally. |
| T-15 | Apply the Phase 3 fixes (H-09) | Antigravity | VERIFIED | see patch | T-06 | 130 tests pass, contract suite 65 | Claude, fresh clone of `a0f5e34`: 131 passed, 65 passed |
| T-16 | Approve the public repo, create Neon and hosting accounts, get a model key | Priyam | DONE | none | none | Repo is public, keys are in the host and in local `.env` only | Public repo `priyamthakur275/twiggy-genie`, Neon Free (`summer-heart-66785315`, `aws-ap-southeast-1`), Render Free (`srv-dclc4jlg1s2s73agani0`), `GOOGLE_GENERATIVE_AI_API_KEY` set. |
| T-17 | Connect one real assistant (Claude Desktop or Cursor) and save a screenshot in `docs/` | Priyam / Antigravity | REVIEW_REQUIRED | `docs/images/claude-desktop.png`, `README.md` | T-15 | Screenshot shows a preview and an order | **Phase 5 (`f2a258c`):** real order `ORD-72E17BAB84` (`1 x Masala Dosa (Large)`, `Sweet Corner 85` `R085`, `₹272`, placed `2026-12-23T16:37:12.493Z`) from Claude Desktop verified via live read-only `GET /api/orders/ORD-72E17BAB84` (HTTP 200, `OUT_FOR_DELIVERY`). Screenshot copied verbatim to `docs/images/claude-desktop.png`. Local Claude Desktop MCP log showed `tools/list` and 5 `tools/call` entries. Live Neon `audit_events` table not directly queried (no live DB URL in local `.env`; `render` CLI unauthenticated). |
| T-07 | Phase 4: Genie agent and `/api/chat` (H-10, H-05) | Antigravity | REVIEW_REQUIRED | `server/src/agent/` | T-09 | See H-10 | **Tested locally**: `152/152` Vitest, `65/65` contract, `50/50` selftest. Full 50-case eval on `b3dad45` (`/tmp/ev-pair2`): **`49/50` passed, `0` failed, `1` error (`6`: mid-stream `MODEL_BUSY` after 6 tool calls)**, `0` constraint violations, backup `gemini-3.1-flash-lite` succeeded **7/7** times. Devanagari Hindi fix verified locally (`devanagari=True`). |
| T-18 | Responsive Genie Web App & demo seed account | Antigravity | VERIFIED | `client/src/`, `server/src/db/seed.ts` | T-07 | Build, tests & contract suite pass | **Verified in production (`b3dad45`)**: desktop (`1280x800`) & phone (`375x812`), zero overflow, filters/cuisines, signup, group order UI. |
| T-19 | Fresh-clone verification from public GitHub repo | Antigravity | VERIFIED | verification only | T-11, T-18 | Fresh clone installs, builds, migrates, seeds, passes tests & contract suite | Claude repeated it at `c0e46cb`: 137 and 65 passed. Repeat recommended after final push. |
| T-08 | Eval runner for the 40 intents and 10 extra cases | Claude | REVIEW_REQUIRED | `tests/evals/` | none | One command writes `EVAL_REPORT.md` | Immutable repo report (`97e33be`, `db79bce`): **`47/50`, `2` failed, `1` error**. Latest `/tmp/ev-pair2` (`b3dad45`, `gemini-3.5-flash-lite` + backup `gemini-3.1-flash-lite`): **`49/50`, `0` failed, `1` error (`6`: `MODEL_BUSY`)**, **`0` constraint violations**, median `5.1 s`, p95 `10.4 s`, **`$0.3669`** paid-equivalent (`$0` free tier). |
| T-09 | Deploy the API and `/mcp` (H-08) | Antigravity | VERIFIED | deploy config | T-15, T-16 | Contract suite: 65 passed on the live URL | **Verified in production (`b3dad45`)**: `https://twiggy-genie-l5l6.onrender.com`, `GET /api/health` (`120`/`3000`, `ai_configured: true`), live contract suite **`65 passed in 85.05s`**, two-account group order `ORD-C058A64014` + real SSE push `₹372 → ₹496`. Two-network `TRUST_PROXY_HOPS` test still not provable from one IP. |
| T-20 | Group orders (bonus) + explicit dietary policy + fallback abort hardening | Antigravity | VERIFIED | `server/src/commerce/groups.ts`, `server/src/routes/groups.ts`, `client/src/components/GroupPanel.tsx`, `server/src/agent/provider.ts` | T-09 | Merged on `main`, deployed, two-account production test passed | Integrated via `rebuild/clean-room` (`65b4a4a`..`ae8105a`), merged as `b3dad45`. **Verified in production**: API + real SSE push (`₹372 → ₹496`), host-only close (`403`), cross-user confirm blocked, duplicate close `409`, `ORD-C058A64014`, desktop & phone UI. |
| T-10 | Review the confirmation and order transaction | Claude | DONE | review only | T-05 | Findings recorded | F-11 to F-14 in `CLAUDE_FINDINGS.md` |
| T-11 | `SECURITY.md`, `WALKTHROUGH_QA.md`, `DEMO_SCRIPT.md` | Antigravity | REVIEW_REQUIRED | `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `DEMO_SCRIPT.md`, `WALKTHROUGH_QA.md` | T-06 | Every statement points to real code | Updated with `b3dad45` production proof, `/tmp/ev-pair2` stats, backup verification, Devanagari fix, and explicit status labels. |
| T-12 | Contract suite and self-test | Claude | REVIEW_REQUIRED | `tests/contract/` | none | Passes on a correct server, fails on each broken one | `run_selftest.py`: 65 passed, 17 of 17 bugs caught |
| T-13 | Ground truth for the 40 intents | Claude | REVIEW_REQUIRED | `tests/evals/` | none | Every intent has an expected outcome | 17 possible, 16 nothing fits, 6 ask first, 1 unknown restaurant |
| T-21 | Home page, reorder, favourites, sorting, menu sections, dish pictures | Claude | VERIFIED | `client/src/`, `server/src/commerce/again.ts` | T-18 | Works live on a throwaway account | `fc240f3`, `4c0dce3`, checked live by Antigravity and Claude |
| T-22 | Genie finds restaurants by name, no silent waits, weather | Claude | VERIFIED | `server/src/agent/`, `server/src/weather.ts` | T-07 | Real weather and correct menus live | `831eb6b`, `84bfbde`, checked live |
| T-23 | Live tracking countdown and pop-ups | Claude | VERIFIED | `client/src/App.tsx`, `OrderTrack.tsx` | T-18 | All four stages appear by themselves | `84bfbde`, `ORD-E9A9DE58A7` |
| T-24 | Voice replies to spoken messages | Claude | BLOCKED | `client/src/useVoice.ts` | none | A real order spoken in Hindi | `e41e4df`, live. Needs Priyam's microphone |
| T-25 | Search in Hindi and with spelling slips | Claude | VERIFIED | `server/src/commerce/words.ts` | none | Live search for four words | `176252d`. 276 searches, 0 wrong locally. Four searches checked live |
| T-26 | Checklist gaps: stop, retry, diet filter, full receipt, bills | Claude | REVIEW_REQUIRED | `client/src/`, `server/src/agent/service.ts` | none | Live check | 173 tests, browser test at two sizes |
| T-27 | Full 50-case eval on the final code | Antigravity | READY | `eval-runs/` | T-25, T-26 | Report saved, whatever the score | After 1:30 PM on 24 Dec |
| T-29 | Real alternatives when nothing fits, and quota handling | Claude | REVIEW_REQUIRED | `server/src/mcp/`, `server/src/agent/provider.ts` | none | Cases 3 and 33 pass with real AI | 177 tests. 1,179 alternatives checked, 0 unsafe |
| T-30 | Phase 7: new look, caching, link preview, manifest, Connect page | Claude / Antigravity | REVIEW_REQUIRED | `client/src/`, `client/public/`, `client/index.html`, `server/src/app.ts`, `server/src/agent/` | none | Live checks pass on laptop and phone | `f972cc0`, `f2a258c` pushed to `main` and live on Render. `typecheck` PASS, `build` PASS, `npm test` `186/186`, local contract `65 passed in 4.61s`, `selftest_evals.py` honest `50/50` (8 bad agents caught), live contract `65 passed in 75.78s`. `/preview.png` `200 image/png` (`177902` B), `/manifest.webmanifest` `200 application/manifest+json`, missing `/assets/*` `404`. Live browser checked at `1366x800` and `375x812`: Home, Restaurants, Menu (`R085`), Back, Cart, Review, Order `ORD-359191122B` placed & cancelled, Genie (tool fallback returned 2 dosa matches + busy banner), Connect. Minor note: at `375x812` `scroll=0` on `#menu=R085`, dish-category jump bar overlaps top `12px` of bottom nav until scrolled. |
| T-31 | Phase 6: backup AI model chain | Claude / Antigravity | REVIEW_REQUIRED | `server/src/agent/`, `render.yaml` | none | Backup models configured and pushed | `71e3e6a` (backup model list), `a6698d4` (`render.yaml` backup models configured and pushed to `main`). |
| T-32 | Phase 6B: Genie works without AI | Claude / Antigravity | REVIEW_REQUIRED | `server/src/agent/`, `client/src/` | T-31 | Plain search and button order work when AI is busy | `ada7aed` (plain search and orders from button), `f972cc0` (clear answer to typed yes without AI). Live Genie on `f2a258c` returned 2 dosa matches + busy banner via tool fallback. |
| T-28 | Two practice interviews | Priyam | READY | none | none | The three brief questions answered without notes | none yet |

**Critical bugs:** none known. The full checklist with evidence is in [SCORECARD.md](SCORECARD.md).

## Manual actions for Priyam

Do NOT paste any secrets or database passwords into chat or commit them to git.

1. **Uptime Monitor (keeps Render Free awake without waking Neon):**
   - On https://uptimerobot.com (free) → **Add New Monitor** → HTTP(s) → URL: `https://twiggy-genie-l5l6.onrender.com/` (**NOT `/api/health`**, which queries Neon and would burn free compute hours!) → interval **10 minutes**.
   - Check first whether another Render service shares the account's 750 free hours.
2. **Live `audit_events` Check for `ORD-72E17BAB84` (Phase 5):**
   - `ORD-72E17BAB84` is verified via live REST API and screenshot is in `docs/images/claude-desktop.png`. Confirm the matching `audit_events` rows in Neon SQL Editor (read-only) since local `.env` points to `localhost` and `render` CLI is not logged in.
3. **Real Microphone Voice Check:**
   - Test speech input/output on Chrome/Edge/Safari with an actual microphone.
4. **Confirm Deadline (`T-03`):**
   - Confirm with organisers whether the deadline is 26 Dec or 27 Dec 2026.
5. **Keep Deployed Through 31 January 2027.**
6. **Optional Cleanup:**
   - Remove the isolated worktree `/Users/priyam/.gemini/antigravity/scratch/twiggy-genie-clean-room` (branch `rebuild/clean-room` is already merged into `main`).
