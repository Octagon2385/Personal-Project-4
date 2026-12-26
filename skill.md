# Skills

Repeatable procedures for this project. Ask Claude to follow one by name.

## Fix a misread receipt

**Use when:** a receipt gives wrong dishes, charges or totals.

**Steps:**

1. Find out whether the words were misread (`js/scan/ocr.js`) or read well but understood wrongly (`js/scan/receipt.js` and its helpers).
2. Add a made-up receipt with the same problem to `tests/receipt.test.js` and see it fail. Do not commit a real receipt.
3. Fix it with a general rule, not one for that shop.

**Done when:** `node --test` passes, and "matches the receipt" still shows only when the sums prove it.

## Update a vendored file

**Use when:** replacing a font, a model or ONNX Runtime.

**Steps:**

1. Replace the file and its licence, and update `vendor/README.md`.
2. Raise the number of `VENDOR` in `sw.js`.

**Done when:** `node --test` passes and the sample receipt scans, online and offline.
