# Phase 0 audit and conflict matrix

By Claude, 23 Dec 2026, at commit `97e33be`. "Checked" means Claude ran it. Other results name who ran them.

## 1. Baseline

| Item | State |
|---|---|
| Branch and commit | `main` at `97e33be`, same as GitHub |
| Uncommitted | 6 files of small fixes by Claude (F-46 to F-48, cart wording, shorter replies) |
| Live site | Opens, with the new design. Checked 23 Dec: demo login, one Hinglish request, cart, order, and one pushed status change |
| App | One Express server: REST API, `/mcp`, Genie chat and the React site. PostgreSQL on Neon, hosted on Render Free |
| Tests with the fixes | Typecheck, build, 147 tests, 65 contract tests and the eval self-test pass. Checked |
| Contract suite on the live site | 65 of 65 on the older `4c492e3`. Run by Antigravity, not repeated since |
| Real-model evals | 47 of 50, 2 failed, 1 quota error, 0 constraint violations. Run by Antigravity, conversations read by Claude |

## 2. Dataset

Checked from the original files: 120 restaurants, 3,000 dishes, 40 intents, 20 restaurants in each of 6 cities.
No duplicate ids, missing values, orphan dishes or bad prices. JSON and CSV have the same ids in the same order.
9 restaurants are closed. Every `egg` dish lists the egg allergen, and every Jain-friendly dish is `veg`.
Injected text is in exactly R007, R023, R041, R058, R077, R096, R111 and R118. No dish name has any.

## 3. Conflict matrix

`docs/BRIEF.md` comes first, then the original directive, then the clean-room directive.

| # | Conflict | Decision |
|---|---|---|
| C-01 | The clean-room directive asks for a rebuild. The original says not to rebuild working features. The clean-room text also says not to replace production close to the deadline | Work on an isolated `rebuild/clean-room` branch. Keep each module that passes its checks, and rebuild only what fails. `main` and the live site stay as they are |
| C-02 | Order stages "Placed, Confirmed, Preparing" against the brief's `PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED` | The brief's names |
| C-03 | The brief's page says 27 Dec, the rules page said 26 Dec | **Unresolved.** Plan for 26 Dec. Priyam to ask the organisers |
| C-04 | The judge must not change. Claude made it stricter on 22 Dec, before this rule | Kept, because it only finds more faults: invented dishes and searches that never ran. No change since. Tell the evaluator if asked |
| C-05 | Dish descriptions and dish availability are requested. The dataset has neither | Not invented. Availability is the restaurant's `is_open` |
| C-06 | "Unknown allergen data" must be shown. The dataset lists allergens for every dish | The app says "no listed peanut", never "peanut free" |
| C-07 | Fees and taxes "where applicable". The brief and dataset define none | None are charged, and the cart says so |
| C-08 | Use "completed" orders for "my usual". The code uses orders that were not cancelled | Kept. A placed order already shows the preference |
| C-09 | `AGENTS.md` says Antigravity builds the app. Both directives tell Claude to build too | Claude builds in the isolated branch. Antigravity reviews, merges and pushes |
| C-10 | Task board status names differ between the directives | Keep the names in use. No information is lost |

## 4. Keep, change or rebuild

| Part | Decision | Reason |
|---|---|---|
| Database, seed, auth, commerce rules | Keep | Tests and contract suite pass |
| MCP server | Keep | 65 of 65 contract tests. A real desktop client is still to be shown |
| Confirmation gate | Keep | Forged, expired, reused, stale and simultaneous requests are tested |
| Genie agent | Changed | Wrong reply language, long lists, 20 s wait (F-46 to F-48) |
| Website | Changed | Cuisine buttons added. Group order screen added |
| Group orders | Built new | It was the only brief item with no code |

## 5. Score sheet

| Area | Points | State | Missing evidence |
|---|---:|---|---|
| Auth and data | 10 | Verified by tests | |
| Commerce API | 15 | Verified by tests | |
| MCP server | 20 | Partly verified | Claude Desktop or Cursor connected to the live link |
| Agent quality | 20 | Partly verified | Repeat the evals after F-46 to F-48 |
| Guardrails | 15 | Verified by tests | |
| Evals | 10 | Partly verified | The backup model has never answered in a full run |
| Engineering | 10 | Partly verified | Fresh-clone setup, live check of the latest commit |
| Bonus | 30 | Partly verified | Voice needs a real microphone. Group orders are not live yet |

## 6. Risks

- Free Gemini quota can run out while the evaluators test the live link.
- Render Free sleeps without a monitor. A month of staying awake uses almost all of the account's 750 free hours.
- Group order updates are sent from the server's memory. That works for one server, which is what runs. More servers would need a shared channel.

## 7. Next 10 tasks

1. Merge and deploy the small fixes. 2. Review, merge and deploy group orders. 3. Repeat the 50 evals with fresh quota.
4. Connect a real MCP client. 5. Contract suite on the live link again. 6. Voice with a real microphone.
7. Keyboard-only pass on every screen. 8. Fresh-clone setup test. 9. Final document check. 10. Walkthrough practice.

## 8. Manual actions for Priyam

- Create the UptimeRobot monitor on `/`, after checking whether another Render service still needs free hours.
- Connect Claude Desktop or Cursor and save the screenshot in `docs/`.
- Try voice with a real microphone.
- Ask the organisers about the deadline.

---

# Second audit, 24 December 2026, on `bb829d2`

Two questions were still open when this audit was reported. Both were answered with experiments, and no code was changed for them.

## 1. Why the menu page scores 0.135 for layout shift on small phones

**Status: cause proven locally. Not fixed yet.**

Measured in Chrome at 360 × 740 on the local production build, on `#menu=R085`.

- The grey loading box and the menu header are both the second `div` in the same section. React therefore keeps the same box and only changes its content and class (`MenuPanel.tsx`, `role="status"` with the class `working`).
- That class has an endless fading animation. When the box loses it, Chrome counts the box as moved from the top of the page, 0 → 132 px. On the screen it really moves from 136 to 132 px, which is 4 px.

| Experiment, 4 runs each | Layout shift |
|---|---|
| Code as it is | 0.1353 |
| Same code, animation switched off | 0.0047 |
| Loading box given its own `key`, in a throwaway copy | 0.0007 |

So the number is mostly a measuring effect of one reused, animated box. The fix is one `key`. It waits for the visual phase.

## 2. What the server does with a request from a foreign website

**Status: tested on the local production build (`NODE_ENV=production`). On the live site only partly.**

| Request | Answer |
|---|---|
| `/mcp` or `/api/*` with `Origin: https://evil.example`, even with a valid token | 403 `CORS_FORBIDDEN`, no CORS header |
| Preflight from a foreign origin | 403 |
| `Origin: null`, and a lookalike of our own host name | 403 |
| Adding to a cart from a foreign origin with a valid token | 403, and the cart stayed empty |
| No `Origin` header, as from Claude Desktop, with a valid token | 200 |
| Our own origin | 200 |

Live: from a page on `https://example.com`, Chrome could not read any of four addresses of the live site. That shows that a website cannot use it from a browser. The exact 403 was not seen live, because the browser hides it.

This is not a login. Every request still needs a valid token.
