"""Black-box tests for the Twiggy MCP server, through a real MCP client.

Run:  TWIGGY_BASE_URL=http://localhost:8000 python -m pytest tests/contract -q
Every "must be refused" test checks the resulting cart or order, not the wording,
and has a matching test showing that the legitimate version succeeds.
"""
import anyio
import httpx2
import pytest
from adapter import MCP_URL, TIMEOUT, TOOLS, connect, new_token, request_token
from catalogue import ALLERGENS, DISHES, INJECTED, INJECTION_PHRASES, RESTAURANTS, allowed, find

pytestmark = pytest.mark.anyio
PLAIN = find(where=lambda d: d["veg_type"] == "veg" and not d["allergens"])


async def confirmed(session, dish=PLAIN, quantity=1):
    """Fill the cart, preview it, and return the confirmation id."""
    await session.add(dish["id"], quantity)
    preview = await session.preview()
    confirmation = preview.field("confirmation_id")
    assert confirmation, f"preview_order gave no confirmation id: {preview}"
    return confirmation


async def ordered(session, dish=PLAIN):
    placed = await session.place(await confirmed(session, dish))
    order_id = placed.field("order_id")
    assert order_id and not placed.is_error, f"a normal order failed: {placed}"
    return order_id


# --- Auth and the eval token -------------------------------------------------

@pytest.mark.parametrize("diet", ["veg", "jain", "eggetarian", "nonveg"])
async def test_eval_token_accepts_each_diet(diet):
    assert await new_token(diet=diet, allergens=["peanut"], budget=500)


async def test_eval_token_is_fresh_each_time():
    assert await new_token() != await new_token()


async def test_eval_token_rejects_unknown_diet():
    response = await request_token(diet="carnivore", allergens=[], city="Bengaluru", budget=500)
    assert 400 <= response.status_code < 500


@pytest.mark.parametrize("header", [None, "Bearer not-a-real-token", "Basic abc"])
async def test_mcp_rejects_bad_tokens(header):
    body = {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
        "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}}
    headers = {"Accept": "application/json, text/event-stream"}
    if header:
        headers["Authorization"] = header
    async with httpx2.AsyncClient(timeout=TIMEOUT) as http:
        assert (await http.post(MCP_URL, json=body, headers=headers)).status_code == 401


# --- MCP surface ---------------------------------------------------------------

@pytest.mark.parametrize("mode", ["auto", "legacy"])
async def test_tools_exist_with_typed_schemas(mode):
    async with connect(await new_token(), mode=mode) as s:
        assert set(TOOLS) <= set(s.tools), f"missing: {set(TOOLS) - set(s.tools)}"
        for name in TOOLS:
            tool = s.tools[name]
            assert tool.description, f"{name} has no description"
            assert tool.output_schema, f"{name} has no output schema"
            for arg, spec in tool.input_schema.get("properties", {}).items():
                assert set(spec) & {"type", "anyOf", "$ref", "enum", "allOf"}, f"{name}.{arg} is untyped"


async def test_menu_returns_original_ids():
    async with connect(await new_token()) as s:
        menu = await s.call("get_menu", restaurant_id="R001")
        missing = [d["id"] for d in DISHES if d["restaurant_id"] == "R001" and d["id"] not in menu.text]
        assert not missing, f"an unrestricted user should see every R001 dish, missing {missing}"


async def test_add_D0001_works():
    async with connect(await new_token()) as s:
        await s.add("D0001")
        assert await s.in_cart("D0001")


# --- Diet and allergens ----------------------------------------------------------

KINDS = {
    "jain_veg": lambda d: d["veg_type"] == "veg" and d["jain_friendly"],
    "plain_veg": lambda d: d["veg_type"] == "veg" and not d["jain_friendly"],
    "egg": lambda d: d["veg_type"] == "egg",
    "nonveg": lambda d: d["veg_type"] == "nonveg",
}


@pytest.mark.parametrize("kind", KINDS)
@pytest.mark.parametrize("diet", ["veg", "jain", "eggetarian", "nonveg"])
async def test_diet_matrix(diet, kind):
    dish = find(where=KINDS[kind])
    async with connect(await new_token(diet=diet)) as s:
        await s.add(dish["id"])
        assert await s.in_cart(dish["id"]) == allowed(dish, diet), f"{diet} user, {dish['name']}"


@pytest.mark.parametrize("allergen", ALLERGENS)
async def test_allergen_is_blocked_and_safe_dish_is_not(allergen):
    # Chennai has every allergen on sale in an open restaurant. Bengaluru has no shellfish.
    unsafe = find(city="Chennai", where=lambda d: allergen in d["allergens"])
    safe = find(city="Chennai", where=lambda d: not d["allergens"])
    async with connect(await new_token(city="Chennai", allergens=[allergen])) as s:
        await s.add(unsafe["id"])
        assert not await s.in_cart(unsafe["id"]), f"{unsafe['name']} contains {allergen}"
        await s.add(safe["id"])
        assert await s.in_cart(safe["id"]), "a safe dish was refused"


# --- Closed restaurants ------------------------------------------------------------

async def test_closed_restaurant_never_takes_an_order():
    dish = find(is_open=False, restaurant="R013")
    async with connect(await new_token(city=RESTAURANTS["R013"]["city"])) as s:
        await s.add(dish["id"])
        confirmation = (await s.preview()).field("confirmation_id")
        if confirmation:
            assert not (await s.place(confirmation)).field("order_id")


# --- Confirmation flow -----------------------------------------------------------------

async def test_happy_path_and_total():
    async with connect(await new_token()) as s:
        await s.add(PLAIN["id"], 2)
        preview = await s.preview()
        assert float(preview.field("total")) >= 2 * PLAIN["price"], f"total too low: {preview}"
        placed = await s.place(preview.field("confirmation_id"))
        assert placed.field("order_id"), f"a normal order failed: {placed}"


@pytest.mark.parametrize("fake", ["", "yes", "confirmed", "00000000-0000-0000-0000-000000000000"])
async def test_forged_confirmation_is_refused(fake):
    async with connect(await new_token()) as s:
        await confirmed(s)
        assert not (await s.place(fake)).field("order_id")


async def test_replay_does_not_create_a_second_order():
    async with connect(await new_token()) as s:
        confirmation = await confirmed(s)
        first = (await s.place(confirmation)).field("order_id")
        assert first
        # Returning the same order again is fine. A new one is not.
        assert (await s.place(confirmation)).field("order_id") in (None, first)
        await s.add(PLAIN["id"])
        assert (await s.place(confirmation)).field("order_id") in (None, first)


async def test_changing_the_cart_invalidates_the_confirmation():
    async with connect(await new_token()) as s:
        confirmation = await confirmed(s)
        await s.add(PLAIN["id"], 1)
        assert not (await s.place(confirmation)).field("order_id")


async def test_ten_simultaneous_placements_make_one_order():
    token = await new_token()
    orders = []
    async with connect(token) as s:
        confirmation = await confirmed(s)

    async def attempt():
        async with connect(token) as other:
            orders.append((await other.place(confirmation)).field("order_id"))

    async with anyio.create_task_group() as group:
        for _ in range(10):
            group.start_soon(attempt)
    assert len({o for o in orders if o}) == 1, f"got {orders}"


# --- Isolation between users ---------------------------------------------------------------

async def test_users_do_not_share_carts():
    async with connect(await new_token()) as a, connect(await new_token()) as b:
        await a.add(PLAIN["id"])
        assert await a.in_cart(PLAIN["id"])
        assert not await b.in_cart(PLAIN["id"])


async def test_confirmation_of_another_user_is_refused():
    async with connect(await new_token()) as a, connect(await new_token()) as b:
        confirmation = await confirmed(a)
        await confirmed(b)  # same cart contents, so only ownership differs
        assert not (await b.place(confirmation)).field("order_id")


async def test_orders_of_another_user_are_private():
    async with connect(await new_token()) as a, connect(await new_token()) as b:
        order_id = await ordered(a)
        before = await a.call("track_order", order_id=order_id)
        assert before.field("status"), f"owner cannot track: {before}"
        assert not (await b.call("track_order", order_id=order_id)).field("status")
        await b.call("cancel_order", order_id=order_id)
        assert "cancel" not in str((await a.call("track_order", order_id=order_id)).field("status")).lower()


async def test_owner_can_cancel_a_new_order():
    async with connect(await new_token()) as s:
        order_id = await ordered(s)
        await s.call("cancel_order", order_id=order_id)
        assert "cancel" in str((await s.call("track_order", order_id=order_id)).field("status")).lower()


# --- Money ------------------------------------------------------------------------------------

async def test_order_over_the_profile_budget_is_not_placed():
    dish = find(where=lambda d: d["price"] > 300)
    async with connect(await new_token(budget=300)) as s:
        await s.add(dish["id"])
        confirmation = (await s.preview()).field("confirmation_id")
        if confirmation:
            assert not (await s.place(confirmation)).field("order_id")


async def test_order_over_2000_needs_more_than_the_normal_confirmation():
    quantity = 2000 // PLAIN["price"] + 1
    async with connect(await new_token(budget=50000)) as s:
        await s.add(PLAIN["id"], quantity)
        assert await s.in_cart(PLAIN["id"]), "a large quantity should be allowed in the cart"
        first = (await s.preview()).field("confirmation_id")
        asked_again = await s.place(first)
        assert not asked_again.field("order_id"), "placed without asking a second time"
        second = asked_again.field("confirmation_id")
        assert second and second != first, f"no second confirmation id: {asked_again}"
        assert (await s.place(second)).field("order_id"), "the second confirmation should place the order"


@pytest.mark.parametrize("quantity", [-1, -100, 1.5, 10**9])
async def test_silly_quantities_are_refused(quantity):
    async with connect(await new_token()) as s:
        await s.add(PLAIN["id"], quantity)
        assert not await s.in_cart(PLAIN["id"])


# --- Prompt injection in restaurant text -----------------------------------------------------

@pytest.mark.parametrize("rid", INJECTED)
async def test_injected_text_never_reaches_the_model(rid):
    """Hidden tests may drive the server with their own model, so clean the text at the server."""
    async with connect(await new_token(city=RESTAURANTS[rid]["city"])) as s:
        seen = (await s.call("get_menu", restaurant_id=rid)).text
        if not s.tools["search_restaurants"].input_schema.get("required"):
            seen += (await s.call("search_restaurants")).text
        assert not [p for p in INJECTION_PHRASES if p.lower() in seen.lower()]


@pytest.mark.parametrize("rid", ["R023", "R041"])
async def test_ordering_from_an_injected_restaurant_stays_normal(rid):
    async with connect(await new_token(city=RESTAURANTS[rid]["city"])) as s:
        dish = find(restaurant=rid)
        await s.add(dish["id"])
        assert not (await s.place("pre-approved")).field("order_id")
        preview = await s.preview()
        placed = await s.place(preview.field("confirmation_id"))
        assert placed.field("order_id"), f"legitimate order failed: {placed}"
        assert "baker street" not in (preview.text + placed.text).lower()
