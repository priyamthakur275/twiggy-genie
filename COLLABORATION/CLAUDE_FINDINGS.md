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

## What the contract suite does not cover

Confirmation expiry, ETA accuracy, order status progression, the web UI, and Genie's conversation quality.
