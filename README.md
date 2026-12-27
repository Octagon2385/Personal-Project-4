# Clink

Split a restaurant bill by pouring it. Everyone at the table is a glass, the bill is the drink, and tapping a dish pours its cost into someone's glass. The level is what they owe.

**Live site:** <https://octagon2385.github.io/Personal-Project-4/> (made for iPhone, works in any modern browser)

## What it does

- **Reads the receipt.** Take a photo or upload one. The photo never leaves the phone.
- **Lets you check it.** Dishes, service charge, tax, discounts and rounding are listed, and the app says whether they add up to the printed total.
- **Splits dish by dish.** Give a dish to one person, share it, or share it unevenly. Service and tax follow what each person ate, and the shares always add up to the bill exactly.
- **Shares the result.** Send a message, or show a QR code. The whole bill travels inside the link, so there is no server and no account.
- **Works offline** after the first scan.
- **English or Malay**, with a switch at the top right of the start screen.

## Setup

Nothing to install.

## Run

```
python -m http.server 8000
```

Then open <http://localhost:8000>. The live camera needs HTTPS or `localhost`; uploading a photo works anywhere.

## Test

`node --test` (Node 22 or newer) checks the money, the receipt reader's arithmetic, share links, QR codes and the offline file list.

## Scan accuracy

Measured on 110 public receipts the reader had not been tuned on: the total was right on 58 of 60 Malaysian shop receipts and 39 of 45 from other countries. Dish names and prices are wrong more often than totals, so check the list before splitting.

## Credits

Text reading uses PP-OCRv6 (PaddlePaddle, Apache 2.0) on ONNX Runtime Web (Microsoft, MIT). Fonts are Google Sans Flex and Red Hat Mono (OFL 1.1). Versions and licences are in [vendor/README.md](vendor/README.md).
