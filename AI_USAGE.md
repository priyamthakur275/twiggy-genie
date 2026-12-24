# How AI was used

Priyam built this project alone, with two AI tools. He chose what to build, set the rules, tested on the live site and approved every release. The contest allows any AI tool and asks for the explanation in the walkthrough. This page is the written version.

| Tool | When | What it did |
|---|---|---|
| **Antigravity** | 22 and 23 December | The first version: database, login, commerce code, MCP server, Genie and the first website. It also deployed the changes until 23 December. Since then it changed no code. On 24 December it only started one prepared command, the first two live eval cases |
| **Claude** | From 22 December | Reviewed that code and found bugs, listed in [SECURITY.md](SECURITY.md), section 7. Wrote the outside MCP test suite, the extra eval cases and the judge. Later wrote group orders, favourites, reorder, tracking pop-ups, weather, backup models, Hindi search, the plain search without AI, the dish pictures, the current website design, the handling of lost orders and the browser tests. Since 24 December it is the only tool that works on the code |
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
