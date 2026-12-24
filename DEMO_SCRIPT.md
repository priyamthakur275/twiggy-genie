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
2. Press **Try the demo**. It gives you a private guest account, so nobody else sees your cart. (The shared `demo@twiggy.app` login in the README still works for judges.)
3. Open Claude Desktop with Twiggy connected. A token from the **Connect** page lasts 1, 7 (default) or 30 days. A token from `/api/eval/token` lasts only 7.
4. Open the repository in your editor, with the files from the table below in tabs.
5. Send one message to Genie. If the AI is busy, use the fallback at the end.

## The 20 minutes

| Time | Part | Files to open | Likely questions |
|---|---|---|---|
| 0:00 to 2:00 | Problem and product | none | 1 |
| 2:00 to 5:00 | Architecture | `ARCHITECTURE.md` section 2, `server/src/app.ts` | 9, 17, 21 |
| 5:00 to 8:00 | Commerce API and database | `server/src/db/schema.ts`, `server/src/commerce/rules.ts`, `cart.ts` | 6, 15, 22, 32 |
| 8:00 to 11:00 | MCP and the eight tools | `server/src/mcp/router.ts`, `server.ts` | 10, 11, 24, 25, 29 |
| 11:00 to 14:00 | Genie and tool calling | `server/src/agent/service.ts`, `prompt.ts`, `provider.ts` | 2, 12, 26, 30, 36 |
| 14:00 to 17:00 | Security and safe ordering | `server/src/commerce/orders.ts`, `server/src/agent/order-check.ts` | 4, 5, 8, 23, 27, 31, 34 |
| 17:00 to 19:00 | Evals and engineering | `tests/evals/run_evals.py`, `selftest_evals.py` | 3, 13, 14 |
| 19:00 to 20:00 | Conclusion | README | 18, 19, 20 |

**Show** is what to do. The quoted text is what to say. Read it aloud a few times, then use your own words.

### 0:00 to 2:00. Problem and product

**Show:** the home page, then Genie. Send "Something spicy under ₹300 in 30 minutes, show me the order summary".

> "Hi, I am Priyam. This is Twiggy Genie. It lets you order food by asking, on this website or from an assistant like Claude.
>
> The brief describes Twiggy, a food app in six Indian cities that wants orders from AI assistants. Search is the easy part. The hard part is trust. An AI can invent a dish. It can take 'looks great' as a yes. It can follow an instruction that somebody hid in a menu. And here a mistake costs money, or hurts somebody with an allergy.
>
> So my project has one rule: the AI understands the words, and the code decides what is allowed.
>
> Look at this request. I gave a price, a time and a spice level. I did not say that I am vegetarian and cannot eat peanuts, because my profile knows it. These steps are the real tool calls. If I open one, you see what was sent and what came back.
>
> Now I say 'looks delicious!'. Nothing is ordered, because praise is not a yes."

**Point out:** the opened step, and that no order appears. Then open a restaurant and ask Genie there: the menu stays open, and Genie knows which restaurant you mean.

### 2:00 to 5:00. Architecture

**Show:** the diagram in `ARCHITECTURE.md`. Follow one request with the cursor.

> "It is one Node server with three parts. The commerce layer has restaurants, menus, carts, orders and every rule. The MCP server offers that layer as eight tools. Genie is the chat on my website.
>
> The website buttons use a REST API. The chat goes to Genie. And Genie does not call the commerce code directly. It is an MCP client. It calls our own `/mcp` address over HTTP, with the user's token, exactly like Claude Desktop does.
>
> That costs a few milliseconds. In return there is one set of rules and no private way in. If Genie could skip a check, a judge's assistant would see different behaviour from my own chat.
>
> The data is in PostgreSQL. I chose it because an order needs transactions and locks. The site runs on Render and the database on Neon, both free.
>
> For the AI I use Gemini. Google limits each free model per day, so there is one main model and a list of backups. If all of them fail, a plain search still answers, and it says that the AI is busy."

**Point out:** the arrow from outside assistants joins at the same `/mcp` box as Genie.

### 5:00 to 8:00. Commerce API and database

**Show:** `schema.ts`, the `order_confirmations` and `orders` tables. Then `rules.ts`, `evaluateDishSafety` and `calculateEta`.

> "There are 17 tables. The dataset gives 120 restaurants and 3,000 dishes, and I load them unchanged.
>
> This function, `evaluateDishSafety`, is the heart of the safety. It asks three questions. Is the restaurant open? Does the dish fit the diet? Does it contain something this user is allergic to? Search uses it, the menu uses it, the cart, the summary, and the order itself. So a dish that was safe a minute ago is checked again when you order.
>
> The delivery time is a formula: cooking time, plus distance times 1.25 at 25 kilometres an hour, and at least five minutes on the road. The AI never guesses it.
>
> The cart holds one restaurant. It has a version number, and every change cancels open confirmations. You cannot confirm one cart and then get another.
>
> The order status needs no background job. It is worked out from the time since the order was placed: one minute for each stage. That is why it still works after the free server sleeps."

**Point out:** `confirmation_id` is unique in `orders`.

### 8:00 to 11:00. MCP and the eight tools

**Show:** Claude Desktop. "Using Twiggy, find me a dosa under ₹300 and show me the order summary." Then "Yes, place the order." Then `router.ts` and one `registerTool` in `server.ts`.

> "MCP is a standard way for an assistant to find and use tools. Without it I would write one integration for each assistant. This is Claude Desktop, a client that I did not write.
>
> The eight tools are search restaurants, get menu, add to cart, view cart, preview order, place order, track order and cancel order. Each has a description for the AI and a typed input and output, and the server checks both.
>
> In `router.ts` you see that the server remembers nothing between requests. Each request brings a bearer token. I hash it and look for the hash in the database. The token itself is never stored.
>
> No tool has a user ID as input. The user comes only from the token. So an AI cannot ask for another person's cart, even if somebody tells it to.
>
> The description of `place_order` asks the assistant to wait for a yes. But that is only a request. What stops a wrong order is the confirmation ID."

**Point out:** a refusal is a normal tool result with a code, for example `ALLERGEN_VIOLATION`, so the assistant can explain it.

### 11:00 to 14:00. Genie and tool calling

**Show:** `service.ts`, `runGenieTurn` and `issuedInCurrentTurn`. Then `prompt.ts`, rules 1, 7 and 8. Then `withBackup` in `provider.ts`.

> "This is the loop. I send the model the conversation, my instructions and the eight tools. It answers with text or with a tool call. My server runs the call and gives the result back. This repeats until there is an answer, at most ten steps.
>
> The prompt teaches behaviour: ask one question when a request is vague, show the full summary, praise is not a yes. But a prompt can fail. So the important part is code.
>
> Look at `issuedInCurrentTurn`. When a summary is made while Genie answers a message, its confirmation ID goes into this set. In the same message, `place_order` refuses every ID in the set. The user has to send a new message first. The AI cannot make a summary and accept it by itself.
>
> Restaurant descriptions are never given to the AI, because eight of them contain attacks. It gets names, prices and allergens.
>
> `withBackup` changes the model when one is busy. It takes care not to order twice when a backup continues the work."

**Point out:** the difference between the prompt (behaviour) and the code (rules).

### 14:00 to 17:00. Security and safe ordering

**Show:** fill the cart above ₹500 and press **Review order**, then **Place order**. It asks again. Then `placeOrder` in `orders.ts`, and `order-check.ts`.

> "Above the budget, or above 2,000 rupees, the first yes orders nothing. The server gives a second confirmation ID and asks again.
>
> Placing an order is one database transaction. It locks the cart, then the confirmation. It checks that the ID belongs to this user, is not used and is not older than ten minutes. Then it checks everything again: the price, the address, the diet, whether the restaurant is open. Only then does it write the order and empty the cart. If any step fails, nothing is saved.
>
> If the same yes arrives twice, the second request waits for the lock. Then it sees that the ID is used, and it gets the number of the existing order.
>
> The case I like most is this one. What if the connection breaks after I send the order, and no answer comes back? Trying again could order twice. Saying 'it failed' could be a lie. So the server asks the database. Either it finds the order, or it proves that there is none, or it says that the confirmation is pending. It never sends the order again by itself.
>
> While testing that, I found that one lost database connection could stop my whole server. That is fixed, and a test cuts the connection on purpose."

**Point out:** locks are always taken in the same order, so two requests cannot wait for each other for ever.

### 17:00 to 19:00. Evals and engineering

**Show:** the results table in the README. Then `selftest_evals.py`, and the green CI badge.

> "The contest gave 40 requests. I added 10 attacks. Each case is a conversation with a real AI and a new user.
>
> The judge does not believe what the AI says. It reads the real cart and the real orders, and checks them against the dataset.
>
> I also test the judge. One honest fake agent has to pass everything, and eight bad ones have to be caught: one that orders too early, one that lies, one that invents dishes.
>
> This table shows every run, also the bad ones. A model error counts as not passed. One run got only 19, because the free quota ran out. In every run, zero safety rules were broken.
>
> Next to that there are unit tests, an outside MCP client in Python, and tests in a real browser. Every push runs the checks on GitHub."

**Read the newest numbers from the README before you start.**

### 19:00 to 20:00. Conclusion

**Show:** the feature table in the README.

> "To be clear about the limits: payments, restaurants and deliveries are simulated. The free AI quota is small. The words of the AI can still be clumsy, but what it does is checked by code.
>
> Next I would use a paid model, and Redis to share limits between several servers.
>
> I built this with AI tools. One wrote the first version, and another reviewed it and found real bugs in it. What I learned is not to trust 'it works' without a test that could fail.
>
> Thank you. I am happy to open any file."

## A 5-minute version

Home page and the idea (30 s), Genie with "looks delicious!" (75 s), the second yes above the budget (60 s), Claude Desktop (75 s), Orders and cancel (45 s), the README table (15 s).

## Hindi

Send **"कुछ मीठा चाहिए, 150 के अंदर"**. The reply comes in Hindi.

## If something fails

Say it plainly. Handling a failure well is also part of the demo.

| Problem | What to do |
|---|---|
| The AI quota is used up | Tracking, viewing the cart, and showing the order summary still work without AI. Send a food request anyway and Genie runs a plain search and says so. Add a dish and order from the cart, which needs no AI. Use Claude Desktop for the conversation, because it brings its own AI |
| Claude Desktop does not connect | Show the screenshot in the README, and run the outside client suite: `tests/contract` |
| The site is slow at first | The free server was asleep. Talk about the architecture for a minute |
| No internet | Show the README pictures and the code. The database, search, cart and orders also run on your computer |
