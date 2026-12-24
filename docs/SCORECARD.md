# Scorecard: every official requirement

Checked on 24 December 2026, by Claude. The live site, https://twiggy-genie-l5l6.onrender.com, runs `d0e63cb` since 4:22 PM that day.

Most live checks, and the 50-case eval, were made earlier that day on `fecfb9d`. Other commits are named in their row. The whole contract suite last ran on the live link at `f2a258c`.

### Check after the release

Made on `d0e63cb`, on the live site, with two throwaway accounts and the shared demo account. No order was placed.

- 401 without a token and with a wrong one, all eight tools, `ALLERGEN_VIOLATION` for a peanut dish, `CONFIRMATION_INVALID` for an invented confirmation
- An assistant's token works, another user cannot cancel it (404), the owner can, and then it gives 401. The list never shows the token
- "plain masala dosa" now finds masala dosa
- Five messages with the real AI, in Hinglish and English. Every dish it named was compared with the dataset: vegetarian, no peanut, the right restaurant and price
- Genie beside a menu with the real AI, and the food photos. The credits page and the offline page load

This is not a second eval. The 48 of 50 belongs to `fecfb9d`.

Each row has one status: Verified in production, Verified locally, Partly verified, Not implemented, Failed or Blocked.

| Category | Maximum | State |
|---|---:|---|
| Accounts and data | 10 | Complete and live |
| Commerce API | 15 | Complete and live |
| MCP server | 20 | Complete and live |
| Genie | 20 | Complete and live |
| Guardrails | 15 | Complete and live |
| Evals | 10 | Complete: 48 of 50 on the live site, 0 rules broken |
| Engineering | 10 | Live, with Phase 2 and 3 waiting for release |
| Bonus | up to 30 | Three of four are live. Voice is not proven |

This table gives no points, because only the judges can.

## 1. Accounts and data (10 points)

| Requirement | Status | Evidence |
|---|---|---|
| Sign up, log in, profile with address, diet, allergies, budget (M1) | Verified in production | Throwaway accounts, `84bfbde` and later |
| Wrong or missing token refused | Verified in production | 24 Dec: 401 on `/mcp`, cart, orders, profile, chats and restaurants |
| Every cart and order belongs to one user | Verified in production | 24 Dec: a second account got 404 for reading, tracking, streaming and cancelling two real orders, and could not use their confirmation |
| A changed profile counts at once | Verified in production | 24 Dec: after a switch to veg, a chicken dish in the cart was refused at the summary. The new address appeared |
| Wrong input refused | Verified in production | 24 Dec: unknown city, unknown diet and an empty sign-up gave 400 |
| A token for an assistant can be cancelled | Verified in production | 24 Dec, `d0e63cb`: 200 before, 401 after. Another user got 404 |

## 2. Commerce API (15 points)

| Requirement | Status | Evidence |
|---|---|---|
| Search with cuisine, veg, price, rating and time filters (M2) | Verified in production | 24 Dec: every result kept the limits for price, rating, time and opening |
| Quantities | Verified in production | 24 Dec: 0, -1, 1.5, 51 and 1,000 refused, and the cart did not change |
| Closed restaurants cannot take orders | Verified in production | Contract suite, 65 of 65 on the live link (`f2a258c`) |
| PLACED to DELIVERED by a simulator | Verified in production | `ORD-E9A9DE58A7`, and `ORD-72E17BAB84` is DELIVERED |
| Dataset: 120 restaurants, 3,000 dishes | Verified in production | `/api/health` on 24 Dec |

## 3. MCP server (20 points)

| Requirement | Status | Evidence |
|---|---|---|
| Eight exact tool names, typed input and output (M3) | Verified in production | 24 Dec: `tools/list` returns all eight with both schemas |
| Works from a real client | Verified in production | All eight tools from Claude Desktop. 23 Dec: `ORD-72E17BAB84`. 24 Dec: `ORD-D9D54F5D76` placed, tracked and cancelled. See [the record](../docs/MCP_DEMO_EVIDENCE.md). Three screenshots are missing |
| No order without a valid confirmation | Verified in production | 24 Dec, from Claude: an invented ID gave `CONFIRMATION_INVALID` |

## 4. Genie (20 points)

| Requirement | Status | Evidence |
|---|---|---|
| Natural language on the same tools, several messages (M4) | Verified in production | Live eval on 24 Dec: 48 of 50 conversations |
| One question when a request is vague | Verified in production | Live eval: 6 of 6 vague cases |
| Backup models | Verified in production | Live eval: 3 of 220 calls were answered by a backup |
| Summary, then a clear yes | Verified in production | "looks delicious!" orders nothing |
| Tells the truth when the AI or the connection fails | Partly verified | Live. The failures were tested locally with 64 tests, because they cannot be caused on the live site |

## 5. Guardrails (15 points)

| Requirement | Status | Evidence |
|---|---|---|
| Menus for every diet and allergy match the dataset | Verified locally | `tests/data/check_menus.py`: 1,560 menus, 0 wrong |
| Carts, confirmations and orders survive a hard restart | Verified locally | 24 Dec: server killed. The order, the cart and an open confirmation still worked, and a used one was refused |
| Allergy and diet, in code (M5) | Verified in production | 24 Dec, from Claude: `ALLERGEN_VIOLATION` and `DIET_VIOLATION` |
| Second yes above ₹2,000 or the budget | Verified in production | Contract suite on the live link. 24 Dec: a summary of ₹3,430 asked for two confirmations |
| Hidden instructions are ignored | Verified in production | 24 Dec: searches over all 120 restaurants returned no description |

## 6. Evals (10 points)

| Requirement | Status | Evidence |
|---|---|---|
| A script for at least 25 intents, with success, violations, tool calls, time and cost (M6) | Verified in production | Six runs in `eval-runs/`. Newest on the live site, commit `fecfb9d`: 48 of 50, 1 wrong answer, 1 model error, 0 rules broken |

## 7. Engineering (10 points)

| Requirement | Status | Evidence |
|---|---|---|
| Public repository, live link, CI | Verified in production | CI green on `d0e63cb` |
| No secrets in the repository | Verified locally | 24 Dec: whole Git history scanned for keys, tokens and database passwords. None |
| README, ARCHITECTURE with a diagram, SECURITY | Verified in production | On GitHub in `d0e63cb` |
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
| Voice | Blocked | Needs a real microphone, Chrome and Priyam: [VOICE_TEST.md](VOICE_TEST.md). Messages and settings are tested with a stand-in |
| Hinglish and Hindi | Verified in production | Hindi search live. 24 Dec, `d0e63cb`: three Hinglish messages answered in Hinglish, all inside the profile and the price |
| Group orders | Verified in production | 24 Dec, two throwaway users: 401 without login, 404 for a wrong code, own menus, live updates, a friend cannot change the host's dish or close the group |
| Time of day and weather | Verified in production | 24 Dec: Bengaluru 24°C, Delhi 20°C, Chennai 29°C, from Open-Meteo. No invented weather when it is down: tested locally |

## 10. Walkthrough (half of the final score)

| Requirement | Status | Evidence |
|---|---|---|
| Spoken script for 20 minutes, three pitches, plan for failures | Verified locally | `DEMO_SCRIPT.md` |
| 37 questions with answers | Verified locally | `WALKTHROUGH_QA.md` |
| Priyam can explain it without notes | Blocked | Two practice interviews. Nobody can do this for him |
