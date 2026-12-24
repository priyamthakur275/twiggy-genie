# Phase 2: product polish, missing states and browser checks

24 December 2026, by Claude. Base: `fecfb9d`. Branch: `phase2/polish`. Tested locally when this was written. **Live since 24 December, 4:22 PM, in `d0e63cb`.**

## Requirements

| Page | Already live before Phase 2 | Changed in Phase 2 |
|---|---|---|
| Home | Search, Ask Genie, categories, top rated, under ₹150, quickest, weather, order banner | Warm ivory pages, "Order again" apart from "Your favourites", Try again after a failure |
| Restaurants | Seven filters, four sorts, favourites, closed ones last | "Closed now" instead of a wrong "Opens at 10:00", Try again |
| Menu | Sections, dish facts, search, filters, quantity buttons, order slip beside it | Old dishes leave at once after a profile change, no page jump, "Open now, usual hours" |
| Genie | Streaming, real tool steps, dish cards, order buttons, stop, voice | Own Genie character, seconds of each step, no old dishes or old summary after a profile change, no page jump |
| Cart | Slip, checks, review, second yes | The keyboard keeps its place, Escape returns to Review order |
| Orders | Five stages, countdown, cancel, bill, reorder | Friendlier empty page |
| Profile | City, address, budget, diet, allergies | None needed |
| Connect | Setup for three clients, eight tools | What was really tested and what was not, a list of tokens with Cancel |
| Everywhere | | Offline notice, own offline page, a silent server is no longer a logout, "Skip the menu", page titles |

Not built on purpose: photos, reviews, nutrition values, dish descriptions, a vegan diet. The dataset has none of them, and the API has no vegan diet.

## Defects found on the old build by the new browser tests

1. After a diet change, the menu kept showing old dishes while the new menu loaded.
2. After a diet change, Genie's last reply still offered old dishes. The server would have refused them.
3. The keyboard lost its place after Add, and after every change in the cart.
4. Failed pages had no way to try again.
5. Nothing said that the user was offline.
6. When the server did not answer, a logged-in user saw the login page.
7. A closed restaurant said "Opens at 10:00" even in the afternoon, and open ones showed hours that did not match.
8. The menu page jumped while it loaded (layout shift 0.135 at 360 px), and Genie a little (0.049).

Each has a test in `tests/browser/` or `server/tests/` that failed before the fix or covers the new part.

## Not tested

- Real Gemini on this branch, and the 50 eval cases.
- Cursor, and voice with a real microphone.
- Safari, Firefox and real phones. Chrome was used at phone sizes.
- A screen reader. Only the automatic axe rules were run.
