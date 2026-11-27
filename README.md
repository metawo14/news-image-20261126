# World News — Thursday 26 November 2026

[![make.fun](https://make.fun/badge/news-image-20261126.svg)](https://make.fun/c/news-image-20261126)
[![rank](https://make.fun/badge/news-image-20261126/metawo14/news-image-20261126/rank.svg)](https://make.fun/c/news-image-20261126)
[![reward](https://make.fun/badge/news-image-20261126/metawo14/news-image-20261126/reward.svg)](https://make.fun/c/news-image-20261126)

A newspaper front page for Thursday 26 November 2026, drawn entirely by code.
One program, [`main.ts`](main.ts), writes one image to `entry.png`.

## What it shows

Lead story: RSF drone strikes kill 19 civilians in Sudan's Blue Nile state.
Five supporting stories: an Israeli strike in Gaza, global stocks tumbling on
a US tariff plan, a 36 percent garment wage rise in Bangladesh, a tanker fire
that kills 30 near Giza, and Ramaphosa's Farmgate court win in South Africa.

## How it is drawn

- Node 22, standard library only, no network, no clock, no randomness.
- A hand-defined 5x7 dot-matrix alphabet (uppercase, digits, punctuation);
  every letter is stamped from that grid, word-wrapped per column.
- The program writes the PNG bytes itself: signature, IHDR, IDAT (zlib
  deflate from the standard library, filter byte 0 per scanline), IEND, with
  a CRC32 computed for every chunk.
- Output is deterministic: run it twice and the SHA-256 is identical.

## Run it

```sh
node main.ts
```

`MAKEFUN_OUTPUT_DIR` chooses where `entry.png` goes (default `/output`).

## Entry

Built for the make.fun competition
[news-image-20261126](https://make.fun/c/news-image-20261126):
sum up 26 November's world news in one image.
