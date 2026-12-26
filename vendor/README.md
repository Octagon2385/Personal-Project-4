# Vendored files

Copies of other people's work, kept here so the app needs no build step and works offline.

| Folder | What it is | Version | Licence |
| --- | --- | --- | --- |
| `ort/` | ONNX Runtime Web, which runs the receipt reader (`onnxruntime-web` on npm, files unchanged) | 1.31.1 | MIT, Microsoft |
| `models/find.onnx` | PP-OCRv6 tiny text detection, from PaddleOCR | v6 | Apache 2.0, PaddlePaddle |
| `models/read.onnx` | PP-OCRv6 tiny text recognition, from PaddleOCR | v6 | Apache 2.0, PaddlePaddle |
| `models/letters.json` | The list of letters from the recognition model's own settings file, saved as JSON | v6 | Apache 2.0, PaddlePaddle |
| `fonts/google-sans-flex*.woff2` | Google Sans Flex, weight and roundness axes (from Fontsource) | 6.0.0 | OFL 1.1 |
| `fonts/red-hat-mono*.woff2` | Red Hat Mono, weight axis (from Fontsource) | 6.0.0 | OFL 1.1 |
