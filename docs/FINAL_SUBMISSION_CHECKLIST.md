# Final submission checklist

**Submit by 27 December 2026, 11:59 PM IST. Late work is not scored.** Read on 24 December:

| Page | What it says |
|---|---|
| [Rules](https://acciojob.com/aiopen/rules.html) | Earlier rules page said "26 Dec, 11:59 PM" |
| [Contest home page](https://acciojob.com/aiopen/) | Round 2, submit and walkthrough: 21 to 27 December |

Final working cutoff used for submission: **27 December 2026, 11:59 PM IST**. Check the portal after logging in for any walkthrough scheduling update.

Only Priyam submits.

## What the form asks for

- Repository: https://github.com/priyamthakur275/twiggy-genie
- Live link: https://twiggy-genie-l5l6.onrender.com
- Three lines about the project:

> Twiggy Genie lets people order food by asking, on our website or in any MCP assistant such as Claude Desktop.
> It pairs a PostgreSQL commerce backend, an 8-tool MCP server, and Genie, a streaming web chat built on those same tools.
> Diet, listed allergens, budget, opening hours, and a one-time confirmation ID are enforced in the backend; Genie waits for your reply before ordering, while external assistants are instructed to ask first.

## Done

- [x] Eight MCP tools used from Claude Desktop, with an order placed, tracked and cancelled: `ORD-D9D54F5D76`
- [x] No key, password or token in any commit (whole Git history scanned on 24 December)
- [x] Official cases, judge and contract tests never changed
- [x] Cases 3 and 33, then all 50 cases on the live site, once: 48 passed, 0 rules broken. README, EVAL_REPORT.md and scorecard show it with its commit, `fecfb9d`
- [x] README, architecture diagram, security, AI usage, scorecard, script and 37 questions

## Before submitting, in this order

- [x] Priyam released `d0e63cb`, `63343d3` and `eae5473`. Each was checked on the live site
- [x] The last release, `f95e249`, is green (`52075600215`, `2m50s`), live on Render (`assets/index-BHhYBYdE.js`, `471.63 kB`), and checked (27 December): Vitest **32 files / 369 passed**, contract **65/65** (local & live), `selftest_evals.py` **9/9**, Playwright **82 Chrome / 82 Firefox / 79 WebKit (3 skipped)**, and live incognito Desktop/Mobile 11-screen audit (`0` overflow, `0` errors, `0` broken images, `0` jargon, `/mcp reachable, 8 of 8 tools ready`)
- [ ] Priyam opens the site once on his own phone
- [x] The Claude Desktop record is complete without more screenshots: [MCP_DEMO_EVIDENCE.md](MCP_DEMO_EVIDENCE.md)
- [~] Voice test, [VOICE_TEST.md](VOICE_TEST.md): Hindi tested live by Priyam on 27 December 2026 on a Mac in Brave (transcribed correctly; Genie searched with spice, ₹300 and 30 minutes; replied in Hindi and read the reply aloud). A phone, spoken English, and other browsers are still not tested with a real microphone
- [ ] `tests/human-check/SHEET.md` filled in by Priyam, or left out of every answer
- [ ] Two practice interviews
- [x] Final surgical fix round pushed as `f063512` (27 December), CI run `52094191841` passed (`2m39s`), and live Render serves `assets/index-HjYas3uC.js` (`471.42 kB`): Vitest **32 files / 370 passed** (`54.89s`), local contract **65/65** (`5.61s`), `selftest_evals.py` **9/9**, Playwright **82 Chrome / 82 Firefox / 79 WebKit (3 skipped)**

## After submitting

- [ ] Walkthrough: 15 to 20 minutes, one attempt, camera and microphone on
- [ ] Claude Desktop's token is from `/api/eval/token` and probably ends on **30 December, about 4:27 PM**. For a later walkthrough, make a new one and test it the day before
- [ ] Keep the site up until 31 January 2027. No second free Render service, no health monitor on `/api/health`
