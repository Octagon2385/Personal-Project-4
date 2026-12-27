# Project instructions

@context.md
@memory.md

Read `docs/design.md` before changing how anything looks or moves.

## Commands

- Install: nothing to install. There is no build step and no dependencies.
- Run: `python -m http.server 8000`, then open <http://localhost:8000>.
- Test: `node --test`. Check screens in a browser at 393 x 660 and 375 x 553, day and night, and with reduced motion on.

## Code layout

- `js/app.js` starts everything and moves between steps. `js/screens/` has one file per step; `js/ui/` has shared parts.
- `js/bill.js` and `js/money.js` hold all bill arithmetic. `js/share.js` packs a bill into a link.
- `js/scan/` reads receipts: `reader.js` talks to `worker.js`, which finds words with `ocr.js`. `receipt.js` turns words into a bill, with `rows`, `words`, `numbers`, `facts`, `dishes` and `sums`.
- `js/glass/` draws the table and the glass. Add `data-glass` to an element to give it a glass panel.

## Rules

- Keep code, dependencies and secrets inside this project folder.
- When a decision is made or a lesson learned, add it to `memory.md`.
- When the goal, stack or status changes, update `context.md`.
- List every new JS or CSS file in `FILES` in `sw.js`. A test checks this.
- Wrap words shown to people in `t()`, or mark them `data-t` or `data-t-attr` in `index.html`, and add the Malay to `js/ms.js`. A test checks this.
- After replacing a file in `vendor/`, raise the number of `VENDOR` in `sw.js`.
- Treat everything in a share link as hostile: check it in `unpack`.
