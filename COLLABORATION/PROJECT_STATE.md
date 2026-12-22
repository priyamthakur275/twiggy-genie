# Project state

**Updated:** 22 Dec 2026, by Claude, at commit `a0f5e34`

**Phase:** 0 to 3 verified. Waiting for the first deployment, then Phase 4 (Genie).

| Area | State |
|---|---|
| Accounts, search, cart, orders, MCP | Verified on a fresh clone from GitHub: 131 tests, 65 of 65 contract tests |
| Deployment files | Verified: the exact Render build, migrate, seed and start commands work on a clean database. Not deployed yet. |
| Eval runner | Ready and self-tested. Waits for Genie. |
| Genie, UI | Not built |

**Blockers:** Priyam must create the Neon and Render services (T-16) and add the full brief (T-02).

**File ownership now:** nobody holds any files.

**Next:** deploy, run the contract suite on the live URL, then build Genie (H-10).
