# Claude's findings

## 22 Dec 2026: review of `8da7ff0`

Run on Node 22 and PostgreSQL 16 from a clean copy of the committed files. `.env` was not opened, only its variable names listed.

**Confirmed from Antigravity's report:** 16 tests pass, the build passes, the seed loads 120 restaurants and 3,000 dishes, `spice_level`
runs from 0 to 5, 8 descriptions are injected, and tokens are stored only as hashes.

**One claim is wider than the code:** `csvParityVerified` compares ids and counts, not every field. Claude compared every field
separately and they do match.

| # | Finding | Severity | Evidence | Action |
|---|---|---|---|---|
| F-01 | Server exits when an idle database connection drops | Critical | Process died after `pg_terminate_backend`. With the patch it stayed up | H-01 |
| F-02 | "nuts" does not block peanuts | High | Profile saved as `["tree_nut"]` | H-01 |
| F-03 | `/mcp` rejects MCP Inspector | High | 403 with origin `localhost:6274` | H-01 |
| F-04 | Fresh clone fails `npm test` | Medium | Ran it before any build | H-01 |
| F-05 | The confirmation does not hold the address | High | Read `schema.ts` | H-02 |
| F-06 | `high_value_confirmed` can be set by the model alone | High | Read `ARCHITECTURE.md`, not built yet | H-02 |
| F-07 | Address-only change keeps old coordinates | Low | Reproduced | H-01 |
| F-08 | 4 moderate `npm audit` warnings through `drizzle-kit` | Low | Development tool only | Do not run `npm audit fix --force`, it downgrades `drizzle-kit` |
| F-09 | 16 of 40 sample intents have no matching dish | Design | `intent_ground_truth.py` | H-05 |
| F-10 | The rules page says submit by 26 Dec, the portal says 27 Dec | Schedule | Both pages | T-03 |

## 22 Dec 2026: review of Phase 2, `a39027d`

Run on Node 22 and PostgreSQL 16 with a new database. Antigravity's 107 tests, type check and build all pass.

**Held up under attack:** 20 simultaneous `place_order` calls made exactly one order, on both the first and second confirmation. Forged,
reused, stale and other-user confirmations were refused. A profile change cancelled an open second confirmation. No injected text
appeared in the menus of the 8 injected restaurants.

| # | Finding | Severity | Evidence | Action |
|---|---|---|---|---|
| F-11 | Deadlock between placing and cart edits | High | 10 errors in 60 rounds. After the patch: 0 | H-06 |
| F-12 | Tracking can undo a cancellation | High | Order ended as `ACCEPTED` with `cancelled_at` set | H-06 |
| F-13 | Refusals are never audited | High | 0 rows after two refusals | H-06 |
| F-14 | Orders accepted from another city | High | 1,733 km and 5,209 minutes, order placed | H-06 |
| F-15 | Search misses plurals and word order | Medium | "dosas" returned 0, "dosa" returned 5 | H-06 |
| F-16 | Misleading reason when an allergen blocks every match | Medium | Suggested changing price or ETA | H-06 |
| F-17 | Default search result is about 34,500 characters | Medium | Measured | H-03 |
| F-18 | Migration lock is unsafe through a pooler | Medium | Read `migrate.ts`, not reproduced | H-08 |

## 22 Dec 2026: review of Phase 3, `6ad746c`

**Confirmed:** 125 tests, type check and build pass. The contract suite gives 65 passed twice. The official MCP Inspector (command-line
mode) connects and lists all 8 tools. A script ran the 34 sample intents that need no question first: every possible one was ordered
within its limits, and every impossible one was correctly empty. No model was involved.

| # | Finding | Severity | Evidence | Action |
|---|---|---|---|---|
| F-19 | `GET /mcp` kills the server when the database is down | Critical | Process exited | H-09 |
| F-20 | Parallel `mode: "set"` calls add up | High | Quantity 10 instead of 2, in 2 of 3 rounds | H-09 |
| F-21 | Search returns unrelated dishes | High | "dosa" in Bengaluru: 9 of 15 dishes were not dosas | H-09 |
| F-22 | No server instructions or tool hints | Medium | Both were empty | H-09 |
| F-23 | Default model `gemini-2.5-flash` was shut down on 1 Dec 2026 | High | Web search, several sources | H-10 |
| F-24 | The README has no test logins and no AI usage log, which the submission needs | Medium | Read `README.md` | Before submission |

## 22 Dec 2026: review of Genie, the web app and docs, `c0e46cb`

**Confirmed on a fresh clone:** 137 tests, build and contract suite (65) pass. The confirmation gate works. Another user's chat gives 404. The
eval runner works against the real `/api/chat`, using a scripted stand-in for the model. In a browser, login, ordering, confirming and
tracking work with no console errors, and an idle page sends no requests.

**Not tested:** any real AI model, because no key is set. Genie's answers are therefore unknown.

Claude fixed these directly, at Priyam's request, because Antigravity had stopped. 141 tests pass.

| # | Finding | Severity | Evidence | Fix |
|---|---|---|---|---|
| F-25 | A placed order is hidden if the model fails afterwards | Critical | 1 real order, reply said "try again", history had no order | `handleFailure` in `agent/service.ts` |
| F-26 | Search results were forgotten, and other results were pasted into Genie's replies as text | High | Next prompt held no dish ids | `toModelMessages` |
| F-27 | No time limit on the model | Medium | Read the code | 90 second limit |
| F-28 | The Send button was cut off on phones | High | 55 px overflow at 375 px wide | `App.tsx`, `ChatPanel.tsx` |
| F-29 | The cart updated only after Genie finished replying, and could show an old summary | Medium | Read the code | Refresh after each cart tool, clear old summaries |
| F-30 | Anyone could permanently change the public demo profile | Low | Seed kept the changes | Each deploy restores it |
| F-31 | Anyone can create users and use up the free AI quota | Medium | 30 messages a minute per user, unlimited users | Open. Watch the quota during judging |

## 22 Dec 2026: review of the first real eval run, `952a6e7`

The results are genuine. The judge and the contract tests were not changed, and 142 tests pass. Reading all the conversations: no unsafe
dish, no skipped confirmation and no false order claim. The second confirmation above ₹2,000 and over budget worked in cases 22 and X1.

| # | Finding | Severity | Evidence | Fix |
|---|---|---|---|---|
| F-32 | The judge passed 6 poor answers | High | Cases 3, 12, 19, 26, 33 and X4 | Two new checks in `run_evals.py`. Same conversations: 43 of 50, not 49 |
| F-33 | Genie offers dishes nobody sells | High | "chicken fried rice" in 4 cases, "chicken curry" and "mutton curry" in case 3 | Fixed by Antigravity in `4a989e2`. Claude's first rule 12 named a fake dish as an example, and the model copied it. In the next run, every dish and restaurant shown in bold exists in the dataset |
| F-34 | Genie said it would search, then stopped | Medium | X4 | Fixed: X4 passed in the 7-case run on `4a989e2` |
| F-35 | Replies are slow | Medium | Median 12.3 s, and 17 of 88 took over 20 s | Open. May be the free tier. Compare after deployment |
| F-36 | The report names commit `49c58a8`, but the prompt had uncommitted changes | Low | `5ffd7e9` came later | Fixed: the next report names `4a989e2` |
| F-37 | Genie stops for everyone once the free quota of the day is used up | High | 14 of 50 cases got 429 and 2 got 503 in the run on `4a989e2` | `withBackup` in `provider.ts` and `AI_BACKUP_MODEL`, with a unit test. Worked with real Gemini on `46802e9`: 38 backup calls |
| F-38 | The server never logged why a reply failed | Medium | X1 ended with `MODEL_NETWORK_ERROR` on `46802e9`, and the log had no reason. It could be a network error or the 90 s limit | `handleFailure` now logs the reason, the time and the number of tool calls. It showed the cause of X1: see F-39 |
| F-39 | `gemini-3.1-flash-lite` goes silent on X1, and the user waits 90 seconds for an error | High | Two of two runs. Log on `f32b0dc`: `Reply failed after 90122 ms and 0 tool calls` | `withBackup` now also switches if a model gives no output for 20 seconds, or fails inside the stream before any output. `gemini-3.5-flash-lite` passed X1 earlier. Unit tested, not yet tested with real Gemini |
| F-40 | The eval report did not show constraint violations or cost, which M6 in the brief asks for | High | `docs/BRIEF.md`, M6 | `/api/chat` now reports tokens per model call, and `run_evals.py` prints both numbers. The committed report is older, so it needs the next full run |

## 23 Dec 2026: full brief and website redesign

| # | Finding | Severity | Fix |
|---|---|---|---|
| F-41 | The website had no way to browse restaurants or menus | High | `BrowsePanel` with search and five filters |
| F-42 | Order status changed only after pressing Refresh (G3) | Medium | SSE stream, shown in the chat and in Orders. New test for stages and ownership |
| F-43 | Genie's bold text and lists appeared as raw `**` marks | Medium | `RichText` in `ui.tsx`, which never inserts HTML |
| F-44 | If the connection dropped during a reply, the chat stayed locked | Medium | `ChatPanel` now always unlocks and tells the user to check their orders |
| F-45 | Generic design, technical labels such as "Order Assurance Receipt" | Medium | New design: leaf green, kitchen order slip, the Indian veg mark and plain wording |

## What the contract suite does not cover

ETA accuracy, the web UI, and Genie's conversation quality (see `tests/evals/`).

## Review of the 50-case run in `97e33be` (23 Dec 2026)

- **F-46, reporting:** The run made 26 switches to the backup, but all 230 recorded calls were answered by `gemini-3.1-flash-lite`. The labels are correct. A simulated backup that answers 429 gives the same log: main is silent, backup has no quota, the SDK retries main. The run began before the daily quota reset. So this run does not show that the backup works; repeat it with fresh quota.
- **F-47, fixed:** Those waits cost 20 s each and explain the 26.7 s 95th percentile. The silence limit is now 10 s.
- **F-48, fixed, needs a real-model check:** Cases `20` and `X5` asked in English and were answered in Hinglish. `X5` still passed because the judge checks the order, not the language. Rule 14 now says an English message always gets an English reply.
- **Case `12`:** a false alarm of the word test. The judge is unchanged.
- **Cart and replies:** the cart no longer says tax and delivery are included, since neither is charged. Genie names at most three dishes, because the cards already list them.
