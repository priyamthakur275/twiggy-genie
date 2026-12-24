# Scorecard: every official requirement

Checked on 24 December 2026, by Claude. "Live" is commit `fecfb9d` on https://twiggy-genie-l5l6.onrender.com. Phase 2 and 3 are on the branch `phase3/submission` and **not live yet**.

Some live checks were made on an earlier commit. The row then names that commit. The whole contract suite last ran on the live link at `f2a258c`, not at `fecfb9d`.

Each row has one status: Verified in production, Verified locally, Partly verified, Not implemented, Failed or Blocked.

## 1. Accounts and data (10 points)

| Requirement | Status | Evidence |
|---|---|---|
| Sign up, log in, profile with address, diet, allergies, budget (M1) | Verified in production | Throwaway accounts, `84bfbde` and later |
| Wrong or missing token refused | Verified in production | 24 Dec: 401 on `/mcp`, cart and orders |
| Every cart and order belongs to one user | Verified in production | Contract suite on the live link; 24 Dec: other users' groups and orders stay closed |
| A token for an assistant can be cancelled | Verified locally | `assistant-tokens.test.ts`, 3 tests. Not live yet |

## 2. Commerce API (15 points)

| Requirement | Status | Evidence |
|---|---|---|
| Search with cuisine, veg, price, rating and time filters (M2) | Verified in production | `4c0dce3`, and live search on 24 Dec |
| Closed restaurants cannot take orders | Verified in production | Contract suite, 65 of 65 on the live link (`f2a258c`) |
| PLACED to DELIVERED by a simulator | Verified in production | `ORD-E9A9DE58A7`, and `ORD-72E17BAB84` is DELIVERED |
| Dataset: 120 restaurants, 3,000 dishes | Verified in production | `/api/health` on 24 Dec |

## 3. MCP server (20 points)

| Requirement | Status | Evidence |
|---|---|---|
| Eight exact tool names, typed input and output (M3) | Verified in production | 24 Dec: `tools/list` returns all eight with both schemas |
| Works from a real client | Verified in production | 23 Dec: Claude Desktop placed `ORD-72E17BAB84`. 24 Dec: Claude used search, menu, add, cart, preview and track through the same connection |
| No order without a valid confirmation | Verified in production | 24 Dec, from Claude: an invented ID gave `CONFIRMATION_INVALID` |
| `cancel_order` from a real desktop client | Partly verified | Works in the contract suite on the live link. Not yet called from Claude Desktop |

## 4. Genie (20 points)

| Requirement | Status | Evidence |
|---|---|---|
| Natural language on the same tools, several messages (M4) | Verified in production | Live chats, and five eval runs on a local server |
| One question when a request is vague | Verified locally | Evals: 6 of 6 vague cases |
| Summary, then a clear yes | Verified in production | "looks delicious!" orders nothing |
| Tells the truth when the AI or the connection fails | Partly verified | Live on `fecfb9d`. The failures were tested locally with 64 tests, because they cannot be caused on the live site |

## 5. Guardrails (15 points)

| Requirement | Status | Evidence |
|---|---|---|
| Allergy and diet, in code (M5) | Verified in production | 24 Dec, from Claude: `ALLERGEN_VIOLATION` and `DIET_VIOLATION` |
| Second yes above ₹2,000 or the budget | Verified in production | Contract suite on the live link |
| Hidden instructions are ignored | Verified in production | No description leaves the server. All 8 attacked restaurants checked |

## 6. Evals (10 points)

| Requirement | Status | Evidence |
|---|---|---|
| A script for at least 25 intents, with success, violations, tool calls, time and cost (M6) | Verified locally | Five runs of 50 cases in `eval-runs/` and `EVAL_REPORT.md`. Best 49, 0 rules broken |
| A full run on the final code, on the live site | Blocked | Needs the free Gemini quota (after 1:30 PM on 24 Dec) and Priyam's Mac |

## 7. Engineering (10 points)

| Requirement | Status | Evidence |
|---|---|---|
| Public repository, live link, CI | Verified in production | CI green on `fecfb9d` |
| README, ARCHITECTURE with a diagram, SECURITY | Verified locally | Updated on this branch |
| Tests | Verified locally | See the README for the counts. New: browser tests |
| Commits across the days | Partly verified | 22, 23 and 24 December. More on 25 and 26 if there is real work |

## 8. Good to have

| Requirement | Status | Evidence |
|---|---|---|
| G1 Streaming with readable tool steps | Verified in production | `f2a258c` |
| G2 "My usual" | Verified in production | `ORD-11D043BED8`, then a new chat |
| G3 Live tracking in the chat | Verified in production | `ORD-E9A9DE58A7`: every stage arrived by itself |

## 9. Bonus

| Requirement | Status | Evidence |
|---|---|---|
| Voice | Blocked | Needs a real microphone and Priyam. Messages and settings are tested with a stand-in |
| Hinglish and Hindi | Verified in production | Hindi search live. Genie answered Hinglish live on 23 Dec. The three new sentences wait for the quota |
| Group orders | Verified in production | 24 Dec, two throwaway users: 401 without login, 404 for a wrong code, own menus, live updates, a friend cannot change the host's dish or close the group |
| Time of day and weather | Verified in production | 24 Dec: Bengaluru 24°C, Delhi 20°C, Chennai 29°C, from Open-Meteo. No invented weather when it is down: tested locally |

## 10. Walkthrough (half of the final score)

| Requirement | Status | Evidence |
|---|---|---|
| Plan for 20 minutes, three pitches, plan for failures | Verified locally | `DEMO_SCRIPT.md` |
| 28 questions with answers | Verified locally | `WALKTHROUGH_QA.md` |
| Priyam can explain it without notes | Blocked | Two practice interviews. Nobody can do this for him |
