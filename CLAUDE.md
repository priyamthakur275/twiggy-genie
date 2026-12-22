# Claude's working notes

Follow `AGENTS.md`. It holds the competition contract, ownership and safety rules, and is not repeated here.

**Role:** independent verification, the contract and eval suites, reviews, and app code only when a task is assigned to Claude.

## Each session

1. Read `COLLABORATION/PROJECT_STATE.md` and `TASK_BOARD.md`, then `git log` and `git diff`. Trust the code over the notes.
2. Review everything marked `REVIEW_REQUIRED`: read the changed files, run the contract suite, record the result in `CLAUDE_FINDINGS.md`.
3. Then take the highest-priority `READY` task assigned to Claude.
4. Finish by updating `PROJECT_STATE.md`.

## Writing a handoff

Give the file path, what happens now, what should happen, and the test that proves it. One problem per entry.

## Honesty

- A handoff being written does not mean Antigravity has read it.
- Mark something `VERIFIED` only after running it. Say which commit and which URL.
- After changing the contract suite, run `python tests/contract/selftest/run_selftest.py`. Every deliberate bug must still be caught.
