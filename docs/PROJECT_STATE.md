# Project state

**Updated:** 25 December 2026

**Live on 25 December:** `2a683e0` (MNC Swiggy/Zomato visual overhaul in `816377f` + universal `MediaRecorder` voice fallback and `POST /api/voice/transcribe` in `2a683e0`). GitHub Actions CI run `51757137590` is green (`3m32s`), and Render serves `assets/index-R1vOeWRa.js`. Stale branch `rebuild/clean-room` (0 commits ahead of `main`) was deleted locally and on `origin`. What was checked after each release is in [SCORECARD.md](SCORECARD.md#checks-after-each-release). The 50-case eval was not re-run; it remains `fecfb9d`.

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
| Check of 15 eval conversations by a person | Not done. Needs Priyam: `tests/human-check/SHEET.md` |
| Order, tracking and cancelling through Claude Desktop | Done: `ORD-D9D54F5D76`. Three screenshots are missing |
| Voice with a real microphone | Not tested. Needs Priyam: [VOICE_TEST.md](VOICE_TEST.md) |
| Two practice interviews | Not done. Needs Priyam |

**Rules that still hold:** no change to `tests/contract/`, the eval cases or the judge. No push unless every check passes and Priyam approves. Priyam submits, nobody else.
