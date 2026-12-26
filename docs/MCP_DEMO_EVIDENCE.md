# MCP demonstration, 24 December 2026

**Verified order: `ORD-D9D54F5D76`. Final status: CANCELLED. Checked again on the live server on 26 December.**

One simulated order on the live site, placed and cancelled through MCP. No payment, no real delivery.

- Live server: `https://twiggy-genie-l5l6.onrender.com/mcp`, commit `fecfb9d`
- Client: Claude, through the Twiggy connection in the Claude Desktop app on Priyam's Mac
- Account: test account `eval_427d***@eval.twiggy.local`, ID `f9626c0d…` (checked with `check_account.py`: PASS)
- Values below are copied from the server's answers. Times are IST (server time + 5:30). `-` means that the answer has no time

| # | Tool | Input | Answer | Server time |
|---|---|---|---|---|
| 1 | `track_order` | `ORD-72E17BAB84` | DELIVERED. The order of 23 December, so this is the same account | - |
| 2 | `track_order` | none | The latest order is still `ORD-72E17BAB84` | - |
| 3 | `view_cart` | none | 1 × Masala Dosa (Large), ₹272 | 12:05:54 |
| 4 | `preview_order` | none | ₹272, 19 min, every safety check passed, confirmation `cnf_3b6d…` | 12:05:55 |
| 5 | `place_order` | `cnf_3b6d…` | `placed: true`, **`ORD-D9D54F5D76`**, PLACED | 12:05:58 |
| 6 | `track_order` | `ORD-D9D54F5D76` | PLACED, `cancellable: true` | - |
| 7 | `cancel_order` | `ORD-D9D54F5D76` | **CANCELLED**, reason "Planned end of the MCP demonstration" | 12:06:02 |
| 8 | `track_order` | `ORD-D9D54F5D76` | CANCELLED, `cancellable: false` | - |
| 9 | `track_order` | none | The latest order is `ORD-D9D54F5D76`, CANCELLED | - |
| 10 | `view_cart` | none | Empty | 12:06:05 |

Earlier the same morning, through the same connection: `search_restaurants` for "Masala Dosa (Large)" (2 restaurants), `get_menu` for R085 (20 of 25 dishes safe) and `add_to_cart` for D2118 (quantity set to 1). So all eight tools were used.

## The order

| | |
|---|---|
| Restaurant | Sweet Corner 85, Bengaluru (R085) |
| Item | 1 × Masala Dosa (Large), D2118, veg, ₹272 |
| Delivery fee, tax | ₹0, ₹0 |
| Total | ₹272 |
| Address | MG Road Test Location, Bengaluru |
| Placed | 12:05:58 PM |
| Cancelled | 12:06:02 PM |

## Checked again, 26 December 2026, 1:31 PM

`track_order` for `ORD-D9D54F5D76`, through the same Claude connection to the live server (`8a84eca`). It only reads, so nothing was ordered or changed.

| Field | Answer |
|---|---|
| Status | `CANCELLED`, `cancellable: false` |
| Item and total | 1 × Masala Dosa (Large), ₹272 |
| Placed | 24 December, 12:05:58 PM |
| Cancelled | 24 December, 12:06:02 PM |
| Reason | "Planned end of the MCP demonstration" |

## Screenshot of the first order, 23 December

This picture shows **another order**, `ORD-72E17BAB84`, placed from Claude Desktop the evening before: the summary with ₹272 and the address, Priyam's yes, the order and its tracking. It is the order in row 1 of the table above.

![Cropped screenshots of one Claude Desktop chat on 23 December: the order summary, the yes, order ORD-72E17BAB84 and its tracking](images/claude-desktop.png)

## Limits

- `place_order` was called once. There were no errors and no second try.
- MCP has no tool that lists all orders. The cancelled order was checked by its ID and as the latest order, not on the Orders page.
- The order was cancelled after 4 seconds, so this run does not show the later stages.
- There is no screenshot of `ORD-D9D54F5D76` itself. For that order, this file is a written record of the server's answers.
