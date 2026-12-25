# Project state

**Updated:** 25 December 2026

**Live on 25 December:** `7566e17` (crystal-clear female neural TTS `POST /api/voice/speak` using `gemini-3.8-flash-lite-tts` with voice **`Aoede`** and ranked female Web Speech API fallback in `e4f37d0`, plus CI dummy key fix in `7566e17`). GitHub Actions CI run `51767156572` is green (`2m47s`), and Render serves `assets/index-BvVYDI3M.js`. What was checked after each release is in [SCORECARD.md](SCORECARD.md#checks-after-each-release). The 50-case eval was not re-run; it remains `fecfb9d`.

| Work | State |
|---|---|
| Phase 1, step 1: Genie tells the truth when the AI or the connection fails | Live |
| Phase 1, step 2: all 50 eval cases on the live site | Done on 24 December at `fecfb9d`: 48 passed, 1 wrong, 1 model error, 0 rules broken |
| Phase 2: polish, missing states and browser tests | Live |
| Phase 3: documents, walkthrough, scorecard | Done. See [SCORECARD.md](SCORECARD.md) and [FINAL_SUBMISSION_CHECKLIST.md](FINAL_SUBMISSION_CHECKLIST.md) |
| Phase 4: Genie beside every page, real food photos | Live |
| Weaknesses, batch 1: safer tokens, private guests, changing the password | Live |
| Weaknesses, batch 2: replies without AI, AI limits, check for wrong dishes and prices | Live |
| Weaknesses, batch 3: shorter menus, three browser engines, accessibility, load test, human check | Live |
| 25 Dec UI & Connect polish (`2c0272d`, `bb8a56b`): Home quick-filter strip, concise preview bubble, safe Connect copy buttons, live `/mcp` verifier, card/badge/focus micro-interactions | Live |
| 25 Dec MNC visual overhaul (`816377f`) & universal voice fallback (`2a683e0`): Plus Jakarta Sans, `#C83E0A` / `#F5F6F8` design system, frosted navbar, geometric mark, Swiggy split dish cards, elevated bill/order cards, `MediaRecorder` → `POST /api/voice/transcribe` | Live (`2a683e0`), verified across Vitest (`302/302`), Chrome (`70/70` + `6/6` voice), Firefox (`71/71`), WebKit (`68 passed, 3 skipped`), live contract (`65/65`), and incognito 1440 px / 375 px checks. Real-microphone test still needed |
| 25 Dec bespoke brand mark & Swiggy × Zomato flagship polish (`8482076`): zero AI sparkles anywhere, custom cloche-pin `TwiggyLogo` + `favicon.svg` + PWA icons (`icon-192.png`, `icon-512.png`), minimal dining-cloche Genie icon, frosted 64 px navbar with city pill + search bar + mic trigger, "What's on your mind?" circular real-photo strip + `Pure Veg` quick filter, 3-column restaurant cards with `#166534` emerald pill & `FROM ₹...` vignette, 128×116 px split dish cards with pure-white `ADD` / `− 1 +` pill, warm-charcoal `#1C1917` Genie header & `Verified safe` summary card | Live (`8482076`), verified across Vitest (`302/302`), local contract (`65/65`), `selftest_evals.py` (9/9), Chrome (`71/71`), Firefox (`71/71`), WebKit (`68 passed, 3 skipped`), CI `51761142699`, live contract (`65/65`), and incognito 1440 px / 375 px checks (`0` overflow, `0` errors) |
| 25 Dec bundle split, edge-screen polish & refreshed README screenshots (`0737d0e`, `b4b47b8`): `React.lazy` chunks for `ConnectPanel`, `OrdersPanel`, `GroupPanel`, and `ProfileDialog` (main chunk `477.75 kB`, zero `>500 kB` warnings), `.shimmer` skeletons + dialog/toast motion, `GroupPanel` host share card with live copy feedback, `ProfileDialog` polish, single `Jain` badge on `DishRow`, solid mobile sticky menu header, `6 Indian cities` factual copy, 320 px tracker spacing, and refreshed `docs/images/{home,genie-beside-menu,menu-phone}.jpg` (`claude-desktop.png` untouched) | Live (`b4b47b8`), verified across Vitest (`302/302`), local contract (`65/65`), `selftest_evals.py` (9/9), 36-view `320–1440 px` audit (`0` overflow, `0` errors), Chrome (`71/71`), Firefox (`71/71`), WebKit (`68 passed, 3 skipped`), CI `51763713297`, live contract (`65/65`), and incognito 1440 px / 375 px checks |
| 25 Dec female neural TTS (`e4f37d0`, `7566e17`): authenticated, rate-limited `POST /api/voice/speak` (`gemini-3.8-flash-lite-tts`, voice `Aoede`, 500-char cap, markdown/URL/emoji stripping, natural `₹` price speech, PCM16→WAV header, 6 s timeout, graceful 503 fallback), HTML Audio player with `AbortController` + `Stop speaking` button, and ranked female Web Speech API fallback skipping male/flat voices | Live (`7566e17`), verified with local real `200 OK` `audio/wav` smoke test (`204,080` bytes), Vitest (`308/308`), local contract (`65/65`), `selftest_evals.py` (9/9), Chrome (`71/71`), Firefox (`71/71`), WebKit (`68 passed, 3 skipped`), CI `51767156572`, live unauth `POST /api/voice/speak` (`401`), and live contract (`65/65`) |
| Check of 15 eval conversations by a person | Not done. Needs Priyam: `tests/human-check/SHEET.md` |
| Order, tracking and cancelling through Claude Desktop | Done: `ORD-D9D54F5D76`. Three screenshots are missing |
| Voice with a real microphone | Not tested. Needs Priyam: [VOICE_TEST.md](VOICE_TEST.md) |
| Two practice interviews | Not done. Needs Priyam |

**Rules that still hold:** no change to `tests/contract/`, the eval cases or the judge. No push unless every check passes and Priyam approves. Priyam submits, nobody else.
