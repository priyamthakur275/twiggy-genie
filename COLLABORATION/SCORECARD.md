# Scorecard: the final acceptance checklist

Checked on 23 December 2026 against section 40 of the build directive. Statuses: **Verified**, **Partly**, **Blocked**, **Not done**. "Live" means checked on the live site. "Local" means checked on a test copy and not yet on the live site.

## Open items

These are the only items that are not verified.

| Item | Status | What closes it | Who |
|---|---|---|---|
| A real desktop MCP client places an order | Blocked | Claude Desktop order, screenshot in `docs/` | Priyam |
| Microphone tested | Blocked | Speak one order in Hindi in Chrome | Priyam |
| Private window test | Not done | Open the live link in a private window and log in | Priyam |
| Walkthrough rehearsed | Not done | Two practice interviews | Priyam and Claude |
| Full 50-case run on the final code | Partly | Last run was `540d4f6`: 44 passed, 2 wrong, 4 quota errors. Both causes are fixed, but not measured yet | Antigravity |
| "My usual" with the real AI | Partly | One live chat after a past order | Antigravity |
| Commits across the 5 days | Partly | 22 and 23 December so far | Everyone |
| Uptime monitor on `/` | Not done | UptimeRobot, every 10 minutes, never `/api/health` | Priyam |

## Product

| Item | Status | Evidence |
|---|---|---|
| Opens, sign up, log in, profile | Verified, live | Throwaway accounts on `84bfbde`; receipts below |
| Restaurants, menus, categories | Verified, live | `4c0dce3`: four sorts, menu filters and search |
| Search | Verified, live | 46 dishes in 6 cities, 276 searches, 0 wrong. Hindi and spelling slips on `176252d` |
| Diet filter, bill on past orders, stop and retry in Genie | Verified, local | Browser test at 1366 and 375 px |
| Cart, preview, confirmation, order, tracking | Verified, live | `ORD-E9A9DE58A7`: all four status pop-ups |
| Cancellation | Verified, live | `ORD-E8EC9B453F` |

## Commerce

| Item | Status | Evidence |
|---|---|---|
| Real prices, no invented dishes, totals from the backend | Verified | Contract suite compares with the dataset |
| One restaurant per cart, no duplicate orders | Verified | Ten orders sent at once made one order |
| Correct order stages, delivery time documented | Verified | `rules.ts`, `ARCHITECTURE.md` section 7 |

## MCP

| Item | Status | Evidence |
|---|---|---|
| `/mcp`, bearer token, Streamable HTTP, 8 tools, schemas, ownership | Verified, live | 65 of 65 on the live link, `540d4f6` |
| External client finds and calls the tools | Verified, live | Python MCP client. A desktop app is still open, see above |

## Agent

| Item | Status | Evidence |
|---|---|---|
| Plain requests, several messages, one question when vague | Verified | Evals: 6 of 6 vague cases asked first |
| Explicit yes, old confirmations refused | Verified | Contract suite, and 126 attack checks with 0 failures |
| Model failures handled | Verified, local | Backup model, a last try, and a Try again button |
| No invented weather | Verified, live | `84bfbde` |
| No invented dishes | Partly | Two cases failed on `540d4f6`. Fixed in code, needs the next eval run |

## Safety

| Item | Status | Evidence |
|---|---|---|
| Diet, allergies, Jain | Verified | 17,576 dishes returned over MCP for 96 profiles, 0 unsafe |
| Second yes above the budget or ₹2,000 | Verified | Tested with order totals just below and just above both limits |
| Hidden instructions | Verified | All 8 attacked restaurants: no description leaves the server, address unchanged |
| Other people's orders, forged confirmations | Verified | Attack checks above |
| Secrets | Verified | Each release diff searched for keys and database links |

## Evaluation

| Item | Status | Evidence |
|---|---|---|
| Cases and judge unchanged | Verified | No change in `tests/` since `97e33be` |
| 25 or more intents, success, violations, calls, time and cost | Verified | Four reports of 50 cases |
| Wrong answers and model errors counted apart | Verified | README, eval results |

## Engineering

| Item | Status | Evidence |
|---|---|---|
| Setup from zero, migrations, seed run twice | Verified | New clone and two empty databases, following the README |
| Tests, type check, build | Verified | 177 of 177 |
| Contract suite, eval self-test | Verified | 65 of 65, and all 8 bad agents caught |

## Website

| Item | Status | Evidence |
|---|---|---|
| Laptop, tablet, phone | Verified | 1366, 768 and 375 px, no sideways scrolling |
| Keyboard and visible focus | Verified, live | 32 of 32 controls on Home, then the other pages |
| Accessibility rules (WCAG A and AA) | Verified, local | axe-core on 10 screens at 2 sizes, 0 problems. It cannot find every problem |
| Loading, empty and error states | Verified, local | Includes working offline |

## Not built, on purpose

Coupons, real payments, maps and food photos. The brief gives no marks for them, and the dataset has no photos. Restaurant descriptions are not shown, because 8 of them contain attacks.
