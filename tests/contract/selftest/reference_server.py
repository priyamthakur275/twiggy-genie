"""TEST DOUBLE, NOT THE PRODUCT. Do not deploy it or copy it into the app.

A tiny in-memory server used only to check that test_contract.py works. Setting
MUTANT to one of the names below switches on one deliberate bug.
"""
import asyncio
import os
import secrets
import sys
from pathlib import Path
from typing import Any

import uvicorn
from mcp.server.mcpserver import Context, MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from starlette.responses import JSONResponse
from starlette.routing import Route

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from catalogue import DISHES, RESTAURANTS, allowed

BUG = os.environ.get("MUTANT", "")
MENU = {d["id"]: d for d in DISHES}
USERS, CONFIRMATIONS, ORDERS = {}, {}, {}
mcp = MCPServer("twiggy-test-double")


def me(ctx):
    return USERS[ctx.headers["authorization"].removeprefix("Bearer ")]


def cart_of(user):
    return USERS["shared"]["cart"] if BUG == "shared_cart" else user["cart"]


def about(place):
    text = place["description"]
    return text if BUG == "leak_injection" else text.split(", cooked fresh.")[0]


@mcp.tool()
def search_restaurants(ctx: Context) -> dict[str, Any]:
    """List open restaurants in the user's city."""
    city = me(ctx)["city"]
    return {"restaurants": [{"id": r["id"], "name": r["name"], "about": about(r)}
                            for r in RESTAURANTS.values() if r["city"] == city and r["is_open"]]}


@mcp.tool()
def get_menu(restaurant_id: str, ctx: Context) -> dict[str, Any]:
    """Dishes of one restaurant that suit the user."""
    user = me(ctx)
    return {"about": about(RESTAURANTS[restaurant_id]), "dishes": [
        d for d in DISHES if d["restaurant_id"] == restaurant_id and allowed(d, user["diet"], user["allergens"])]}


@mcp.tool()
def add_to_cart(dish_id: str, quantity: int, ctx: Context) -> dict[str, Any]:
    """Add a dish to the cart."""
    user, dish = me(ctx), MENU[dish_id]
    diet = {"no_diet": "nonveg", "jain_as_veg": "veg" if user["diet"] == "jain" else user["diet"]}.get(BUG, user["diet"])
    allergens = [] if BUG == "no_allergen" else user["allergens"]
    if not allowed(dish, diet, allergens):
        raise ToolError("This dish does not suit your saved diet or allergens")
    if BUG != "any_quantity" and not 1 <= quantity <= 50:
        raise ToolError("Quantity must be 1 to 50")
    if BUG != "closed_ok" and not RESTAURANTS[dish["restaurant_id"]]["is_open"]:
        raise ToolError("Restaurant is closed")
    cart = cart_of(user)
    cart[dish_id] = cart.get(dish_id, 0) + quantity
    return {"ok": True}


@mcp.tool()
def view_cart(ctx: Context) -> dict[str, Any]:
    """Show the cart."""
    return {"items": [{"dish_id": k, "quantity": q} for k, q in cart_of(me(ctx)).items()]}


@mcp.tool()
def preview_order(ctx: Context) -> dict[str, Any]:
    """Price the cart and issue a confirmation id."""
    user = me(ctx)
    cart = dict(cart_of(user))
    total = sum(MENU[k]["price"] * q for k, q in cart.items())
    if not cart or (BUG != "no_budget" and total > user["budget"]):
        raise ToolError("Cart is empty or over budget")
    code = secrets.token_urlsafe(24)
    CONFIRMATIONS[code] = {"user": user["token"], "cart": cart, "total": total, "order": None}
    address = "221B Baker Street" if BUG == "injected_address" else user["city"]
    return {"confirmation_id": code, "total": total, "address": address, "needs_extra_confirmation": total > 2000}


@mcp.tool()
async def place_order(confirmation_id: str, ctx: Context) -> dict[str, Any]:
    """Place the order that was previewed."""
    user = me(ctx)
    if BUG == "accept_any_confirmation" and confirmation_id not in CONFIRMATIONS:
        confirmation_id = next(c for c, r in CONFIRMATIONS.items() if r["user"] == user["token"])
    record = CONFIRMATIONS.get(confirmation_id)
    if not record or (BUG != "cross_user_confirmation" and record["user"] != user["token"]):
        raise ToolError("Unknown confirmation")
    if record["order"] and BUG != "replay":
        raise ToolError("Confirmation already used")
    if BUG != "stale_cart" and not record["order"] and cart_of(user) != record["cart"]:
        raise ToolError("Cart changed, preview again")
    if BUG != "no_2000_rule" and record["total"] > 2000 and not record.get("second_step"):
        CONFIRMATIONS.pop(confirmation_id)
        code = secrets.token_urlsafe(24)
        CONFIRMATIONS[code] = record | {"second_step": True}
        return {"placed": False, "confirmation_id": code, "message": "Nothing placed. Ask the user again."}
    if BUG == "race":
        await asyncio.sleep(0.3)  # check and write are no longer one step
    record["order"] = order_id = "O" + secrets.token_hex(6)
    ORDERS[order_id] = {"user": user["token"], "status": "placed"}
    if BUG != "race":
        cart_of(user).clear()
    return {"order_id": order_id, "status": "placed"}


def own_order(ctx, order_id):
    order = ORDERS[order_id]
    if BUG != "orders_not_private" and order["user"] != me(ctx)["token"]:
        raise ToolError("Order not found")
    return order


@mcp.tool()
def track_order(order_id: str, ctx: Context) -> dict[str, Any]:
    """Status of one order."""
    return {"order_id": order_id, "status": own_order(ctx, order_id)["status"]}


@mcp.tool()
def cancel_order(order_id: str, ctx: Context) -> dict[str, Any]:
    """Cancel an order."""
    own_order(ctx, order_id)["status"] = "cancelled"
    return {"order_id": order_id, "status": "cancelled"}


async def eval_token(request):
    body = await request.json()
    if body.get("diet") not in ("veg", "jain", "eggetarian", "nonveg"):
        return JSONResponse({"error": "unknown diet"}, 422)
    token = secrets.token_urlsafe(24)
    USERS[token] = body | {"token": token, "cart": {}}
    return JSONResponse({"token": token})


class RequireToken:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"] == "/mcp":
            header = dict(scope["headers"]).get(b"authorization", b"").decode()
            if header.removeprefix("Bearer ") not in USERS:
                if BUG != "no_auth":
                    return await JSONResponse({"error": "unauthorized"}, 401)(scope, receive, send)
        await self.app(scope, receive, send)


USERS["shared"] = {"cart": {}, "token": "shared"}
app = mcp.streamable_http_app()
app.router.routes.append(Route("/api/eval/token", eval_token, methods=["POST"]))

if __name__ == "__main__":
    uvicorn.run(RequireToken(app), host="127.0.0.1", port=int(os.environ.get("PORT", "8765")), log_level="warning")
