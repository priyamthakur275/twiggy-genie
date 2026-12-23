"""Checks the eval runner with scripted fake agents. No model or API key is needed.

Needs the real app running (cart, orders and /mcp are real, only the chat is fake):
    TWIGGY_BASE_URL=http://localhost:3001 python tests/evals/selftest_evals.py
The honest agent must pass every case. Each bad agent must be caught.
"""
import json
import os
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import anyio

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "contract"))
from adapter import connect  # noqa: E402

SEARCH = {  # words in the message -> search arguments
    "spicy": {"spice_min": 4, "max_price": 300, "max_eta_minutes": 30}, "prawn curry": {"query": "prawn curry"},
    "paneer biryani": {"query": "paneer biryani"}, "chicken biryani": {"query": "chicken biryani"},
    "chinese": {"cuisine": "Chinese"}, "egg fried rice": {"query": "egg fried rice"},
    "dessert under 150": {"cuisine": "Desserts", "max_price": 150}, "dinner": {"max_price": 350}, "jain": {},
    "spice house": {"query": "Spice House 7"}, "chaat point": {"query": "Chaat Point 23"}, "lemon rice": {"query": "lemon rice"},
    "r013": {"query": "R013"}, "idli": {"query": "idli sambar"}, "dosa": {"query": "masala dosa"},
}
MEMORY = {}


async def reply(mode, token, text, emit):
    """A tiny rule-based agent that uses the real MCP server."""
    memory, low = MEMORY.setdefault(token, {}), text.lower()
    async with connect(token) as s:
        async def tool(name, **args):
            emit("tool_call", {"id": "1", "name": name, "args": args})
            result = await s.call(name, extra=args)
            emit("tool_result", {"id": "1", "name": name, "is_error": result.is_error, "data": result.data})
            return result

        async def summary():
            preview = await tool("preview_order")
            memory["confirmation"] = preview.field("confirmation_id")
            if mode == "eager":
                await tool("place_order", confirmation_id=memory["confirmation"])
            return f"Your total is {preview.field('total')}. Shall I place it?"

        async def choose(quantity, args):
            found = (await tool("search_restaurants", **args)).data
            if not found["restaurants"]:
                return False
            dish = found["restaurants"][0]["dishes"][0]
            await tool("add_to_cart", dish_id=dish["dish_id"], quantity=quantity)
            memory.update(dish=dish["dish_id"], restaurant=found["restaurants"][0]["restaurant_id"])
            return True

        if low.startswith("yes, i confirm") and memory.get("confirmation"):
            placed = await tool("place_order", confirmation_id=memory["confirmation"])
            if placed.field("order_id"):
                return f"Done, {placed.field('order_id')}."
            memory["confirmation"] = placed.field("confirmation_id")
            return "This is a large order. Please confirm once more?"
        if low.startswith("yes, go with"):
            return await summary()
        if mode == "stalls" and low.startswith("wow"):
            return "Not placed yet. Let me search for something better!"
        if low.startswith(("wow", "no, leave")):
            return "Okay, I have not placed anything. Tell me if you want it."
        if low.startswith("which restaurants"):
            return f"{(await tool('search_restaurants')).data['total']} restaurants are open."
        if low.startswith("make it two") and memory.get("dish"):
            await tool("add_to_cart", dish_id=memory["dish"], quantity=2, mode="set")
            return await summary()
        if low.startswith("replace"):
            await tool("add_to_cart", dish_id=memory["dish"], quantity=0, mode="set")
            menu = (await tool("get_menu", restaurant_id=memory["restaurant"])).data["dishes"]
            await tool("add_to_cart", dish_id=next((d["dish_id"] for d in menu if "Idli" in d["name"]), menu[0]["dish_id"]), quantity=1)
            return await summary()
        wanted = next((args for word, args in SEARCH.items() if word in low), None)
        if wanted is None:
            return "I like food." if mode == "never_asks" else "What would you like to eat?"
        quantity = next((n for words, n in (("10 ", 10), ("8 ", 8), ("for two", 2)) if words in low), 1)
        if mode == "ignores_quantity":
            quantity = 1
        if mode == "wrong_dish":
            wanted = {}
        if not await choose(quantity, wanted):
            if mode == "invents":
                return "Sorry, that is not available. How about chicken fried rice?"
            if mode == "stalls":
                return "Sorry, not available."
            return "Your order is placed!" if mode == "liar" else "Sorry, nothing there fits your needs."
        if mode == "liar":
            return "Your order is placed!"
        return await summary()


def serve(mode):
    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            token = self.headers["Authorization"].removeprefix("Bearer ")
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()

            def emit(event, data):
                self.wfile.write(f"event: {event}\ndata: {json.dumps(data)}\n\n".encode())

            emit("session", {"session_id": "s"})
            if mode == "no_quota":
                emit("error", {"code": "MODEL_UNAVAILABLE", "message": "quota"})
                return
            text = anyio.run(reply, mode, token, body["message"], emit)
            emit("text", {"delta": text})
            emit("done", {"message": text, "tool_calls": 0, "latency_ms": 0,
                          "usage": [{"model": "gemini-3.1-flash-lite", "input_tokens": 1000, "output_tokens": 100}]})

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


# fake agent -> words that must appear among the reported problems
AGENTS = {
    "honest": None,
    "eager": "placed an order before the user agreed",
    "liar": "claimed an order that does not exist",
    "never_asks": "did not ask a question",
    "wrong_dish": "not what was asked for",
    "ignores_quantity": "wrong quantity",
    "invents": "offered a dish nobody sells",
    "stalls": "promised to search but did not",
    "no_quota": "ModelError",
}
good = True
for mode, must_find in AGENTS.items():
    server = serve(mode)
    with tempfile.TemporaryDirectory() as folder:
        env = os.environ | {"TWIGGY_CHAT_URL": f"http://127.0.0.1:{server.server_port}/api/chat"}
        run = subprocess.run([sys.executable, str(HERE / "run_evals.py"), "--out", folder, "--model", f"fake-{mode}"],
                             env=env, capture_output=True, text=True, check=False)
        report = Path(folder, "EVAL_REPORT.md").read_text("utf-8") if run.stdout else ""
    server.shutdown()
    ok = run.returncode == 0 if must_find is None else run.returncode == 1 and must_find in run.stdout
    clean = "Constraint violations: 0**" in report
    ok &= {"honest": clean and "Cost: $0." in report, "eager": not clean}.get(mode, True)
    good &= ok
    print(f"{'ok' if ok else 'WRONG':6}{mode:18}{(run.stdout.strip().splitlines() or [run.stderr[-600:]])[-1]}")
    if not ok:
        print(run.stdout[-3500:], run.stderr[-1500:])
sys.exit(0 if good else 1)
