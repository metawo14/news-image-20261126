// World News — Thursday 26 November 2026.
// A newspaper front page drawn from scratch: a tiny 5x7 dot-matrix alphabet,
// a hand-rolled PNG writer (signature, IHDR, IDAT, IEND, CRC32), Node stdlib
// only. No network, no clock, no randomness: the same bytes every run.
//
// Layout (1024x1024): masthead + dateline, one lead story with a geometric
// illustration, five supporting stories in a grid, one-line footer.

import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";

const W = 1024;
const H = 1024;

// Paper cream, near-black ink, one dark-red accent.
const PAPER: [number, number, number] = [247, 241, 222];
const INK: [number, number, number] = [26, 23, 18];
const RED: [number, number, number] = [143, 29, 29];
const FAINT: [number, number, number] = [120, 110, 92];

// ---------------------------------------------------------------------------
// CRC32 (IEEE, polynomial 0xedb88320), as the PNG chunks require.
// ---------------------------------------------------------------------------
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(rgb: Uint8Array, width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 = RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  // One scanline per row: a filter byte 0, then the row's RGB bytes.
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0;
    raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), rowStart + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Canvas: a plain RGB buffer with filled rectangles, triangles and circles.
// ---------------------------------------------------------------------------
const px = new Uint8Array(W * H * 3);

function fillAll(color: [number, number, number]): void {
  for (let i = 0; i < W * H; i++) {
    px[i * 3] = color[0];
    px[i * 3 + 1] = color[1];
    px[i * 3 + 2] = color[2];
  }
}

function setPixel(x: number, y: number, color: [number, number, number]): void {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = color[0];
  px[i + 1] = color[1];
  px[i + 2] = color[2];
}

function fillRect(x: number, y: number, w: number, h: number, color: [number, number, number]): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) setPixel(xx, yy, color);
  }
}

function fillCircle(cx: number, cy: number, r: number, color: [number, number, number]): void {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r * r) setPixel(x, y, color);
    }
  }
}

// Filled triangle by scanline interpolation between its three corners.
function fillTriangle(
  ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
  color: [number, number, number],
): void {
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    const edges: Array<[[number, number], [number, number]]> = [
      [[ax, ay], [bx, by]],
      [[bx, by], [cx, cy]],
      [[cx, cy], [ax, ay]],
    ];
    for (const [[x1, y1], [x2, y2]] of edges) {
      if ((y1 <= y && y < y2) || (y2 <= y && y < y1)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    if (xs.length >= 2) {
      const lo = Math.max(0, Math.floor(Math.min(...xs)));
      const hi = Math.min(W - 1, Math.ceil(Math.max(...xs)));
      for (let x = lo; x <= hi; x++) setPixel(x, y, color);
    }
  }
}

function rule(y: number, height: number, color: [number, number, number]): void {
  fillRect(36, y, W - 72, height, color);
}

// ---------------------------------------------------------------------------
// Dot-matrix alphabet: every glyph is 5 columns by 7 rows; a "#" is a filled
// square, a "." is empty. Uppercase letters, digits and common punctuation.
// ---------------------------------------------------------------------------
const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", ".#.#.", "..#..", "..#..", "..#..", ".#.#.", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#..##", "#.#.#", "##..#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", "..#..", "..#..", ".#..."],
  ":": [".....", "..#..", "..#..", ".....", "..#..", "..#..", "....."],
  ";": [".....", "..#..", "..#..", ".....", "..#..", "..#..", ".#..."],
  "'": ["..#..", "..#..", ".#...", ".....", ".....", ".....", "....."],
  "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "/": ["....#", "...#.", "...#.", "..#..", ".#...", ".#...", "#...."],
  "%": ["#...#", "#..#.", "...#.", "..#..", ".#...", "#..#.", "#...#"],
  "(": ["...#.", "..#..", ".#...", ".#...", ".#...", "..#..", "...#."],
  ")": [".#...", "..#..", "...#.", "...#.", "...#.", "..#..", ".#..."],
  "&": [".###.", "#...#", "#.#..", ".#...", "#.#.#", "#..#.", ".##.#"],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  "=": [".....", ".....", "#####", ".....", "#####", ".....", "....."],
  '"': [".#.#.", ".#.#.", ".....", ".....", ".....", ".....", "....."],
};

// One glyph cell is `scale` pixels; each character advances 6 cells.
function textWidth(text: string, scale: number): number {
  if (text.length === 0) return 0;
  return (text.length * 6 - 1) * scale;
}

function drawText(
  text: string, x: number, y: number, scale: number,
  color: [number, number, number],
): void {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const glyph = FONT[ch] ?? FONT[" "];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] === "#") {
          fillRect(cx + col * scale, y + row * scale, scale, scale, color);
        }
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCentered(
  text: string, y: number, scale: number, color: [number, number, number],
): void {
  drawText(text, Math.round((W - textWidth(text, scale)) / 2), y, scale, color);
}

// Word-wrap: greedy by words, never splitting a word, never wider than max.
function wrapText(text: string, maxWidth: number, scale: number): string[] {
  const words = text.split(" ").filter((w) => w.length > 0);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const trial = line === "" ? word : line + " " + word;
    if (textWidth(trial, scale) <= maxWidth) {
      line = trial;
    } else {
      if (line !== "") lines.push(line);
      line = word;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

function drawParagraph(
  text: string, x: number, y: number, maxWidth: number, scale: number,
  color: [number, number, number], lineGap: number, maxLines: number,
): number {
  const lines = wrapText(text, maxWidth, scale).slice(0, maxLines);
  lines.forEach((lineText, i) => {
    drawText(lineText, x, y + i * (7 * scale + lineGap), scale, color);
  });
  return y + lines.length * (7 * scale + lineGap);
}

// ---------------------------------------------------------------------------
// The day's news, as reported on 26 November 2026. One lead story and five
// supporting stories, chosen to span regions and subjects. Claims stay close
// to what was reported; nothing here is speculation dressed as fact.
// ---------------------------------------------------------------------------
interface Story {
  kicker: string;
  headline: string;
  summary: string;
  icon: "burst" | "bars" | "factory" | "flame" | "court";
}

const LEAD_HEADLINE = "RSF DRONES KILL 19 CIVILIANS IN SUDAN'S BLUE NILE";
const LEAD_SUMMARY =
  "OVERNIGHT STRIKES HIT VILLAGES IN BLUE NILE STATE, MEDICS SAY, " +
  "LEAVING AT LEAST 20 WOUNDED AS SUDAN'S WAR GRINDS ON.";

const STORIES: Story[] = [
  {
    kicker: "GAZA",
    headline: "ISRAELI STRIKE KILLS SENIOR HAMAS OFFICIAL",
    summary: "HIS FAMILY ALSO KILLED IN GAZA CITY, REPORTS SAY",
    icon: "burst",
  },
  {
    kicker: "MARKETS",
    headline: "GLOBAL STOCKS TUMBLE ON US TARIFF PLAN",
    summary: "STOCKS SLIDE WORLDWIDE; NVIDIA LEADS AI SELL-OFF",
    icon: "bars",
  },
  {
    kicker: "BANGLADESH",
    headline: "GARMENT WAGES RISE 36 PERCENT",
    summary: "PAY DEAL COVERS MILLIONS OF FACTORY WORKERS",
    icon: "factory",
  },
  {
    kicker: "EGYPT",
    headline: "TANKER FIRE KILLS 30 NEAR GIZA",
    summary: "FUEL TRUCK BLAZE ON HIGHWAY, HEALTH MINISTRY SAYS",
    icon: "flame",
  },
  {
    kicker: "SOUTH AFRICA",
    headline: "RAMAPHOSA WINS FARMGATE COURT FIGHT",
    summary: "COURT SIDES WITH PRESIDENT OVER PHALA PHALA THEFT PROBE",
    icon: "court",
  },
];

// Small geometric pictograms, 56x56, drawn from rectangles and triangles.
function drawIcon(kind: Story["icon"], x: number, y: number): void {
  if (kind === "burst") {
    // Starburst: a blast seen from above.
    fillRect(x + 18, y + 18, 20, 20, RED);
    fillRect(x + 24, y, 8, 18, RED);
    fillRect(x + 24, y + 38, 8, 18, RED);
    fillRect(x, y + 24, 18, 8, RED);
    fillRect(x + 38, y + 24, 18, 8, RED);
    fillRect(x + 4, y + 4, 10, 10, RED);
    fillRect(x + 42, y + 4, 10, 10, RED);
    fillRect(x + 4, y + 42, 10, 10, RED);
    fillRect(x + 42, y + 42, 10, 10, RED);
  } else if (kind === "bars") {
    // Falling bar chart with a red down-arrow.
    fillRect(x + 4, y + 12, 9, 44, INK);
    fillRect(x + 17, y + 22, 9, 34, INK);
    fillRect(x + 30, y + 32, 9, 24, INK);
    fillRect(x + 43, y + 42, 9, 14, INK);
    fillRect(x + 8, y + 2, 40, 5, RED);
    fillTriangle(x + 48, y + 2, x + 48, y + 12, x + 40, y + 7, RED);
  } else if (kind === "factory") {
    // Factory with a sawtooth roof and a chimney.
    fillRect(x + 40, y + 4, 8, 24, INK);
    fillTriangle(x + 2, y + 28, x + 16, y + 16, x + 30, y + 28, INK);
    fillTriangle(x + 28, y + 28, x + 42, y + 16, x + 54, y + 28, INK);
    fillRect(x + 2, y + 28, 52, 26, INK);
    fillRect(x + 8, y + 34, 8, 8, PAPER);
    fillRect(x + 22, y + 34, 8, 8, PAPER);
    fillRect(x + 36, y + 34, 8, 8, PAPER);
  } else if (kind === "flame") {
    // Flame over a fuel line.
    fillTriangle(x + 28, y + 2, x + 6, y + 44, x + 50, y + 44, RED);
    fillTriangle(x + 28, y + 20, x + 16, y + 44, x + 40, y + 44, PAPER);
    fillRect(x + 2, y + 46, 52, 8, INK);
  } else {
    // Courthouse: pediment, three columns, steps.
    fillTriangle(x + 2, y + 26, x + 28, y + 6, x + 54, y + 26, INK);
    fillRect(x + 8, y + 28, 6, 18, INK);
    fillRect(x + 25, y + 28, 6, 18, INK);
    fillRect(x + 42, y + 28, 6, 18, INK);
    fillRect(x + 2, y + 46, 52, 8, INK);
  }
}

function drawStoryCell(
  story: Story, x: number, y: number, width: number, summaryY = 78,
): void {
  drawIcon(story.icon, x, y + 2);
  const tx = x + 68;
  const tw = width - 68;
  drawText(story.kicker, tx, y + 2, 2, RED);
  drawParagraph(story.headline, tx, y + 22, tw, 3, INK, 6, 2);
  drawParagraph(story.summary, tx, y + summaryY, tw, 2, INK, 5, 2);
}

function drawLeadIllustration(x: number, y: number, w: number, h: number): void {
  // Frame.
  fillRect(x, y, w, 2, INK);
  fillRect(x, y + h - 2, w, 2, INK);
  fillRect(x, y, 2, h, INK);
  fillRect(x + w - 2, y, 2, h, INK);
  // Low red sun over flat-topped hills.
  fillCircle(x + w - 108, y + 44, 26, RED);
  fillTriangle(x + 2, y + h - 26, x + 224, y + 72, x + 444, y + h - 26, FAINT);
  fillTriangle(x + 394, y + h - 26, x + 654, y + 64, x + w - 2, y + h - 26, FAINT);
  // Ground band.
  fillRect(x + 2, y + h - 26, w - 4, 24, INK);
  // Quadcopter drone silhouette, nose to the right.
  const dx = x + Math.floor(w / 2) - 100;
  const dy = y + 76;
  fillRect(dx + 18, dy + 8, 72, 5, INK); // left rotor
  fillRect(dx + 110, dy + 8, 72, 5, INK); // right rotor
  fillRect(dx + 36, dy + 12, 36, 6, INK); // left arm
  fillRect(dx + 128, dy + 12, 36, 6, INK); // right arm
  fillRect(dx + 70, dy + 12, 60, 20, INK); // body
  fillTriangle(dx + 130, dy + 12, dx + 130, dy + 32, dx + 152, dy + 22, INK); // nose
  fillTriangle(dx + 70, dy + 12, dx + 84, dy - 8, dx + 92, dy + 12, INK); // tail fin
  fillRect(dx + 124, dy + 18, 8, 8, RED); // camera eye
}

function buildPage(): Buffer {
  fillAll(PAPER);

  // Masthead.
  drawTextCentered("WORLD NEWS", 28, 10, INK);
  fillRect(36, 110, W - 72, 4, RED);
  rule(120, 2, INK);

  // Dateline.
  drawTextCentered("THURSDAY 26 NOVEMBER 2026", 132, 3, INK);
  rule(164, 2, INK);

  // Lead story.
  drawText("SUDAN", 36, 182, 3, RED);
  drawParagraph(LEAD_HEADLINE, 36, 212, W - 72, 5, INK, 8, 3);
  drawParagraph(LEAD_SUMMARY, 36, 306, W - 72, 3, INK, 6, 3);
  drawLeadIllustration(36, 398, W - 72, 180);
  rule(596, 2, INK);

  // Five supporting stories: two columns, two columns, one full width.
  const colW = 466;
  drawStoryCell(STORIES[0], 36, 612, colW);
  drawStoryCell(STORIES[1], 522, 612, colW);
  drawStoryCell(STORIES[2], 36, 724, colW);
  drawStoryCell(STORIES[3], 522, 724, colW);
  drawStoryCell(STORIES[4], 36, 836, W - 72, 52);

  // Footer dateline.
  rule(962, 2, INK);
  drawTextCentered(
    "LONDON - THURSDAY 26 NOVEMBER 2026 - WORLD NEWS IN ONE IMAGE",
    974, 2, INK,
  );

  return encodePng(px, W, H);
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const outPath = join(outDir, "entry.png");
mkdirSync(dirname(outPath), { recursive: true });
const png = buildPage();
writeFileSync(outPath, png);
console.log(`wrote ${outPath} (${png.length} bytes)`);
