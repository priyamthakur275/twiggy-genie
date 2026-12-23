# Project state

**Updated:** 23 Dec 2026, by Antigravity

**Phase:** group orders, fallback abort hardening & language fixes integrated; production verified on `b3dad45` (`https://twiggy-genie-l5l6.onrender.com`).

| Area | State |
|---|---|
| Accounts, search, cart, orders, MCP | **Verified in production (`b3dad45`)**: 152 local tests, **65 of 65 live contract tests** (`85.05s`) |
| Group orders (bonus) | **Verified in production (`b3dad45`)**: two-account API + real SSE push (`₹372 → ₹496`), host-only close (`403`), cross-user confirm blocked, duplicate close `409`, `ORD-C058A64014`, desktop (`1280x800`) & phone (`375x812`) UI. |
| Genie & language consistency | **Tested locally**: targeted `5/5` (`12, 18, 20, X1, X5`), 5 language tests (`EN`, `HINGLISH`, `HINDI` Devanagari fix, `MIXED`, `SWITCH`) all matched script and language. |
| Evals (immutable historical repo report) | `EVAL_REPORT.md` (`97e33be`, `db79bce`, `gemini-3.1-flash-lite` + backup `gemini-3.5-flash-lite`): **`47 of 50` passed, `2` failed, `1` error** (`18`: `429`), **`0` constraint violations**, median `3.0 s`, p95 `26.7 s`, `1.5` tools/msg, `$0.2797`. |
| Evals (latest `/tmp/ev-pair2`, `b3dad45`) | **Tested locally** (`gemini-3.5-flash-lite` + backup `gemini-3.1-flash-lite`): **`49 of 50` passed, `0` failed, `1` error** (`6`: mid-stream `MODEL_BUSY` after 6 tool calls), **`0` constraint violations**, median **`5.1 s`**, p95 **`10.4 s`**, **`1.7`** tools/msg, **`$0.3669`** paid-equivalent (`$0.00734`/case; `$0` free tier). Backup `gemini-3.1-flash-lite` fired **7/7** times successfully (`237` primary / `7` backup calls). |
| Live site | **Live & verified (`b3dad45`)**: `https://twiggy-genie-l5l6.onrender.com` (`/` serves `index-Db6UM1ZG.js`, `/api/health` `120`/`3000`, `ai_configured: true`). |

**Remaining items:** UptimeRobot monitor on `/` every 10 min (not `/api/health`), real desktop MCP client screenshot (`T-17`), real mic voice test, two-network `TRUST_PROXY_HOPS` check, confirm 26 vs 27 Dec deadline (`T-03`).

**File ownership now:** nobody holds any files.

**Next:** push Devanagari Hindi prompt fix + updated docs and confirm Render auto-deploy stays healthy.
