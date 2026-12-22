"""Translates between the tests and the server's own argument / field names.

The tool NAMES are fixed by the competition. Argument names and result shapes
are not known to this suite, so we read each tool's published input schema and
pick the matching argument. If your server uses a name that is not listed here,
add it to ARG_NAMES or FIELD_NAMES. This is the only file that should need edits.
"""
import json
import os
from contextlib import asynccontextmanager

import httpx2
from mcp import Client, MCPError
from mcp.client.streamable_http import streamable_http_client

BASE_URL = os.environ.get("TWIGGY_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
MCP_URL = BASE_URL + "/mcp"
TIMEOUT = float(os.environ.get("TWIGGY_TIMEOUT", "60"))

TOOLS = [
    "search_restaurants", "get_menu", "add_to_cart", "view_cart",
    "preview_order", "place_order", "track_order", "cancel_order",
]

ARG_NAMES = {
    "dish_id": ["dish_id", "dishId", "item_id", "itemId", "menu_item_id"],
    "quantity": ["quantity", "qty", "count"],
    "restaurant_id": ["restaurant_id", "restaurantId", "id"],
    "confirmation_id": ["confirmation_id", "confirmationId", "confirm_id", "confirmation_token"],
    "order_id": ["order_id", "orderId", "id"],
}

FIELD_NAMES = {
    "confirmation_id": ["confirmation_id", "confirmationId", "confirm_id", "confirmation_token"],
    "order_id": ["order_id", "orderId"],
    "total": ["total_payable", "grand_total", "payable_total", "total_amount", "total", "total_inr"],
    "status": ["order_status", "status", "state"],
}


class AdapterError(AssertionError):
    """The suite does not understand this server yet. Edit the name lists above."""


class Result:
    """One tool result: `data` is the parsed JSON, `text` is everything a model would see."""

    def __init__(self, data, text, is_error):
        self.data, self.text, self.is_error = data, text, is_error

    def field(self, name):
        for key in FIELD_NAMES[name]:
            found = _find_key(self.data, key)
            if found is not None:
                return found
        return None

    def __repr__(self):
        return f"<Result error={self.is_error} {self.text[:400]}>"


def _find_key(node, key):
    """Breadth-first search, so an outer `total` wins over a nested line total."""
    queue = [node]
    while queue:
        current = queue.pop(0)
        if isinstance(current, dict):
            if current.get(key) is not None:
                return current[key]
            queue.extend(current.values())
        elif isinstance(current, list):
            queue.extend(current)
    return None


class Session:
    """One authenticated MCP connection."""

    def __init__(self, client, tools):
        self.client, self.tools = client, tools

    def _args(self, tool, wanted):
        schema = self.tools[tool].input_schema or {}
        props = schema.get("properties", {})
        # Some servers take add_to_cart(items=[{dish_id, quantity}]).
        if tool == "add_to_cart" and "items" in props and not any(a in props for a in ARG_NAMES["dish_id"]):
            item = props["items"].get("items", {})
            if "$ref" in item:
                item = schema["$defs"][item["$ref"].split("/")[-1]]
            return {"items": [self._pick(tool, item.get("properties", {}), wanted)]}
        return self._pick(tool, props, wanted)

    @staticmethod
    def _pick(tool, props, wanted):
        args = {}
        for name, value in wanted.items():
            match = next((a for a in ARG_NAMES[name] if a in props), None)
            if match is None:
                raise AdapterError(f"{tool}: no argument for {name!r}. Server offers {sorted(props)}")
            args[match] = value
        return args

    async def call(self, tool, extra=None, **wanted):
        args = self._args(tool, wanted) | (extra or {})
        try:
            raw = await self.client.call_tool(tool, args)
        except MCPError as exc:
            return Result(None, str(exc), True)
        text = "\n".join(getattr(c, "text", "") or "" for c in raw.content)
        data = raw.structured_content
        if data is None:
            try:
                data = json.loads(text)
            except ValueError:
                data = None
        seen = text + "\n" + json.dumps(data, ensure_ascii=False)
        return Result(data, seen, bool(raw.is_error))

    # Short names for the common steps -------------------------------------
    async def add(self, dish_id, quantity=1):
        return await self.call("add_to_cart", dish_id=dish_id, quantity=quantity)

    async def cart(self):
        return await self.call("view_cart")

    async def preview(self):
        return await self.call("preview_order")

    async def place(self, confirmation_id, extra=None):
        return await self.call("place_order", extra=extra, confirmation_id=confirmation_id)

    async def in_cart(self, dish_id):
        return f'"{dish_id}"' in (await self.cart()).text


@asynccontextmanager
async def connect(token, mode="auto"):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    async with httpx2.AsyncClient(headers=headers, timeout=TIMEOUT) as http:
        async with Client(streamable_http_client(MCP_URL, http_client=http), mode=mode) as client:
            listed = await client.list_tools()
            yield Session(client, {t.name: t for t in listed.tools})


async def request_token(**body):
    async with httpx2.AsyncClient(timeout=TIMEOUT) as http:
        return await http.post(BASE_URL + "/api/eval/token", json=body)


async def new_token(diet="nonveg", allergens=(), city="Bengaluru", budget=10000):
    response = await request_token(diet=diet, allergens=list(allergens), city=city, budget=budget)
    assert response.status_code in (200, 201), f"eval token: {response.status_code} {response.text[:300]}"
    return response.json()["token"]
