# Project state

**Updated:** 22 Dec 2026, by Claude

**Phase:** everything is built. It is not deployed, and Genie has never talked to a real AI model.

| Area | State |
|---|---|
| Accounts, search, cart, orders, MCP | Verified: 141 tests, 65 of 65 contract tests |
| Genie | Code verified with a scripted stand-in for the model. Real answers unknown. |
| Web app | Verified in a browser on desktop and phone sizes |
| Evals | Runner ready. No real numbers yet. |
| Live site | Not deployed |

**Blockers, all with Priyam:** an AI key in `.env`, the Neon and Render services (T-16), and the full brief (T-02).

**File ownership now:** nobody holds any files.

**Next:** add the key and run the evals, then deploy and run the contract suite on the live URL.
