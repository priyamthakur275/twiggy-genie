# Project state

**Updated:** 22 Dec 2026, by Claude

**Phase:** everything is built and tested locally with a real model. It is not deployed.

| Area | State |
|---|---|
| Accounts, search, cart, orders, MCP | Verified: 142 tests, 65 of 65 contract tests |
| Genie | Safe in every real conversation. Some answers were poor (F-33, F-34). The prompt is fixed, but not yet re-run. |
| Evals | First real run: 49 of 50 with the old judge, 43 of 50 with the stricter one |
| Web app | Verified in a browser on desktop and phone sizes |
| Live site | **Not deployed** |

**Blockers, all with Priyam:** the Neon and Render services (T-16) and the full brief (T-02).

**File ownership now:** nobody holds any files.

**Next:** deploy, then re-run the evals and commit the new report.
