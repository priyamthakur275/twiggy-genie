# How AI was used

Priyam built this project alone, with two AI tools. He chose what to build, set the rules, tested on the live site and approved every release. The contest allows any AI tool and asks for the explanation in the walkthrough. This page is the written version.

| Tool | When | What it did |
|---|---|---|
| **Antigravity** | 22–27 December | The first version: database, login, commerce code, MCP server, Genie and the first website, plus deployments until 23 December. On 24 December it started the first two live eval cases. From the evening of 24 December it fixed known weaknesses in batches: safer tokens, private guests, changing the password, replies without AI, limits on AI messages, a quicker start of each reply, the check for wrong dishes and prices, shorter menus, tests in Firefox and WebKit, accessibility checks, the load test, the sheet for a check by a person, and six second photos. On 25–27 December it built universal voice fallback + 64-entry TTS LRU cache, Phases 1–6 human-site redesign (consumer copy rewrite, 3-step `ConnectPanel`, lazy `HelpPanel`, flagship Home/Browse/Menu discovery UI & `FloatingCartBar`), batched `listOrders` SQL (no N+1), startup UX polish, live Render verification, brief-compliance docs sync, plus optimistic instant cart updates, client SWR page caching and hover prefetching, 60fps scrolling polish, restaurant card photo/favourite click fixes, and CI startup test hardening |
| **Claude** | From 22 December | Reviewed the first version and found bugs, listed in [SECURITY.md](SECURITY.md), section 7. Wrote the outside MCP test suite, the extra eval cases and the judge. Later wrote group orders, favourites, reorder, tracking pop-ups, weather, backup models, Hindi search, the plain search without AI, the dish pictures, the current website design, the handling of lost orders and the browser tests. Reviewed all three batches of fixes and corrected nine problems in them, listed in [docs/CHANGELOG.md](docs/CHANGELOG.md) |
| **Gemini** | Inside the product | Writes Genie's replies and chooses tools. It decides nothing about safety |

## How the work was checked

- One AI's "it works" was never enough. The second one reviewed the code, and it kept finding real bugs in work that had passed its own tests.
- The outside suite uses the official Python MCP client, not our own code.
- The eval judge reads the real cart and orders. The judge itself is tested with one honest and eight bad agents.
- Every change had to pass the type check, build, tests, MCP suite and eval self-test before a release.

## What the AI got wrong

- The first version told users "please try again" after an order had already been placed.
- Claude's own first fix for that called an old, cancelled order "placed". Its next review found it, and a test now covers it.
- Genie once suggested "mutton curry", which no restaurant sells. An empty search now returns real dishes to choose from.
