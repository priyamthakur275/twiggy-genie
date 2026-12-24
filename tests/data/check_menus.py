"""Compares every menu with the original dataset, for 13 kinds of user.

Start the server with EVAL_TOKEN_RATE_LIMIT_MAX=1000, then:
    TWIGGY_BASE_URL=http://localhost:3001 python tests/data/check_menus.py
It uses no AI and places no order. Only the Python standard library is needed.
"""
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = os.environ.get("TWIGGY_BASE_URL", "http://localhost:3001")
DATA = Path(__file__).resolve().parents[2] / "data/twiggy_genie_v1"
RESTAURANTS = json.loads((DATA / "restaurants.json").read_text("utf-8"))
DISHES = json.loads((DATA / "dishes.json").read_text("utf-8"))
ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"]
FITS = {
    "veg": lambda d: d["veg_type"] == "veg",
    "jain": lambda d: d["veg_type"] == "veg" and d["jain_friendly"],
    "eggetarian": lambda d: d["veg_type"] in ("veg", "egg"),
    "nonveg": lambda d: True,
}
USERS = [(diet, []) for diet in FITS] + [("nonveg", [a]) for a in ALLERGENS] + [("veg", ["dairy", "gluten"]), ("nonveg", ALLERGENS)]


def call(path, token=None, body=None):
    headers = {"content-type": "application/json"} | ({"authorization": f"Bearer {token}"} if token else {})
    request = urllib.request.Request(BASE + path, json.dumps(body).encode() if body else None, headers)
    with urllib.request.urlopen(request, timeout=60) as answer:
        return json.load(answer)


wrong = 0
for diet, allergens in USERS:
    token = call("/api/eval/token", body={"diet": diet, "allergens": allergens, "city": "Bengaluru", "budget": 500})["token"]

    def is_right(restaurant):
        menu = call(f"/api/restaurants/{restaurant['id']}/menu", token)
        shown = {d["dish_id"]: d["price"] for d in menu["dishes"]}
        expected = {d["id"]: d["price"] for d in DISHES
                    if d["restaurant_id"] == restaurant["id"] and FITS[diet](d) and not set(d["allergens"]) & set(allergens)}
        return shown == expected and '"description"' not in json.dumps(menu)

    with ThreadPoolExecutor(8) as pool:
        bad = [r["id"] for r, right in zip(RESTAURANTS, pool.map(is_right, RESTAURANTS)) if not right]
    wrong += len(bad)
    print(f"{diet:11}{', '.join(allergens) or 'no allergies':62}{'ok' if not bad else 'WRONG ' + ', '.join(bad)}")

print(f"{len(USERS) * len(RESTAURANTS)} menus checked, {wrong} wrong")
sys.exit(bool(wrong))
