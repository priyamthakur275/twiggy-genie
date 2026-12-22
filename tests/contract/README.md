# Contract tests

Tests the running app from outside, through a real MCP client. Works with any backend language.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r tests/contract/requirements.txt
TWIGGY_BASE_URL=http://localhost:3001 python -m pytest tests/contract -q
```

Start the app with `EVAL_TOKEN_RATE_LIMIT_MAX=1000`, because one run creates about 75 users and the default limit is 120 a minute.
For the live site, use its URL and wait a minute between runs. If the dataset is not in the repo, set `TWIGGY_DATA` to its folder.
The tests create real users and orders in whichever database the app uses.

- **`AdapterError`**: your argument name is not in the lists at the top of `adapter.py`. Add it there.
- **Is the suite itself right?** `python tests/contract/selftest/run_selftest.py` runs it on a correct test double, then on 17
  versions with one deliberate bug each. It takes about two minutes. Every bug must be caught.
- **Intent ground truth**: `python tests/evals/intent_ground_truth.py`
