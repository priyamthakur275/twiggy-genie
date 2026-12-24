# Browser tests

They open the real website in Chrome, Firefox, or Safari's engine (WebKit) in an automated test as new throwaway users, and check what is on the screen against the original dataset. No AI is called and no key is needed.

1. Build and start the app with `EVAL_TOKEN_RATE_LIMIT_MAX=1000 npm run start`.
2. In another terminal:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r tests/browser/requirements.txt
playwright install webkit firefox
TWIGGY_BASE_URL=http://localhost:3001 python -m pytest tests/browser -q
BROWSER=firefox TWIGGY_BASE_URL=http://localhost:3001 python -m pytest tests/browser -q
BROWSER=webkit TWIGGY_BASE_URL=http://localhost:3001 python -m pytest tests/browser -q
```

Safari's engine (WebKit) in an automated test is not the same as a real iPhone. Three tests are skipped on WebKit only: offline `page.goto` (Playwright WebKit throws an internal error and test contexts block service workers so mocked `/api` routes stay reliable), and two Tab-only tests (macOS WebKit skips buttons on plain Tab unless OS full keyboard access is turned on).

`test_a11y.py` runs `axe-core` on home, menu, cart, orders, Connect, Genie, and Genie beside a menu at 375 px and 1440 px and fails on any serious or critical violation.

They place simulated orders, so run them on a local copy and not on the live site.

| Part | What is checked |
|---|---|
| Three people | Jain in Mumbai, vegetarian without dairy and gluten in Delhi, non-vegetarian in Hyderabad: right city, right dishes, no "Order again" for a new user |
| Changes | A new city or diet shows at once, and nothing old stays on the screen |
| One order | Add on Home, total, order, banner, Track, Order again, cancel, and a reorder after a diet change |
| Sizes | 360, 375, 768, 1024 and 1440 px: no sideways scrolling, no jumps, top bar stays, one main menu |
| Keyboard | A whole order, the cart buttons, the dialogs and Genie with Tab, Shift+Tab, Enter and Escape |
| Genie beside a page | The menu stays open, the restaurant's name is sent, the next steps fit, Escape gives the focus back, and nothing overflows |
| Photos | Each of the 46 foods has a photo and a credit |
| Voice | Clear messages for a blocked or missing microphone, and the language is kept after a reload. The speech service is a stand-in, so this does not prove a real microphone |
| Trouble | Failed pages can be tried again, offline is said, a silent server is not a logout |
