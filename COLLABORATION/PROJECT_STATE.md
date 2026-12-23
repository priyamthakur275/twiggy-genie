# Project state

**Updated:** 23 Dec 2026, by Antigravity

**Phase:** deployed live on Render Free + Neon Free (`https://twiggy-genie-l5l6.onrender.com`).

| Area | State |
|---|---|
| Accounts, search, cart, orders, MCP | Verified: 147 local tests, **65 of 65 live contract tests** (`80.86s`) |
| Genie | Prompt rule 12 tightened (`4a989e2`). Weak cases went **`3/7` → `7/7`** on the stricter judge. |
| Evals | Full 50-case run (`db79bce`, `gemini-3.1-flash-lite` + backup `gemini-3.5-flash-lite`): **`47 of 50` passed, `2` failed, `1` error** (`18`: `429`), **`0` constraint violations**, median **`3.0 s`**, p95 **`26.7 s`**, **`1.5`** tools/msg, **`$0.2797`** paid-equivalent (`$0.00559`/case; `$0` free tier). `X1`–`X10`: `10/10`. |
| Web app | Redesigned on 23 Dec (`5317466`). Checked locally in Chrome on desktop & phone sizes; live browser E2E pending Hub window |
| Live site | **Live:** `https://twiggy-genie-l5l6.onrender.com` (`4c492e3` verified: `/` 200, `/api/health` 120/3000 `ai_configured: true`, demo login, signup, search, order `ORD-A2F4300548`, spoofed `X-Forwarded-For` blocked). Auto-deploy `dep-dcln0majnfac73eibkcg` (`f646e0b`) still switching over. |

**Remaining items:** confirm `f646e0b` deploy live in Render, open UptimeRobot monitor for `/` every 10 min (not `/api/health`), verify live UI & SSE order progression without refresh in a Hub browser window, re-run all 50 evals, connect a real MCP client screenshot (`docs/`).

**File ownership now:** nobody holds any files.

**Next:** confirm `f646e0b` live, set up UptimeRobot on `/`, run live UI check & full evals.
