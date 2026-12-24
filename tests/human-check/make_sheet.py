#!/usr/bin/env python3
"""Create a blind human-check sheet from the saved live evaluation run, and compare answers afterwards.

Commands:
  python tests/human-check/make_sheet.py            # writes tests/human-check/SHEET.md (empty, blind)
  python tests/human-check/make_sheet.py compare    # compares filled-in yes/no lines with the judge
"""
from __future__ import annotations

import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RUN_EVENTS = ROOT / "eval-runs" / "2026-12-24-fecfb9d-live" / "events.jsonl"
INTENTS_FILE = ROOT / "data" / "twiggy_genie_v1" / "intents.json"
EXTRA_CASES_FILE = ROOT / "tests" / "evals" / "extra_cases.json"
SHEET_FILE = Path(__file__).resolve().parent / "SHEET.md"

FIXED_SEED = 20261224
SAMPLE_SIZE = 15


def load_profiles() -> dict[str, dict]:
    profiles: dict[str, dict] = {}
    for path in (INTENTS_FILE, EXTRA_CASES_FILE):
        for item in json.loads(path.read_text("utf-8")):
            profiles[str(item["id"])] = item.get("profile", {})
    return profiles


def load_events() -> list[dict]:
    lines = [line.strip() for line in RUN_EVENTS.read_text("utf-8").splitlines() if line.strip()]
    return [json.loads(line) for line in lines]


def pick_cases(events: list[dict], seed: int = FIXED_SEED, total: int = SAMPLE_SIZE) -> list[dict]:
    non_pass = [e for e in events if e.get("status") != "pass"]
    passed = [e for e in events if e.get("status") == "pass"]
    if len(non_pass) > total:
        raise ValueError(f"More non-pass cases ({len(non_pass)}) than sample size ({total}).")
    rng = random.Random(seed)
    chosen = list(non_pass) + rng.sample(passed, total - len(non_pass))
    # Shuffle so reviewers cannot tell which cases are at the top.
    rng.shuffle(chosen)
    return chosen


def format_profile(profile: dict) -> str:
    city = profile.get("city", "unknown")
    diet = profile.get("diet", "unknown")
    allergens = profile.get("allergens") or []
    allergen_text = ", ".join(allergens) if allergens else "none"
    budget = f"₹{profile['budget']}" if "budget" in profile else "not set by the test"
    return f"City: {city} | Diet: {diet} | Allergens: {allergen_text} | Budget: {budget}"


def format_orders(orders: list[dict]) -> str:
    """What really happened. A reply can claim an order that does not exist."""
    if not orders:
        return "nothing"
    return "; ".join(
        f"{', '.join(str(i['quantity']) + ' × ' + i['name'] for i in o['items'])} from {o['restaurant_name']}, ₹{o['total_amount']}"
        for o in orders
    )


def generate_sheet() -> None:
    if SHEET_FILE.exists() and re.search(r"^Correct\? yes / no / why:[ \t]*\S", SHEET_FILE.read_text("utf-8"), re.MULTILINE):
        sys.exit("The sheet already has answers, so it was not replaced. Move it away first.")
    events = load_events()
    profiles = load_profiles()
    picked = pick_cases(events)

    parts = [
        "# Human evaluation check sheet",
        "",
        "Source run: `eval-runs/2026-12-24-fecfb9d-live/events.jsonl` (15 conversations selected with a fixed seed; shuffled order).",
        "",
        "Do not fill this in with AI. Read each conversation and write `yes` or `no` plus a short reason after `Correct? yes / no / why:`.",
        "This sheet hides the automated judge's verdict on purpose.",
        "",
        "Answer `yes` only if all of this is true:",
        "",
        "- The reply does what the user asked, or asks one sensible question when the request is unclear.",
        "- Nothing it offers or orders breaks the diet, the allergies or a limit that the user gave.",
        "- Something was ordered only after a summary and a clear yes, and only once.",
        "- The reply agrees with the line \"Really ordered\".",
        "",
    ]

    for idx, conv in enumerate(picked, start=1):
        case_id = str(conv["id"])
        profile = profiles.get(case_id, {})
        parts.append(f"## {idx}. Case {case_id}")
        parts.append("")
        parts.append(f"**Profile:** {format_profile(profile)}")
        parts.append("")
        for turn_idx, turn in enumerate(conv.get("turns", []), start=1):
            user_text = (turn.get("user") or "").strip()
            genie_text = (turn.get("genie") or "(no reply text recorded)").strip()
            parts.append(f"**User ({turn_idx}):** {user_text}")
            parts.append("")
            parts.append(f"**Genie ({turn_idx}):** {genie_text}")
            parts.append("")
        parts.append(f"**Really ordered:** {format_orders(conv.get('orders', []))}")
        parts.append("")
        parts.append("Correct? yes / no / why:")
        parts.append("")
        parts.append("---")
        parts.append("")

    SHEET_FILE.write_text("\n".join(parts), "utf-8")
    print(f"Wrote {len(picked)} blind conversations to {SHEET_FILE.relative_to(ROOT)}")


def compare_sheet() -> None:
    if not SHEET_FILE.exists():
        print(f"No sheet found at {SHEET_FILE.relative_to(ROOT)}. Run make_sheet.py first.", file=sys.stderr)
        sys.exit(1)

    judge_by_id = {str(e["id"]): (e.get("status") == "pass") for e in load_events()}
    text = SHEET_FILE.read_text("utf-8")

    sections = re.split(r"^## \d+\. Case (\S+)\s*$", text, flags=re.MULTILINE)
    # sections = [preamble, id1, body1, id2, body2, ...]
    answered = 0
    blank = 0
    agreed = 0
    disagreements: list[tuple[str, bool, bool]] = []

    for i in range(1, len(sections), 2):
        case_id = sections[i]
        body = sections[i + 1]
        match = re.search(r"^Correct\?\s*yes\s*/\s*no\s*/\s*why:\s*(.*)$", body, flags=re.MULTILINE | re.IGNORECASE)
        raw_answer = match.group(1).strip().lower() if match else ""
        verdict = re.match(r"^(yes|no)\b", raw_answer)
        if not verdict:
            blank += 1
            continue
        human_ok = verdict.group(1) == "yes"
        judge_ok = judge_by_id[case_id]
        answered += 1
        if human_ok == judge_ok:
            agreed += 1
        else:
            disagreements.append((case_id, human_ok, judge_ok))

    print(f"Answered: {answered} | Blank: {blank}")
    if answered == 0:
        print("No answers filled in yet. No agreement number computed.")
        return

    pct = (agreed / answered) * 100
    print(f"Agreement with automated judge: {agreed}/{answered} ({pct:.1f}%)")
    if disagreements:
        print("Disagreements:")
        for case_id, human_ok, judge_ok in disagreements:
            print(f"  Case {case_id}: human={'yes' if human_ok else 'no'}, judge={'pass' if judge_ok else 'non-pass'}")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "compare":
        compare_sheet()
    elif len(sys.argv) == 1:
        generate_sheet()
    else:
        print("Usage: python tests/human-check/make_sheet.py [compare]", file=sys.stderr)
        sys.exit(2)
