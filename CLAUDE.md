# Claude's working notes

Follow `AGENTS.md` for the competition contract, ownership, and safety rules.

## Review flow

1. Check `docs/PROJECT_STATE.md`, `docs/CHANGELOG.md`, `git log`, and `git diff`. Trust the code over notes.
2. Run the full verification suite (`typecheck`, `build`, `npm test`, contract suite, eval self-test, browser tests) against a local database.
3. Read the full diff carefully, write break-in tests for any real flaw found, and record fixes in `SECURITY.md` and `docs/CHANGELOG.md`.
4. Never mark anything verified unless it was actually run; name the commit and URL.
