# Project state

**Updated:** 22 Dec 2026, by Claude, at commit `8da7ff0`

**Phase:** 0 and 1 reviewed. Phase 2 (commerce) is next.

| Area | State |
|---|---|
| Phase 1 (schema, seed, auth, eval token) | Works. Claude re-ran it on a clean PostgreSQL 16: 16 of 16 tests, build and seed pass. |
| Problems found in Phase 1 | 6, all fixed in `patches/phase1-fixes.patch`, **not applied yet** (H-01) |
| Commerce, MCP, Genie, UI, deployment | Not built |
| Contract suite | 65 tests. The 6 eval-token tests pass on the real app. The other 59 need `/mcp`. |
| Intent ground truth | Done for all 40 sample intents |

**Blocker:** the full brief is not in the repo (T-02). Budget, fee and tool-argument rules are assumptions until it is.

**File ownership now:** nobody holds any files.

**Next:** Antigravity applies H-01, reads H-02, then starts Phase 2.
