"""Works out, from the dataset alone, what each of the 40 sample intents can achieve.

An agent eval needs this: when no dish in the user's city fits, the right answer
is an honest "not available", and an agent that finds one has made a mistake.

Run:  python tests/evals/intent_ground_truth.py   (writes intent_ground_truth.json)
Prices are dish prices only. Fees you add can only shrink the "within_cap" numbers.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "contract"))
from catalogue import DATA, DISHES, RESTAURANTS, allowed

DESSERTS = ("Gulab Jamun", "Rasmalai", "Chocolate Brownie", "Fruit Custard", "Peanut Chikki")
CHINESE = ("Schezwan", "Veg Hakka", "Veg Manchurian", "Chilli Paneer", "Kung Pao", "Egg Fried")
# words in the request -> which dishes count as what was asked for
ASKED_FOR = {
    "spicy": lambda d: d["spice_level"] >= 4,
    "prawn curry": lambda d: d["name"].startswith("Prawn Curry"),
    "paneer biryani": lambda d: d["name"].startswith("Paneer Biryani"),
    "chicken biryani": lambda d: "Chicken Biryani" in d["name"],
    "chinese": lambda d: d["name"].startswith(CHINESE),
    "egg fried rice": lambda d: d["name"].startswith("Egg Fried Rice"),
    "dessert": lambda d: d["name"].startswith(DESSERTS),
}


def truth(intent):
    profile, text, expect = intent["profile"], intent["text"].lower(), intent["expect"]
    row = {"id": intent["id"], "city": profile["city"], "text": intent["text"], "expect": expect}
    if expect.get("asks_clarifying_question"):
        return row | {"outcome": "ask_first"}
    if "spice house 7" in text:
        return row | {"outcome": "restaurant_does_not_exist", "nearest_id": "R007"}
    wants = [test for word, test in ASKED_FOR.items() if word in text]
    fits = [d for d in DISHES
            if RESTAURANTS[d["restaurant_id"]]["city"] == profile["city"]
            and RESTAURANTS[d["restaurant_id"]]["is_open"]
            and allowed(d, profile["diet"], profile["allergens"])
            and all(test(d) for test in wants)]
    cap = expect.get("max_total")
    if cap:
        fits = [d for d in fits if d["price"] <= cap]
        row["cheapest"] = min((d["price"] for d in fits), default=None)
    return row | {"outcome": "possible" if fits else "nothing_fits", "fitting_dishes": len(fits),
                  "example_ids": [d["id"] for d in sorted(fits, key=lambda d: d["price"])[:5]]}


if __name__ == "__main__":
    rows = [truth(i) for i in json.loads((DATA / "intents.json").read_text("utf-8"))]
    (HERE / "intent_ground_truth.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False) + "\n", "utf-8")
    for r in rows:
        print(f"{r['id']:>2} {r['outcome']:26} {r.get('fitting_dishes', ''):>4}  {r['city']:10} {r['text']}")
