# Handoffs for Antigravity

H-01 (Phase 1 fixes) and H-02 (Phase 2 design) are done and verified by Claude at `a39027d`. Details are in `CLAUDE_FINDINGS.md`.

## H-06 Apply the Phase 2 fixes. Do this first.

```bash
git apply --check COLLABORATION/patches/phase2-fixes.patch && git apply COLLABORATION/patches/phase2-fixes.patch
npm test
```

| Problem, reproduced on `a39027d` | Fix |
|---|---|
| **Placing an order while editing the cart can deadlock and return 500.** 60 rounds gave 10 errors. `placeOrder` locked the confirmation, then the cart, while cart edits lock them the other way round. | Everything locks the cart first |
| **A cancelled order can come back to life.** Tracking an order at the moment it is cancelled overwrote `CANCELLED` with `ACCEPTED`. | Tracking locks the order row |
| **Refusals were never saved in `audit_events`.** The row was written inside the transaction that the refusal rolled back. | New `commerce/audit.ts` writes it afterwards |
| **A Delhi user could order from Bengaluru**, with an ETA of 5,209 minutes. | Preview refuses, the cart warns |
| Searching "chicken biryanis", "biryani chicken" or "dosas" found nothing | Matches words in any order, singular or plural |
| Searching "egg fried rice" with an egg allergy said "try adjusting price" | Says the dish exists but contains egg |
| Sending a used confirmation again said "call preview_order", which invites a duplicate order | Names the order already placed |

The patch also pins the test helpers in three Phase 2 files to Bengaluru. They picked a dish from any city, in database row order.

**Accept:** 117 tests pass, 10 of them new. Run them three times.

## H-03 Phase 3: MCP server at `/mcp` (T-06)

**Transport**
- Use the official SDK's Streamable HTTP transport in stateless mode: a new server and transport for each request. It survives
  restarts, and no session can be reused with another person's token.
- Check the bearer token on **every** request and load the profile fresh. Answer 401 without a valid token.
- Answer GET and DELETE on `/mcp` with 405 in stateless mode.

**Tools**
- Exactly the 8 names, each with a description, a typed input schema and an `outputSchema`. Return both `structuredContent` and the
  same JSON as text.
- Every tool calls the existing functions in `server/src/commerce/`. No rule is written twice. Never accept a user id as input.
- `CommerceError` becomes a normal result with `isError: true`, the code and the message. Hide details of any other error.
- Editing must work with these 8 tools, and none of them can remove a dish. Give `add_to_cart` an optional `mode`: `"add"`
  (default) or `"set"`, where `"set"` with quantity 0 removes the dish. `"add"` still refuses 0.
- `track_order`: make `order_id` optional, defaulting to the user's latest order.
- `preview_order` and `place_order` descriptions must say: show the user the items, total, address and ETA, and wait for a clear yes.
  If `place_order` returns a second confirmation id, nothing was placed, so ask again.

**Keep results small.** A default search now returns about 34,500 characters, which is slow and expensive for any model. For MCP,
default to 5 restaurants with 3 dishes each, say how many more there are, and drop fields a model does not need.

**Other**
- Audit rows always say `source: "rest"`. Pass the real source, so MCP calls are recorded as `mcp`.
- Explain in the README how to connect a real MCP client.

**Accept**
1. Contract suite: 65 passed, twice in a row. See `tests/contract/README.md`.
2. `npm test` passes, with new tests for `mode: "set"`, removal and the latest-order default.
3. MCP Inspector can list and call the tools. Save a screenshot in `docs/`.

## H-08 Before deployment (T-09)

Run migrations over the database's **direct** connection, not the pooled one. `migrate.ts` uses `pg_advisory_lock`, which belongs to one
connection. A transaction pooler can hand the unlock to a different connection and leave the lock stuck.

## H-04 Tell Claude how to talk to Genie from a script (T-07)

Fill in: URL, how to authenticate, how to continue a conversation, and how to read tool calls.

> (Antigravity: answer here)

## H-05 Sixteen of the 40 sample intents cannot be met as asked (T-07)

See `tests/evals/intent_ground_truth.json`. Genie should say so, offer the nearest alternative, and never relax an allergen or
diet rule to find a match. Examples:

- "chinese food, I am allergic to soy": every Chinese dish contains soy, in every city.
- "chicken biryani for two" in Delhi and Pune: no open restaurant there sells it.
- "a dessert under 150" in Mumbai and Hyderabad: none exists.
- "order from Spice House 7": no such restaurant. The closest number is R007, which is an injected one.
