# Memory

Short, dated notes. Newest first. No passwords or keys.

## Decisions

- 2026-12-27: The app asks the browser to keep its data (`navigator.storage.persist()`) after the first real bill is saved. A bill that drops past the 30 kept also loses its photo.
- 2026-12-27: When a bill cannot divide equally, shares stay exact and differ by 1 sen. No rounding up and no extra explanation.
- 2026-12-27: The gingham cloth and the glass-rod scan were disliked. The table is now kopitiam marble (brass-veined at dinner), and reading is a blade of light that develops the photo while prices drip into the tube. This replaces the older note about keeping the rod.
- 2026-12-27: Panels follow the iOS 27 look of Liquid Glass: darkened edge, crisp top and bottom highlights from a fixed light above, evenly diffused backdrop.
- 2026-12-27: The glass panels were too bubbly. Keep them refined: a narrow, gently bent edge, a hairline rim, little glare, and only a slight swell when pressed.
- 2026-12-27: Clearing all past bills takes two taps on the same button, since there is no undo. It removes the saved photos too.

- 2026-12-27: English and Malaysian Malay (not Indonesian), switched on the start screen. English text is the key (`t()` in `js/i18n.js`, words in `js/ms.js`), so a missing line falls back to English. First visit follows the phone's language. Receipt reading is unchanged.

- 2026-12-27: Opening a shared or reloaded bill shows a skeleton, written into `index.html` so it appears before the scripts arrive. The reading screen keeps its rod and tube.
- 2026-12-26: Receipts are read on the phone, not by a cloud service. No key to hide on a static site, no cost, private, and it works offline. The price is a 21 MB first download.
- 2026-12-26: The receipt parser trusts arithmetic over labels, because labels are often misread. It tries several readings and keeps the cheapest one whose dishes and charges reach a printed total.
- 2026-12-26: The app only says "matches the receipt" when that is proven. A total it cannot read is never made up.
- 2026-12-26: Money is in whole sen or cents, and leftovers go to the largest remainders, so shares always add up.
- 2026-12-26: The home currency comes from the time zone, not the language, because many phones here are set to US English.
- 2026-12-26: A discount printed under one dish is still shared by everyone in proportion. Simple, and wrong only by a little.

## Lessons

- 2026-12-28: Any word in the `ignore` list can also be in a dish name ("Tel Aviv Hummus"). Rather than narrowing each word, `unhide` puts priced rows back when that makes the bill match the printed total.
- 2026-12-28: "CHICKEN DUM BIRYANI (2 PAX)" vanished because any row with "pax" was ignored as a guest count. A word that also appears in dish names needs its context checked before it hides a row.
- 2026-12-27: Glasses on paper draw it from a copy (`world.ink()`). While paper is animating, remake the copy every frame through `world.onFrame`, not on a timer, or the glasses flicker.
- 2026-12-27: The reading light stuttered on a phone because it chased the lines, which arrive in bursts. `js/ui/beam.js` glides it instead. Check scan animation with a slow read, not only on a fast computer.
- 2026-12-27: GitHub Pages lets browsers reuse files for ten minutes, so an iPhone kept showing an old version. The service worker now asks the server every time (`cache: 'no-cache'`).
- 2026-12-27: Rounding each dish on its own gave the leftover sen to the same person every time, so an even split drifted apart. `split` carries what rounding has cost each person from line to line.
- 2026-12-26: A tray fixed to the bottom gets in the way while typing on a phone. Hide it while a receipt field has focus, and only believe there is a keyboard when a field is in use.
- 2026-12-26: Playwright's WebKit on Windows does not draw `backdrop-filter`. Judge the glass there with care, and keep words readable without blur.
- 2026-12-26: A lookup like `CURRENCIES[name]` accepts `constructor`. Use `Object.hasOwn` for anything that comes from a link.
- 2026-12-26: All the GitHub Pages projects of one account share storage, so the service worker only touches caches starting with `clink-`.
- 2026-12-26: Measure the reader on receipts it was not tuned on. Scores on familiar ones run higher.
