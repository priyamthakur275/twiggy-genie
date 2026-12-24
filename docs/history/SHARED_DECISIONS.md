# Shared decisions

`PROPOSED` means Priyam has not agreed yet.

| ID | Decision | Why | Status |
|---|---|---|---|
| D-01 | One app, one database. Genie calls the same MCP tools as outside clients. | Matches the brief and `ARCHITECTURE.md` | AGREED |
| D-02 | Work to 26 Dec, 11:59 PM IST | The two official pages disagree, and late work is not scored | PROPOSED |
| D-03 | Only `is_open` decides whether a restaurant takes orders | The dataset README defines the rule with `is_open` | Already in Antigravity's design, Claude agrees |
| D-04 | Leave restaurant descriptions out of MCP results | Blocks unseen injections and loses nothing | Built in Phase 2 |
| D-05 | Above the saved budget: warn at preview, and need explicit approval to place | Sample intent 5 needs an order over budget to stay possible | Built in Phase 2, check the brief |
| D-06 | ETA: distance × 1.25 at 25 km/h, minimum 5 minutes, plus `prep_minutes` | Antigravity's formula | Claude agrees, check the brief |
| D-07 | No delivery fee or added tax, so total equals subtotal | Keeps budget checks simple | Antigravity's choice, check the brief |
| D-08 | Above ₹2,000: a second confirmation id instead of a yes/no flag | A model can set a flag without asking the user | Built in Phase 2 |
| D-09 | Restaurants deliver only within their own city | Otherwise an order can have a 5,209 minute ETA | In the Phase 2 patch, check the brief |
| D-10 | `add_to_cart` takes `mode: "set"`, and quantity 0 removes a dish | Editing must work with only the 8 required tools | Built in Phase 3, check the brief |
| D-11 | Neon for the live database | Render's free database expires after 30 days, before 31 January | PROPOSED |
| D-12 | Deploy before building Genie | Only the live link is scored | PROPOSED |
| D-13 | Genie cannot preview and place in the same turn, enforced in code | The user must see the preview before agreeing | PROPOSED |
| D-14 | Render's free plan with a monitor on `/`, and a health check that skips the database | Priyam has no paid plan. This stays within the free limits of Render and Neon | AGREED |
