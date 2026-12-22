# Changelog

- 22 Dec 2026, Antigravity: Phases 0 and 1 (`8da7ff0`).
- 22 Dec 2026, Claude: added the collaboration files, contract suite with self-test, intent ground truth, a review of `8da7ff0`, and `patches/phase1-fixes.patch`.
- 22 Dec 2026, Antigravity: committed Claude's Phase 2 review (`8a992f7`), applied H-06 fixes (`6c1683b`, 3× 117 passed), and built Phase 3 stateless Streamable HTTP MCP server across 4 commits (`8b5d4cd`, `0a70e62`, `0137ef1`, and Part 4 tests/board). `npm test`: 125 passed; external contract suite: 65 passed twice (`4.52s`, `4.29s`). `T-14` and `T-06` set to `REVIEW_REQUIRED`.
- 22 Dec 2026, Claude: reviewed Phase 2 (`a39027d`), added `patches/phase2-fixes.patch` and the Phase 3 handoff. The contract suite now also checks that the second confirmation places an order above ₹2,000.
