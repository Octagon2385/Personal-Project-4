# Design

## The idea

A bill is shared the way a jug is: you pour. Each person is a glass, tapping a dish pours its cost into the chosen glass, and the level shows the share. The glasses are the one bold thing; everything around them stays quiet.

## The table

- **Lunch (light):** a pale kopitiam marble top with sun through shutters, white receipt paper.
- **Dinner (dark):** dark marble veined with brass by candlelight, warm paper.

The scheme follows the phone and can be switched on the home screen.

| Token | Lunch | Dinner | Use |
|---|---|---|---|
| `--ink` | `#13214f` | `#fff1d8` | Words on glass |
| `--cloth` | `#e2e4e7` | `#0c111f` | Behind everything |
| `--paper` | `#fffefa` | `#f3e5ca` | Receipts |
| `--paper-ink` | `#1b2340` | `#2b2230` | Words on paper |
| `--rose` | `#c81d56` | `#ff7d9f` | The one main action |

Drinks give each person a colour. Colour never stands alone: the name or initial is always there.

## Type

Google Sans Flex, rounded, for the app. Red Hat Mono for anything printed on a receipt.

## Layers

From back to front: table canvas, paper (ordinary page elements), glass canvas, labels and buttons, messages, sheets. The glass canvas never takes taps. It bends a copy of the paper beneath it, so text seen through glass is the real text.

## Reading a receipt

The photo waits in shadow. A blade of light develops it from the top, found words light up in drink colours, and each price drips into the progress tube.

## Motion

- Movement answers a touch or shows where something went. Springs, not fixed curves, for anything that can be interrupted.
- With reduced motion on, things change place without travelling and the drinks stay still.
- Without WebGL, glasses and panels are drawn with plain CSS. Every step still works.

## iPhone

- Main actions sit within reach of a thumb, inside the safe areas, and move above the keyboard.
- Touch areas are at least 44 px tall, even where the control looks smaller.
- Inputs use 16 px text or larger, so Safari does not zoom in.

## Writing

Sentence case, plain verbs, no all-capital labels. A button keeps its name through the whole flow. Errors say what happened and what to do next.
