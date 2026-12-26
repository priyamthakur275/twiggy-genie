# Final submission checklist

**Submit by 26 December 2026, 11:59 PM IST. Late work is not scored.** Read on 24 December:

| Page | What it says |
|---|---|
| [Rules](https://acciojob.com/aiopen/rules.html) | "26 Dec, 11:59 PM: Round 2 submission, then a short AI walkthrough" |
| [Contest home page](https://acciojob.com/aiopen/) | Round 2, submit and walkthrough: 21 to 27 December |

So the **walkthrough may have to be finished by 27 December**. Priyam checks both dates in the portal after logging in, or asks contactus@acciojob.com. Until then, plan both for the 26th.

Only Priyam submits.

## What the form asks for

- Repository: https://github.com/priyamthakur275/twiggy-genie
- Live link: https://twiggy-genie-l5l6.onrender.com
- Three lines about the project:

> Twiggy Genie lets people order food by asking, on our website or in any assistant that supports MCP, such as Claude Desktop.
> It has a commerce backend, an MCP server with 8 tools, and Genie, a web chat that uses those same tools.
> Diet, allergies, budget and the final yes are checked in code, so a wrong or tricked AI cannot place an unsafe order.

## Done

- [x] Eight MCP tools used from Claude Desktop, with an order placed, tracked and cancelled: `ORD-D9D54F5D76`
- [x] No key, password or token in any commit (whole Git history scanned on 24 December)
- [x] Official cases, judge and contract tests never changed
- [x] Cases 3 and 33, then all 50 cases on the live site, once: 48 passed, 0 rules broken. README, EVAL_REPORT.md and scorecard show it with its commit, `fecfb9d`
- [x] README, architecture diagram, security, AI usage, scorecard, script and 37 questions

## Before submitting, in this order

- [x] Priyam released `d0e63cb`, `63343d3` and `eae5473`. Each was checked on the live site
- [x] The last release, `8a84eca`, is green, live and checked (26 December)
- [ ] Priyam opens the site once on his own phone
- [x] The Claude Desktop record is complete without more screenshots: [MCP_DEMO_EVIDENCE.md](MCP_DEMO_EVIDENCE.md)
- [ ] Voice test in Chrome, [VOICE_TEST.md](VOICE_TEST.md). If it fails, the README says so
- [ ] `tests/human-check/SHEET.md` filled in by Priyam, or left out of every answer
- [ ] Two practice interviews
- [ ] No code change after this point

## After submitting

- [ ] Walkthrough: 15 to 20 minutes, one attempt, camera and microphone on
- [ ] Claude Desktop's token is from `/api/eval/token` and probably ends on **30 December, about 4:27 PM**. For a later walkthrough, make a new one and test it the day before
- [ ] Keep the site up until 31 January 2027. No second free Render service, no health monitor on `/api/health`
