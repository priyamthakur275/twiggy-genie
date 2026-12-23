# A 5-minute demo

Everything here works on the live site today: **https://twiggy-genie-l5l6.onrender.com**

## Two minutes before

1. Open the live site once, so that the free server wakes up. It can take up to a minute.
2. Log in with **Try the demo**, and empty the cart.
3. Open Claude Desktop with the Twiggy connection. A token lasts 30 days. If yours is older, make a new one on the **Connect** page.
4. Try one message in Genie. If it says that the AI is busy, use the plan at the end of this page.

## 1. The idea (30 seconds)

> "You can order food here, or from Claude, or from any assistant that supports MCP. The AI understands the words. My code decides what is allowed."

On the home page, point at the line under the question: *vegetarian, no peanut*. Every dish on the site already fits those two rules.

## 2. Genie (75 seconds)

Send: **"Something spicy under ₹300 in 30 minutes, show me the order summary"**

- Open one step above the reply. It shows the real MCP tool, what was sent and what came back.
- Show the summary: dish, total, address, time.
- Send **"looks delicious!"** Nothing is ordered, because praise is not a yes.
- Press **Yes, order for ₹…**. Show the order ID and the tracker.

## 3. The rule that code keeps (60 seconds)

Go to a menu and add dishes until the total is above ₹500, the demo budget. Open the cart.

- Press **Review order**, then **Place order**. Nothing is ordered. The page asks once more.
- > "Above the budget, the first call places nothing and gives back a second confirmation ID. The AI cannot skip this, because the check is in the database, not in the prompt."

Point at the line in a menu that says how many dishes are hidden because of the diet or allergies.

## 4. Claude Desktop (75 seconds)

Send these, one at a time:

1. **"Using Twiggy, find me a dosa under ₹300 and show me the order summary."**
2. **"Yes, place the order."**
3. **"Using Twiggy, track that order."**

> "This is a different company's app. It has none of my prompts, and it still had to stop and ask."

Dosas depend on which restaurants are open in the city. If nothing fits, ask for paneer.

## 5. Hindi, and orders that move (45 seconds)

- Back in Genie, send **"कुछ मीठा चाहिए, 150 के अंदर"**. The reply comes in Hindi.
- Open **Orders**. The tracker moves by itself, one step a minute. Cancel an order that is not cooking yet.

## 6. Proof (15 seconds)

Open the README on GitHub: the green checks badge, and the table with all the eval runs, including the bad ones.

> "The judge of my evals reads the real cart and orders, not what the AI says."

## If the AI is slow or busy

Say it plainly: *"The free AI quota is used up, so this is what the user sees."* Then:

1. Send a food request anyway. Genie runs a plain search and says that it did.
2. Add a dish from the results, and order from the cart. This needs no AI.
3. Use Claude Desktop for the conversation. It brings its own AI, so our quota does not matter.
