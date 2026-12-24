"""Shared parts of the browser tests. They need a running app and Google Chrome. See README.md."""
import json
import os
import re
import sys
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "contract"))
from catalogue import DISHES, RESTAURANTS, allowed  # noqa: E402,F401

BASE = os.environ.get("TWIGGY_BASE_URL", "http://localhost:3001").rstrip("/")
BROWSER_NAME = os.environ.get("BROWSER", "chrome").strip().lower()
WIDTHS = {360: 740, 375: 780, 768: 1024, 1024: 768, 1440: 900}
# Adds up every layout jump that the user did not cause.
JUMPS = """window.__jumps = 0; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => {
  if (!e.hadRecentInput) window.__jumps += e.value; })).observe({ type: 'layout-shift', buffered: true }); } catch {}"""


def strip_csp_for_webkit(context):
    """WebKit still blocks wait_for_function/axe eval under script-src 'self' despite bypass_csp=True.
    Strip CSP on HTML document URLs in the test context only; never intercept /api/ so page.route mocks work."""
    if BROWSER_NAME != "webkit":
        return

    def _strip_doc_csp(route):
        try:
            resp = route.fetch()
            headers = {k: v for k, v in resp.headers.items() if k.lower() != "content-security-policy"}
            return route.fulfill(response=resp, headers=headers)
        except Exception:
            return route.fallback()

    context.route(re.compile(r"^https?://[^/]+/(?:index\.html|offline\.html|photos\.html)?(?:[?#].*)?$"), _strip_doc_csp)


class Person:
    """A new throwaway user with one open page."""

    def __init__(self, browser, width, profile):
        # In WebKit, an active service worker bypasses Playwright's page.route mocks intermittently.
        extra = {"service_workers": "block"} if BROWSER_NAME == "webkit" else {}
        self.context = browser.new_context(viewport={"width": width, "height": WIDTHS.get(width, 850)}, has_touch=width < 800,
                                           bypass_csp=True, **extra)  # Playwright waits with eval, which the site rightly blocks
        strip_csp_for_webkit(self.context)
        self.page = self.context.new_page()
        self.page.set_default_timeout(8000)
        self.page.add_init_script(JUMPS)
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        answer = self.context.request.post(f"{BASE}/api/eval/token", data=profile)
        assert answer.ok, answer.text()
        self.token = answer.json()["token"]
        self.page.goto(BASE)
        self.page.evaluate("t => localStorage.setItem('twiggy_genie_token', t)", self.token)
        self.page.reload()
        self.page.wait_for_selector("#home-title")

    def api(self, path, method="GET", **data):
        answer = self.context.request.fetch(f"{BASE}/api{path}", method=method, headers={"Authorization": f"Bearer {self.token}"}, **({"data": data} if data else {}))
        assert answer.ok, answer.text()
        return answer.json()

    def go(self, place):
        self.page.evaluate("p => { location.hash = p }", place)
        self.page.wait_for_timeout(200)
        self.page.wait_for_function("!document.querySelector('main .working')")

    def text(self, selector="main"):
        return self.page.locator(selector).first.inner_text()

    def order_from_cart(self):
        self.go("cart")
        self.page.locator('button:has-text("Review order"):visible').click()
        self.page.locator('button:has-text("Place order for"):visible').click()
        self.page.wait_for_selector("#orders-title")
        self.page.wait_for_selector("text=/ORD-/")
        return re.search(r"ORD-\w+", self.text())[0]

    def genie_replies(self, *events):
        """Answers the next chat messages with these events, so no AI is needed."""
        body = "".join(f"event: {name}\ndata: {json.dumps(data)}\n\n" for name, data in events)
        self.page.route("**/api/chat", lambda r: r.fulfill(status=200, content_type="text/event-stream", body=body))


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as p:
        if BROWSER_NAME == "chrome":
            instance = p.chromium.launch(channel="chrome", args=["--no-sandbox"])
        elif BROWSER_NAME == "webkit":
            instance = p.webkit.launch()
        elif BROWSER_NAME == "firefox":
            instance = p.firefox.launch()
        else:
            raise ValueError(f"Unsupported BROWSER={BROWSER_NAME!r}. Use chrome, webkit, or firefox.")
        yield instance
        instance.close()


@pytest.fixture
def person(browser):
    people = []

    def make(width=1440, diet="veg", allergens=(), city="Bengaluru", budget=1500):
        people.append(Person(browser, width, {"diet": diet, "allergens": list(allergens), "city": city, "budget": budget}))
        return people[-1]

    yield make
    for one in people:
        assert one.errors == [], "the page threw an error"
        one.context.close()
