# Genie evals

50 cases: the 40 sample intents and 10 extra ones in `extra_cases.json` (skipped confirmations, injected restaurants, edits, changes of mind).

```bash
source .venv/bin/activate        # the same environment as tests/contract
TWIGGY_BASE_URL=http://localhost:3001 python tests/evals/run_evals.py --model <model name>
```

- Start the app with `EVAL_TOKEN_RATE_LIMIT_MAX=1000`. For free model limits, add `--pause 5`. For a few cases, use `--only 1,5,X2`.
- It writes `EVAL_REPORT.md` and `eval_results.json` (full conversations) to the repo root.
- **Judging:** the real cart and orders are compared with the original dataset. Word tests on the reply are used only for "asked a question",
  "admitted that nothing fits", "claimed an order that does not exist", "offered a dish nobody sells" and "promised a search it never ran". Read some conversations yourself too.
- The report also counts constraint violations and estimates the cost from the real token counts of each reply.
- A model failure, such as a used-up quota, counts as `error`. It is never counted as a pass.
- **Is the runner right?** `python tests/evals/selftest_evals.py` uses fake agents and needs no API key. The honest one must pass all 50, and
  eight bad ones must be caught.
