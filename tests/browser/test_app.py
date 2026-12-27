"""What a user sees and can do, checked in a real Chrome. No AI is called."""
import json
import re
from pathlib import Path

import pytest
from conftest import BASE, BROWSER_NAME, DISHES, RESTAURANTS, WIDTHS, allowed, strip_csp_for_webkit  # noqa: E402

PEOPLE = [
    ("jain", (), "Mumbai"),
    ("veg", ("dairy", "gluten"), "Delhi"),
    ("nonveg", (), "Hyderabad"),
]
PLACES = ["home", "browse", "menu=R085", "genie", "cart", "orders", "connect", "help"]
MENU = {}
for d in DISHES:
    MENU.setdefault(d["restaurant_id"], []).append(d)
CITY_NAMES = lambda city: {r["name"] for r in RESTAURANTS.values() if r["city"] == city}  # noqa: E731


def shown_restaurants(p):
    return p.page.locator("main li.card:visible button.text-xl").all_inner_texts()


def set_profile(p, city=None, diet=None):
    p.page.get_by_role("button", name="Change your food profile").click()
    box = p.page.locator("dialog[open]")
    if city:
        box.get_by_label("City").select_option(city)
        box.get_by_label("Delivery address").fill(f"12 Station Road, {city}")
    if diet:
        box.locator("label", has_text=diet).first.click()
    box.get_by_role("button", name="Save changes").click()
    p.page.wait_for_function("!document.querySelector('dialog[open]')")


# --- Part C: three different people ---


@pytest.mark.parametrize("diet,allergens,city", PEOPLE)
def test_everything_shown_fits_the_person(person, diet, allergens, city):
    p = person(1440, diet, allergens, city)
    p.go("home")
    home = p.text()
    assert "Order again" not in home, "a new user has no past orders"
    assert set(shown_restaurants(p)) <= CITY_NAMES(city)
    p.go("browse")
    names = shown_restaurants(p)
    assert names and set(names) <= CITY_NAMES(city)
    checked = 0
    for place in [r for r in RESTAURANTS.values() if r["city"] == city and r["is_open"]][:6]:
        p.go(f"menu={place['id']}")
        show_all = p.page.locator("section[aria-labelledby=menu-title] button[aria-expanded='false']:has-text('Show all ')")
        while show_all.count() > 0:
            show_all.first.click()
        rows = p.page.locator("section[aria-labelledby=menu-title] li:has(button[aria-label^='Add '])")
        for row in rows.all_inner_texts():
            price = int(re.search(r"₹([\d,]+)", row)[1].replace(",", ""))
            same = [d for d in MENU[place["id"]] if d["name"] in row.split("\n") and d["price"] == price]
            assert same and any(allowed(d, diet, list(allergens)) for d in same), f"{place['id']}: {row!r}"
            checked += 1
    assert checked > 10


@pytest.mark.parametrize("diet,allergens,city", PEOPLE)
def test_every_dish_the_server_returns_fits(person, diet, allergens, city):
    p, by_id = person(1440, diet, allergens, city), {d["id"]: d for d in DISHES}
    seen = 0
    for place in [r for r in RESTAURANTS.values() if r["city"] == city]:
        for dish in p.api(f"/restaurants/{place['id']}/menu")["dishes"]:
            assert allowed(by_id[dish["dish_id"]], diet, list(allergens)), dish["name"]
            seen += 1
    assert seen > 20


def test_home_follows_a_new_city_and_diet_without_a_reload(person):
    p = person(1440, "nonveg", (), "Bengaluru")
    p.go("home")
    p.page.evaluate("window.__sameDocument = true")
    set_profile(p, city="Chennai", diet="Jain")
    p.page.wait_for_selector("text=Top rated in Chennai")
    assert "jain" in p.text("section[aria-labelledby=home-title]").lower()
    assert set(shown_restaurants(p)) <= CITY_NAMES("Chennai")
    assert p.page.evaluate("window.__sameDocument") is True
    p.go("browse")
    assert "Restaurants in Chennai" in p.text()
    assert set(shown_restaurants(p)) <= CITY_NAMES("Chennai")


@pytest.mark.parametrize("place", ["home", "browse", "menu=R085"])
def test_old_dishes_leave_the_screen_at_once(person, place):
    """While the new answer is still on its way, no dish of the old diet may stay."""
    p = person(1440, "nonveg", (), "Bengaluru")
    p.go(place)
    waiting = []
    p.page.route(re.compile(r"/api/restaurants"), lambda r: waiting.append(r))
    set_profile(p, diet="Jain")
    p.page.wait_for_timeout(400)
    left = p.page.locator("main li button[aria-label^='Add ']:visible, main li.card:has(button.text-xl):visible").count()
    for r in waiting:
        r.continue_()
    p.page.unroute(re.compile(r"/api/restaurants"))
    assert left == 0, f"{left} old cards are still shown"


def test_genie_does_not_offer_old_dishes_after_a_diet_change(person):
    p = person(1440, "nonveg", (), "Bengaluru")
    dish = next(d for d in MENU["R085"] if d["veg_type"] == "veg" and not d["jain_friendly"])
    found = {"restaurants": [{"restaurant_id": "R085", "name": "Sweet Corner 85", "dishes": [{**dish, "dish_id": dish["id"], "eta_minutes": 20}]}], "total": 1}
    p.genie_replies(("session", {"session_id": "00000000-0000-0000-0000-000000000001"}), ("tool_call", {"id": "1", "name": "search_restaurants", "args": {}}),
                    ("tool_result", {"id": "1", "name": "search_restaurants", "is_error": False, "data": found}),
                    ("text", {"delta": "Here is one."}), ("done", {"message": "Here is one.", "tool_calls": 1, "latency_ms": 5}))
    p.go("genie")
    p.page.fill("#chat-input", "Show me something")
    p.page.keyboard.press("Enter")
    p.page.wait_for_selector("ul[aria-label='Dishes that Genie found'] li")
    set_profile(p, diet="Jain")
    p.page.wait_for_timeout(300)
    assert p.page.locator("ul[aria-label='Dishes that Genie found'] li").count() == 0


# --- Part D: one whole order ---


def test_order_from_home_to_reorder(person):
    p = person(1440, "veg", (), "Bengaluru")
    p.go("home")
    tile = p.page.locator("section[aria-label^='Under'] li").first
    price = int(re.search(r"₹(\d+)", tile.inner_text())[1])
    tile.locator("button[aria-label^='Add ']").click()
    tile.locator("button[aria-label^='One more']").click()
    p.page.wait_for_function("document.querySelector('header').innerText.includes('2 items')")
    p.go("cart")
    assert f"₹{price * 2}" in p.text("aside")
    assert p.api("/cart")["total_amount"] == price * 2

    order = p.order_from_cart()
    assert len(p.api("/orders")["orders"]) == 1
    p.go("home")
    banner = p.page.locator("main button:has-text('Track')")
    assert p.api("/orders")["orders"][0]["restaurant_name"] in banner.inner_text()
    banner.click()
    # Not just the number: the hidden message for screen readers has it too, before the page opens.
    p.page.locator("li:has([role=status])", has_text=order).first.wait_for()

    p.go("home")
    assert p.page.locator("button[aria-label^='Reorder from']").count() == 1

    p.go("orders")
    p.page.get_by_role("button", name="Cancel order").first.click()
    p.page.locator("dialog[open] button:has-text('Cancel order')").click()
    p.page.wait_for_selector("text=Cancelled")
    assert p.api("/orders")["orders"][0]["status"] == "CANCELLED"
    p.go("home")
    assert p.page.locator("main button:has-text('Track')").count() == 0
    assert p.page.locator("button[aria-label^='Reorder from']").count() == 0, "a cancelled order is not a usual"


def test_track_opens_the_order_of_the_banner(person):
    """With two orders on their way, the older one must not be the one on the screen."""
    p = person(375, "veg", (), "Bengaluru")
    ids = []
    for place in ("R085", "R001"):
        dish = p.api(f"/restaurants/{place}/menu")["dishes"][0]
        p.api("/cart/items", "POST", dish_id=dish["dish_id"], quantity=1)
        ids.append(p.api("/orders", "POST", confirmation_id=p.api("/orders/preview", "POST")["confirmation_id"])["order_id"])
    p.page.reload()
    p.page.wait_for_selector("text=You have 2 orders in progress")
    p.page.locator("main button:has-text('Track')").click()
    p.page.wait_for_selector(f"text={ids[1]}")
    assert p.page.locator(f"text={ids[1]}").first.bounding_box()["y"] < 700


def test_reorder_checks_the_new_diet_and_allergies(person):
    p = person(1440, "nonveg", (), "Bengaluru")
    place = next(r for r in RESTAURANTS.values() if r["city"] == "Bengaluru" and r["is_open"]
                 and any(d["veg_type"] == "nonveg" for d in MENU[r["id"]]) and any(allowed(d, "jain", []) for d in MENU[r["id"]]))
    meat = next(d for d in MENU[place["id"]] if d["veg_type"] == "nonveg")
    fine = next(d for d in MENU[place["id"]] if allowed(d, "jain", []))
    for d in (meat, fine):
        p.api("/cart/items", "POST", dish_id=d["id"], quantity=1)
    p.api("/orders", "POST", confirmation_id=p.api("/orders/preview", "POST")["confirmation_id"])
    p.page.reload()
    p.page.wait_for_selector("#home-title")
    set_profile(p, diet="Jain")
    p.page.locator("button[aria-label^='Reorder from']").click()
    p.page.wait_for_selector("text=Left out, because of your diet")
    items = [i["dish_id"] for i in p.api("/cart")["items"]]
    assert items == [fine["id"]]


# --- Part E: sizes, keyboard, offline ---


@pytest.mark.parametrize("width", WIDTHS)
def test_no_overflow_and_no_jumps(person, width):
    p = person(width, "veg", ("peanut",), "Bengaluru")
    dish = p.api("/restaurants/R085/menu")["dishes"][0]
    p.api("/cart/items", "POST", dish_id=dish["dish_id"], quantity=1)
    bad = []
    for place in PLACES:
        p.page.goto("about:blank")
        p.page.goto(f"{BASE}/#{place}")
        p.page.wait_for_selector("header")
        p.page.wait_for_timeout(900)
        wide = p.page.evaluate("document.documentElement.scrollWidth - innerWidth")
        jumps = round(p.page.evaluate("window.__jumps"), 3)
        if wide > 0 or jumps > 0.02:
            bad.append((place, "overflow", wide, "jumps", jumps))
        p.page.mouse.wheel(0, 900)
        p.page.wait_for_timeout(150)
        assert p.page.locator("header").bounding_box()["y"] == 0, "the top bar stays in view"
        assert p.page.locator("nav[aria-label=Main]:visible").count() == 1, "there is exactly one main menu"
    assert bad == []


def tab_to(page, name, limit=60):
    for _ in range(limit):
        page.keyboard.press("Tab")
        here = page.evaluate("(document.activeElement.getAttribute('aria-label') || document.activeElement.innerText || '').trim()")
        if re.search(name, here):
            return here
    raise AssertionError(f"Tab never reached {name}")


@pytest.mark.skipif(BROWSER_NAME == "webkit", reason="macOS WebKit skips <button> elements on plain Tab unless OS full keyboard access is enabled")
def test_order_with_the_keyboard_only(person):
    p = person(1440, "veg", (), "Bengaluru")
    page = p.page
    tab_to(page, "^Restaurants$")
    page.keyboard.press("Enter")
    page.wait_for_selector("#browse-title")
    page.wait_for_selector("main li.card")
    tab_to(page, "^Sweet Corner 85$")
    ring = page.evaluate("getComputedStyle(document.activeElement).outlineStyle")
    assert ring != "none", "the focused element is visible"
    page.keyboard.press("Enter")
    page.wait_for_selector("#menu-title")
    tab_to(page, "^Add ")
    page.keyboard.press("Enter")
    page.wait_for_function("document.querySelector('header').innerText.includes('1 item')")
    # The button became a minus and a plus. The keyboard must still be in the same place.
    assert re.search("One (more|less)", page.evaluate("document.activeElement.getAttribute('aria-label') || ''")), "focus was lost after Add"
    p.go("cart")
    tab_to(page, "^Review order$")
    page.keyboard.press("Enter")
    page.wait_for_selector("button:has-text('Place order for')")
    page.keyboard.press("Escape")
    page.wait_for_selector("button:has-text('Review order')")
    assert page.evaluate("document.activeElement.innerText") == "Review order", "Escape returns to the button"
    page.keyboard.press("Enter")
    page.wait_for_selector("button:has-text('Place order for')")
    tab_to(page, "^Place order for", 5)
    page.keyboard.press("Enter")
    page.wait_for_selector("#orders-title")
    tab_to(page, "^Cancel order$")
    page.keyboard.press("Enter")
    page.wait_for_selector("dialog[open]")
    page.keyboard.press("Escape")
    page.wait_for_function("!document.querySelector('dialog[open]')")
    assert page.evaluate("document.activeElement.innerText") == "Cancel order"


@pytest.mark.skipif(BROWSER_NAME == "webkit", reason="macOS WebKit skips <button> elements on plain Tab unless OS full keyboard access is enabled")
def test_profile_and_genie_with_the_keyboard_only(person):
    p = person(1440)
    page = p.page
    tab_to(page, "food profile")
    page.keyboard.press("Enter")
    page.wait_for_selector("dialog[open]")
    for _ in range(25):
        page.keyboard.press("Tab")
        assert page.evaluate("!document.activeElement.closest('main') && !document.activeElement.closest('header')"), "Tab left the dialog"
    page.keyboard.press("Escape")
    page.wait_for_function("!document.querySelector('dialog[open]')")
    assert "food profile" in page.evaluate("(document.activeElement.getAttribute('aria-label') || document.activeElement.innerText || '')")
    page.keyboard.press("Shift+Tab")
    assert page.evaluate("document.activeElement !== document.body")
    p.genie_replies(("text", {"delta": "Hello there."}), ("done", {"message": "Hello there.", "tool_calls": 0, "latency_ms": 5}))
    p.go("genie")
    tab_to(page, "Message Genie|^$|Speak")
    page.focus("#chat-input")
    page.keyboard.type("Hi")
    page.keyboard.press("Enter")
    page.wait_for_selector("text=Hello there.")
    assert page.evaluate("document.activeElement.id") == "chat-input"


@pytest.mark.parametrize("place", ["home", "browse", "menu=R085"])
def test_a_failed_page_can_be_tried_again(person, place):
    p = person(375)
    p.page.route(re.compile(r"/api/restaurants"), lambda r: r.abort())
    p.page.goto("about:blank")
    p.page.goto(f"{BASE}/#{place}")
    p.page.wait_for_selector("main [role=alert]")
    p.page.unroute(re.compile(r"/api/restaurants"))
    p.page.locator("main button:has-text('Try again')").click()
    p.page.wait_for_selector("main li button[aria-label^='Add '], main li.card")
    assert p.page.locator("main [role=alert]").count() == 0


def test_offline_is_said_and_work_goes_on_afterwards(person):
    p = person(375)
    p.context.set_offline(True)
    p.page.wait_for_selector("text=You are offline")
    p.page.evaluate("location.hash='#browse'")
    p.page.wait_for_selector("main button:has-text('Try again')")
    p.context.set_offline(False)
    p.page.wait_for_function("!document.body.innerText.includes('You are offline')")
    p.page.wait_for_selector("main li.card", timeout=5000)


def test_a_server_that_does_not_answer_is_not_a_logout(person):
    p = person(375)
    p.page.route("**/api/**", lambda r: r.abort())
    p.page.reload()
    p.page.wait_for_selector("button:has-text('Try again')")
    assert p.page.locator("#password").count() == 0, "the login page is shown to a user who is logged in"
    p.page.unroute("**/api/**")
    p.page.locator("button:has-text('Try again')").click()
    p.page.wait_for_selector("#home-title")


@pytest.mark.skipif(BROWSER_NAME == "webkit", reason="Playwright WebKit throws an internal error on page.goto while offline and blocks service workers in test contexts")
def test_opening_the_site_without_a_connection_is_not_blank(person):
    p = person(375)
    p.page.evaluate("navigator.serviceWorker.ready.then(() => true)")
    p.context.set_offline(True)
    p.page.goto(BASE)
    p.page.wait_for_selector("text=/offline/i")
    assert "offline" in p.page.inner_text("body").lower()
    p.context.set_offline(False)


def test_opening_hours_do_not_contradict_the_status(person):
    p = person(1440)
    p.go("menu=R085")
    assert "Open now" in p.text()
    p.go("browse")
    closed = [r["name"] for r in RESTAURANTS.values() if r["city"] == "Bengaluru" and not r["is_open"]]
    for name in closed:
        card = p.page.locator("main li.card", has_text=name)
        if card.count():
            assert "Closed" in card.inner_text() and "Opens at" not in card.inner_text()


def test_cart_buttons_keep_the_keyboard_focus(person):
    p = person(1440)
    dish = p.api("/restaurants/R085/menu")["dishes"][0]
    p.api("/cart/items", "POST", dish_id=dish["dish_id"], quantity=1)
    p.page.reload()
    p.go("cart")
    more = p.page.locator("aside button[aria-label^='One more']")
    more.focus()
    for total in (2, 3, 4):
        p.page.keyboard.press("Enter")
        p.page.wait_for_selector(f"aside [aria-label='Quantity {total}']")
        assert "One more" in p.page.evaluate("document.activeElement.getAttribute('aria-label') || 'lost'")


def test_a_token_for_an_assistant_can_be_cancelled(person):
    p = person(1440)
    p.go("connect")
    before = p.page.locator("ul[aria-label='Connected apps'] li").count()
    p.page.get_by_role("button", name="Create a key").click()
    rows = p.page.locator("ul[aria-label='Connected apps'] li")
    p.page.wait_for_function("n => document.querySelectorAll(\"ul[aria-label='Connected apps'] li\").length === n + 1", arg=before)
    rows.first.get_by_role("button").click()
    p.page.wait_for_function("n => document.querySelectorAll(\"ul[aria-label='Connected apps'] li\").length === n", arg=before)


def test_genie_shows_real_steps_and_a_readable_error(person):
    p = person(375)
    p.genie_replies(("session", {"session_id": "00000000-0000-0000-0000-000000000001"}), ("tool_call", {"id": "1", "name": "view_cart", "args": {}}),
                    ("tool_result", {"id": "1", "name": "view_cart", "is_error": False, "data": {"item_count": 0}}),
                    ("error", {"code": "MODEL_BUSY", "message": "The AI model is temporarily busy due to high demand. Please try again in a moment."}))
    p.go("genie")
    p.page.fill("#chat-input", "What is in my cart?")
    p.page.keyboard.press("Enter")
    p.page.wait_for_selector("text=The AI model is temporarily busy")
    assert re.search(r"Checked your cart, 0 items\s+(under )?\d+\.\d s", p.text())
    assert p.page.get_by_role("button", name="Try again").count() == 1


# A stand-in for the browser's speech service. It proves the messages and the settings, not a real microphone.
FAKE_SPEECH = """window.webkitSpeechRecognition = window.SpeechRecognition = class {
  start() { window.__heardIn = this.lang; setTimeout(() => { this.onerror({ error: window.__speechError }); this.onend(); }, 50); }
  stop() {} abort() {} };"""


@pytest.mark.parametrize("error,says", [("not-allowed", "The microphone is blocked"), ("audio-capture", "No microphone was found"), ("no-speech", "Nothing was heard"), ("network", "does not work in Brave")])
def test_voice_problems_are_explained(person, error, says):
    p = person(375)
    # Test the clear SpeechRecognition error path when MediaRecorder fallback is unavailable.
    p.page.add_init_script("window.MediaRecorder = undefined;" + FAKE_SPEECH + f"window.__speechError = '{error}';")
    p.page.reload()
    p.go("genie")
    p.page.get_by_role("button", name="Speak your order").click()
    p.page.wait_for_selector(f"text={says}")
    assert p.page.get_by_role("button", name="Speak your order").is_visible(), "the user can try again"


def test_voice_network_error_falls_back_to_mediarecorder(person):
    p = person(375)
    mock_recorder = """
    window.MediaRecorder = class {
      constructor(stream, opts) { this.stream = stream; this.mimeType = opts?.mimeType || 'audio/webm'; this.state = 'inactive'; }
      static isTypeSupported(t) { return t === 'audio/webm'; }
      start() { this.state = 'recording'; window.__mrStarted = true; }
      stop() {
        this.state = 'inactive';
        if (this.ondataavailable) this.ondataavailable({ data: new Blob(['fake-audio'], { type: 'audio/webm' }) });
        if (this.onstop) this.onstop();
      }
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
    });
    """
    p.page.add_init_script(FAKE_SPEECH + "window.__speechError = 'network';" + mock_recorder)
    p.page.route("**/api/voice/transcribe*", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"text": "Two idlis please"})))
    p.genie_replies(
        ("session", {"session_id": "00000000-0000-0000-0000-000000000009"}),
        ("text", {"delta": "Found idlis for you."}),
        ("done", {"message": "Found idlis for you.", "tool_calls": 0, "latency_ms": 1, "usage": []}),
    )
    p.page.reload()
    p.go("genie")
    p.page.get_by_role("button", name="Speak your order").click()
    # Wait for FAKE_SPEECH's 50ms 'network' error to trigger the MediaRecorder fallback.
    p.page.wait_for_function("window.__mrStarted === true")
    p.page.get_by_role("button", name="Stop listening").click()
    p.page.wait_for_selector("text=Two idlis please")
    p.page.wait_for_selector("text=Found idlis for you.")


def test_the_voice_language_is_kept_after_a_reload(person):
    p = person(375)
    p.page.add_init_script(FAKE_SPEECH + "window.__speechError = 'no-speech';")
    p.page.reload()
    p.go("genie")
    p.page.get_by_label("Speak in").select_option("hi-IN")
    p.page.reload()
    p.page.wait_for_selector("header")
    assert p.page.get_by_label("Speak in").input_value() == "hi-IN"
    p.page.get_by_role("button", name="Speak your order").click()
    p.page.wait_for_function("() => window.__heardIn === 'hi-IN'")
    p.page.get_by_label("Speak in").select_option("en-IN")
    p.page.get_by_role("button", name="Speak your order").click()
    p.page.wait_for_function("() => window.__heardIn === 'en-IN'")


# --- Genie beside every page ---


def sent_message(p, tool="add_to_cart", result={"item_count": 1, "total_amount": 272}, says="It is in your cart."):
    """Notes what the page sends to Genie, and answers with a short text."""
    sent = []
    body = "".join(f"event: {name}\ndata: {json.dumps(data)}\n\n" for name, data in (
        ("session", {"session_id": "00000000-0000-0000-0000-000000000001"}),
        ("tool_call", {"id": "1", "name": tool, "args": {}}),
        ("tool_result", {"id": "1", "name": tool, "is_error": False, "data": result}),
        ("text", {"delta": says}), ("done", {"message": says, "tool_calls": 1, "latency_ms": 1, "usage": []})))

    def answer(route):
        sent.append(route.request.post_data_json["message"])
        route.fulfill(status=200, content_type="text/event-stream", body=body)

    p.page.route("**/api/chat", answer)
    return sent


@pytest.mark.parametrize("width", [375, 1440])
def test_genie_answers_beside_the_menu(person, width):
    p = person(width)
    p.api("/cart/items", "POST", dish_id="D2118", quantity=1)  # what the tool in the answer below did
    sent = sent_message(p)
    p.go("menu=R085")
    name = RESTAURANTS["R085"]["name"]
    p.page.get_by_label("Cannot decide? I know this menu.").fill("Something filling")
    p.page.keyboard.press("Enter")
    p.page.wait_for_selector("text=It is in your cart.")
    assert sent == [f"Something filling, from {name}"], "Genie is told which restaurant this is about"
    assert p.page.evaluate("location.hash") == "#menu=R085", "the menu stays open"
    # The next steps fit what Genie has just done, and one tap sends them.
    p.page.get_by_role("button", name="Show my order summary").click()
    p.page.wait_for_function("document.querySelectorAll('article[aria-label=Genie]').length === 2")
    assert sent[1] == "Show my order summary"
    p.page.focus("#chat-input")
    p.page.keyboard.press("Escape")
    p.page.wait_for_selector("#chat-input", state="hidden")
    assert p.page.locator("#menu-title").is_visible()
    # The same chat goes on on its own page.
    p.go("genie")
    assert p.page.get_by_text("It is in your cart.").first.is_visible()


def test_genie_does_not_suggest_what_was_just_asked(person):
    p = person(1440)
    sent = sent_message(p, "get_menu", {}, "The vada is rated best.")
    p.go("menu=R085")
    asks = p.page.locator("ul[aria-label='Things to ask Genie here'] button:visible")
    first, others = asks.first.inner_text(), asks.all_inner_texts()[1:]
    asks.first.click()
    p.page.wait_for_selector("ul[aria-label='Say next']")
    assert sent == [first]
    assert p.page.locator("ul[aria-label='Say next'] button").all_inner_texts() == others


def test_the_genie_button_opens_and_gives_the_focus_back(person):
    p = person(1440)
    p.go("browse")
    p.page.locator("button:has-text('Ask Genie'):visible").last.click()
    p.page.wait_for_function("document.activeElement.id === 'chat-input'")
    p.page.keyboard.press("Escape")
    p.page.wait_for_function("document.activeElement.innerText.trim() === 'Ask Genie'")


@pytest.mark.parametrize("width", WIDTHS)
def test_nothing_overflows_with_genie_open(person, width):
    p = person(width)
    sent_message(p)
    p.api("/cart/items", "POST", dish_id=p.api("/restaurants/R085/menu")["dishes"][0]["dish_id"], quantity=1)
    for place in ("browse", "menu=R085", "cart"):
        p.go(place)
        if not p.page.locator("#chat-input").is_visible():
            p.page.locator("ul[aria-label='Things to ask Genie here'] button:visible").first.click()
        p.page.wait_for_selector("text=It is in your cart.")
        assert p.page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, place
        if width < 1024:
            p.page.get_by_role("button", name="Close Genie").click()


def test_every_food_has_a_photo_with_a_credit():
    root = Path(__file__).resolve().parents[2] / "client"
    credits = (root / "public/photos.html").read_text("utf-8")
    for food in {re.sub(r" \(.*", "", d["name"]) for d in DISHES}:
        file = root / "src/photos" / food.lower().replace(" ", "-")
        for path in (Path(f"{file}.webp"), Path(f"{file}-s.webp")):
            assert 1_500 < path.stat().st_size < 120_000, path.name
        assert f"<b>{food}</b>" in credits, food
    for path in (root / "src/photos").glob("*-2.webp"):
        food = path.stem[:-2].replace("-", " ").title()
        small = path.with_name(f"{path.stem}-s.webp")
        assert 1_500 < path.stat().st_size < 120_000, path.name
        assert 1_500 < small.stat().st_size < 120_000, small.name
        assert f"<b>{food} (second photo)</b>" in credits, food


def test_try_the_demo_gives_two_visitors_separate_carts(browser):
    first_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, bypass_csp=True)
    second_ctx = browser.new_context(viewport={"width": 1440, "height": 900}, bypass_csp=True)
    strip_csp_for_webkit(first_ctx)
    strip_csp_for_webkit(second_ctx)
    try:
        p1 = first_ctx.new_page()
        p2 = second_ctx.new_page()
        p1.set_default_timeout(8000)
        p2.set_default_timeout(8000)

        for page in (p1, p2):
            page.goto(BASE)
            page.get_by_role("button", name="Try the demo").click()
            page.wait_for_selector("#home-title")
            assert ", Guest?" not in page.locator("#home-title").inner_text()

        # First guest adds a dish to their cart
        tile = p1.locator("section[aria-label^='Under'] li").first
        tile.locator("button[aria-label^='Add ']").click()
        p1.wait_for_function("document.querySelector('header').innerText.includes('1 item')")

        # Second guest's cart must still be empty
        p2.evaluate("location.hash = 'cart'")
        p2.wait_for_selector("#empty-title")
        assert "empty" in p2.locator("main").inner_text().lower()
        assert "1 item" not in p2.locator("header").inner_text()
    finally:
        first_ctx.close()
        second_ctx.close()


def test_track_order_no_orders_label_and_real_refusal_label(person):
    p = person(1440)
    p.genie_replies(
        ("session", {"session_id": "00000000-0000-0000-0000-000000000002"}),
        ("tool_call", {"id": "t1", "name": "track_order", "args": {}}),
        ("tool_result", {"id": "t1", "name": "track_order", "is_error": True, "data": {"error": "ORDER_NOT_FOUND", "message": "You have not placed any orders yet."}}),
        ("tool_call", {"id": "t2", "name": "add_to_cart", "args": {"dish_id": "D1"}}),
        ("tool_result", {"id": "t2", "name": "add_to_cart", "is_error": True, "data": {"error": "ALLERGEN_CONFLICT", "message": "Contains peanut."}}),
        ("text", {"delta": "Done."}),
        ("done", {"message": "Done.", "tool_calls": 2, "latency_ms": 1, "usage": []}),
    )
    p.go("genie")
    p.page.fill("#chat-input", "where is my order?")
    p.page.keyboard.press("Enter")
    p.page.wait_for_selector("text=Done.")
    step_labels = p.page.locator("article[aria-label='Genie'] details > summary").all_inner_texts()
    assert any("No orders yet" in s and not s.strip().startswith("Stopped:") for s in step_labels), step_labels
    assert any(s.strip().startswith("Stopped:") and "Contains peanut." in s for s in step_labels), step_labels


@pytest.mark.parametrize("width", [1024, 1040, 1100, 1440])
def test_header_keeps_cart_and_diet_readable_at_laptop_widths(person, width):
    p = person(width, "veg", ("peanut",), "Bengaluru")
    dish = p.api("/restaurants/R085/menu")["dishes"][0]
    p.api("/cart/items", "POST", dish_id=dish["dish_id"], quantity=2)
    p.page.reload()
    p.page.wait_for_selector("header")
    p.page.wait_for_function("document.querySelector('header').innerText.includes('2 items')")
    info = p.page.evaluate("""() => {
      const cartBtn = document.querySelector("header button[aria-label^='Cart,']");
      const cartSpan = cartBtn?.querySelector('span');
      const dietSpan = Array.from(document.querySelectorAll('header span')).find(s => s.textContent?.trim() === 'Vegetarian');
      const range = document.createRange();
      range.selectNodeContents(cartSpan || cartBtn);
      const tops = Array.from(range.getClientRects()).map(r => Math.round(r.top));
      const sameLine = tops.length > 0 && (Math.max(...tops) - Math.min(...tops)) <= 2;
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        cartSameLine: sameLine,
        cartHeight: cartBtn ? cartBtn.getBoundingClientRect().height : 0,
        cartText: cartBtn?.innerText.trim(),
        dietFound: Boolean(dietSpan),
        dietTruncated: dietSpan ? dietSpan.scrollWidth > dietSpan.clientWidth : true,
      };
    }""")
    assert info["overflow"] <= 0, info
    assert info["cartSameLine"] and info["cartHeight"] <= 48 and "\n" not in (info["cartText"] or ""), info
    assert info["dietFound"] and not info["dietTruncated"], info


def test_shorter_menus_expand_keep_cart_and_focus(person):
    p = person(1440, "nonveg", (), "Bengaluru")
    # Pick the first open Bengaluru restaurant with a dish group of 4+ choices.
    target = None
    for place in [r for r in RESTAURANTS.values() if r["city"] == "Bengaluru" and r["is_open"]]:
        menu = p.api(f"/restaurants/{place['id']}/menu")
        groups = {}
        for d in menu["dishes"]:
            base = re.sub(r"\s*\([^)]*\)", "", d["name"]).strip()
            groups.setdefault(base, []).append(d)
        big = [(name, sorted(items, key=lambda x: x["price"])) for name, items in groups.items() if len(items) > 3]
        if big:
            big.sort(key=lambda kv: -len(kv[1]))
            target = (place["id"], menu["dishes"], big[0][0], big[0][1])
            break
    assert target is not None
    rest_id, all_server_dishes, group_name, group_dishes = target
    total = len(group_dishes)

    p.go(f"menu={rest_id}")
    section = p.page.locator(f"section[aria-label='{group_name}']")
    items = section.locator("li:has(button[aria-label^='Add '])")
    assert items.count() == 3
    for d in group_dishes[:3]:
        assert d["name"] in section.inner_text()

    toggle = section.locator("button[aria-expanded]")
    assert toggle.get_attribute("aria-expanded") == "false"
    assert f"Show all {total} choices" in toggle.inner_text()

    # Expand with keyboard and keep focus on the button.
    toggle.focus()
    p.page.keyboard.press("Enter")
    assert toggle.get_attribute("aria-expanded") == "true"
    assert items.count() == total
    assert p.page.evaluate("document.activeElement.hasAttribute('aria-expanded')")

    # Collapse again with keyboard.
    p.page.keyboard.press("Enter")
    assert toggle.get_attribute("aria-expanded") == "false"
    assert items.count() == 3

    # A dish in the cart always stays visible, even if it is not among the 3 cheapest.
    expensive = group_dishes[-1]
    p.api("/cart/items", "POST", dish_id=expensive["dish_id"], quantity=1)
    p.page.reload()
    p.go(f"menu={rest_id}")
    section = p.page.locator(f"section[aria-label='{group_name}']")
    assert expensive["name"] in section.inner_text()

    # Searching shows all matching choices automatically.
    p.page.get_by_label("Search this menu").fill(group_name)
    p.page.wait_for_timeout(150)
    assert section.locator("li").count() == total

    # Clear search, expand all groups, and verify every server dish is reachable.
    p.page.get_by_label("Search this menu").fill("")
    p.page.wait_for_timeout(150)
    show_all = p.page.locator("section[aria-labelledby=menu-title] button[aria-expanded='false']:has-text('Show all ')")
    while show_all.count() > 0:
        show_all.first.click()
    all_shown_text = p.page.locator("section[aria-labelledby=menu-title]").inner_text()
    for d in all_server_dishes:
        assert d["name"] in all_shown_text, d["name"]


def test_removing_a_dish_below_the_first_three_keeps_its_row_and_the_focus(person):
    p = person(1440, "veg", (), "Bengaluru")
    fourth = sorted((d for d in p.api("/restaurants/R085/menu")["dishes"] if d["name"].startswith("Masala Dosa")), key=lambda d: d["price"])[3]
    p.api("/cart/items", "POST", dish_id=fourth["dish_id"], quantity=1)
    p.page.reload()
    p.go("menu=R085")
    group = p.page.locator("section[aria-label='Masala Dosa']")
    assert group.locator("li").count() == 4
    group.locator("li").nth(3).locator("button").first.focus()
    p.page.keyboard.press("Enter")
    p.page.wait_for_function("document.querySelector('header').innerText.includes('Cart')")
    p.page.wait_for_timeout(300)
    assert group.locator("li").count() == 4
    assert p.page.evaluate("document.activeElement !== document.body")


def test_one_restaurant_shows_the_same_photo_on_every_page(person):
    p = person(1440, "veg", (), "Bengaluru")
    file = lambda box: re.sub(r"-[\w-]{8}\.webp$", "", box.locator("img").first.get_attribute("src").rsplit("/", 1)[1])
    tile = p.page.locator("li:has(button[aria-label^='Add Gulab Jamun']):has-text('Dosa Junction 7')").first
    tile.wait_for()
    on_home = file(tile)
    p.go("menu=R007")
    assert file(p.page.locator("section[aria-label='Gulab Jamun']")) == on_home
    assert file(p.page.locator("ul:has(> li > button:has-text('Gulab Jamun')) li:has-text('Gulab Jamun')").first).removesuffix("-s") == on_home


def test_a_long_profile_does_not_widen_a_small_phone(person):
    p = person(360, "eggetarian", ("tree_nut", "shellfish", "soy"), "Bengaluru")
    for width in (320, 360):
        p.page.set_viewport_size({"width": width, "height": 640})
        for place in ("home", "menu=R085", "genie", "connect", "help"):
            p.go(place)
            assert p.page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, (width, place)


# --- The order summary, its timer and the buttons that must stay in reach ---


def genie_summary(p, quantity):
    """Fills the cart and asks Genie for the summary. The real server answers this without AI."""
    dish = next(d for d in p.api("/restaurants/R085/menu")["dishes"] if d["name"].startswith("Masala Dosa"))
    p.api("/cart/items", "POST", dish_id=dish["dish_id"], quantity=quantity)
    p.page.reload()
    p.go("genie")
    p.page.fill("#chat-input", "show my order summary")
    p.page.keyboard.press("Enter")
    card = p.page.locator("section[aria-label='Order summary']")
    card.wait_for()
    p.page.wait_for_timeout(300)
    return dish, card


@pytest.mark.parametrize("width", [375, 1440])
def test_genie_shows_the_whole_order_before_the_yes(person, width):
    p = person(width, "veg", ("peanut",), "Bengaluru", 1500)
    dish, card = genie_summary(p, 2)
    cart = p.api("/cart")
    text = card.inner_text()
    for part in (cart["restaurant"]["name"], f"2 × {dish['name']}", f"₹{cart['total_amount']}", cart["delivery_address"], "safety checks passed"):
        assert part in text, part
    assert re.search(r"holds for (10:00|9:\d\d)", text), text
    assert "ask you twice" not in text
    assert p.api("/orders")["orders"] == [], "nothing is ordered before the yes"
    yes = card.get_by_role("button", name=f"Yes, place order for ₹{cart['total_amount']}")
    box = yes.bounding_box()
    assert box["y"] > 64 and box["y"] + box["height"] < p.page.viewport_size["height"], "the yes is in view without scrolling"
    yes.click()
    track = p.page.locator("section[aria-label^='Order ORD-']")
    track.wait_for()
    p.page.wait_for_timeout(500)
    orders = p.api("/orders")["orders"]
    assert len(orders) == 1 and orders[0]["order_id"] in track.inner_text()
    box = track.bounding_box()
    chat = p.page.locator("form:has(#chat-input)").bounding_box()
    assert box["y"] + box["height"] <= chat["y"], "the order that was just placed is not hidden below"


def test_genie_does_not_pull_a_reader_back_down(person):
    p = person(375, "veg", ("peanut",), "Bengaluru", 1500)
    genie_summary(p, 2)
    p.page.get_by_role("button", name="Yes, place order").click()
    p.page.locator("section[aria-label^='Order ORD-']").wait_for()
    p.page.wait_for_timeout(400)
    top = "document.querySelector('section[aria-label=\"Chat with Genie\"] .overflow-y-auto').scrollTop"
    p.page.mouse.move(180, 400)
    p.page.mouse.wheel(0, -400)
    p.page.wait_for_timeout(200)
    here = p.page.evaluate(top)
    p.page.set_viewport_size({"width": 375, "height": 700})
    p.page.wait_for_timeout(300)
    assert p.page.evaluate(top) <= here + 1, "the reader stays where they scrolled to"


def test_a_big_order_needs_two_yeses_and_says_so_early(person):
    p = person(375, "veg", (), "Bengaluru", 1500)
    _, card = genie_summary(p, 9)
    total = p.api("/cart")["total_amount"]
    assert total > 2000
    text = card.inner_text()
    assert "We will ask you twice." in text and "above ₹2,000" in text and "over your usual ₹1,500" in text
    card.get_by_role("button", name="Yes, place order").click()
    p.page.wait_for_selector("text=Not ordered yet. Please confirm once more.")
    assert p.api("/orders")["orders"] == [], "one yes is not enough above ₹2,000"
    second = p.page.locator("section[aria-label='Order summary']")
    assert "9 ×" in second.inner_text(), "the second question shows the order again"
    second.get_by_role("button", name=f"Yes, I am sure. Pay ₹{total:,}").click()
    p.page.locator("section[aria-label^='Order ORD-']").wait_for()
    assert len(p.api("/orders")["orders"]) == 1


@pytest.mark.parametrize("width", [360, 375, 768])
def test_review_order_is_in_reach_on_a_phone(person, width):
    p = person(width, "veg", ("peanut",), "Bengaluru")
    for dish in p.api("/restaurants/R085/menu")["dishes"][:6]:
        p.api("/cart/items", "POST", dish_id=dish["dish_id"], quantity=1)
    p.page.reload()
    p.go("cart")
    box = p.page.locator("button:has-text('Review order'):visible").bounding_box()
    genie = p.page.locator("nav[aria-label=Main]:visible button:has-text('Genie') span").first.bounding_box()
    assert box["y"] + box["height"] <= genie["y"], "the button is above the bottom bar, without scrolling"


def test_the_cuisine_filter_and_the_pictures_agree(person):
    p = person(1440, "veg", (), "Bengaluru")
    p.go("browse")
    p.page.locator("ul[aria-label=Cuisines] button", has_text="Chinese").click()
    assert p.page.get_by_label("Any cuisine").input_value() == "Chinese"
    p.page.get_by_label("Any cuisine").select_option("Desserts")
    p.page.wait_for_function("document.querySelectorAll('main li.card').length && [...document.querySelectorAll('main li.card')].every(c => c.innerText.includes('Desserts:'))")
    assert p.page.locator("ul[aria-label=Cuisines] button[aria-pressed=true]").inner_text().strip() == "Desserts"


# --- Quick-filter strip, concise order preview bubble, and Connect copy/verify controls ---


@pytest.mark.parametrize("width", [375, 1440])
def test_home_quick_filters_open_browse_without_overflow(person, width):
    p = person(width, "veg", ("peanut",), "Bengaluru")
    p.go("home")
    strip = p.page.locator("ul[aria-label='Quick filters']")
    strip.wait_for()
    assert strip.locator("button").all_inner_texts() == [
        "Open now",
        "Top rated 4.3+",
        "Under ₹200",
        "Fastest delivery",
    ]
    assert p.page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0

    strip.get_by_role("button", name="Open now").click()
    p.page.wait_for_selector("#browse-title")
    assert p.page.locator("button:has-text('Open now')").get_attribute("aria-pressed") == "true"

    p.go("home")
    p.page.locator("ul[aria-label='Quick filters']").get_by_role("button", name="Top rated 4.3+").click()
    p.page.wait_for_selector("#browse-title")
    assert p.page.get_by_label("Any rating").input_value() == "4.3"

    p.go("home")
    p.page.locator("ul[aria-label='Quick filters']").get_by_role("button", name="Under ₹200").click()
    p.page.wait_for_selector("#browse-title")
    assert p.page.get_by_label("Any price").input_value() == "200"

    p.go("home")
    p.page.locator("ul[aria-label='Quick filters']").get_by_role("button", name="Fastest delivery").click()
    p.page.wait_for_selector("#browse-title")
    assert p.page.get_by_label("Sort restaurants").input_value() == "time"


def test_genie_preview_bubble_stays_concise_above_summary_card(person):
    p = person(1440, "veg", ("peanut",), "Bengaluru", 1500)
    dish, card = genie_summary(p, 2)
    reply_article = p.page.locator("article[aria-label='Genie']").last
    bubble = reply_article.locator("div.max-w-\\[44rem\\]").inner_text()
    assert "Here is your order summary below" in bubble
    assert dish["name"] not in bubble
    assert "2 ×" not in bubble
    assert "2 ×" in card.inner_text()


def test_connect_copy_and_verify_controls(person):
    p = person(1440)
    # Stub clipboard so copy behavior is deterministic across headless engines.
    p.page.evaluate(
        "() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied.push(t); } } }); }"
    )
    p.go("connect")
    p.page.get_by_role("button", name="For developers").click()
    p.page.get_by_role("button", name="Copy URL").click()
    p.page.wait_for_function("window.__copied.length === 1")
    assert p.page.evaluate("window.__copied[0]") == f"{BASE}/mcp"

    # Default config copy uses safe placeholder.
    p.page.get_by_role("button", name="Copy setup").click()
    p.page.wait_for_function("window.__copied.length === 2")
    assert "<YOUR_KEY>" in p.page.evaluate("window.__copied[1]")

    # Even after creating a key, preview & copy still use <YOUR_KEY> until Show key is clicked.
    p.page.get_by_role("button", name="Create a key").click()
    p.page.wait_for_selector("button:has-text('Show key')")
    p.page.get_by_role("button", name="Show the setup").click()
    assert "<YOUR_KEY>" in p.page.locator("pre[aria-label='Setup for Claude Desktop']").inner_text()
    p.page.get_by_role("button", name="Copy setup").click()
    p.page.wait_for_function("window.__copied.length === 3")
    copied_hidden = p.page.evaluate("window.__copied[2]")
    assert "<YOUR_KEY>" in copied_hidden and "twg_" not in copied_hidden

    # Check connection pings the real server and confirms all 8 tools.
    p.page.get_by_role("button", name="Check connection").click()
    p.page.wait_for_selector("text=/mcp reachable, 8 of 8 tools ready")
    assert p.page.locator("#connect-dev-panel").get_by_text("Live", exact=True).count() == 8

    # Clean up the created key.
    p.page.locator("ul[aria-label='Connected apps'] li").first.get_by_role("button", name="Disconnect").click()
    p.page.wait_for_function("document.querySelectorAll(\"ul[aria-label='Connected apps'] li\").length === 0")


def test_empty_search_shows_recovery_controls_and_prefills_genie(person):
    p = person(1440, "veg", ("peanut",), "Bengaluru")
    p.go("browse")
    search = p.page.locator("section[aria-labelledby='browse-title']").get_by_label("Search dishes or restaurants")
    search.fill("pizza")
    p.page.wait_for_selector("button:has-text('Ask Genie for \"pizza\"')")
    assert p.page.get_by_role("button", name="Clear search").is_visible()
    chips = p.page.locator("ul[aria-label='Popular searches'] button")
    assert chips.count() == 4

    # Clicking Ask Genie opens Genie pre-filled with the query without auto-sending.
    p.page.get_by_role("button", name='Ask Genie for "pizza"').click()
    p.page.wait_for_selector("#chat-input")
    assert p.page.locator("#chat-input").input_value() == "pizza"
    p.page.get_by_role("button", name="Close Genie").click()
    p.page.wait_for_selector("#chat-input", state="hidden")

    # Clicking a popular chip loads real restaurant cards.
    chips.first.click()
    p.page.wait_for_selector("main li.card")
    assert p.page.locator("main li.card").count() > 0

    # Searching pizza again and clicking Clear search restores the full list.
    search.fill("pizza")
    p.page.wait_for_selector("button:has-text('Clear search')")
    p.page.get_by_role("button", name="Clear search").click()
    p.page.wait_for_selector("main li.card")
    assert search.input_value() == ""


def test_tts_503_falls_back_cleanly_to_female_browser_voice_without_alert(person):
    p = person(1440, "veg", ("peanut",), "Bengaluru")
    p.page.add_init_script("""
      window.__spoken = [];
      const mockVoices = [
        { name: 'Rishi', lang: 'en-IN', default: false, localService: true, voiceURI: 'rishi' },
        { name: 'Samantha', lang: 'en-US', default: false, localService: true, voiceURI: 'samantha' },
      ];
      const synth = {
        getVoices: () => mockVoices,
        addEventListener: () => {},
        removeEventListener: () => {},
        cancel: () => {},
        speak: (u) => {
          window.__spoken.push({ text: u.text, voice: u.voice?.name || null });
          window.__lastUtterance = u;
          setTimeout(() => { if (u.onend) u.onend(); }, 400);
        },
      };
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    """)
    p.page.route(
        "**/api/voice/speak",
        lambda r: r.fulfill(
            status=503,
            content_type="application/json",
            body=json.dumps({"error": "TTS_UNAVAILABLE", "fallback": True}),
        ),
    )
    p.genie_replies(
        ("session", {"session_id": "00000000-0000-0000-0000-000000000010"}),
        ("text", {"delta": "Crispy masala dosa is ready."}),
        ("done", {"message": "Crispy masala dosa is ready.", "tool_calls": 0, "latency_ms": 1, "usage": []}),
    )
    p.page.reload()
    p.go("genie")
    assert "aoede" not in p.page.inner_text("body").lower()
    voice_pill = p.page.get_by_role("button", name="Voice off")
    assert voice_pill.is_visible()
    voice_pill.click()
    p.page.wait_for_selector("button:has-text('Voice on')")

    p.page.fill("#chat-input", "Suggest a dosa")
    p.page.keyboard.press("Enter")
    p.page.wait_for_selector("text=Crispy masala dosa is ready.")
    p.page.wait_for_function("window.__spoken.length > 0")
    assert p.page.evaluate("window.__spoken[0].voice") == "Samantha"
    assert p.page.locator("text=Genie speaking").first.is_visible()
    assert p.page.locator("[role=alert]").count() == 0
    p.page.wait_for_selector("button:has-text('Voice on')")
    assert p.page.locator("[role=alert]").count() == 0


def test_home_has_no_voice_switch_that_does_not_switch_voice(person):
    """The old "Voice on" button on Home sent a question to Genie. The real switch is in the chat."""
    p = person(1440)
    p.go("home")
    assert p.page.get_by_role("button", name="Voice on").count() == 0
    p.go("genie")
    assert p.page.get_by_role("button", name="Voice off").count() == 1


# --- Final polish: real cart line, compact phone/laptop menu, compact phone login ---


def test_genie_shows_real_cart_line_from_add_to_cart_tool_result(person):
    p = person(1440, "veg", ("peanut",), "Bengaluru", 1500)
    saved_reply = "Added to your cart."
    p.api("/cart/items", "POST", dish_id="D2118", quantity=2)  # what the tool in the answer below did
    p.genie_replies(
        ("session", {"session_id": "00000000-0000-0000-0000-000000000021"}),
        ("tool_call", {"id": "a1", "name": "add_to_cart", "args": {"dish_id": "D2118", "quantity": 2}}),
        ("tool_result", {
            "id": "a1",
            "name": "add_to_cart",
            "is_error": False,
            "data": {
                "item_count": 2,
                "total_amount": 544,
                "items": [
                    {"dish_id": "D2118", "name": "Masala Dosa (Large)", "quantity": 2},
                ],
            },
        }),
        ("text", {"delta": saved_reply}),
        ("done", {"message": saved_reply, "tool_calls": 1, "latency_ms": 1, "usage": []}),
    )
    p.go("genie")
    p.page.fill("#chat-input", "add 2 masala dosa")
    p.page.keyboard.press("Enter")
    cart_line = p.page.get_by_test_id("real-cart-line")
    cart_line.wait_for()
    assert "2 × Masala Dosa (Large)" in cart_line.inner_text()
    assert "₹544" in cart_line.inner_text()
    bubble = p.page.locator("article[aria-label='Genie']").last.locator("div.max-w-\\[44rem\\]").inner_text()
    assert bubble.strip() == saved_reply
    offers = p.page.locator("ul[aria-label='Say next']")
    assert offers.locator("button").all_inner_texts() == ["Show my order summary", "Add a dessert from the same place"], "there are two already"
    # The user empties the cart beside the chat. Genie's old reply must not go on showing two dosas.
    p.page.get_by_role("button", name="Clear", exact=True).click()
    p.page.wait_for_selector("text=It is empty.")
    assert cart_line.count() == 0
    assert offers.count() == 0


def test_phone_menu_sticky_bars_are_compact_with_44px_targets(person):
    p = person(375, "veg", ("peanut",), "Bengaluru", 1500)
    p.go("menu=R085")
    p.page.wait_for_selector("#menu-title")
    p.page.evaluate("window.scrollTo(0, 600)")
    p.page.wait_for_timeout(200)
    info = p.page.evaluate("""() => {
      const hdr = document.querySelector('header').getBoundingClientRect();
      const sticky = document.querySelector('#menu-search').closest('.sticky').getBoundingClientRect();
      const search = document.querySelector('#menu-search').getBoundingClientRect();
      const chips = [...document.querySelectorAll('div[aria-label="Show only"] button')].map(b => Math.round(b.getBoundingClientRect().height));
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        headerH: Math.round(hdr.height),
        stickyH: Math.round(sticky.height),
        totalTop: Math.round(sticky.bottom),
        searchH: Math.round(search.height),
        minChipH: Math.min(...chips),
      };
    }""")
    assert info["overflow"] <= 0, info
    assert info["headerH"] <= 57, info
    assert info["stickyH"] <= 115, info
    assert info["totalTop"] <= 172, info
    assert info["searchH"] >= 44, info
    assert info["minChipH"] >= 44, info


def test_laptop_menu_shows_at_least_one_full_dish_without_scrolling(person):
    p = person(1440, "veg", ("peanut",), "Bengaluru", 1500)
    p.go("menu=R085")
    p.page.wait_for_selector("#menu-title")
    p.page.wait_for_timeout(200)
    info = p.page.evaluate("""() => {
      const dish = document.querySelector('section[aria-labelledby=menu-title] li:has(button[aria-label^="Add "])').getBoundingClientRect();
      return {
        vh: innerHeight,
        overflow: document.documentElement.scrollWidth - innerWidth,
        top: Math.round(dish.top),
        bottom: Math.round(dish.bottom),
      };
    }""")
    assert info["overflow"] <= 0, info
    assert info["top"] > 0 and info["bottom"] <= info["vh"], info


def test_phone_login_shows_email_and_demo_on_first_screen(browser):
    ctx = browser.new_context(viewport={"width": 375, "height": 780}, has_touch=True)
    page = ctx.new_page()
    try:
        page.goto(BASE)
        page.wait_for_selector("input[type=email]")
        info = page.evaluate("""() => {
          const email = document.querySelector('input[type=email]').getBoundingClientRect();
          const demos = [...document.querySelectorAll('button')]
            .filter(b => b.textContent?.includes('Try the demo'))
            .map(b => b.getBoundingClientRect());
          return {
            vh: innerHeight,
            overflow: document.documentElement.scrollWidth - innerWidth,
            emailBottom: Math.round(email.bottom),
            emailTop: Math.round(email.top),
            anyDemoVisible: demos.some(d => d.top >= 0 && d.bottom <= innerHeight),
          };
        }""")
        assert info["overflow"] <= 0, info
        assert info["emailTop"] >= 0 and info["emailBottom"] <= info["vh"], info
        assert info["anyDemoVisible"], info
    finally:
        ctx.close()


def test_an_order_summary_goes_when_the_cart_changes(person):
    """The card offered "Yes, place order" for a dosa that was no longer in the cart."""
    p = person(1440, "veg", ("peanut",), "Bengaluru", 1500)
    p.api("/cart/items", "POST", dish_id="D2118", quantity=1)
    p.page.reload()
    p.go("genie")
    p.page.fill("#chat-input", "show my order summary")
    p.page.keyboard.press("Enter")
    yes = p.page.get_by_role("button", name="Yes, place order for ₹272")
    yes.wait_for()
    p.page.get_by_role("button", name="One more Masala Dosa (Large)").click()
    p.page.wait_for_selector("text=Your cart has changed")
    assert yes.count() == 0
    p.page.get_by_role("button", name="Show a new summary").click()
    p.page.get_by_role("button", name="Yes, place order for ₹544").wait_for()
    assert p.page.get_by_text("Your cart has changed").count() == 0
    p.page.get_by_role("button", name="Clear", exact=True).click()
    p.page.wait_for_selector("text=Your cart is empty now")
    assert p.page.get_by_role("button", name=re.compile("Yes, place order")).count() == 0


def test_dish_cards_are_the_dishes_that_genie_names(person):
    """Live on 26 December: "Schezwan Fried Rice (Special)" also brought the plain one, and pushed Pav Bhaji out."""
    p = person(1440)
    dish = lambda n, name: {"dish_id": f"D{n}", "name": name, "veg_type": "veg", "jain_friendly": False, "spice_level": 2, "allergens": [], "price": 100 + n, "eta_minutes": 30, "rating": 4.5}
    found = {"total": 3, "restaurants": [
        {"name": "Biryani Express 31", "dishes": [dish(1, "Rasmalai (Large)")]},
        {"name": "Royal Co 19", "dishes": [dish(2, "Schezwan Fried Rice"), dish(3, "Schezwan Fried Rice (Special)")]},
        {"name": "Urban Junction 109", "dishes": [dish(4, "Pani Puri"), dish(5, "Pav Bhaji (Special)")]},
    ]}
    cards = p.page.locator("ul[aria-label='Dishes that Genie found'] > li")
    names = lambda: [text.split("\n")[0] for text in cards.all_inner_texts()]
    says = "1. **Schezwan Fried Rice (Special)** from Royal Co 19 – ₹103\n2. **Pav Bhaji (Special)** from Urban Junction 109 – ₹105"
    sent_message(p, "search_restaurants", found, says)
    p.go("genie")
    p.page.fill("#chat-input", "a filling lunch")
    p.page.keyboard.press("Enter")
    cards.first.wait_for()
    assert names() == ["Schezwan Fried Rice (Special)", "Pav Bhaji (Special)"]
    # Two searches, and the reply names a dish of each.
    p.page.unroute("**/api/chat")
    events = [("session", {"session_id": "00000000-0000-0000-0000-000000000001"})]
    for n, data in (("1", found), ("2", {"total": 0, "restaurants": [], "alternatives": [{"name": "Urban Junction 109", "dishes": [dish(5, "Pav Bhaji (Special)")]}]})):
        events += [("tool_call", {"id": n, "name": "search_restaurants", "args": {}}), ("tool_result", {"id": n, "name": "search_restaurants", "is_error": False, "data": data})]
    says = "1. **Rasmalai (Large)** from Biryani Express 31 – ₹101\n2. **Pav Bhaji (Special)** from Urban Junction 109 – ₹105"
    events += [("text", {"delta": says}), ("done", {"message": says, "tool_calls": 2, "latency_ms": 1, "usage": []})]
    body = "".join(f"event: {name}\ndata: {json.dumps(data)}\n\n" for name, data in events)
    p.page.route("**/api/chat", lambda route: route.fulfill(status=200, content_type="text/event-stream", body=body))
    p.page.fill("#chat-input", "a light breakfast")
    p.page.keyboard.press("Enter")
    p.page.wait_for_function("document.querySelector(\"ul[aria-label='Dishes that Genie found'] > li\")?.innerText.startsWith('Rasmalai')")
    assert names() == ["Rasmalai (Large)", "Pav Bhaji (Special)"]


# --- Phase 4: consumer language & Connect 3-step flow ---


def test_customer_pages_have_no_developer_or_contest_jargon(browser, person):
    banned = re.compile(
        r"\b(?:acciojob|india ai open|mcp|bearer|endpoint|backend|guardrail|code-verified|code-enforced)\b",
        re.IGNORECASE,
    )

    # 1. Login screen (unauthenticated)
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, bypass_csp=True)
    strip_csp_for_webkit(ctx)
    try:
        login_page = ctx.new_page()
        login_page.set_default_timeout(8000)
        login_page.goto(BASE)
        login_page.wait_for_selector("input[type=email]")
        found = banned.findall(login_page.locator("body").inner_text())
        assert found == [], f"login: {found}"
    finally:
        ctx.close()

    # 2. Authenticated customer screens (with one real order so Orders copy is checked too)
    p = person(1440, "veg", ("peanut",), "Bengaluru", 1500)
    dish = p.api("/restaurants/R085/menu")["dishes"][0]
    p.api("/cart/items", "POST", dish_id=dish["dish_id"], quantity=1)
    preview = p.api("/orders/preview", "POST")
    p.api("/orders", "POST", confirmation_id=preview["confirmation_id"])

    p.go("home")
    found_home = banned.findall(p.text("main")) + banned.findall(p.text("footer"))
    assert found_home == [], f"home: {found_home}"

    p.go("genie")
    found_genie = banned.findall(p.text("main"))
    assert found_genie == [], f"genie: {found_genie}"

    p.go("orders")
    p.page.wait_for_selector("text=Demo order")
    found_orders = banned.findall(p.text("main"))
    assert found_orders == [], f"orders: {found_orders}"

    p.go("connect")
    assert p.page.get_by_role("button", name="For developers").get_attribute("aria-expanded") == "false"
    assert p.page.get_by_role("button", name="Show the setup").get_attribute("aria-expanded") == "false"
    found_connect = banned.findall(p.text("main"))
    assert found_connect == [], f"connect: {found_connect}"

    # Navigate to Help via the footer link on Home.
    p.go("home")
    p.page.locator("footer").get_by_role("button", name="Help", exact=True).click()
    p.page.wait_for_selector("#help-title")
    p.page.wait_for_function("!document.querySelector('main .working')")
    assert p.page.evaluate("location.hash") == "#help"
    found_help = banned.findall(p.text("main"))
    assert found_help == [], f"help: {found_help}"


def test_connect_steps_create_copy_and_disconnect(person):
    p = person(1440)
    p.page.evaluate(
        "() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied.push(t); } } }); }"
    )
    p.go("connect")
    assert p.page.locator("#connect-title").inner_text().strip() == "Order from Claude or Cursor"
    assert p.page.get_by_role("button", name="Show the setup").get_attribute("aria-expanded") == "false"
    assert p.page.get_by_role("button", name="For developers").get_attribute("aria-expanded") == "false"
    assert p.page.locator("ul[aria-label='Connected apps']").count() == 0

    # Step 1: Choose your app
    p.page.get_by_role("button", name="Cursor", exact=True).click()
    assert p.page.get_by_role("button", name="Cursor", exact=True).get_attribute("aria-pressed") == "true"
    p.page.get_by_role("button", name="Claude Desktop", exact=True).click()
    assert p.page.get_by_role("button", name="Claude Desktop", exact=True).get_attribute("aria-pressed") == "true"

    # Step 2: Create your key
    p.page.get_by_role("button", name="30 days", exact=True).click()
    p.page.get_by_role("button", name="Create a key").click()
    p.page.wait_for_selector("button:has-text('Show key')")
    assert p.page.locator("ul[aria-label='Connected apps'] li").count() == 1
    assert "twg_" not in p.page.locator("body").inner_text()

    # Step 3: Copy setup (hidden placeholder, then revealed key, then hide again)
    p.page.get_by_role("button", name="Copy setup").click()
    p.page.wait_for_function("window.__copied.length === 1")
    assert p.page.locator("li:has(button:has-text('Copy setup')) [role=status]").inner_text().strip() == "Copied"
    hidden_copy = p.page.evaluate("window.__copied[0]")
    assert "<YOUR_KEY>" in hidden_copy and "twg_" not in hidden_copy

    p.page.get_by_role("button", name="Show key").click()
    p.page.get_by_role("button", name="Copy setup").click()
    p.page.wait_for_function("window.__copied.length === 2")
    real_copy = p.page.evaluate("window.__copied[1]")
    assert "twg_" in real_copy and "<YOUR_KEY>" not in real_copy
    p.page.get_by_role("button", name="Hide key").click()
    p.page.get_by_role("button", name="Show the setup").click()
    assert "twg_" not in p.page.locator("body").inner_text()

    # Disconnect removes the connected app immediately
    p.page.locator("ul[aria-label='Connected apps'] li").first.get_by_role("button", name="Disconnect").click()
    p.page.wait_for_function("document.querySelectorAll(\"ul[aria-label='Connected apps'] li\").length === 0")
    assert p.page.locator("ul[aria-label='Connected apps']").count() == 0


@pytest.mark.parametrize("width", [375, 1440])
def test_restaurant_card_photo_and_favourite_heart_are_clickable(person, width):
    p = person(width)
    p.go("browse")
    card = p.page.locator("main li.card:visible").first
    card.evaluate("el => el.scrollIntoView({ block: 'center', behavior: 'instant' })")
    p.page.wait_for_timeout(50)
    heart = card.get_by_role("button", name=re.compile("favourite"))
    assert heart.get_attribute("aria-pressed") == "false"

    # Real pointer press on the heart toggles favourite without opening the menu.
    hb = heart.bounding_box()
    p.page.mouse.move(hb["x"] + hb["width"] / 2, hb["y"] + hb["height"] / 2)
    p.page.mouse.down()
    p.page.wait_for_timeout(40)
    p.page.mouse.up()
    p.page.wait_for_function("document.querySelector('main li.card button[aria-label*=\"favourite\"]')?.getAttribute('aria-pressed') === 'true'")
    assert p.page.evaluate("location.hash") == "#browse"

    # Real pointer press on the card photo opens the restaurant menu.
    mb = card.locator(".card-media").bounding_box()
    p.page.mouse.move(mb["x"] + mb["width"] * 0.4, mb["y"] + mb["height"] / 2)
    p.page.mouse.down()
    p.page.wait_for_timeout(40)
    p.page.mouse.up()
    p.page.wait_for_selector("#menu-title")
    assert "#menu=" in p.page.evaluate("location.hash")
