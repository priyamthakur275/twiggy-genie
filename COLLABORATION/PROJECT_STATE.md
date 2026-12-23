# Project state

**Updated:** 23 Dec 2026, by Claude

**Phase:** everything is built and tested locally with a real model. It is not deployed.

| Area | State |
|---|---|
| Accounts, search, cart, orders, MCP | Verified: 147 tests, 65 of 65 contract tests |
| Genie | Prompt rule 12 tightened (`4a989e2`). Weak cases went **`3/7` → `7/7`** on the stricter judge. |
| Evals | Latest stricter-judge 50-case run (`4a989e2`): **`34 of 50` passed, `0` failed, `16` model errors** (`9, 21`: `MODEL_BUSY` 503; `37–40, X1–X10`: `MODEL_QUOTA_EXCEEDED` 429). Median `13.5 s`, p95 `25.5 s`, `1.6` tools/msg. Earlier run: `49/50` old judge / `43/50` strict judge. |
| Web app | Redesigned on 23 Dec. Checked in Chrome on desktop and phone sizes with a scripted model |
| Live site | **Not deployed** |

**Blockers, all with Priyam:** the Neon and Render services (T-16) and daily Gemini free-tier quota reset before re-running all 50 cases.

**File ownership now:** nobody holds any files.

**Next:** deploy, run all 50 evals, connect a real MCP client, then group orders.
