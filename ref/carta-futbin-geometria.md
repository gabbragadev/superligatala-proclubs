# How the FUTBIN card is put together (FC 27)

This was measured on 15/12/2026 from the rendered DOM of `futbin.com/27/fut-card-creator`. All values are percentages of the card box, which has an aspect ratio of about 300 × 422.7. Font sizes are percentages of the card **width** (use `cqw` with `container-type: inline-size`).

## Layers (in this order)

| Layer | Element | x | y | w | h |
|---|---|---|---|---|---|
| 1 | Background art for the rarity (PNG 644×894, transparent, **no text**) | 0 | 0 | 100 | 98.6 |
| 2 | Player photo (PNG 512×512, transparent) | 22.0 | 17.4 | 64.3 | 45.6 |
| 3 | Rating + position column (flex column, centered) | 17.0 | 22.0 | 13.3 | 13.7 |
| 4 | PlayStyles (left sidebar) | 4.0 | 50.7 | 12.0 | 8.5 |
| 5 | Alternative positions (right sidebar, 1 per line) | 84.1 | 26.0 | 12.9 | 24.1 |
| 6 | Name (centered, ellipsis) | 11.0 | 63.1 | 78.0 | 7.1 |
| 7 | Row of 6 attributes | 11.0 | 70.4 | 78.0 | 9.4 |
| 8 | Nation · league · club row (centered) | 35.6 | 80.3 | 28.9 | 6.2 |
| 9 | Extra row (weak foot, skills, futbin rating) | 26.3 | 89.0 | 47.4 | 5.0 |

### Inside the rating column
- Rating: y 22.0, h 7.3. Font Bold **11.9 cqw**.
- Position: y 29.3, h 4.7. Font Medium **5.57 cqw**.
- "++" (role+) marker: y 34.1, Bold 5.91 cqw.

### Attributes
- Six columns spread between x 14 and x 86. Each one is about 9–10% wide.
- The **label sits above** (PAC/SHO… at y 70.4), Regular **5.15 cqw**.
- The **number sits below** (y 74.8), Medium **6.68 cqw**.
- Measured column x positions: 14.0 · 26.7 · 40.3 · 52.4 · ~64 · 76.0.

### Name
- Medium **8.36 cqw**, no `text-transform`. The name is shown the way it was typed.

### Badges
- Nation, league and club are each 8.7% wide and 6.2% tall.
- The gap between them is about 1.3% of the width.
- Their x positions are 35.6, 45.6 and 55.7.

## Colours
These are CSS variables on the card itself (`style="--cardColor;--lineColor;--ratingColor"`), and each rarity has its own set. On the gold/hero card all three are `#ffffff`.

## Fonts
FUTBIN uses **Cruyff Sans** (Bold, Medium and Regular), which is EA's own font. It is a commercial font, so do not copy it. The closest free options are DIN Pro Cond, which is already in the project, or Barlow Condensed / Oswald from Google Fonts.

## Comparison with our current card (index.html lines 208–235)

| Item | FUTBIN | SLT today | Fix |
|---|---|---|---|
| Rating | 11.9 cqw, x 17–30 y 22 | 21 cqw, centered x 22 y 12.5 | shrink it and move it down |
| Position | 5.57 cqw, y 29.3 | 8.6 cqw, y 27.5 | shrink it |
| Name | 8.36 cqw, y 63.1 | 11.6 cqw, y 60.4 | shrink it and move it down |
| Attribute label | 5.15 cqw | 5.4 cqw | ok |
| Attribute value | 6.68 cqw | 10.4 cqw | shrink it a lot |
| Photo | x 22 y 17.4 w 64.3 h 45.6 | x 28 y 11 w 62 h 47.5 | move it |
| Badges | y 80.3, each 8.7% | y 84.6 | move them up |
