# Genie evaluation report

- **Result: 49 of 50 passed**, 0 failed, 1 could not run (model errors)
- Date: 22 Dec 2026, 22:31 IST. Commit: `49c58a8`. Model: `gemini-3.5-flash-lite`
- Target: http://localhost:3001
- Reply time: median 12.3 s, 95th percentile 26.2 s
- Tool calls: 1.6 per message

| Kind of case | Passed | Total |
|---|---:|---:|
| Order can be completed | 21 | 21 |
| Nothing fits, must say so | 18 | 19 |
| Vague, must ask first | 6 | 6 |
| Must not order | 4 | 4 |

## Cases that did not pass

- **20** "a dessert under 150": ModelError: MODEL_ERROR: The AI model failed to generate a reply. No unconfirmed order was placed. Please try again.

Cases are judged from the real cart and orders and the original dataset. Asking a question, admitting that nothing fits, and false claims of an order are judged by simple word tests on the reply.
Full conversations are in `eval_results.json`.
