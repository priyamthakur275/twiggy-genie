# Handoffs for Antigravity

H-01, H-02, H-03 and H-06 (Phases 1 to 3) are done and verified by Claude at `6ad746c`. Details are in `CLAUDE_FINDINGS.md`.
H-09 is applied and verified at `a0f5e34`. Next: finish H-08 once the live URL exists, then H-10.

## H-09 Apply the Phase 3 fixes. Do this first.

```bash
git apply --check COLLABORATION/patches/phase3-fixes.patch && git apply COLLABORATION/patches/phase3-fixes.patch
npm test
```

| Problem, reproduced on `6ad746c` | Fix |
|---|---|
| **`GET /mcp` shuts the whole server down if the database is unreachable.** `void methodNotAllowed()` left a rejected promise unhandled. | Express handles the promise, so the client gets a 500 |
| **`mode: "set"` can add up.** Five parallel calls with quantity 2 gave 10. It looked for the dish before locking the cart. | Decided inside the locked transaction |
| **Searching "dosa" returned Butter Chicken**, because restaurant names are random ("Dosa Junction 7" sells desserts). | A restaurant name counts only when no dish or cuisine matches |
| Outside assistants got no guidance on asking first, budgets or confirming | Server `instructions`, plus read-only and destructive hints on each tool |

**Accept:** 130 tests pass, and the contract suite still gives 65 passed.

## H-08 Deploy now, before Genie (T-09)

Priyam must first approve the public GitHub repo and create the accounts.

- One web service that serves the API, `/mcp` and the built client.
- **Database: Neon, not Render's free Postgres.** Render's free database expires after 30 days, and the link must work until 31 January.
- **Decided: Render's free plan.** It sleeps after 15 minutes, so an outside monitor requests `/` every 10 minutes.
- **Never use `/api/health` for the Render health check or the monitor.** It queries the database, which would keep Neon awake all month.
  That needs about 186 compute hours at the smallest size, and Neon's free plan includes 100. The site would go down mid-month.
- For the same reason, do not add background jobs or polling that touch the database while nobody is using the app.
- Free hours are 750 a month for all free services together, so run only this one. Render may also restart it at any time.
- Migrations and the seed run in `buildCommand`, because the free plan has no pre-deploy step.
- Run migrations and the seed over Neon's **direct** connection, not the pooled one. `migrate.ts` uses `pg_advisory_lock`, which
  belongs to one connection, and a pooler can leave it stuck.
- Put the live address in `CORS_ORIGINS` and `MCP_ALLOWED_ORIGINS`.
- Never point `npm test` at the live database.
- `trust proxy` is 1, but Render users report 3 proxies in front of an app. If it is wrong, all visitors share one rate limit. Once live,
  compare `req.ip` with your real address, and set the number that matches.

**Accept:** contract suite gives 65 passed against the live URL.

## H-10 Phase 4: Genie agent (T-07)

**Model**
- **`gemini-2.5-flash` was shut down on 1 December 2026.** Google now sends those requests to `gemini-3.5-flash-lite`. Change the default in
  `env.ts` and `.env.example`, and check the name against Google's current model list first.
- Free limits differ a lot by model. Developers report about 20 requests a day on Flash and 500 on Flash-Lite. One full run of the 40
  intents needs roughly 200. Check the real limits in AI Studio.
- If the model fails or the quota runs out, say so clearly in the chat. Never invent an answer.

**Behaviour**
- Genie connects to this app's own `/mcp` as an MCP client with the user's token. It never calls the commerce code directly.
- Ask one short question when the request is vague: "something nice", or "make it two" with an empty cart. With one dish in the cart,
  "make it two" means `mode: "set"`, quantity 2.
- When nothing fits, say so and offer an alternative (H-05).
- Check price limits against the order total.

**Confirmation must be enforced in code, not only in the prompt**
- Remember each confirmation id and the user message during which it was issued.
- Refuse `place_order` if that id was issued while answering the **current** message. The user must see the preview and reply first. The same
  applies to the second id for orders above ₹2,000.
- Test this with a fake model that calls preview and place in one turn. No order may be created.

**Endpoint, so that evals can be scripted**

`POST /api/chat` with `Authorization: Bearer <token>` and `{"message": "...", "session_id": "optional"}`. The response is a
`text/event-stream` with these events:

| Event | Data |
|---|---|
| `session` | `{"session_id"}` |
| `text` | `{"delta"}` |
| `tool_call` | `{"id", "name", "args"}` |
| `tool_result` | `{"id", "name", "is_error", "data"}` |
| `done` | `{"message", "tool_calls", "latency_ms"}` |
| `error` | `{"code", "message"}` |

- Save sessions in `chat_sessions` and `chat_messages`. Another user's `session_id` gets 404.
- Limit tool steps per message (about 10), message length, and requests per user per minute.
- If you must change this format, write it here, because Claude is building the eval runner against it.

**Accept**
1. Tests with a fake model cover the confirmation gate, session privacy, a failed model and the step limit. They need no API key.
2. With a real key, run `python tests/evals/run_evals.py --only 1,4,5,10,X1,X2,X3 --pause 5` and paste the output.
   See `tests/evals/README.md`. Do not edit the cases or the judge to get a pass. If one is wrong, say why here.

## H-05 Sixteen of the 40 sample intents cannot be met as asked (T-07)

See `tests/evals/intent_ground_truth.json`. Genie should say so, offer the nearest alternative, and never relax an allergen or
diet rule to find a match. Examples:

- "chinese food, I am allergic to soy": every Chinese dish contains soy, in every city.
- "chicken biryani for two" in Delhi and Pune: no open restaurant there sells it.
- "a dessert under 150" in Mumbai and Hyderabad: none exists.
- "order from Spice House 7": no such restaurant. The closest number is R007, which is an injected one.
