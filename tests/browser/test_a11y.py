"""Accessibility checks with axe-core across key pages at 375 px and 1440 px."""
import json
import pytest
from axe_playwright_python.sync_playwright import Axe

AXE = Axe()
PAGES = ["home", "menu=R085", "cart", "orders", "connect", "help", "genie", "genie-beside-menu"]


def _serious_or_critical(results):
    violations = results.response.get("violations", [])
    return [
        {
            "id": v.get("id"),
            "impact": v.get("impact"),
            "help": v.get("help"),
            "nodes": [
                {"target": n.get("target"), "summary": n.get("failureSummary")}
                for n in v.get("nodes", [])[:3]
            ],
        }
        for v in violations
        if v.get("impact") in ("serious", "critical")
    ]


@pytest.mark.parametrize("width", [375, 1440])
def test_pages_have_no_serious_or_critical_axe_violations(person, width):
    p = person(width, "veg", ("peanut",), "Bengaluru", 1500)
    # Give the user one real order and one item in the cart so those views are populated.
    dish = p.api("/restaurants/R085/menu")["dishes"][0]
    p.api("/cart/items", "POST", dish_id=dish["dish_id"], quantity=1)
    preview = p.api("/orders/preview", "POST")
    p.api("/orders", "POST", confirmation_id=preview["confirmation_id"])
    p.api("/cart/items", "POST", dish_id=dish["dish_id"], quantity=1)

    p.genie_replies(
        ("session", {"session_id": "00000000-0000-0000-0000-000000000003"}),
        ("text", {"delta": "Here to help with this menu."}),
        ("done", {"message": "Here to help with this menu.", "tool_calls": 0, "latency_ms": 1, "usage": []}),
    )

    bad = {}
    for target in PAGES:
        if target == "genie-beside-menu":
            p.go("menu=R085")
            if not p.page.locator("#chat-input").is_visible():
                p.page.locator("ul[aria-label='Things to ask Genie here'] button:visible").first.click()
            p.page.wait_for_selector("text=Here to help with this menu.")
        else:
            p.go(target)
        p.page.wait_for_timeout(200)
        issues = _serious_or_critical(AXE.run(p.page))
        if issues:
            bad[target] = issues
        if target == "genie-beside-menu" and width < 1024:
            p.page.get_by_role("button", name="Close Genie").click()

    assert bad == {}, json.dumps(bad, indent=2)
