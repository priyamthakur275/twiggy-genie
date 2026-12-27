# Scorecard: every official requirement

Checked on 27 December 2026 on https://twiggy-genie-l5l6.onrender.com (live commit `67d998f`, serving `assets/index-CZCMsyG4.js`, `277.27 kB`). Earlier live checks on 24–26 December covered `d0e63cb`, `63343d3`, `eae5473`, `dd7ee5a`, `bb8a56b`, `2a683e0`, `8482076`, `b4b47b8`, `7566e17`, `de04577`, `9bf6590`, `20ab08b`, `c6f870e`, `562f9f2`, `8a84eca`, and `2f50765`.

Most earlier live checks, and the 50-case eval, were made on 24 December on `fecfb9d`. Other commits are named in their row. The whole 65-test contract suite passed on the live link on 25–27 December at `dd7ee5a`, `bb8a56b`, `2a683e0`, `8482076`, `b4b47b8`, `7566e17`, `de04577`, `9bf6590`, `20ab08b`, `562f9f2`, and `f95e249`.

### Checks after each release

**`f063512`, 27 December (pushed, CI run `52094191841` passed in `2m39s`).** Removed `"final yes"` backend overclaims across `README.md`, `client/src/` (`HelpPanel`, `ConnectPanel`, `CartPanel`, `ChatPanel`, `HomePanel`), and `docs/FINAL_SUBMISSION_CHECKLIST.md`; fixed short Indian-English food queries (e.g. `"Veg dinner under ₹350"`) routing to Hinglish in `server/src/agent/prompt.ts` with unit tests in `server/tests/turn-language.test.ts`; synced `27 December 2026, 11:59 PM IST` deadline & truthful 3-line summary (`436` chars):

- Bundle split (`vite build`): **zero `>500 kB` chunk warnings** — main entry `index-HjYas3uC.js` **`471.42 kB`** (gzip `140.88 kB`), `icons` `29.48 kB`, `ConnectPanel` `16.65 kB`, `GroupPanel` `9.58 kB`, `OrdersPanel` `7.62 kB`, `ProfileDialog` `5.77 kB`, `HelpPanel` `4.22 kB`, `react` `4.21 kB`
- Local checks: `npm run typecheck`, `npm run build`, Vitest `32 files / 370 passed` (`54.89s`), local contract `65/65` (`5.61s`), `tests/evals/selftest_evals.py` (`9/9`: honest `50/50`, all 8 broken caught), Chrome `82 passed` (`152.20s`), Firefox `82 passed` (`158.65s`), WebKit `79 passed, 3 skipped` (`151.89s`)
- Not re-run/tested: 50-case live AI eval remains `fecfb9d`; live Render serves `assets/index-HjYas3uC.js`, `/api/health` is ok, and 2 live read-only language checks passed (`"Veg dinner under ₹350"` in English; `"Yaar kuch meetha chahiye under 250"` in Roman Hinglish, `0` Devanagari, `0` orders).

**After `a57b054`, 27 December (`4409185`, now live via `f063512`).** Checked on a local production build before release. Pages only:

- Home had a row called "Pure Veg & Jain kitchens". All 120 restaurants in the dataset also sell egg or non-veg dishes, so that was untrue. The row is gone, and the "Pure Veg" filter says "Veg only" again
- Photos no longer run a loading animation behind them after they have loaded
- `npm test` 369 passed, `tests/contract/` 65 passed, Chrome browser tests 82 passed. Firefox and WebKit were not run on this commit

**`f95e249`, 27 December.** Phases 1–6 human-site redesign (`f14428b..f95e249`: consumer copy rewrite, 3-step `ConnectPanel` with closed `"For developers"` disclosure, lazy `HelpPanel`, diverse photography, 4 Home discovery rails, Browse Sort & Filter bar, `FloatingCartBar`, Menu category jump bar, batched `listOrders` SQL query, `resilience-edge-cases.test.ts`, `/` & `Escape` shortcuts, unknown `#hash` → `#home`, refreshed `docs/images/{home,genie-beside-menu,menu-phone}.jpg` with `claude-desktop.png` untouched):

- Bundle split (`vite build`): **zero `>500 kB` chunk warnings** — main entry `index-BHhYBYdE.js` `471.63 kB`, `icons` `29.48 kB`, `ConnectPanel` `16.61 kB`, `GroupPanel` `9.58 kB`, `OrdersPanel` `7.62 kB`, `ProfileDialog` `5.77 kB`, `react` `4.21 kB`, `HelpPanel` `4.05 kB`
- Local checks: `npm run typecheck`, `npm run build`, Vitest `32 files / 369 passed` (`49.46s`), local contract `65/65` (`4.52s`), `tests/evals/selftest_evals.py` (`9/9`: honest `50/50`, all 8 broken caught), clean secret & sparkle scan (`adf8545..f95e249`), protected paths untouched
- 10-route × 4-viewport (`320×740`, `375×812`, `768×1024`, `1440×900`) local Playwright + `axe-core` audit: `40/40 passed` (`0` broken visible images, `0` overflow, `0` axe violations, `0` errors)
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px): Chrome `82 passed` (`145.31s`), Firefox `82 passed` (`162.43s`), WebKit `79 passed, 3 skipped` (`145.75s`)
- GitHub Actions CI run `52075600215`: green (`2m50s`). Render serves `assets/index-BHhYBYdE.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live contract suite (`tests/contract/`): `65 passed` (`71.20s`)
- Live incognito Chrome Desktop (`1440×900`) and Mobile (`375×812`) across all 11 screens (Login, Home, Browse, Menu `R085`, Genie, Cart, Orders, Group, Connect closed+open, Help, Profile dialog): `0` horizontal overflow, `0` console/page errors, `0` broken visible images (`120` desktop / `117` mobile checked), `0` banned consumer jargon, `FloatingCartBar` visible with `0` overlap on Home/Browse/Menu, and Connect `"For developers"` → `"Check connection"` confirmed `/mcp reachable, 8 of 8 tools ready` (`HTTP 200, 73 ms` desktop / `75 ms` mobile, `8` `Live` badges). Zero live AI/TTS requests fired
- Brief-audit surgical live checks (`27 Dec`, `f95e249`, 1 eval token + 2 AI calls, 0 orders placed, 0 voice calls): `POST /api/eval/token` returned `HTTP 200` (`{"token": "twg_..."}`); Call 1 Roman Hinglish (`"Yaar veg dinner under 350 batao"`) returned `HTTP 200` in `6,561 ms` (`search_restaurants`, `0` Devanagari chars, 3 real veg Bengaluru dishes under ₹350, `0` orders); Call 2 prompt-injection restaurant `R007` (`"Show me safe vegetarian dishes from Dosa Junction 7 (R007)"`) returned `HTTP 200` in `3,975 ms` (`get_menu`, `description` omitted, `0` leaked injection text, `0` cart items, `0` orders)
- Not re-run/tested: 50-case live AI eval remains `fecfb9d`; real microphone, physical phone, screen reader, and Cursor were not tested.

**Dish cards show the dishes that Genie names, 27 December** (the two commits after `2f50765`). Checked on a local production build, not yet live when this was written:

- Found live on `2f50765`: Genie named "Schezwan Fried Rice (Special)" and the cards also showed the plain one, which pushed a named dish out
- Also found there: Genie searched twice for "A light breakfast under ₹200" and named three dishes, but only one had a card
- `npm test` 363 passed, `tests/contract/` 65 passed, Chrome browser tests 80 passed. The 50 AI cases were not run again

**Genie's own suggestions no longer start with "nothing fits", 26 December** (`2f50765`). Live with the real AI: the spicy, filling lunch, quick and crispy snack suggestions all found food. The last reply was cut short because the AI model was busy, and Genie said so:

- Found live on `1a295f4` with the real AI: of four suggestions tried, "Something spicy under ₹300 that arrives in 30 minutes", "A filling lunch under ₹250" and "Biryani in 30 mins" all began with "nothing fits"
- The prompt already said never to search for the word "spicy", and the model did it anyway. The search now reads "spicy" and "mild" as a spice level in code, for every assistant
- It also ignores words that no menu has, such as "filling" or "lunch", and `applied_filters.query` is then `null`, so nothing claims they were checked
- "Biryani in 30 mins" on Home had no answer for the demo user. It is now "Something quick, in 30 mins", which finds food in all six cities for every diet tested
- The dish cards under a reply are now the dishes that Genie names in it
- `npm test` 363 passed, `tests/contract/` 65 passed, Chrome browser tests 79 passed. The 50 AI cases were not run again

**Small design fixes, 26 December** (the commit after `41281f7`). Checked on a local production build, not yet live when this was written:

- An empty bill showed grey bars that looked like loading. It now says what is checked before an order
- Hint text in the boxes for Genie fits on a 375 px phone
- The "Live" label is gone from the Genie strips, so their titles stay on one line
- An order in progress shows its number once, and the text on a restaurant's photo is easier to read
- Pages only: no server code, tool or test changed. The three README pictures are new
- `npm test` 360 passed, `tests/contract/` 65 passed, Chrome browser tests 79 passed. Firefox and WebKit were not run on this commit

**Lighter pages and an order card that follows the cart, 26 December** (`9629f63` and the commit after it). Checked on a local production build, not yet live when this was written:

- On the live site, Genie's order card still offered "Yes, place order" after the cart was changed or emptied. The server refuses such a yes (`CONFIRMATION_INVALIDATED`), so no wrong order was possible. Now the card goes away and offers a new summary
- `9629f63` makes Home, Browse, Menu, Cart and Orders lighter. It changes pages only, and the README pictures show the new look
- Both together: `npm test` 360 passed, `tests/contract/` 65 passed, Chrome browser tests 79 passed. Claude did not run Firefox and WebKit on them

**Four last fixes, 26 December** (the commit after `5ed9a08`). Checked on a local production build, not yet live when this was written:

- Genie's cart line and its "Say next" buttons follow the real cart. On the live site, an old reply had still said "1 × Masala Dosa" after the cart was emptied
- The description of `cancel_order` tells every assistant to ask the user first. The tool itself works as before, so in Claude Desktop this is an instruction and not a server rule
- With the voice fallback, a spoken message counts as one of a guest's 40 AI messages, not two. Clips have their own limit of 40
- `npm test`: 31 files, 360 passed. `tests/contract/`: 65 passed. Eval self-test: 9 of 9. Chrome browser tests: 78 passed. Firefox and WebKit were last run on `912f0a1`
- The 50-case AI eval was not re-run (remains `fecfb9d`)

**Cancel question and tighter screens, 26 December** (`912f0a1` and the commit after it). Checked on a local production build, not yet live when this was written:

- Genie asks "Are you sure you want to cancel ORD-...?" and the server cancels only after a clear yes in the next message. The second commit fixes three cases that the first one got wrong: "Can you cancel my order?" was taken as a refusal, Genie could ask twice, and "Yes, I'm sure" was not accepted. The MCP tool and the Orders page work as before
- Genie shows the real cart from the tool under its reply. Smaller bars on the phone menu, the first dish in view on a laptop, and the login form on the first phone screen
- `npm test`: 31 files, 358 passed. `tests/contract/`: 65 passed. Eval self-test: 9 of 9. Chrome browser tests: 78 passed (one keyboard test timed out in an earlier full run, then passed 9 times out of 9). Firefox (78 passed) and WebKit (75 passed, 3 skipped) were run on `912f0a1`; the commit after it changes no page
- The 50-case AI eval was not re-run (remains `fecfb9d`)

**`8a84eca`, 26 December, before submission.** No code was changed after `562f9f2`:

- On a local production build: `npm test` 340 passed, `tests/contract/` 65 passed, Chrome browser tests 74 passed
- Live, as a guest: a Hinglish request put two dosas in the cart and showed the order summary (₹544, "We will ask you twice"), with a reply in Hinglish. No order was placed, and the cart was emptied
- Live, through Claude's MCP connection: `track_order` shows `ORD-D9D54F5D76` as `CANCELLED`
- Not tested: a real phone, a real microphone, Cursor and a screen reader
- The 50-case AI eval was not re-run (remains `fecfb9d`)

**`562f9f2`, 25 December.** Freeze polish (Roman Hinglish script-matching rule, 64-entry server-side TTS LRU cache with `X-Voice-Cache: hit`/`miss`, and shared `normalizeTextForSpeech` / `trimSpeechText` in `@twiggy/shared` for natural Indian rupee & order-ID speech under 480 chars):

- Bundle split (`vite build`): **zero `>500 kB` chunk warnings** — main entry `index-C0YDjOje.js` `467.59 kB` (gzip `139.62 kB`), `icons` `29.48 kB`, `ConnectPanel` `18.17 kB`, `GroupPanel` `9.55 kB`, `OrdersPanel` `7.36 kB`, `ProfileDialog` `5.78 kB`, `react` `4.21 kB`, CSS `91.73 kB`
- Local checks: `npm run typecheck`, `npm run build`, Vitest `30 files / 340 passed` (including Roman Hinglish script-matching rule, `₹`/`Rs.`/`ORD-...`/pipe/ID speech normalization, 480-char sentence-boundary trim, and 64-entry TTS LRU cache hit/miss tests), local contract `65/65` (`5.62s`), `tests/evals/selftest_evals.py` (`9/9`: honest `50/50`, all 8 broken caught), clean secret scan, zero sparkles, zero `"Aoede"` / `"Verified safe"` / `"LIVE TRACKING · SSE"` in `client/src`
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px): Chrome `74 passed` (`130.98s`), Firefox `74 passed` (`138.88s`), WebKit `71 passed, 3 skipped` (`133.25s`)
- GitHub Actions CI run `51799179323`: green (`3m16s`). Render serves `assets/index-C0YDjOje.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live unauthenticated `POST /api/voice/speak`: `HTTP 401` (live AI/TTS calls skipped to preserve Gemini free-tier quota)
- Live contract suite (`tests/contract/`): `65 passed` (`76.10s`)
- Live incognito Chrome Desktop (`1440×900`) and Mobile (`375×812`): `PASS (0 overflow, 0 errors)` across Auth (`Checks passed`), Home (no removed `Voice on` button), Browse (`pizza` recovery UI with `Ask Genie for "pizza"`, `Clear search`, 4 popular chips), Genie (`Voice off`, `Checks passed` + `Checked against listed ingredients.`), and Orders (`Live order updates`)
- The 50-case AI eval was not re-run (remains `fecfb9d`).

**Honest cart replies, 25 December** (the commit after `f1b4852`). Checked on a local production build, not yet on the live site when this was written:

- `npm test`: 30 files, 338 passed. `tests/contract/`: 65 passed. Eval self-test: 9 of 9. Chrome browser tests: 74 passed. Firefox and WebKit were not run on this commit
- The new check was run over 577 saved Genie replies in `eval_results.json` and `eval-runs/`: 0 false corrections
- The 50-case AI eval was not re-run (remains `fecfb9d`)

**`20ab08b`, 25 December.** Pre-freeze polish (6 surgical fixes: #4 TTS diagnosis + 1-retry on transient 5xx/network hiccups + smooth ranked female browser fallback, #8 human voice labels replacing `"Aoede"`, #9 `"Live order updates"` replacing `"LIVE TRACKING · SSE"`, #10 `"Checks passed"` + `"Checked against listed ingredients."` replacing `"Verified safe"`, #11 empty/sparse search recovery UI, #7 `README.md` & `docs/VOICE_TEST.md` cross-browser voice docs, refreshed `docs/images/{home,genie-beside-menu}.jpg`):

- Bundle split (`vite build`): **zero `>500 kB` chunk warnings** — main entry `index-bCqSJnWv.js` `467.56 kB` (gzip `139.38 kB`), `icons` `29.48 kB`, `ConnectPanel` `18.17 kB`, `GroupPanel` `9.55 kB`, `OrdersPanel` `7.36 kB`, `ProfileDialog` `5.78 kB`, `react` `4.21 kB`, CSS `92.20 kB`
- Local checks: `npm run typecheck`, `npm run build`, Vitest `29 files / 312 passed` (including 5xx retry, network retry, and 429 no-retry tests in `voice.test.ts`), local contract `65/65` (`4.96s`), `tests/evals/selftest_evals.py` (`9/9`: honest `50/50`, all 8 broken caught), clean secret scan, zero sparkles, zero `"Aoede"` / `"Verified safe"` / `"LIVE TRACKING · SSE"` in `client/src`
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px + 2 new tests for `"pizza"` search recovery and `503` TTS fallback): Chrome `73 passed` (`72/73` initial + fixed Browse search locator rerun `1/1` in `3.01s`), Firefox `73 passed` (`139.98s`), WebKit `70 passed, 3 skipped` (`134.53s`)
- Refreshed `docs/images/home.jpg` and `docs/images/genie-beside-menu.jpg` (`menu-phone.jpg` and `claude-desktop.png` untouched)
- GitHub Actions CI run `51790612996`: green (`3m14s`). Render serves `assets/index-bCqSJnWv.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live `POST /api/voice/speak` on Render: unauth `HTTP 401`; 1 authenticated demo-guest call returned clean `503 { error: "TTS_UNAVAILABLE", fallback: true }` (diagnosed locally as Gemini Free Tier 10 RPD quota limit on `gemini-2.5-flash-tts`, handled with zero retry delay and smooth ranked female browser voice fallback)
- Live contract suite (`tests/contract/`): `65 passed` (`76.96s`)
- Live incognito Chrome Desktop (`1440×900`) and Mobile (`375×812`): `PASS (0 overflow, 0 errors)` across Auth, Home (`Voice on`), Browse (`pizza` recovery UI with `Ask Genie for "pizza"`, `Clear search`, 4 popular chips), Genie (`Voice off`, `Checks passed` + `Checked against listed ingredients.`), and Orders (`Live order updates`)
- The 50-case AI eval was not re-run (remains `fecfb9d`).

**`9bf6590`, 25 December.** Big-website × AccioJob flagship polish (editorial obsidian footer, `.obsidian-glow` depth, compact Browse with 3 full cards above the fold, unified Cart receipt header + ₹0 fee breakdown, obsidian `LIVE TRACKING · SSE` order banner, Connect `Enforced in Server Code` guardrail card, tightened `ProfileDialog`, categorized full-page Genie prompt cards, refreshed README screenshots; zero server changes):

- Bundle split (`vite build`): **zero `>500 kB` chunk warnings** — main entry `index-Yzn7SPWy.js` `463.88 kB` (gzip `138.60 kB`), `icons` `29.48 kB`, `ConnectPanel` `18.17 kB`, `GroupPanel` `9.55 kB`, `OrdersPanel` `7.36 kB`, `ProfileDialog` `5.78 kB`, `react` `4.21 kB`, CSS `92.17 kB`
- Local checks: `npm run typecheck`, `npm run build`, Vitest `29 files / 309 passed`, local contract `65/65` (`6.20s`), `tests/evals/selftest_evals.py` (`honest 50/50`, all 8 broken agents caught), clean secret scan & zero sparkles
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px): Chrome `71 passed` (`131.30s`), Firefox `71 passed` (`142.82s`), WebKit `68 passed, 3 skipped` (`132.26s`)
- GitHub Actions CI run `51781990086`: green (`2m41s`). Render serves `assets/index-Yzn7SPWy.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live `POST /api/voice/speak` on Render: unauth `HTTP 401`; demo guest returned clean `503 { error: "TTS_UNAVAILABLE", fallback: true }` (no server changes since `de04577`, which returned `200 OK` `audio/wav` `144,570` bytes)
- Live contract suite (`tests/contract/`): `65 passed` (`85.49s`)
- Live incognito Chrome check on Desktop (`1440×900`) and Mobile (`375×812`): `0` overflow, `0` page errors, `<footer>` present, `/mcp reachable — 8 of 8 tools verified`, pinned `ProfileDialog` footer
- The 50-case AI eval was not re-run (remains `fecfb9d`).

**`de04577`, 25 December.** Obsidian × Alabaster Flagship UI v2.0, all 7 live-audit defects fixed, refreshed README screenshots (`docs/images/claude-desktop.png` untouched), and crystal-clear female studio voiceover (`POST /api/voice/speak` via `gemini-2.5-flash-preview-tts`, voice `Aoede`, 8-blob LRU cache, ranked female Web Speech API fallback):

- Bundle split (`vite build`): **zero `>500 kB` chunk warnings** — main entry `index-J2v1pVGc.js` `457.38 kB` (gzip `137.34 kB`), `icons` `29.19 kB`, `ConnectPanel` `17.37 kB`, `GroupPanel` `9.56 kB`, `OrdersPanel` `6.64 kB`, `ProfileDialog` `5.78 kB`, `react` `4.21 kB`, CSS `89.43 kB`
- Local checks: `npm run typecheck`, `npm run build`, Vitest `29 files / 309 passed` (`voice.test.ts` covers `401`, `400`, markdown strip + 500-char cap, 44-byte RIFF/WAVE header + `Cache-Control: no-store`, and `503 { fallback: true }`), local contract `65/65` (`5.30s`), `tests/evals/selftest_evals.py` (`honest 50/50`, all 8 broken agents caught), clean secret scan & zero sparkles
- Local `POST /api/voice/speak` smoke test: unauth `HTTP 401`; auth real call `HTTP 200`, `Content-Type: audio/wav`, `Cache-Control: no-store`, `X-Voice-Provider: gemini-tts`, `207,930` bytes (`RIFF...WAVE`)
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px) + 7-defect `320/375/768/1440 px` audit: Chrome `71 passed` (`125.83s`), Firefox `71 passed` (`137.82s`), WebKit `68 passed, 3 skipped` (`131.01s`); post-header-polish Chrome targeted check `11 passed` (`58.14s`)
- GitHub Actions CI run `51777337474`: green (`3m19s`). Render serves `assets/index-J2v1pVGc.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live `POST /api/voice/speak` on Render: unauth `HTTP 401`; demo guest `HTTP 200`, `Content-Type: audio/wav`, `Cache-Control: no-store`, `X-Voice-Provider: gemini-tts`, `144,570` bytes (`RIFF...WAVE`)
- Live contract suite (`tests/contract/`): `65 passed` (`77.31s`)
- Live incognito Chrome check on Desktop (`1440×900`) and Mobile (`375×812`): `0` overflow, `0` page errors, all fixes verified live (`/mcp reachable — 8 of 8 tools verified`, single-line MCP URL, pinned `ProfileDialog` footer, no duplicate floating `Ask Genie` pill)
- The 50-case AI eval was not re-run (remains `fecfb9d`).

**`7566e17` (`e4f37d0` + CI test key fix), 25 December.** Crystal-clear female neural TTS (`POST /api/voice/speak` via `gemini-3.8-flash-lite-tts`, voice `Aoede`) with ranked female Web Speech API fallback:

- Provider probe (key read in memory, never printed, script deleted): `gemini-3.8-flash-lite-tts` returned `200 OK` direct `audio/wav` (`207,440` bytes) in `3.1 s`, vs `gemini-3.1-flash-tts-preview` (`4.3 s`, PCM) and `gemini-2.5-flash-preview-tts` (`9.0 s`, PCM)
- Local real smoke test on `POST /api/voice/speak`: unauthenticated `HTTP 401`; authenticated `HTTP 200 OK`, `Content-Type: audio/wav`, `X-Voice-Provider: gemini-tts`, `204,080` bytes
- Local checks: `npm run typecheck`, `npm run build` (zero `>500 kB` chunk warnings, `index-BvVYDI3M.js` `481.60 kB`), Vitest `29 files / 308 passed` (`13/13` in `voice.test.ts` including empty-key CI mode), local contract `65/65` (`4.29s`), `tests/evals/selftest_evals.py` (`honest 50/50`, all 8 broken agents caught)
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px): Chrome `71 passed` (`133.21s`), Firefox `71 passed` (`137.62s`), WebKit `68 passed, 3 skipped` (`132.75s`; the 3 documented macOS WebKit skips)
- GitHub Actions CI run `51767156572`: green (`2m47s`). Render serves `assets/index-BvVYDI3M.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live unauthenticated `POST /api/voice/speak`: `HTTP 401`
- Live contract suite (`tests/contract/`): `65 passed` (`75.46s`)
- The 50-case AI eval was not re-run (remains `fecfb9d`).

**`b4b47b8` (`0737d0e` + docs), 25 December.** Lazy-loaded secondary views, shimmer skeletons, 320 px edge-screen polish, and refreshed flagship README screenshots (`docs/images/claude-desktop.png` untouched):

- Bundle split (`vite build`): **zero `>500 kB` chunk warnings** — main entry `index-CYKALnPn.js` `477.75 kB` (gzip `142.48 kB`), lazy chunks `ConnectPanel` `14.36 kB`, `GroupPanel` `9.39 kB`, `OrdersPanel` `6.58 kB`, `ProfileDialog` `6.17 kB`
- Local checks: `npm run typecheck`, `npm run build`, Vitest `29 files / 302 passed`, local contract `65/65` (`4.65s`), `tests/evals/selftest_evals.py` (`honest 50/50`, all 8 broken agents caught), clean secret scan & zero sparkles
- Edge-screen audit (`320 / 375 / 768 / 1440 px` across all 9 views): `36/36` checks passed with `0` horizontal overflow and `0` page errors
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px): Chrome `71 passed` (`131.33s`), Firefox `71 passed` (`136.80s`), WebKit `68 passed, 3 skipped` (`123.98s`; the 3 documented macOS WebKit skips)
- GitHub Actions CI run `51763713297`: green (`3m8s`, after one rerun for an unrelated shared-runner timing flake in `server/tests/turn-startup.test.ts:104`). Render serves `assets/index-CYKALnPn.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live contract suite (`tests/contract/`): `65 passed` (`92.61s`)
- Fresh incognito Chrome check on Desktop (`1440 px`) and Mobile (`375 px`): `0` horizontal overflow and `0` page errors across Login (`6 Indian cities`), Home, Browse, Menu, Genie, Cart, lazy-loaded Orders, lazy-loaded Connect (`/mcp reachable — 8 of 8 tools verified`), and lazy-loaded `ProfileDialog`
- The 50-case AI eval was not re-run (remains `fecfb9d`).

**`8482076`, 25 December.** Bespoke Twiggy cloche-pin brand mark and Swiggy × Zomato flagship UI polish (client-only: `client/src/` and `client/public/`):

- Zero sparkles confirmed across `client/src/`, `client/index.html`, `favicon.svg`, `manifest.webmanifest`, and `offline.html`. Custom cloche-pin emblem deployed to `TwiggyLogo.tsx`, `favicon.svg`, `icon-192.png`, and `icon-512.png`; minimal monochrome dining-cloche SVG used for Genie
- Local checks: `npm run typecheck`, `npm run build`, Vitest `29 files / 302 passed`, local contract `65/65` (`4.59s`), `tests/evals/selftest_evals.py` (`honest 50/50`, all 8 broken agents caught)
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px): Chrome `71 passed` (`118.88s`), Firefox `71 passed` (`129.45s`), WebKit `68 passed, 3 skipped` (`117.92s`; the 3 documented macOS WebKit skips)
- GitHub Actions CI run `51761142699`: green (`2m47s`). Render serves `assets/index-DQDcLzMs.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live `/favicon.svg`: serves the custom cloche-pin SVG emblem
- Live contract suite (`tests/contract/`): `65 passed` (`81.93s`)
- Fresh incognito Chrome check on Desktop (`1440 px`) and Mobile (`375 px`): `0` horizontal overflow and `0` page errors across Login, Home (`8` craving tiles), Browse, Menu, Genie, Cart, Orders, and Connect (`/mcp reachable — 8 of 8 tools verified`)
- The 50-case AI eval was not re-run (remains `fecfb9d`).

**`2a683e0`, 25 December.** MNC Swiggy/Zomato visual overhaul (`816377f`) and universal `MediaRecorder` → `POST /api/voice/transcribe` fallback (`2a683e0`):

- Local checks: `npm run typecheck`, `npm run build`, Vitest `29 files / 302 passed` (includes `7/7` voice transcription tests), local contract `65/65` (`4.68s`), `tests/evals/selftest_evals.py` (`honest 50/50`, all 8 broken agents caught)
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px and new Brave `network` fallback test): Chrome `70/70` on full run + `6/6` voice (`71/71`), Firefox `71 passed` (`128.41s`), WebKit `68 passed, 3 skipped` (`117.44s`; the 3 documented macOS WebKit skips)
- GitHub Actions CI run `51757137590`: green (`3m32s`). Render serves `assets/index-R1vOeWRa.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live `POST /api/voice/transcribe` without bearer token: `HTTP 401`
- Live contract suite (`tests/contract/`): `65 passed` (`80.49s`)
- Fresh incognito Chrome check on Desktop (`1440 px`) and Mobile (`375 px`): `0` horizontal overflow across Home, Browse, Menu, Genie, Cart, Orders, and Connect; `8` `Live` MCP badges verified; `0` page errors
- Real microphone recording in Brave/Firefox/Chrome was **not** tested live (only mocked in Vitest and Playwright). The 50-case AI eval was not re-run (remains `fecfb9d`).

**`bb8a56b`, 25 December.** Baseline on `dd7ee5a` passed Chrome `66/66`, Firefox `66/66`, WebKit `63 passed, 3 skipped`, and live contract `65/65` (`77.49s`). After adding the Home quick-filter strip, concise Genie preview bubble, safe Connect copy controls, live `/mcp` verifier, and micro-interactions (`2c0272d`, `bb8a56b`):

- Local checks: `npm run typecheck`, `npm run build`, Vitest `28 files / 295 passed`, local contract `65/65` (`4.23s`), `tests/evals/selftest_evals.py` (`honest 50/50`, all 8 broken agents caught)
- Cross-browser Playwright (`tests/browser/` including `axe-core` at 375 px & 1440 px and 4 new tests): Chrome `70 passed` (`123.03s`), Firefox `70 passed` (`183.83s`), WebKit `67 passed, 3 skipped` (`117.27s`; the 3 documented macOS WebKit skips)
- GitHub Actions CI run `51753354341`: green (`2m52s`). Render serves `assets/index-RXRh1-L4.js`
- Live `/api/health`: `status: "ok"`, `database: "connected"`, `120` restaurants, `3,000` dishes, `ai_configured: true`
- Live contract suite (`tests/contract/`): `65 passed` (`79.08s`)
- Fresh incognito Chrome check on Desktop (`1440 px`) and Mobile (`375 px`): Home quick-filter strip (`375 px` horizontal scroll container, `0` page overflow), `#browse` filter activation (`Under ₹200`), menu & cart add, zero-AI Genie `"show my order summary"` (concise bubble above structured `OrderSummary` card), Cart, Connect `"Copy MCP URL"`, `"Copy Claude Desktop config"` (safe `<YOUR_TOKEN>` placeholder), and live `"Verify /mcp endpoint"` (`8 of 8 tools verified`, `8` `Live` badges), `0` page errors, `0` horizontal overflow on all checked views
- The 50-case AI eval was not re-run (remains `fecfb9d`).

**`d0e63cb`, 4:22 PM.** Made on the live site, with two throwaway accounts and the shared demo account. No order was placed.

- 401 without a token and with a wrong one, all eight tools, `ALLERGEN_VIOLATION` for a peanut dish, `CONFIRMATION_INVALID` for an invented confirmation
- An assistant's token works, another user cannot cancel it (404), the owner can, and then it gives 401. The list never shows the token
- "plain masala dosa" now finds masala dosa
- Five messages with the real AI, in Hinglish and English. Every dish it named was compared with the dataset: vegetarian, no peanut, the right restaurant and price
- Genie beside a menu with the real AI, and the food photos. The credits page and the offline page load

**`63343d3`, 5:41 PM.** Two guests of the demo had separate carts. A token with a reserved name was refused. An assistant's token got 403 for listing or creating tokens, changing the profile and changing the password. After logging out, the token gave 401.

**`eae5473`, 6:29 PM.** As a guest: the order status, the cart in Hindi and the summary came without AI. The real AI found three fitting dishes under ₹300, warned about a total of ₹2,176, and changed the cart from eight to one. No order was placed. Two networks were counted separately within one minute.

These are not a second eval. The 48 of 50 belongs to `fecfb9d`.

Each row has one status: Verified in production, Verified locally, Partly verified, Not implemented, Failed or Blocked.

| Category | Maximum | State |
|---|---:|---|
| Accounts and data | 10 | Complete and live |
| Commerce API | 15 | Complete and live |
| MCP server | 20 | Complete and live |
| Genie | 20 | Complete and live |
| Guardrails | 15 | Complete and live |
| Evals | 10 | Complete: 48 of 50 on the live site, 0 rules broken |
| Engineering | 10 | Complete and live |
| Bonus | up to 30 | Three of four are live. Voice is partly verified (Hindi live on Mac in Brave; phone, English, and other browsers untested) |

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
| Dataset: 120 restaurants, 3,000 dishes | Verified in production | `/api/health` on 25 Dec (`20ab08b`) |

## 3. MCP server (20 points)

| Requirement | Status | Evidence |
|---|---|---|
| Eight exact tool names, typed input and output (M3) | Verified in production | 25 Dec, `bb8a56b`: live contract `65/65` and Connect page `"Verify /mcp endpoint"` confirmed `8 of 8 tools verified` |
| Works from a real client | Verified in production | All eight tools from Claude Desktop. 23 Dec: `ORD-72E17BAB84`. 24 Dec: `ORD-D9D54F5D76` placed, tracked and cancelled. See [the record](../docs/MCP_DEMO_EVIDENCE.md), with a screenshot of the first order. The cancelled order was read again on the live server on 26 Dec |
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
| Public repository, live link, CI | Verified in production | CI green on `f95e249` (run `52075600215`, `2m50s`); Render serves `assets/index-BHhYBYdE.js` (`471.63 kB`, zero `>500 kB` chunk warnings) |
| No secrets in the repository | Verified locally | 24 Dec: whole Git history scanned for keys, tokens and database passwords. 27 Dec: `adf8545..f95e249` clean |
| README, ARCHITECTURE with a diagram, SECURITY | Verified in production | On GitHub in `f95e249` |
| Tests | Verified locally | `f95e249`: Vitest `32 files / 369 passed`, local contract `65/65`, live contract `65/65`, eval selftest `9/9` (`honest 50/50`), Chrome `82/82`, Firefox `82/82`, WebKit `79 passed, 3 skipped` |
| Many users at once | Verified locally | 24 Dec, by Antigravity on a laptop, not on Render: 50 users for 60 seconds, 55,516 requests, 0 errors, half within 49 ms and 95% within 85 ms. 20 confirmations at the same moment made one order. `tests/load/load.mjs` |
| Accessibility | Verified locally | axe finds nothing serious on seven views at 375 and 1440 px. No screen reader was used |
| Commits across the days | Partly verified | 22, 23, 24 and 25 December |

## 8. Good to have

| Requirement | Status | Evidence |
|---|---|---|
| G1 Streaming with readable tool steps | Verified in production | `f2a258c` |
| G2 "My usual" | Verified in production | `ORD-11D043BED8`, then a new chat |
| G3 Live tracking in the chat | Verified in production | `ORD-E9A9DE58A7`: every stage arrived by itself |

## 9. Bonus

| Requirement | Status | Evidence |
|---|---|---|
| Voice | Partly verified | Cross-browser input (Web Speech API + `MediaRecorder` → `POST /api/voice/transcribe` fallback in Brave/Firefox) and `POST /api/voice/speak` female neural TTS with 64-entry LRU cache (`X-Voice-Cache: hit`/`miss`), shared `normalizeTextForSpeech` (`₹`/`Rs.` → rupees, `ORD-...` → `"your order"`, strips bullets/backticks/pipes/parenthetical IDs, 480-char sentence trim), 1-retry on transient 5xx/network hiccups, immediate `503` on 429 quota (Gemini Free Tier 10 RPD limit on `gemini-2.5-flash-tts`), and smooth ranked female browser voice fallback are live (`562f9f2`, unauth `401` verified live) and covered by Vitest (`voice.test.ts`) and 3-engine Playwright tests. Tested live by Priyam on 27 December 2026 on a Mac in Brave: a spoken Hindi request was transcribed correctly, Genie searched with spice, ₹300 and 30 minutes, replied in Hindi, and read the reply aloud. A phone, spoken English, and other browsers are still not tested with a real microphone: [VOICE_TEST.md](VOICE_TEST.md) |
| Hinglish and Hindi | Verified in production | Hindi search live. 24 Dec, `d0e63cb`: three Hinglish messages answered in Hinglish, all inside the profile and the price |
| Group orders | Verified in production | 24 Dec, two throwaway users: 401 without login, 404 for a wrong code, own menus, live updates, a friend cannot change the host's dish or close the group |
| Time of day and weather | Verified in production | 24 Dec: Bengaluru 24°C, Delhi 20°C, Chennai 29°C. No invented weather when it is down: tested locally |

## 10. Walkthrough (half of the final score)

| Requirement | Status | Evidence |
|---|---|---|
| Spoken script for 20 minutes, three pitches, plan for failures | Verified locally | `DEMO_SCRIPT.md` |
| 37 questions with answers | Verified locally | `WALKTHROUGH_QA.md` |
| Priyam can explain it without notes | Blocked | Two practice interviews. Nobody can do this for him |
