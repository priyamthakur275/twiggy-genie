# Project state

**Updated:** 22 Dec 2026, by Claude, at commit `6ad746c`

**Phase:** 0 to 3 reviewed. Next: deploy, then Phase 4 (Genie).

| Area | State |
|---|---|
| Accounts, search, cart, orders | Verified |
| MCP server | Verified: 65 of 65 contract tests, official Inspector connects |
| Problems found in Phase 3 | 4, all fixed in `patches/phase3-fixes.patch`, **not applied yet** (H-09) |
| Deployment, Genie, UI, evals | Not built |

**Blockers:** the full brief is not in the repo (T-02). Deployment waits for accounts and approval (T-16).

**File ownership now:** Claude holds `tests/evals/`.

**Next:** Antigravity applies H-09, deploys (H-08), then builds Genie (H-10). Claude builds the eval runner.
