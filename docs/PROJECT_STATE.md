# Project state

**Updated:** 24 December 2026, by Claude

**Live on 24 December, 6:30 PM:** `eae5473`, released by Priyam. CI was green, and Render ran the same commit. What was checked after each release is in [SCORECARD.md](SCORECARD.md#checks-after-each-release). The 50-case eval ran before all of them, on `fecfb9d`.

| Work | State |
|---|---|
| Phase 1, step 1: Genie tells the truth when the AI or the connection fails | Live |
| Phase 1, step 2: all 50 eval cases on the live site | Done on 24 December at `fecfb9d`: 48 passed, 1 wrong, 1 model error, 0 rules broken |
| Phase 2: polish, missing states and browser tests | Live |
| Phase 3: documents, walkthrough, scorecard | Done. See [SCORECARD.md](SCORECARD.md) and [FINAL_SUBMISSION_CHECKLIST.md](FINAL_SUBMISSION_CHECKLIST.md) |
| Phase 4: Genie beside every page, real food photos | Live |
| Weaknesses, batch 1: safer tokens, private guests, changing the password | Live |
| Weaknesses, batch 2: replies without AI, AI limits, check for wrong dishes and prices | Live |
| Weaknesses, batch 3: shorter menus, three browser engines, accessibility, load test, human check | In the commit that holds this line |
| Check of 15 eval conversations by a person | Not done. Needs Priyam: `tests/human-check/SHEET.md` |
| Order, tracking and cancelling through Claude Desktop | Done: `ORD-D9D54F5D76`. Three screenshots are missing |
| Voice with a real microphone | Not tested. Needs Priyam: [VOICE_TEST.md](VOICE_TEST.md) |
| Two practice interviews | Not done. Needs Priyam |

**Rules that still hold:** no change to `tests/contract/`, the eval cases or the judge. No push unless every check passes and Priyam approves. Priyam submits, nobody else.
