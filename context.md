# Context

## Goal

Clink: a web app for splitting a meal bill, made for iPhone. Photograph or upload the receipt, say who had what, share the result. It should impress: modern liquid glass look, lots of animation and small touches. The design is in `docs/design.md`.

## Stack

- HTML, CSS and JavaScript modules with no framework or build step.
- WebGL 2 for the marble table top, glasses and panels, with a plain CSS version as the fallback.
- Receipts are read on the device: PP-OCRv6 tiny on ONNX Runtime Web, in a worker. No server, no keys.
- All third-party files are in `vendor/`, with licences.

## Current status

Everything is built: home, camera, reading, checking, people, pouring, settling, sharing, past bills, offline, English and Malay.

- Checked in Chrome and in Playwright's WebKit at iPhone sizes, day and night.
- Not checked: a real iPhone (blur, haptics, tilt, camera, frame rate), Firefox, screen readers.

## Hosting

GitHub Pages, from `main` at the repo root: <https://octagon2385.github.io/Personal-Project-4/>. It has to be turned on once in the repo's settings.

## Constraints

- Nothing about a bill may leave the phone, except inside a link the user shares.
- The first scan downloads about 21 MB (before compression).
- Safari may clear saved bills after about seven days without a visit, unless the app is on the Home Screen.
