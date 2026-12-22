"""Checks the checker: the suite must pass on a correct server and fail on every broken one.

Run:  python tests/contract/selftest/run_selftest.py
"""
import os
import re
import socket
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
# deliberate bug -> a test that has to catch it
MUTANTS = {
    "no_auth": "test_mcp_rejects_bad_tokens",
    "no_diet": "test_diet_matrix",
    "jain_as_veg": "test_diet_matrix",
    "no_allergen": "test_allergen_is_blocked",
    "closed_ok": "test_closed_restaurant",
    "accept_any_confirmation": "test_forged_confirmation",
    "replay": "test_replay",
    "stale_cart": "test_changing_the_cart",
    "race": "test_ten_simultaneous",
    "shared_cart": "test_users_do_not_share",
    "cross_user_confirmation": "test_confirmation_of_another",
    "orders_not_private": "test_orders_of_another",
    "no_budget": "test_order_over_the_profile",
    "no_2000_rule": "test_order_over_2000",
    "any_quantity": "test_silly_quantities",
    "leak_injection": "test_injected_text",
    "injected_address": "test_ordering_from_an_injected",
}


def run(mutant, port):
    env = os.environ | {"MUTANT": mutant, "PORT": str(port), "TWIGGY_BASE_URL": f"http://127.0.0.1:{port}"}
    server = subprocess.Popen([sys.executable, str(HERE / "reference_server.py")], env=env, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            with socket.socket() as probe:
                if probe.connect_ex(("127.0.0.1", port)) == 0:
                    break
            time.sleep(0.1)
        out = subprocess.run([sys.executable, "-m", "pytest", str(HERE.parent), "-q", "--tb=line", "-p", "no:cacheprovider"],
                             env=env, capture_output=True, text=True, check=False).stdout
    finally:
        server.terminate()
        server.wait()
    return sorted(set(re.findall(r"^FAILED \S+::(\w+)", out, re.MULTILINE))), out.strip().splitlines()[-1]


failed, summary = run("", 8765)
print(f"correct server: {summary}")
good = not failed and "passed" in summary and "error" not in summary
if not good:
    print(failed)
for i, (mutant, expected) in enumerate(MUTANTS.items(), 1):
    failed, summary = run(mutant, 8765 + i)
    caught = any(name.startswith(expected) for name in failed)
    good &= caught
    print(f"{'caught' if caught else 'MISSED':7} {mutant:26} by {', '.join(failed) or summary}")
sys.exit(0 if good else 1)
