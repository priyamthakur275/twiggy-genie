# Changelog

- 22 Dec 2026, Antigravity: Phases 0 and 1 (`8da7ff0`).
- 22 Dec 2026, Claude: added the collaboration files, contract suite with self-test, intent ground truth, a review of `8da7ff0`, and `patches/phase1-fixes.patch`.
- 22 Dec 2026, Antigravity: committed collab docs & tests (`3b142a4`), applied H-01 fixes (`2c1fb0a`, 26 tests passed), and completed Phase 2 commerce layer across 5 commits (`ac9bfff`, `079ff6c`, `430eb17`, `6275810`, `a39027d`; 107 tests passed).
- 22 Dec 2026, Claude: reviewed Phase 2 (`a39027d`), added `patches/phase2-fixes.patch` and the Phase 3 handoff. The contract suite now also checks that the second confirmation places an order above ₹2,000.
- 22 Dec 2026, Antigravity: committed Claude's Phase 2 review (`8a992f7`), applied H-06 fixes (`6c1683b`, 3× 117 passed), and built Phase 3 stateless Streamable HTTP MCP server across 4 commits (`8b5d4cd`, `0a70e62`, `0137ef1`, `101addb`). `npm test`: 125 passed; external contract suite: 65 passed twice (`4.52s`, `4.29s`). `T-14` and `T-06` set to `REVIEW_REQUIRED`.
- 22 Dec 2026, Antigravity: committed Claude's Phase 3 review (`72e49ee`), applied H-09 fixes (`5a02dce`; 130 passed, contract suite 65 passed), created public repo `priyamthakur275/twiggy-genie` after secret audit, and pushed Render + Neon deploy config (`render.yaml`, `DIRECT_DATABASE_URL` migrations, `gemini-3.5-flash-lite` default, SPA serving; 131 passed, contract suite 65 passed). Waiting on live URL before Phase 4.
- 22 Dec 2026, Claude: reviewed Phase 3 (`6ad746c`), added `patches/phase3-fixes.patch`, the deployment notes (H-08) and the Genie design (H-10).
- 22 Dec 2026, Claude: verified H-09 and the deployment files on a fresh clone (`a0f5e34`), and added the eval runner with its self-test in `tests/evals/`.
- 22 Dec 2026, Antigravity: Step 1–2 pushed (`2e3cb7a`, `535ed11`; configurable `TRUST_PROXY_HOPS` & manual Render/Neon free checklist). Step 3 built MCP-backed Genie agent (`server/src/agent/`), `/api/chat` SSE endpoint, code-enforced same-turn confirmation gate (primary & >₹2,000 secondary), and 6 fake-model tests (`137/137` passed). `T-07` set to `REVIEW_REQUIRED`.
