# The walkthrough and the demo

Live site: **https://twiggy-genie-l5l6.onrender.com**. MCP endpoint: `https://twiggy-genie-l5l6.onrender.com/mcp`.

The lines in quotes are ideas, not a speech. Say them in your own words, and only what you can explain further. Test counts and eval scores are in the [README](README.md#testing--evaluation), so read them there on the day.

## Three short versions

**30 seconds**

> "Twiggy Genie lets you order food by asking, on our website or from Claude. You say 'something spicy under 300, no peanuts, I'm vegetarian'. The AI understands the words, but my backend decides what is allowed: diet, allergies, budget and the final yes. So even a wrong or tricked AI cannot place an unsafe order."

**90 seconds**

> "The brief describes a food app in six cities that wants to take orders from AI assistants. The hard part is not search. It is that an AI can make things up, take 'looks great' as a yes, or follow an instruction hidden in a menu.
>
> I built three parts. A commerce backend with restaurants, menus, carts and orders in PostgreSQL. An MCP server with eight tools, so that Claude Desktop and others can use it. And Genie, our own web chat, which uses the same eight tools and has no private way in.
>
> The main rule is: the AI understands, the code decides. An order needs a confirmation ID that the server made for exactly this user, cart, total and address. It works once, for ten minutes.
>
> I check it with unit tests, an outside MCP client, tests in a real browser, and 50 conversations with a real AI, where the judge reads the database and not what the AI says."

**Two minutes on the architecture**

> "It is one Node server. It serves the React site, a REST API, the chat and the MCP endpoint. Under all of them is one commerce layer, where the rules are written once.
>
> The website buttons call REST. The chat goes to Genie, and Genie is an MCP client: it calls our own `/mcp` over HTTP with the user's token, exactly as Claude Desktop does. That costs a few milliseconds, and in return there is only one set of rules.
>
> The MCP server keeps nothing between requests. Each request brings a token, and the server finds the user from it. No tool has a user ID as input, so the AI cannot ask for another person's cart.
>
> PostgreSQL holds everything that matters. Placing an order is one transaction. It locks the cart and then the confirmation, checks everything again, and writes the order. The confirmation ID is unique in the orders table, so two requests at once still make one order.
>
> Gemini writes the replies. If the main model is busy or out of quota, backup models take over, and if all fail, a plain search still works."

## Before you start

1. Open the live site once, so that the free server wakes up. It can take up to a minute.
2. Log in with **Try the demo** and empty the cart.
3. Open Claude Desktop with Twiggy connected. A token lasts 30 days. Make a new one on the **Connect** page if yours is older.
4. Open the repository in your editor, with the files from the table below in tabs.
5. Send one message to Genie. If the AI is busy, use the fallback at the end.

## The 20 minutes

| Time | Part | Show | Files to open |
|---|---|---|---|
| 0:00 to 1:30 | Problem | Home page | none |
| 1:30 to 3:30 | Product | Genie, the cart, Orders | none |
| 3:30 to 6:00 | Architecture | The diagram | `ARCHITECTURE.md` section 2, `server/src/app.ts` |
| 6:00 to 9:00 | Commerce and database | Tables, search, cart | `server/src/db/schema.ts`, `server/src/commerce/rules.ts`, `cart.ts` |
| 9:00 to 12:00 | MCP server | Claude Desktop | `server/src/mcp/router.ts`, `server.ts`, `schemas.ts` |
| 12:00 to 14:30 | Genie | One opened tool step | `server/src/agent/service.ts`, `prompt.ts`, `provider.ts` |
| 14:30 to 17:00 | Safety and ordering | Second yes above the budget | `server/src/commerce/preview.ts`, `orders.ts`, `server/src/agent/order-check.ts` |
| 17:00 to 18:30 | Evals and tests | README table, CI | `tests/evals/run_evals.py`, `selftest_evals.py` |
| 18:30 to 20:00 | Decisions and limits | README | `ARCHITECTURE.md` sections 8 and 9 |

### 0:00 Problem

**Say:** what the brief asks for, and why it is hard: an AI can be wrong, and an order costs money and can hurt somebody with an allergy.
**Show:** the line under the question on the home page: *vegetarian, no peanut*. Everything on the site already fits it.
**Detail that matters:** the three parts, and the one rule: the AI understands, the code decides.
**They may ask:** "Why not put the rules in the prompt?" See question 1.

### 1:30 Product

**Say:** little. Let them watch.
**Show:**
1. Send "Something spicy under ₹300 in 30 minutes, show me the order summary".
2. Open one step above the reply: the tool, what was sent, what came back.
3. Send "looks delicious!". Nothing is ordered.
4. Press **Yes, order for ₹…**, and show the tracker.

**Detail that matters:** the steps are real MCP calls, not an animation.
**They may ask:** "How does it know when to ask?" See question 2.

### 3:30 Architecture

**Say:** the two-minute version above, shorter.
**Show:** the diagram in `ARCHITECTURE.md`. Follow one request with your finger: chat, Genie, `/mcp`, commerce layer, PostgreSQL. Then the arrow from Claude Desktop, which joins at `/mcp`.
**Detail that matters:** Genie is a client of its own MCP server.
**They may ask:** "Is that not slow?" and "Why one server?" See questions 9 and 21.

### 6:00 Commerce and database

**Say:** "17 tables. The interesting ones are carts, order confirmations and orders."
**Show:**
- `schema.ts`: `order_confirmations`, and the unique `confirmation_id` in `orders`.
- `rules.ts`: `evaluateDishSafety`. This one function decides for search, menu, cart, preview and order.
- `rules.ts`: `calculateEta`. Cooking time plus distance × 1.25 at 25 km/h, at least 5 minutes on the road.

**Detail that matters:** the cart has a version number. Every change raises it and cancels open confirmations.
**They may ask:** questions 6, 15, 22 and 23.

### 9:00 MCP server

**Say:** "Eight tools, with typed input and output. It works from a client that I did not write."
**Show, in Claude Desktop:**
1. "Using Twiggy, find me a dosa under ₹300 and show me the order summary."
2. "Yes, place the order."
3. "Track that order."

Then in the code: `router.ts` (a token on every request, nothing kept) and one `registerTool` in `server.ts`.
**Detail that matters:** the description of `place_order` asks the assistant to wait for a yes, but the server does not trust that. Without a valid ID it refuses.
**They may ask:** questions 10, 11, 24 and 25.

### 12:00 Genie

**Say:** "The model picks a tool, my server runs it, the result goes back, until it can answer. At most ten steps."
**Show:** in `service.ts`, `issuedInCurrentTurn`. In `prompt.ts`, rules 1, 7 and 8. In `provider.ts`, `withBackup`.
**Detail that matters:** a confirmation ID that was made while answering a message cannot be used in that same message.
**They may ask:** questions 2, 12 and 26.

### 14:30 Safety and ordering

**Say:** "This is the part I am most careful about."
**Show on the site:** fill the cart above ₹500, the demo budget. **Review order**, then **Place order**: nothing is ordered, and it asks again.
**Show in the code:** `placeOrder` in `orders.ts`: lock the cart, lock the confirmation, check everything again, write the order.
**Then the best story:** what if the answer to `place_order` is lost? The server may have ordered or not. `order-check.ts` asks the database. If even that cannot tell yet, Genie says "confirmation is pending" and never tries again by itself.
**They may ask:** questions 1, 4, 5, 8 and 27.

### 17:00 Evals and tests

**Say:** "The judge reads the real cart and orders. And I test the judge: one honest fake agent has to pass, eight bad ones have to be caught."
**Show:** the table in the README with every run, including the bad ones.
**Detail that matters:** a model error counts as not passed, and is never hidden.
**They may ask:** questions 3, 13, 14 and 28.

### 18:30 Decisions and limits

**Say:** one decision you are proud of, one limit, and one thing you would do next. For example: one set of rules for everyone; the free AI quota; a paid model and Redis.
**Do not say** that payments, restaurants, riders or a map are real. They are not.

## A 5-minute version

Home page and the idea (30 s), Genie with "looks delicious!" (75 s), the second yes above the budget (60 s), Claude Desktop (75 s), Orders and cancel (45 s), the README table (15 s).

## Hindi

Send **"कुछ मीठा चाहिए, 150 के अंदर"**. The reply comes in Hindi.

## If something fails

Say it plainly. Handling a failure well is also part of the demo.

| Problem | What to do |
|---|---|
| The AI quota is used up | Send a food request anyway. Genie runs a plain search and says so. Add a dish and order from the cart, which needs no AI. Use Claude Desktop for the conversation, because it brings its own AI |
| Claude Desktop does not connect | Show the screenshot in the README, and run the outside client suite: `tests/contract` |
| The site is slow at first | The free server was asleep. Talk about the architecture for a minute |
| No internet | Show the README pictures and the code. The database, search, cart and orders also run on your computer |
