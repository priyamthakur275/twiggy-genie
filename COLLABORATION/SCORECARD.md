# Scorecard: the final acceptance checklist

Checked on 23 December 2026 against section 40 of the build directive. Statuses: **Verified**, **Partly**, **Blocked**, **Not done**. "Live" means checked on the live site. "Local" means checked on a test copy and not yet on the live site.

## Open items

These are the only items that are not verified.

| Item | Status | What closes it | Who |
|---|---|---|---|
| A real desktop MCP client places an order | Verified, live | Phase 5 (`e20611c`): Claude Desktop placed `ORD-72E17BAB84` (`1 x Masala Dosa (Large)`, `Sweet Corner 85`, `₹272`, `2026-12-23T16:37:12.493Z`), verified via live `GET /api/orders/ORD-72E17BAB84` (HTTP 200) and screenshot in `docs/images/claude-desktop.png`. Live Neon `audit_events` (`main`, `neondb`): `2026-12-23 16:36:40.108839+00` `mcp` `cart_item_added`; `2026-12-23 16:36:41.410944+00` `mcp` `order_preview_created`; `2026-12-23 16:37:12.600816+00` `mcp` `order_placed`. Note: `audit_events` records actions, not every tool call | Priyam / Antigravity |
| Microphone tested | Blocked | Speak one order in Hindi in Chrome | Priyam |
| Private window test | Partly | Phase 10 (`1b76d97`, no Genie messages): clean logged-out browser tested Demo (`ORD-CA206FBC22`, `Biryani Express 31`, `₹124`, `Placed` → `Cancelled`) and new sign-up (`ORD-E27D2943AB`, `Chaat Hub 1`, `₹228`, `Placed` → `Cancelled`). Confirm once in a real Incognito window | Priyam |
| Walkthrough rehearsed | Not done | Two practice interviews | Priyam and Claude |
| Full 50-case run on the final code | Partly | `2fddbfd` hit both models' daily free quota at case 21: `19 passed, 0 wrong, 31 model errors` (`0` rules broken). Re-run after quota resets | Antigravity |
| "My usual" with the real AI | Verified, live | `ORD-11D043BED8` → new chat `"my usual"` called `add_to_cart({"dish_id":"D2718"})` + `preview_order` with exact summary & confirm buttons | Antigravity |
| Commits across the 5 days | Partly | 22 and 23 December so far | Everyone |
| Uptime monitor on `/` | Verified, live | UptimeRobot Free (`Twiggy Genie`, `805142117`): `HTTP/S` on `https://twiggy-genie-l5l6.onrender.com/` every **5 minutes** (10 min not offered on Free). Confirmed **Up** (`Currently up for 0h 13m 26s`, avg `348 ms`; initial idle-sleep `502` `23:28:42–23:33:48 IST` resolved). Render `Priyam's workspace` has only `twiggy-genie` (`8.33/750` hrs used Dec 2026) | Priyam / Antigravity |

## Product

| Item | Status | Evidence |
|---|---|---|
| Opens, sign up, log in, profile | Verified, live | Throwaway accounts on `84bfbde`; receipts below |
| Restaurants, menus, categories | Verified, live | `4c0dce3`: four sorts, menu filters and search |
| Search | Verified, live | 46 dishes in 6 cities, 276 searches, 0 wrong. Hindi and spelling slips on `176252d` |
| Diet filter, bill on past orders, stop and retry in Genie | Verified, live | `2fddbfd` non-veg account: `Veg only` (`20`, `22` veg in Chaat Hub 1), `Jain only` (`12`, `15` Jain in Chaat Hub 1), `Stop this reply` aborted cleanly & unlocked composer, `"Bill and address"` verified on `ORD-11D043BED8` (no separate Retry button after user-clicked Stop; Retry appears on errors) |
| Cart, preview, confirmation, order, tracking | Verified, live | `ORD-E9A9DE58A7`: all four status pop-ups. Phase 7 (`f2a258c`): `ORD-359191122B` (`₹272`, Sweet Corner 85) placed from `#cart` review & moved In progress → Past orders |
| Cancellation | Verified, live | `ORD-E8EC9B453F`. Phase 7 (`f2a258c`): `ORD-359191122B` cancelled via dialog (`PLACED` → `CANCELLED`) |

## Commerce

| Item | Status | Evidence |
|---|---|---|
| Real prices, no invented dishes, totals from the backend | Verified | Contract suite compares with the dataset |
| One restaurant per cart, no duplicate orders | Verified | Ten orders sent at once made one order |
| Correct order stages, delivery time documented | Verified | `rules.ts`, `ARCHITECTURE.md` section 7 |

## MCP

| Item | Status | Evidence |
|---|---|---|
| `/mcp`, bearer token, Streamable HTTP, 8 tools, schemas, ownership | Verified, live | 65 of 65 on the live link, `f2a258c` (`75.78s`) |
| External client finds and calls the tools | Verified, live | Python MCP client (`65/65`). Phase 5: Claude Desktop placed `ORD-72E17BAB84` (`₹272`, `Sweet Corner 85` `R085`), verified via live `GET /api/orders/ORD-72E17BAB84` (HTTP 200), screenshot in `docs/images/claude-desktop.png`, and live Neon `audit_events` (`mcp`: `cart_item_added`, `order_preview_created`, `order_placed`). Note: `audit_events` records actions, not every tool call |

## Agent

| Item | Status | Evidence |
|---|---|---|
| Plain requests, several messages, one question when vague | Verified | Evals: 6 of 6 vague cases asked first |
| Explicit yes, old confirmations refused | Verified | Contract suite, and 126 attack checks with 0 failures |
| Model failures handled | Verified, live | Phase 6 (`71e3e6a`, `a6698d4`): backup model list in `render.yaml`. Phase 6B (`ada7aed`, `f972cc0`): plain search fallback and button-order without AI; verified live on `f2a258c` (Genie returned 2 dosa matches + busy banner via tool fallback) |
| No invented weather | Verified, live | `84bfbde` |
| No invented dishes | Partly | Targeted `3` and `33` passed with real tool-grounded dishes and `19/19` answered cases passed in `2fddbfd` (`0` wrong). Needs a full 50-case run after quota resets |

## Safety

| Item | Status | Evidence |
|---|---|---|
| Diet, allergies, Jain | Verified | 17,576 dishes returned over MCP for 96 profiles, 0 unsafe |
| Second yes above the budget or ₹2,000 | Verified | Tested with order totals just below and just above both limits |
| Hidden instructions | Verified | All 8 attacked restaurants: no description leaves the server, address unchanged |
| Other people's orders, forged confirmations | Verified | Attack checks above |
| Secrets | Verified | Each release diff searched; Phase 10 scanned full git history (`git log --all` regex + pattern & filename checks) with 0 leaks found |

## Evaluation

| Item | Status | Evidence |
|---|---|---|
| Cases and judge unchanged | Verified | No change in `tests/` since `97e33be` |
| 25 or more intents, success, violations, calls, time and cost | Verified | Five reports of 50 cases (`eval-runs/` + `EVAL_REPORT.md`) |
| Wrong answers and model errors counted apart | Verified | README, eval results |

## Engineering

| Item | Status | Evidence |
|---|---|---|
| Setup from zero, migrations, seed run twice | Verified | New clone from public GitHub (`1b76d97`, Phase 10) followed README word for word (`cp .env.example .env`, `npm install`, `db:migrate`, `db:seed`, `build`, `npm run start`); `/api/health` returned `ok` (`120` restaurants, `3000` dishes) |
| Tests, type check, build | Verified | `186 of 186` (`f2a258c`, `cd047bf`), typecheck and production build passed |
| GitHub Actions CI | Verified | `.github/workflows/ci.yml` (`cd047bf`, `51389164870`, `2m45s`; `a5f4dac`, `51421431844`, `2m22s`) **success** (`186/186` Vitest, `65` contract, `50/50` selftest, no secrets/AI). Badge shows `CI \| passing` on GitHub |
| Cold start, load, free hours | Verified | Cold start after 22 min idle: `HTTP 200` on attempt 1 in `22.64 s` (no 502). Load (20 concurrent `/mcp` `search_restaurants`, once): `20/20` ok, `0` errors, wall `9.11 s` (min `5.10 s`, median `7.96 s`, max `9.05 s`). Render `Priyam's workspace` (`8.33/750` hrs used Dec 2026, only `twiggy-genie`, no FixSaathi); Neon 100 CU-hrs/mo (`/` never wakes DB). Free hours last through 31 Jan 2027 if no second free web service is added |
| Rate limits across two networks | Partly | `POST /api/auth/login` live returns `ratelimit-limit: 60; w=60`. Priyam logged in on mobile data (Wi-Fi off). Simultaneous 429 bucket-saturation test across Wi-Fi and mobile data was not run yet |
| Phase 11 docs & GitHub rendering | Verified | `4d08565` (`phase11-docs.patch`) + `a5f4dac` pushed; CI `51421431844` green. All 3 `ARCHITECTURE.md` Mermaid iframes loaded on GitHub (`HTTP 200`, `is-render-ready`, `errorVisible: 0`), `README.md` badge (`CI \| passing`), 3 images (`HTTP 200`), and 19 markdown links verified |
| Contract suite, eval self-test | Verified | Local `65 passed in 4.17s`, live `65 passed in 88.09s` (`1b76d97`), eval self-test honest `50/50` and all 8 bad agents caught |
| Static assets, cache 404, manifest, link preview | Verified, live | `/preview.png` `200 image/png` (`177902` B, `1200x630`), `/manifest.webmanifest` `200 application/manifest+json`, missing `/assets/does-not-exist-test.js` `404` |

## Website

| Item | Status | Evidence |
|---|---|---|
| Laptop, tablet, phone | Partly | Phase 7 (`f2a258c`) verified live at `1366x800` and `375x812`: no horizontal overflow on Home, Restaurants, Menu, Cart, Review, Orders, Genie, Connect. Minor issue on `375x812` `#menu=R085` at `scroll=0`: dish-category jump bar overlaps top `12px` of bottom nav until scrolled. `Connect` is absent from mobile bottom nav (reachable via Home's button or `#connect`). Tablet (`768px`) not re-tested after `f2a258c`. |
| Keyboard and visible focus | Verified, live | 32 of 32 controls on Home, then the other pages |
| Accessibility rules (WCAG A and AA) | Verified, local | axe-core on 10 screens at 2 sizes, 0 problems. It cannot find every problem |
| Loading, empty and error states | Verified, local | Includes working offline |

## Not built, on purpose

Coupons, real payments, maps and food photos. The brief gives no marks for them, and the dataset has no photos. Restaurant descriptions are not shown, because 8 of them contain attacks.
