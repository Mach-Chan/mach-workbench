// Mach · 可视化. The host owns the exact route, editor and all writes.
// Both projections use the same snapshot cards. Never promote a step,
// a parent/related task or an animation into a delivery or an open call.
(() => {
  "use strict";
  /*
Pixel Agents, https://github.com/pixel-agents-hq/pixel-agents
Revision 746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc
The block below is Pixel Agents' own source: TypeScript types removed, function bodies
kept. Every change made for Mach is listed in docs/pixel-agents-changes.md with its reason.
Character art: core/src/characters/art, drawn by Pixel Agents over "MetroCity - Free Top
Down Character Pack" by JIK-A-4 (https://jik-a-4.itch.io/metrocity-free-topdown-character-pack),
released under Creative Commons Zero v1.0 Universal. No furniture, floor, wall, carpet,
pet or font file of Pixel Agents is used.

MIT License

Copyright (c) 2026 Pablo De Lucca

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
  const PixelAgents=(()=>{
const $ = Object.create(null);
// ── core/src/assets/constants.ts
$['core/src/assets/constants'] = (() => {
/**
 * Shared constants — used by the extension host, Vite build scripts,
 * and future standalone backend.
 *
 * No VS Code dependency. Only asset parsing and layout-related values.
 */

// ── PNG / Asset Parsing ─────────────────────────────────────
const PNG_ALPHA_THRESHOLD = 2;
const WALL_PIECE_WIDTH = 16;
const WALL_PIECE_HEIGHT = 32;
const WALL_GRID_COLS = 4;
const WALL_BITMASK_COUNT = 16;
const FLOOR_TILE_SIZE = 16;
const CHARACTER_DIRECTIONS = ['down', 'up', 'right'];
const CHAR_FRAME_W = 16;
const CHAR_FRAME_H = 32;
/** Frames per direction row: walk1-3, type1-2, read1-2, seated (assets/seatedFrame.ts). */
const CHAR_FRAMES_PER_ROW = 8;
/** Frames on a character sheet (8 per direction row) and pixels per frame. */
const CHAR_SHEET_FRAMES = CHAR_FRAMES_PER_ROW * CHARACTER_DIRECTIONS.length;
const CHAR_FRAME_PIXELS = CHAR_FRAME_W * CHAR_FRAME_H;

// ── Pet Sprite Dimensions (96×96 spritesheet) ──────────────
const PET_FRAME_W_SMALL = 16;
const PET_FRAME_H = 32;
const PET_FRAME_W_LARGE = 32;
const PET_IMAGE_WIDTH = 96;
const PET_IMAGE_HEIGHT = 96;
const PET_WALK_FRAMES_VERT = 3;
const PET_IDLE_FRAMES_VERT = 3;
const PET_WALK_FRAMES_HORIZ = 3;
const MAX_PET_PNG_SIZE = 512 * 1024; // 512 KB cap per pet PNG

// ── Carpet auto-tile parsing ────────────────────────────────
const CARPET_TILE_SIZE = 16;
const CARPET_GRID_COLS = 4;
const CARPET_MARCHING_SQUARES_COUNT = 16;

return { PNG_ALPHA_THRESHOLD, WALL_PIECE_WIDTH, WALL_PIECE_HEIGHT, WALL_GRID_COLS, WALL_BITMASK_COUNT, FLOOR_TILE_SIZE, CHARACTER_DIRECTIONS, CHAR_FRAME_W, CHAR_FRAME_H, CHAR_FRAMES_PER_ROW, CHAR_SHEET_FRAMES, CHAR_FRAME_PIXELS, PET_FRAME_W_SMALL, PET_FRAME_H, PET_FRAME_W_LARGE, PET_IMAGE_WIDTH, PET_IMAGE_HEIGHT, PET_WALK_FRAMES_VERT, PET_IDLE_FRAMES_VERT, PET_WALK_FRAMES_HORIZ, MAX_PET_PNG_SIZE, CARPET_TILE_SIZE, CARPET_GRID_COLS, CARPET_MARCHING_SQUARES_COUNT };
})();

// ── core/src/assets/colorUtils.ts
$['core/src/assets/colorUtils'] = (() => {
const { PNG_ALPHA_THRESHOLD } = $['core/src/assets/constants'];

/**
 * Pure color conversion utilities — no external dependencies.
 */

function rgbaToHex(r, g, b, a) {
  if (a < PNG_ALPHA_THRESHOLD) return '';
  const rgb =
    `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
  if (a >= 255) return rgb;
  return `${rgb}${a.toString(16).padStart(2, '0').toUpperCase()}`;
}

/** Perceived luminance of an RGB colour (0-255 each), 0-1. */
const luminance = (r, g, b) =>
  (0.299 * r + 0.587 * g + 0.114 * b) / 255;

/** Convert RGB (0-255 each) to HSL (h: 0-360, s: 0-1, l: 0-1) */
function rgbToHsl(r, g, b) {
  const rf = r / 255,
    gf = g / 255,
    bf = b / 255;
  const max = Math.max(rf, gf, bf),
    min = Math.min(rf, gf, bf);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rf) h = ((gf - bf) / d + (gf < bf ? 6 : 0)) * 60;
  else if (max === gf) h = ((bf - rf) / d + 2) * 60;
  else h = ((rf - gf) / d + 4) * 60;
  return [h, s, l];
}

return { rgbaToHex, luminance, rgbToHsl };
})();

// ── core/src/assets/seatedFrame.ts
$['core/src/assets/seatedFrame'] = (() => {
const { CHAR_FRAME_H, CHAR_FRAME_W, CHAR_FRAMES_PER_ROW, CHARACTER_DIRECTIONS } = $['core/src/assets/constants'];

/**
 * The seated idle frame: a character sitting in its chair with nothing to do (sheet column 7,
 * after walk1-3, type1-2, read1-2). It is derived from the two typing frames, one recipe for
 * every piece of art and every pixel edit, so worn pieces always line up:
 *
 * - front and back: each half from the typing frame whose arm on that side is forward (the
 *   hand drawn in over the body, not hanging at the side): the left half from type2, the
 *   right half from type1. The typing frames mirror each other, so the pose is symmetric.
 * - side: type1, whose arm sits lower.
 *
 * Sheets made before the column existed are 7 frames wide (112x96); `widenLegacySheet` and
 * `widenLegacyCells` bring them and pixel edits made on them up to the current layout.
 */

/** The seated idle frame's column in a sheet row. */
const SEATED_FRAME = 7;
/** Each animation's frames, as columns of a sheet row: the walk cycle (walk2 between
 *  the steps), typing, reading, and the seated frame. */
const SHEET_FRAMES = {
  walk: [0, 1, 2, 1],
  type: [3, 4],
  read: [5, 6],
  seated: SEATED_FRAME,
};
/** The typing frames' columns (type1, type2). */
const [TYPE1, TYPE2] = SHEET_FRAMES.type;
/** Frames per row of a sheet made before the seated frame (112 pixels wide). */
const LEGACY_FRAMES_PER_ROW = 7;
/** A legacy sheet's width. */
const LEGACY_SHEET_W = CHAR_FRAME_W * LEGACY_FRAMES_PER_ROW;

/** The typing frame column pixel column `x` of a row's seated frame is copied from. */
function seatedSource(row, x) {
  if (CHARACTER_DIRECTIONS[row] === 'right') return TYPE1;
  return x < CHAR_FRAME_W / 2 ? TYPE2 : TYPE1;
}

/**
 * Fill a sheet's seated column from its typing frames (in place). `width` is the sheet's
 * width in pixels, which must hold the seated column.
 */
function deriveSeatedColumn(data, width) {
  for (let row = 0; row < CHARACTER_DIRECTIONS.length; row++) {
    for (let y = 0; y < CHAR_FRAME_H; y++) {
      const line = (row * CHAR_FRAME_H + y) * width;
      for (let x = 0; x < CHAR_FRAME_W; x++) {
        const from = (line + seatedSource(row, x) * CHAR_FRAME_W + x) * 4;
        const to = (line + SEATED_FRAME * CHAR_FRAME_W + x) * 4;
        data.copyWithin(to, from, from + 4);
      }
    }
  }
}

/** A legacy 7-frame RGBA sheet (112 wide) in the current layout, its seated column derived. */
function widenLegacySheet(src) {
  const width = CHAR_FRAME_W * CHAR_FRAMES_PER_ROW;
  const height = CHAR_FRAME_H * CHARACTER_DIRECTIONS.length;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    out.set(src.subarray(y * LEGACY_SHEET_W * 4, (y + 1) * LEGACY_SHEET_W * 4), y * width * 4);
  }
  deriveSeatedColumn(out, width);
  return out;
}

/**
 * Pixel edit cells keyed by legacy frame (row * 7 + frame) rekeyed for the current sheet
 * (row * 8 + frame), with the seated frame's cells derived from the typing frames' the
 * way its art is, so an edit shows in every frame it showed in before.
 */
function widenLegacyCells (
  cells,
) {
  const out = {};
  for (const [key, pixels] of Object.entries(cells)) {
    const f = Number(key);
    const row = Math.floor(f / LEGACY_FRAMES_PER_ROW);
    if (row >= CHARACTER_DIRECTIONS.length) continue; // past a legacy sheet: drawn nowhere
    out[row * CHAR_FRAMES_PER_ROW + (f % LEGACY_FRAMES_PER_ROW)] = pixels;
  }
  for (let row = 0; row < CHARACTER_DIRECTIONS.length; row++) {
    const seated = {};
    for (const source of [TYPE1, TYPE2]) {
      const pixels = cells[row * LEGACY_FRAMES_PER_ROW + source];
      if (!pixels) continue;
      for (const [i, v] of Object.entries(pixels)) {
        if (seatedSource(row, Number(i) % CHAR_FRAME_W) === source) seated[i] = v;
      }
    }
    if (Object.keys(seated).length) out[row * CHAR_FRAMES_PER_ROW + SEATED_FRAME] = seated;
  }
  return out;
}

return { SEATED_FRAME, SHEET_FRAMES, LEGACY_FRAMES_PER_ROW, LEGACY_SHEET_W, seatedSource, deriveSeatedColumn, widenLegacySheet, widenLegacyCells };
})();

// ── core/src/assets/characterSheet.ts
$['core/src/assets/characterSheet'] = (() => {
const { rgbaToHex } = $['core/src/assets/colorUtils'];
const { CHAR_FRAME_H, CHAR_FRAME_W, CHAR_FRAMES_PER_ROW, CHARACTER_DIRECTIONS } = $['core/src/assets/constants'];
const { LEGACY_SHEET_W, widenLegacySheet } = $['core/src/assets/seatedFrame'];

/**
 * A character sheet's layout, read in ONE place: 3 direction rows (down, up, right) x 8
 * frames (walk1-3, type1-2, read1-2, seated), each 16x32 pixels. Pure (no PNG decoder), so
 * the server's char_N.png decoding and the webview's composed sheets slice it the same way.
 */

/**
 * An RGBA sheet's pixels in the current layout: a sheet from before the seated frame
 * (112 wide) widened with it, anything else as it is.
 */
function currentSheetPixels (
  width,
  data,
) {
  if (width !== LEGACY_SHEET_W) return { width, data };
  return { width: CHAR_FRAME_W * CHAR_FRAMES_PER_ROW, data: widenLegacySheet(data) };
}

/** An RGBA sheet `width` pixels wide as per-direction frame sprites (hex pixel grids). */
function sheetToDirectionSprites(
  data,
  width,
) {
  const sprites = { down: [], up: [], right: [] };
  CHARACTER_DIRECTIONS.forEach((dir, row) => {
    for (let f = 0; f < CHAR_FRAMES_PER_ROW; f++) {
      const frame = [];
      for (let y = 0; y < CHAR_FRAME_H; y++) {
        const line = [];
        for (let x = 0; x < CHAR_FRAME_W; x++) {
          const i = ((row * CHAR_FRAME_H + y) * width + f * CHAR_FRAME_W + x) * 4;
          line.push(rgbaToHex(data[i], data[i + 1], data[i + 2], data[i + 3]));
        }
        frame.push(line);
      }
      sprites[dir].push(frame);
    }
  });
  return sprites;
}

return { currentSheetPixels, sheetToDirectionSprites };
})();

// ── core/src/isRecord.ts
$['core/src/isRecord'] = (() => {
/** A JSON object: not null, not an array. The one guard for "an object off the wire or a file". */
const isRecord = (value) =>
  !!value && typeof value === 'object' && !Array.isArray(value);

return { isRecord };
})();

// ── core/src/characterProfiles.ts (the declarations named below only)
$['core/src/characterProfiles'] = (() => {
/** Profile fields that hold a wardrobe part id (one per slot). */
const CHARACTER_SLOTS = [
  'body',
  'utop',
  'under',
  'hair',
  'beard',
  'top',
  'jacket',
  'pants',
  'shoes',
  'full',
  'hat',
  'necklace',
  'lanyard',
  'earrings',
  'shades',
  'hairshades',
  'watch',
];

/** Which eye pixel takes the eye colour. */
const EYE_ROWS = ['top', 'bottom', 'both'];

/** The eye rows a profile without its own wears. */
const DEFAULT_EYE_ROWS = 'bottom';

/**
 * A pixel set's id: a piece (a sheet layer, e.g. 'hair') and the part id it draws. Keys a
 * profile's edits.
 */
const pixId = (set, id) => `${set}:${id}`;

return { CHARACTER_SLOTS, EYE_ROWS, DEFAULT_EYE_ROWS, pixId };
})();

// ── core/src/characters/sheet.ts
$['core/src/characters/sheet'] = (() => {
const { currentSheetPixels } = $['core/src/assets/characterSheet'];
const { CHAR_FRAME_H, CHAR_FRAME_W, CHAR_FRAMES_PER_ROW, CHAR_SHEET_FRAMES, CHARACTER_DIRECTIONS, PNG_ALPHA_THRESHOLD } = $['core/src/assets/constants'];
const { LEGACY_SHEET_W } = $['core/src/assets/seatedFrame'];

/**
 * Character sheet geometry: a 128x96 RGBA sheet of 24 frames (3 direction rows: down, up,
 * right x 8 frames: walk1-3, type1-2, read1-2, seated), each 16x32 pixels indexed y * 16 + x.
 */

const SHEET_W = CHAR_FRAME_W * CHAR_FRAMES_PER_ROW;
const SHEET_H = CHAR_FRAME_H * CHARACTER_DIRECTIONS.length;
/** Frames on a sheet (row * 8 + frame). */
const FRAME_COUNT = CHAR_SHEET_FRAMES;

/** Whether an alpha value draws (lower ones are empty). */
const isOpaque = (alpha) => alpha >= PNG_ALPHA_THRESHOLD;

/** Byte offset of pixel `i` (y * 16 + x) of sheet frame `ci` (row * 8 + frame). */
const cellAt = (ci, i) =>
  ((Math.floor(ci / CHAR_FRAMES_PER_ROW) * CHAR_FRAME_H + Math.floor(i / CHAR_FRAME_W)) * SHEET_W +
    (ci % CHAR_FRAMES_PER_ROW) * CHAR_FRAME_W +
    (i % CHAR_FRAME_W)) *
  4;

/**
 * A decoded image's pixels as a sheet: as they are at the sheet's size, widened with the
 * seated frame when it is a sheet from before it (112x96); null when it is neither.
 */
function decodeSheet(img

 ) {
  if (img.height !== SHEET_H || (img.width !== SHEET_W && img.width !== LEGACY_SHEET_W)) {
    return null;
  }
  return currentSheetPixels(img.width, img.data).data;
}

return { SHEET_W, SHEET_H, FRAME_COUNT, isOpaque, cellAt, decodeSheet };
})();

// ── core/src/characters/color.ts
$['core/src/characters/color'] = (() => {
const { luminance, rgbToHsl } = $['core/src/assets/colorUtils'];
const { isOpaque } = $['core/src/characters/sheet'];

/**
 * Pixel colour maths for character parts, on raw RGBA buffers.
 *
 * Same ColorValue model as the webview's office/colorize.ts (adjust mode shifts the art's own HSL,
 * colorize mode sets an absolute hue/saturation on the art's luminance), plus the
 * optional exact colour swap a CharacterColor can name. RGB → HSL and luminance are the
 * office's (assets/colorUtils.ts); HSL → RGB stays separate because its rounding is what every wardrobe
 * colourway was tuned against (characterRenderer.test.ts pins it pixel for pixel).
 */

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const hex2 = (v) => v.toString(16).padStart(2, '0');
const rgbHex = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);

/** Perceived luminance of a hex colour, 0-1. */
const hexLum = (hex) => luminance(...hexToRgb(hex));

/** RGB 0-255 → HSL, each 0-1 (assets/colorUtils.ts' rgbToHsl gives hue in degrees). */
function rgbToHsl01(r, g, b) {
  const [h, s, l] = rgbToHsl(r, g, b);
  return [h / 360, s, l];
}

/** HSL, each 0-1 (office/colorize.ts' hslToRgb takes hue in degrees) → RGB 0-255. */
function hsl01ToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
}

const ZERO_COLOR = { h: 0, s: 0, b: 0, c: 0 };

/** True when the colour leaves the art exactly as drawn. */
const isAsDrawn = (cv) =>
  !!cv && !cv.palette && !cv.colorize && !cv.h && !cv.s && !cv.b && !cv.c;

/** A hue in degrees brought into [0, 360). */
const wrapHue = (h) => ((h % 360) + 360) % 360;

/** The same colour in colorize mode (exact on gray art, where adjust and colorize agree). */
const toColorize = (cv) => ({
  ...cv,
  h: wrapHue(cv.h),
  s: Math.max(0, cv.s),
  colorize: true,
});

const colorKey = (cv) =>
  `${cv.h}|${cv.s}|${cv.b}|${cv.c}|${cv.colorize ? 1 : 0}|${cv.palette ?? ''}`;

/**
 * Recolour every visible pixel of `src`: first the named exact swap (`swaps[cv.palette]`,
 * '#from' → '#to'), then the sliders. Pixels with alpha < 2 stay empty.
 */
function tintPixels(
  src,
  cv,
  swaps,
) {
  const swap = cv.palette ? swaps?.[cv.palette] : undefined;
  const swapRgb = swap
    ? new Map(Object.entries(swap).map(([from, to]) => [from, hexToRgb(to)]))
    : null;
  const shifts = cv.colorize || cv.h || cv.s || cv.b || cv.c;
  const out = new Uint8ClampedArray(src.length);
  const factor = (100 + cv.c) / 100;
  for (let i = 0; i < src.length; i += 4) {
    if (!isOpaque(src[i + 3])) continue;
    let r0 = src[i];
    let g0 = src[i + 1];
    let b0 = src[i + 2];
    const swapped = swapRgb?.get(rgbHex(r0, g0, b0));
    if (swapped) [r0, g0, b0] = swapped;
    if (!shifts) {
      out[i] = r0;
      out[i + 1] = g0;
      out[i + 2] = b0;
      out[i + 3] = src[i + 3];
      continue;
    }
    let h;
    let s;
    let l;
    if (cv.colorize) {
      h = cv.h / 360;
      s = cv.s / 100;
      l = luminance(r0, g0, b0);
    } else {
      const [oh, os, ol] = rgbToHsl(r0, g0, b0);
      h = wrapHue(oh + cv.h) / 360;
      s = Math.max(0, Math.min(1, os + cv.s / 100));
      l = ol;
    }
    if (cv.c !== 0) l = 0.5 + (l - 0.5) * factor;
    l = Math.max(0, Math.min(1, l + cv.b / 200));
    const [r, g, b] = hsl01ToRgb(h, s, l);
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = src[i + 3];
  }
  return out;
}

return { hexToRgb, rgbHex, hexLum, rgbToHsl01, hsl01ToRgb, ZERO_COLOR, isAsDrawn, wrapHue, toColorize, colorKey, tintPixels };
})();

// ── core/src/characters/art/artColors.ts (the declarations named below only)
$['core/src/characters/art/artColors'] = (() => {
/** What gray art nobody has coloured is worn in (underwear stays gray). */
const DEFAULT_COLORS = {
  /** Clothes with a palette: its square of this name. */
  clothesSquare: 'White',
  /** Hair: the palette square of this colour (the dark brown). */
  hairHex: '#342218',
};

return { DEFAULT_COLORS };
})();

// ── core/src/characters/repeatClothes.ts (the declarations named below only)
$['core/src/characters/repeatClothes'] = (() => {
/** The colours that dress a character: clothes, underwear and hat. */
const CLOTHES_COLOR_KEYS = [
  'under',
  'utop',
  'pants',
  'top',
  'full',
  'jacket',
  'shoes',
  'hat',
];

return { CLOTHES_COLOR_KEYS };
})();

// ── core/src/characters/wardrobe.ts (the declarations named below only)
$['core/src/characters/wardrobe'] = (() => {
const { EYE_ROWS } = $['core/src/characterProfiles'];
const { SHEET_H, SHEET_W } = $['core/src/characters/sheet'];

/** The part category that names the bodies (each body owns its underwear). */
const BODY = 'body';

/** Sheets every body has one of: its underwear. */
const BODY_SHEETS = ['under', 'utop'];

/** An eye folder's pieces: the iris comes in one sheet per eye-row variant (which eye pixel takes the eye colour). */
const EYE_PIECES = ['whites', ...EYE_ROWS.map((rows) => `iris.${rows}`), 'lashes'];

const PROPS = { glasses: 'props/reading-glasses', paper: 'props/paper' };

/** Pieces a part of a category may come with, each its own sheet (<piece>/<part id>.png): an outfit's tie. */
const PART_EXTRAS = { full: ['tie'] };

/** A part's art path. */
const partArt = (piece, id) => `${piece}/${id}`;

/** An eye piece's art path; `rows` for the iris. */
const eyeArt = (folder, piece, rows) =>
  `eyes/${folder}/${piece}${rows ? `.${rows}` : ''}`;

/**
 * Every art path the wardrobe needs (required) or may have (optional: eye files, since a
 * shape has only the ones it draws, and a part's extra pieces). `eyeFolders` are the folders under eyes/.
 */
function expectedArt(manifest, eyeFolders) {
  const required = new Set (Object.values(PROPS));
  const optional = new Set ();
  for (const [cat, parts] of Object.entries(manifest.parts)) {
    for (const { id } of parts) {
      required.add(partArt(cat, id));
      for (const piece of PART_EXTRAS[cat] ?? []) optional.add(partArt(piece, id));
    }
  }
  for (const { id: body } of manifest.parts[BODY] ?? []) {
    for (const piece of BODY_SHEETS) required.add(partArt(piece, body));
  }
  for (const folder of eyeFolders) {
    for (const piece of EYE_PIECES) optional.add(eyeArt(folder, piece));
  }
  return { required, optional };
}

/**
 * The wardrobe from its manifest and its PNGs (art path without '.png' → image). Fails
 * loudly when a part has no PNG, a PNG belongs to nothing, or a PNG isn't 128x96.
 */
function decodeWardrobe(
  manifest,
  files,
  eyeFolders,
) {
  const { required, optional } = expectedArt(manifest, eyeFolders);
  const missing = [...required].filter((p) => !files.has(p));
  const stray = [...files.keys()].filter((p) => !required.has(p) && !optional.has(p));
  const misfit = [...files].filter(([, img]) => img.width !== SHEET_W || img.height !== SHEET_H);
  const problems = [
    missing.length && `missing ${missing.join(', ')}`,
    stray.length && `not in wardrobe.json: ${stray.join(', ')}`,
    misfit.length && `not ${SHEET_W}x${SHEET_H}: ${misfit.map(([p]) => p).join(', ')}`,
  ].filter(Boolean);
  if (problems.length) throw new Error(`[Wardrobe] wardrobe art: ${problems.join('; ')}`);

  const w = { manifest, art: new Map(), neutral: new Set(), swaps: new Map() };
  for (const [path, img] of files) w.art.set(path, img.data);
  for (const [cat, parts] of Object.entries(manifest.parts)) {
    for (const part of parts) {
      if (part.neutral) w.neutral.add(partArt(cat, part.id));
      if (part.swaps) w.swaps.set(partArt(cat, part.id), part.swaps);
    }
  }
  return w;
}

return { PROPS, partArt, eyeArt, decodeWardrobe };
})();

// ── core/src/characters/slots.ts
$['core/src/characters/slots'] = (() => {
const { CHARACTER_SLOTS, DEFAULT_EYE_ROWS, pixId } = $['core/src/characterProfiles'];
const { eyeArt, partArt } = $['core/src/characters/wardrobe'];

/**
 * The character model: which slots a profile has, how their pieces stack into the sheet,
 * which colour each piece takes, and which tab shows what. A piece is defined once, in
 * LAYERS; the colour → piece map, the pixel editor's pieces and the dress-up slots are
 * derived from it and TABS.
 */

/** Profile fields that hold a part id. */

const isSlot = (key) =>
  (CHARACTER_SLOTS).includes(key);

/** A colour a profile can set (`profile.colors[key]`); `tie` = an outfit's tie (the outfit's own colour until set). */

/** Wardrobe tabs, in order. Underwear, beards and accessories live inside other tabs. */

const TABS = [
  { key: 'body', label: 'Body', pickers: [{ key: 'skin', label: 'Skin' }], piece: 'body' },
  {
    key: 'eyes',
    label: 'Eyes',
    pickers: [
      { key: 'eyes', label: 'Eyes' },
      { key: 'lashes', label: 'Lashes' },
    ],
    piece: 'whites',
  },
  {
    key: 'hair',
    label: 'Hair',
    pickers: [{ key: 'hair', label: 'Colour' }],
    piece: 'hair',
    inner: 'beard',
  },
  {
    key: 'top',
    label: 'Top',
    pickers: [{ key: 'top', label: 'Colour' }],
    piece: 'top',
    under: 'utop',
  },
  {
    key: 'jacket',
    label: 'Jacket',
    pickers: [{ key: 'jacket', label: 'Colour' }],
    piece: 'jacket',
  },
  {
    key: 'pants',
    label: 'Pants',
    pickers: [{ key: 'pants', label: 'Colour' }],
    piece: 'pants',
    under: 'under',
  },
  { key: 'shoes', label: 'Shoes', pickers: [{ key: 'shoes', label: 'Colour' }], piece: 'shoes' },
  {
    key: 'full',
    label: 'Outfit',
    pickers: [
      { key: 'full', label: 'Colour' },
      { key: 'tie', label: 'Tie' },
    ],
    piece: 'full',
  },
  { key: 'hat', label: 'Hat', pickers: [{ key: 'hat', label: 'Colour' }], piece: 'hat' },
  { key: 'acc', label: 'Accessories', pickers: [], piece: null },
];

/** Slots with a tab of their own besides the body: hair and the clothes, each with a category palette. */
const DRESS_SLOTS = TABS.flatMap((t) => (t.key !== 'body' && isSlot(t.key) ? [t.key] : []));

/** The underwear a tab offers, if any. */
const underOf = (key) =>
  TABS.find((t) => t.key === key)?.under;

/** The piece the pixel editor opens on from a tab: its underwear while nothing is worn over it. */
const tabPiece = (tab, p) =>
  tab.under && isSlot(tab.key) && !p[tab.key] ? tab.under : tab.piece;

/** Slots that take each other off: wearing one empties the other (profiles.ts setPart). */
const EXCLUSIVE_SLOTS

  = [['full', 'top']];

/** The one underwear style. */
const UNDERWEAR = 'basic';

/** Each body's defaults: the eye shape it has until one is chosen, and whether it starts in the underwear top. */
const BODIES = {
  flat: { eyes: 'plain', utop: false },
  bust: { eyes: 'lashes', utop: true },
};

/** The underwear top a body starts in. */
const startingUtop = (body) =>
  BODIES[body]?.utop ? UNDERWEAR : undefined;

/** What every piece of the sheet has: `pix` names it (and its art folder). */

/** A piece a slot's part picks (<pix>/<part>.png); the body's own pieces are picked by the body. */

/** A piece of the eyes, drawn from the eye-shape folder (eyes/<shape>/<pix>.png). */

/** A piece of the sheet. */

/** Draw order, bottom to top. */
const LAYERS = [
  { kind: 'part', pix: 'body', sel: 'body', color: 'skin', label: 'Body', chip: 0 },
  {
    kind: 'part',
    pix: 'under',
    sel: 'body',
    color: 'under',
    label: 'Under bottom',
    chip: 6,
    when: 'under',
    neutral: true,
  },
  {
    kind: 'part',
    pix: 'utop',
    sel: 'body',
    color: 'utop',
    label: 'Under top',
    chip: 5,
    when: 'utop',
    neutral: true,
  },
  { kind: 'eye', pix: 'whites', filedBy: 'body', color: null, label: 'Eyes', chip: 1 }, // whites and pupils, never recoloured
  { kind: 'eye', pix: 'iris', filedBy: 'body', color: 'eyes', label: 'Iris', chip: 2, rows: true },
  { kind: 'eye', pix: 'lashes', filedBy: 'shape', color: 'lashes', label: 'Lashes', chip: 3 },
  { kind: 'part', pix: 'pants', sel: 'pants', color: 'pants', label: 'Pants', chip: 10 },
  { kind: 'part', pix: 'top', sel: 'top', color: 'top', label: 'Top', chip: 8 },
  { kind: 'part', pix: 'full', sel: 'full', color: 'full', label: 'Outfit', chip: 12 },
  { kind: 'part', pix: 'tie', sel: 'full', color: 'tie', label: 'Tie', chip: 21 }, // the outfit's tie (tie/<outfit>.png), when it has one
  { kind: 'part', pix: 'jacket', sel: 'jacket', color: 'jacket', label: 'Jacket', chip: 9 }, // over the top or the outfit
  { kind: 'part', pix: 'lanyard', sel: 'lanyard', color: 'lanyard', label: 'Lanyard', chip: 15 },
  {
    kind: 'part',
    pix: 'necklace',
    sel: 'necklace',
    color: 'necklace',
    label: 'Necklace',
    chip: 14,
  },
  { kind: 'part', pix: 'watch', sel: 'watch', color: 'watch', label: 'Wristband', chip: 19 },
  { kind: 'part', pix: 'shoes', sel: 'shoes', color: 'shoes', label: 'Shoes', chip: 11 },
  { kind: 'part', pix: 'hair', sel: 'hair', color: 'hair', label: 'Hair', chip: 7 },
  {
    kind: 'part',
    pix: 'earrings',
    sel: 'earrings',
    color: 'earrings',
    label: 'Earrings',
    chip: 16,
    behind: 'hair', // over the hair, under it from behind
  },
  { kind: 'part', pix: 'beard', sel: 'beard', color: 'beard', label: 'Beard', chip: 20 }, // over the hair, under sunglasses
  { kind: 'part', pix: 'shades', sel: 'shades', color: 'shades', label: 'Glasses', chip: 17 },
  {
    kind: 'part',
    pix: 'hairshades',
    sel: 'hairshades',
    color: 'hairshades',
    label: 'Shades on hair',
    chip: 18,
  },
  { kind: 'part', pix: 'hat', sel: 'hat', color: 'hat', label: 'Hat', chip: 13 },
];

const layerOf = (pix) => {
  const layer = LAYERS.find((l) => l.pix === pix);
  if (!layer) throw new Error(`Unknown piece ${pix}`);
  return layer;
};

/** The layer that owns each colour key (the first to take it: skin is the body's). */
const COLOR_LAYER = new Map(
  // Reversed, so the first layer to take a key is the one that stays.
  [...LAYERS].reverse().flatMap((l) => (l.color ? [[l.color, l]] : [])),
);

/** Pieces the pixel editor offers, in chip order. */
const EDIT_PIECES = [...LAYERS].sort((a, b) => a.chip - b.chip);

/** Accessories: each worn or not, each in its own colour. `styles` = one card, its parts picked as styles. */
const ACCESSORY_DEFS = [
  { key: 'necklace', styles: 'Style' },
  { key: 'lanyard' },
  { key: 'earrings' },
  { key: 'shades' },
  { key: 'hairshades', label: 'Sunglasses on hair' }, // the pixel editor's chip is shorter
  { key: 'watch', styles: 'Wrist' },
];

const ACCESSORIES = ACCESSORY_DEFS.map((d) => ({
  key: d.key,
  label: 'label' in d ? d.label : layerOf(d.key).label,
  styles: 'styles' in d ? d.styles : undefined,
}));

const EYE_SHAPES = [
  { id: 'plain', label: 'Plain', title: 'Eyes without the lash flick' },
  { id: 'lashes', label: 'Lashes', title: 'A lash flick at the outer corner of each eye' },
  {
    id: 'lidded',
    label: 'Lidded',
    title: 'Heavy lids half over the eyes',
    drawn: true,
    bare: true,
  },
  {
    id: 'stern',
    label: 'Stern',
    title: 'Brows drawn low over the eyes',
    drawn: true,
    bare: true,
    blinkLashes: true,
  },
  {
    id: 'closed',
    label: 'Closed',
    title: 'Eyes shut, a lid line in the lashes colour',
    drawn: true,
  },
];
const shapeById = (id) => EYE_SHAPES.find((s) => s.id === id);
const CLOSED = shapeById('closed');

/** The eye shape a profile wears: its own, or its body's. */
const eyeShape = (p) =>
  shapeById(p.eyeShape) ?? shapeById(BODIES[p.body]?.eyes) ?? EYE_SHAPES[0];

/** A profile as the renderer draws it; `blink`: mid-blink, Closed eyes drawn over its own. */

/** Whether a profile blinks: not with its eyes shut, nor reading with bare eyes (the blink would flash the glasses). */
function canBlink(p, reading) {
  const shape = eyeShape(p);
  return shape !== CLOSED && !(reading && shape.bare);
}

/** The eyes drawn: Closed mid-blink, the profile's own otherwise. */
const shownEyes = (p) => (p.blink ? CLOSED : eyeShape(p));

/** The eye folder a layer draws from: the shown shape's, or a blink's own lashes. */
function eyeFolder(p, layer) {
  const own = eyeShape(p);
  if (p.blink && layer.pix === 'lashes' && own.blinkLashes) return `closed-${own.id}`;
  return shownEyes(p).id;
}

/** Every folder under eyes/. */
const EYE_FOLDERS = [
  ...EYE_SHAPES.map((s) => s.id),
  ...EYE_SHAPES.filter((s) => s.blinkLashes).map((s) => `closed-${s.id}`),
];

/** The part id a layer's pixel edits are filed under ('<piece>:<id>'). */
function editId(p, layer) {
  if (layer.kind === 'part') return p[layer.sel];
  // lashes by eye shape; whites and iris by body, but by shape for a drawn shape
  const shape = shownEyes(p);
  return layer.filedBy === 'shape' || shape.drawn ? shape.id : p.body;
}

/** The key a piece's pixel edits are filed under ('<piece>:<part id>'). */
const editKey = (p, pix) => pixId(pix, editId(p, layerOf(pix)) ?? '');

/** A piece's pixel edits on this profile, if any. */
const editsOf = (p, pix) =>
  p.edits?.[editKey(p, pix)];

/** Underwear shows only where nothing is worn over it (jackets don't count). */
const wornUnder = (p) => ({
  utop: !!p.utop && !p.top && !p.full,
  under: !!p.under && !p.pants && !p.full,
});

/** A sheet of wardrobe art: its path, its layer, and the wardrobe part it is (null: eye art). */

/**
 * The art a layer draws for this profile, worn or not (null: nothing in its slot):
 * a part's '<piece>/<id>', the body's '<piece>/<body>', or its eye art.
 */
function layerArt(p, layer) {
  if (layer.kind === 'eye') {
    const rows = layer.rows ? (p.eyeRows ?? DEFAULT_EYE_ROWS) : undefined;
    return { path: eyeArt(eyeFolder(p, layer), layer.pix, rows), layer, part: null };
  }
  const id = p[layer.sel];
  if (!id) return null;
  return { path: partArt(layer.pix, id), layer, part: id };
}

/** The art a layer draws on this profile, or null when it doesn't show (underwear covered). */
function shownArt(p, layer) {
  if (layer.when && !wornUnder(p)[layer.when]) return null;
  return layerArt(p, layer);
}

/** The art a colour key is judged against on this profile (its colourways, palette, shading), if worn. */
function colorArt(p, key) {
  const layer = COLOR_LAYER.get(key);
  if (!layer || (layer.when && !p[layer.when])) return null;
  return layerArt(p, layer);
}

/** The pieces this profile shows (worn, and with art to draw): the ones the pixel editor can edit. */
const wornPieces = (w, p) =>
  EDIT_PIECES.filter((l) => {
    const art = shownArt(p, l);
    return !!art && w.art.has(art.path);
  });

return { TABS, DRESS_SLOTS, underOf, tabPiece, EXCLUSIVE_SLOTS, UNDERWEAR, startingUtop, LAYERS, layerOf, EDIT_PIECES, ACCESSORIES, EYE_SHAPES, eyeShape, canBlink, EYE_FOLDERS, editKey, editsOf, wornUnder, shownArt, colorArt, wornPieces };
})();

// ── core/src/characters/renderer.ts
$['core/src/characters/renderer'] = (() => {
const { luminance } = $['core/src/assets/colorUtils'];
const { CHAR_FRAME_H } = $['core/src/assets/constants'];
const { DEFAULT_COLORS } = $['core/src/characters/art/artColors'];
const { colorKey, hexLum, hexToRgb, rgbHex, rgbToHsl01, tintPixels } = $['core/src/characters/color'];
const { CLOTHES_COLOR_KEYS } = $['core/src/characters/repeatClothes'];
const { cellAt, isOpaque, SHEET_H, SHEET_W } = $['core/src/characters/sheet'];
const { colorArt, editsOf, eyeShape, layerOf, LAYERS, shownArt } = $['core/src/characters/slots'];
const { PROPS } = $['core/src/characters/wardrobe'];

/**
 * Builds a profile's 128x96 character sheet (3 rows: down, up, right x 8 frames: walk1-3,
 * type1-2, read1-2, seated) from the wardrobe, and answers the colour questions the UI asks.
 *
 * The art is finished: each worn piece is one sheet from the wardrobe, which the profile's
 * pixel edits go over; then it is tinted and stacked in LAYERS order, and the props
 * (reading glasses, unless the eyes read bare, and the paper) go on top.
 *
 * DOM-free: works on RGBA buffers, so it runs in tests and on the server as it does in the webview.
 */

/** A piece's layer, with the key its tinted versions are cached under. */

/** Dark, nearly flat parts are lifted by brightness to this share of the swatch's lightness. */
const FLAT_SWATCH = { eyes: 0.9, lashes: 0.55 };
/** Fitting a swatch to a part's shading (swatchValue). */
const SWATCH_FIT = {
  /** Tones this light are highlights and glints, not the part's shading. */
  glint: 0.92,
  /** The outline: the tone at this share from the darkest. */
  outlineAt: 0.05,
  /** Less spread than this between outline and mean = a flat part (pupils). */
  flatSpread: 0.08,
  /** A flat part's mean lands at this share of the swatch's lightness. */
  flatLift: 0.55,
  /** The highlight: the tone at this share from the darkest. */
  highlightAt: 0.98,
  /** Highlights stop at this lightness, short of white. */
  maxLight: 0.97,
  /** Dark picks deepen the outline at most to this share of the swatch's lightness. */
  outlineFloor: 0.4,
  /** Contrast never drops below this share of the art's own. */
  minContrast: 0.35,
  maxContrast: 2,
};
const CACHE_LIMIT = { tint: 600, layer: 300, sheet: 200 };

class CharacterRenderer {
                   tintCache = new Map ();
                   layerCache = new Map ();
                   sheetCache = new Map ();
                   beardCache = new Map ();
  /** Each edits object's cache key (editsKey). */
                   editsKeys = new WeakMap ();
           wardrobe;

  constructor(wardrobe) {
    this.wardrobe = wardrobe;
  }

  // ── Colour ─────────────────────────────────────────────────

  /**
   * The colour a key is worn in: its own; for a tie nobody has coloured, the outfit's; for a
   * beard nobody has coloured, the hair's; for gray clothes and hair nobody has coloured,
   * their default (white clothes, brown hair).
   */
  colorOf(p, key) {
    const own = p.colors?.[key];
    if (own) return own;
    if (key === 'tie') return this.colorOf(p, 'full');
    if (key !== 'beard') return this.defaultColor(p, key);
    if (!p.beard || !p.hair) return null;
    const hex = this.hairHex(p);
    if (!hex) return null;
    const ck = `${p.beard}|${hex}`;
    let cv = this.beardCache.get(ck);
    if (!cv) {
      cv = this.swatchValue(colorArt(p, 'beard'), hex, 'beard');
      this.beardCache.set(ck, cv);
    }
    return cv;
  }

  /**
   * What gray art is worn in until coloured: clothes white (their palette's White square),
   * hair brown. Null for everything else, underwear included (it stays gray).
   */
  defaultColor(p, key) {
    const art = colorArt(p, key);
    if (!this.isNeutral(art)) return null;
    const palette = this.paletteFor(art);
    if (!palette) return null; // underwear: no palette, stays gray
    const isClothes = (CLOTHES_COLOR_KEYS).includes(key);
    const i = palette.squares.findIndex((sq) =>
      key === 'hair'
        ? sq.hex === DEFAULT_COLORS.hairHex
        : isClothes && sq.label === DEFAULT_COLORS.clothesSquare,
    );
    return i >= 0 ? palette.row[i] : null;
  }

  /** Whether a piece of art is shipped gray (colorize-only sliders): a gray part, or underwear. */
  isNeutral(art) {
    return !!art && (this.wardrobe.neutral.has(art.path) || !!art.layer.neutral);
  }

  /** The category palette a part offers, with its own value for each square. */
  paletteFor(
    art,
  ) {
    const pal = art?.part ? this.wardrobe.manifest.palettes[art.layer.pix] : undefined;
    const row = art?.part ? pal?.values[art.part] : undefined;
    return pal && row ? { squares: pal.squares, row } : null;
  }

          source(art) {
    return art ? this.wardrobe.art.get(art.path) : undefined;
  }

          tint(key, src, cv, swapsOf) {
    const ck = `${key}|${colorKey(cv)}`;
    let out = this.tintCache.get(ck);
    if (!out) {
      out = tintPixels(src, cv, swapsOf ? this.wardrobe.swaps.get(swapsOf) : undefined);
      if (this.tintCache.size > CACHE_LIMIT.tint) this.tintCache.clear();
      this.tintCache.set(ck, out);
    }
    return out;
  }

  /**
   * A swatch hex as a colorize value fitted to the part's own shading: its mean tone lands
   * on the swatch's lightness while its darkest tone (the outline) stays put. Dark picks
   * deepen the outline too, so the art keeps at least a third of its contrast; light picks
   * stop short of pushing highlights to white.
   */
  swatchValue(art, hex, key) {
    const [h, s, tl] = rgbToHsl01(...hexToRgb(hex));
    const src = this.source(art);
    const ls = [];
    if (src) {
      for (let i = 0; i < src.length; i += 4) {
        if (!isOpaque(src[i + 3])) continue;
        const v = luminance(src[i], src[i + 1], src[i + 2]);
        if (v < SWATCH_FIT.glint) ls.push(v);
      }
    }
    ls.sort((a, b) => a - b);
    const lmin = ls.length ? ls[Math.floor(ls.length * SWATCH_FIT.outlineAt)] : 0;
    const mean = ls.length ? ls.reduce((a, b) => a + b, 0) / ls.length : 0.5;
    let c = 0;
    let b;
    const flat = FLAT_SWATCH[key];
    if (flat) b = (tl * flat - mean) * 200;
    else if (mean - lmin < SWATCH_FIT.flatSpread)
      b = (tl * SWATCH_FIT.flatLift - mean) * 200; // pupils: a colour, not a glow
    else {
      const lminT = Math.min(lmin, tl * SWATCH_FIT.outlineFloor);
      const lmax = ls[Math.floor(ls.length * SWATCH_FIT.highlightAt)] || mean;
      const toWhite =
        lmax > mean ? (SWATCH_FIT.maxLight - tl) / (lmax - mean) : SWATCH_FIT.maxContrast;
      const f = Math.max(
        SWATCH_FIT.minContrast,
        Math.min(SWATCH_FIT.maxContrast, toWhite, (tl - lminT) / (mean - lmin)),
      );
      c = (f - 1) * 100;
      b = (tl - 0.5 - (mean - 0.5) * f) * 200;
    }
    const clamp = (v) => Math.max(-100, Math.min(100, Math.round(v)));
    return {
      h: Math.round(h * 360),
      s: Math.round(s * 100),
      b: clamp(b),
      c: clamp(c),
      colorize: true,
    };
  }

  /**
   * A colour's main tone on a part, as its swatch shows it: past the outline (the darkest
   * colour), the most common tone at or above the median lightness.
   */
  wayHex(art, cv) {
    const src = this.source(art);
    if (!art || !src) return null;
    return mainTone(cv ? this.tint(`${art.path}|way`, src, cv, art.path) : src);
  }

  /**
   * A typed hex as the colorize value whose main tone (what wayHex reads back) comes
   * closest to it at contrast `c` (the slider is left where it is): brightness searched
   * over its whole range, then hue and saturation nudged. Whole steps can miss by a shade.
   */
  hexValue(art, hex, c) {
    const [h0, s0] = rgbToHsl01(...hexToRgb(hex));
    let best = {
      h: Math.round(h0 * 360) % 360,
      s: Math.round(s0 * 100),
      b: 0,
      c,
      colorize: true,
    };
    const src = this.source(art);
    if (!src) return best;
    const target = hexToRgb(hex);
    const miss = (cv) => {
      const tone = mainTone(tintPixels(src, cv, undefined));
      if (!tone) return Infinity;
      const rgb = hexToRgb(tone);
      return rgb.reduce((sum, v, i) => sum + (v - target[i]) ** 2, 0);
    };
    let bestMiss = miss(best);
    const tryValue = (cv) => {
      const m = miss(cv);
      if (m < bestMiss) [best, bestMiss] = [cv, m];
    };
    for (let b = -100; b <= 100 && bestMiss > 0; b++) tryValue({ ...best, b });
    const { h, s } = best;
    for (let dh = -3; dh <= 3; dh++) {
      for (let ds = -3; ds <= 3; ds++) {
        if (bestMiss === 0) break;
        tryValue({ ...best, h: (h + dh + 360) % 360, s: Math.max(0, Math.min(100, s + ds)) });
      }
    }
    return best;
  }

  /** The hair as worn, averaged past its outline and glints: an uncoloured beard is fitted to it. */
          hairHex(p) {
    const art = colorArt(p, 'hair');
    const src = this.source(art);
    if (!art || !src) return null;
    const cv = this.colorOf(p, 'hair');
    const px = cv ? this.tint(art.path, src, cv, art.path) : src;
    let dark = 1;
    for (let i = 0; i < px.length; i += 4) {
      if (isOpaque(px[i + 3])) dark = Math.min(dark, luminance(px[i], px[i + 1], px[i + 2]));
    }
    let r = 0;
    let g = 0;
    let b = 0;
    let k = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (!isOpaque(px[i + 3])) continue;
      const l = luminance(px[i], px[i + 1], px[i + 2]);
      if (l > dark && l < SWATCH_FIT.glint) {
        r += px[i];
        g += px[i + 1];
        b += px[i + 2];
        k++;
      }
    }
    return k ? rgbHex(Math.round(r / k), Math.round(g / k), Math.round(b / k)) : null;
  }

  /** What a stored (uncoloured) edit colour looks like on a piece once its colour applies. */
  shownColor(p, pix, hex) {
    const layer = layerOf(pix);
    const cv = layer.color ? this.colorOf(p, layer.color) : null;
    if (!cv) return hex;
    const px = this.tint(
      `swatch:${hex}`,
      Uint8ClampedArray.from([...hexToRgb(hex), 255]),
      cv,
      colorArt(p, layer.color)?.path ?? null,
    );
    return rgbHex(px[0], px[1], px[2]);
  }

  /** A piece's own colours as this profile wears it (plus the ones its edits paint), darkest first. */
  piecePalette(p, pix) {
    const src = this.source(shownArt(p, layerOf(pix)));
    const seen = new Set ();
    if (src) {
      for (let i = 0; i < src.length; i += 4) {
        if (isOpaque(src[i + 3])) seen.add(rgbHex(src[i], src[i + 1], src[i + 2]));
      }
    }
    for (const cell of Object.values(editsOf(p, pix)?.cells ?? {})) {
      for (const v of Object.values(cell)) if (v) seen.add(v);
    }
    return [...seen].sort((a, b) => hexLum(a) - hexLum(b));
  }

  // ── Layers and sheets ──────────────────────────────────

  /** A piece's layer with the profile's edits, uncoloured, or null when the profile doesn't show it. */
  layerBase(p, layer) {
    const art = shownArt(p, layer);
    const src = this.source(art);
    if (!art || !src) return null;
    const edits = editsOf(p, layer.pix);
    const key = `${art.path}|${this.editsKey(edits)}`;
    const cached = this.layerCache.get(key);
    if (cached) return cached;

    const out = new Uint8ClampedArray(src);
    for (const [ci, px] of Object.entries(edits?.cells ?? {})) {
      for (const [i, v] of Object.entries(px)) {
        const o = cellAt(+ci, +i);
        if (v === null) out.fill(0, o, o + 4);
        else out.set([...hexToRgb(v), 255], o);
      }
    }
    const layerOut = { data: out, key };
    if (this.layerCache.size > CACHE_LIMIT.layer) this.layerCache.clear();
    this.layerCache.set(key, layerOut);
    return layerOut;
  }

          layerPixels(p, layer) {
    const base = this.layerBase(p, layer);
    if (!base) return null;
    const cv = layer.color ? this.colorOf(p, layer.color) : null;
    return cv
      ? this.tint(base.key, base.data, cv, colorArt(p, layer.color)?.path ?? null)
      : base.data;
  }

  /** Stack the layers into a fresh 128x96 RGBA sheet. */
  buildSheet(p, opts = {}) {
    const d = new Uint8ClampedArray(SHEET_W * SHEET_H * 4);
    const drawn = new Map ();
    for (const layer of LAYERS) {
      if (opts.only && layer.pix !== opts.only) continue;
      if (opts.except && layer.pix === opts.except) continue;
      const px = this.layerPixels(p, layer);
      if (!px) continue;
      over(d, px, layer.behind ? drawn.get(layer.behind) : undefined);
      drawn.set(layer.pix, px);
    }
    if (!opts.only && opts.props !== false) {
      if (!eyeShape(p).bare) over(d, this.wardrobe.art.get(PROPS.glasses));
      over(d, this.wardrobe.art.get(PROPS.paper));
    }
    return d;
  }

  /** The finished sheet, cached by everything that changes it. Callers must not mutate it. */
  sheet(p) {
    const key = this.sheetKey(p);
    let d = this.sheetCache.get(key);
    if (!d) {
      d = this.buildSheet(p);
      if (this.sheetCache.size > CACHE_LIMIT.sheet) this.sheetCache.clear();
      this.sheetCache.set(key, d);
    }
    return d;
  }

  /** An edits object's content as a cache key, computed once per object (profiles are immutable snapshots). */
          editsKey(edits) {
    if (!edits) return '';
    let key = this.editsKeys.get(edits);
    if (key === undefined) {
      key = JSON.stringify(edits.cells);
      this.editsKeys.set(edits, key);
    }
    return key;
  }

  /** The fields a sheet depends on (part ids, colours, edits, eyes, blink), by content. */
          sheetKey(p) {
    const edits = Object.entries(p.edits ?? {}).map(([k, e]) => `${k}=${this.editsKey(e)}`);
    const look = { ...p, name: undefined, v: undefined, edits: undefined };
    return JSON.stringify([look, edits]);
  }
}

/** The back view: the sheet's middle (up) row of frames. */
const BACK_ROW = [CHAR_FRAME_H * SHEET_W * 4, 2 * CHAR_FRAME_H * SHEET_W * 4];

/** Alpha-composite `px` over `d`; in the back view, not where `behind` (a layer below) has pixels. */
function over(d, px, behind) {
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (!isOpaque(a)) continue;
    if (behind && i >= BACK_ROW[0] && i < BACK_ROW[1] && isOpaque(behind[i + 3])) continue;
    if (a === 255) {
      d[i] = px[i];
      d[i + 1] = px[i + 1];
      d[i + 2] = px[i + 2];
      d[i + 3] = 255;
      continue;
    }
    const ao = d[i + 3] / 255;
    const as = a / 255;
    const ar = as + ao * (1 - as);
    for (let c = 0; c < 3; c++) d[i + c] = (px[i + c] * as + d[i + c] * ao * (1 - as)) / ar;
    d[i + 3] = ar * 255;
  }
}

/**
 * A colour's main tone, as its swatch shows it: past the outline (the darkest colour), the
 * most common tone at or above the median lightness.
 */
function mainTone(px) {
  const counts = new Map ();
  for (let i = 0; i < px.length; i += 4) {
    if (!isOpaque(px[i + 3])) continue;
    const hex = rgbHex(px[i], px[i + 1], px[i + 2]);
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  if (!counts.size) return null;
  const dark = [...counts.keys()].reduce((a, h) => (hexLum(h) < hexLum(a) ? h : a));
  if (counts.size > 1) counts.delete(dark);
  const ls = [];
  for (const [hex, k] of counts) for (let j = 0; j < k; j++) ls.push(hexLum(hex));
  ls.sort((a, b) => a - b);
  const med = ls[ls.length >> 1];
  let best = null;
  let bn = 0;
  for (const [hex, k] of counts) {
    if (hexLum(hex) >= med && k > bn) {
      best = hex;
      bn = k;
    }
  }
  return best;
}

return { CharacterRenderer };
})();

// ── core/src/layout/constants.ts (the declarations named below only)
$['core/src/layout/constants'] = (() => {
/** Pixels per tile side. */
const TILE_SIZE = 2;

/** How long a visiting character lingers at the spot before wandering as usual
 *  (the office's timer, and the server's measure of when a visit is over). */
const VISIT_LINGER_MS = 20_000;

return { TILE_SIZE, VISIT_LINGER_MS };
})();

// ── core/src/layout/types.ts (the declarations named below only)
$['core/src/layout/types'] = (() => {
const TileType = {
  WALL: 0,
  FLOOR_1: 1,
  FLOOR_2: 2,
  FLOOR_3: 3,
  FLOOR_4: 4,
  FLOOR_5: 5,
  FLOOR_6: 6,
  FLOOR_7: 7,
  FLOOR_8: 8,
  FLOOR_9: 9,
  VOID: 255,
};

const Direction = {
  DOWN: 0,
  LEFT: 1,
  RIGHT: 2,
  UP: 3,
};

return { TileType, Direction };
})();

// ── core/src/layout/tileMap.ts
$['core/src/layout/tileMap'] = (() => {
const { TileType } = $['core/src/layout/types'];

/** Walkability and BFS pathfinding on the tile grid (layoutToTileMap + getBlockedTiles). */

/** Check if a tile is walkable (floor, carpet, or doorway, and not blocked by furniture) */
function isWalkable(
  col,
  row,
  tileMap,
  blockedTiles,
) {
  const rows = tileMap.length;
  const cols = rows > 0 ? tileMap[0].length : 0;
  if (row < 0 || row >= rows || col < 0 || col >= cols) return false;
  const t = tileMap[row][col];
  if (t === TileType.WALL || t === TileType.VOID) return false;
  if (blockedTiles.has(`${col},${row}`)) return false;
  return true;
}

/** Get walkable tile positions (grid coords) for wandering */
function getWalkableTiles(
  tileMap,
  blockedTiles,
) {
  const rows = tileMap.length;
  const cols = rows > 0 ? tileMap[0].length : 0;
  const tiles = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (isWalkable(c, r, tileMap, blockedTiles)) {
        tiles.push({ col: c, row: r });
      }
    }
  }
  return tiles;
}

/** BFS pathfinding on 4-connected grid (no diagonals). Returns path excluding start, including end. */
function findPath(
  startCol,
  startRow,
  endCol,
  endRow,
  tileMap,
  blockedTiles,
) {
  if (startCol === endCol && startRow === endRow) return [];

  const key = (c, r) => `${c},${r}`;
  const startKey = key(startCol, startRow);
  const endKey = key(endCol, endRow);

  // End must be walkable (or be a chair tile which may be adjacent to desk)
  // We allow the end tile even if it's not strictly walkable for chair positions
  const endWalkable = isWalkable(endCol, endRow, tileMap, blockedTiles);
  if (!endWalkable) {
    // If the end is a desk tile, we still can't path there
    return [];
  }

  const visited = new Set ();
  visited.add(startKey);

  const parent = new Map ();
  const queue = [{ col: startCol, row: startRow }];

  const dirs = [
    { dc: 0, dr: -1 }, // up
    { dc: 0, dr: 1 }, // down
    { dc: -1, dr: 0 }, // left
    { dc: 1, dr: 0 }, // right
  ];

  while (queue.length > 0) {
    const curr = queue.shift();
    const currKey = key(curr.col, curr.row);

    if (currKey === endKey) {
      // Reconstruct path
      const path = [];
      let k = endKey;
      while (k !== startKey) {
        const [c, r] = k.split(',').map(Number);
        path.unshift({ col: c, row: r });
        k = parent.get(k);
      }
      return path;
    }

    for (const d of dirs) {
      const nc = curr.col + d.dc;
      const nr = curr.row + d.dr;
      const nk = key(nc, nr);

      if (visited.has(nk)) continue;
      if (!isWalkable(nc, nr, tileMap, blockedTiles)) continue;

      visited.add(nk);
      parent.set(nk, currKey);
      queue.push({ col: nc, row: nr });
    }
  }

  // No path found
  return [];
}

/** Steps from `from` to every walkable tile it reaches (BFS, 4-connected, as findPath walks),
 *  keyed `"col,row"`. `from` itself may be blocked — a seat is a chair tile. */
function walkDistances(
  from,
  tileMap,
  blockedTiles,
) {
  const key = (tile) => `${tile.col},${tile.row}`;
  const distances = new Map ([[key(from), 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    const d = distances.get(key(at));
    for (const [dc, dr] of STEPS) {
      const next = { col: at.col + dc, row: at.row + dr };
      const k = key(next);
      if (distances.has(k)) continue;
      if (!isWalkable(next.col, next.row, tileMap, blockedTiles)) continue;
      distances.set(k, d + 1);
      queue.push(next);
    }
  }
  return distances;
}

const STEPS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

return { isWalkable, getWalkableTiles, findPath, walkDistances };
})();

// ── webview-ui/src/constants.ts (the declarations named below only)
$['webview-ui/src/constants'] = (() => {
// ── Character Animation ─────────────────────────────────────
const WALK_SPEED_PX_PER_SEC = 30;

const WALK_FRAME_DURATION_SEC = 0.14;

const TYPE_FRAME_DURATION_SEC = 0.3;

const WANDER_PAUSE_MIN_SEC = 2.0;

const WANDER_PAUSE_MAX_SEC = 20.0;

const WANDER_MOVES_BEFORE_REST_MIN = 3;

const WANDER_MOVES_BEFORE_REST_MAX = 6;

const SEAT_REST_MIN_SEC = 120.0;

const SEAT_REST_MAX_SEC = 240.0;

/** Window assumed before the runtime reports one (it always does for agents
 *  that have taken a turn; this only covers characters created ahead of it). */
const DEFAULT_MAX_CONTEXT_TOKENS = 200_000;

/** A helper (sub-agent) stays within this many tiles of its lead, any direction. */
const HELPER_FOLLOW_RADIUS_TILES = 2;

/** A helper between two tool calls keeps sitting; it stands only after waiting this long. */
const HELPER_STAND_UP_DELAY_SEC = 3;

/** Office blinks, per character on its own clock. A gap is BLINK_GAP_MIN_SEC plus a random
 *  wait that is usually short and now and then long (exponential, mean BLINK_GAP_MEAN_SEC,
 *  capped at BLINK_GAP_MAX_SEC), stretched by BLINK_FOCUS_STRETCH while working at the desk
 *  (people blink less when they concentrate). BLINK_DOUBLE_CHANCE of blinks come twice. */
const BLINK_SHUT_SEC = [0.1, 0.17];

const BLINK_GAP_MIN_SEC = 1.5;

const BLINK_GAP_MEAN_SEC = 3.5;

const BLINK_GAP_MAX_SEC = 11;

const BLINK_FOCUS_STRETCH = 1.5;

const BLINK_DOUBLE_CHANCE = 0.15;

const BLINK_DOUBLE_GAP_SEC = [0.15, 0.3];

// ── Rendering ────────────────────────────────────────────────
const CHARACTER_SITTING_OFFSET_PX = 6;

const CHARACTER_Z_SORT_OFFSET = 0.5;

const OUTLINE_Z_SORT_OFFSET = 0.001;

const SELECTED_OUTLINE_ALPHA = 1.0;

const HOVERED_OUTLINE_ALPHA = 0.5;

/** The selection outline's colour (getOutlineSprite): a character's, and a hovered piece's. */
const SELECTION_OUTLINE_COLOR = '#FFFFFF';

/** A hovered piece of interactive furniture: its outline, fainter than a hovered character's. */
const FURNITURE_HOVER_OUTLINE_ALPHA = 0.3;

const CHARACTER_HIT_HALF_WIDTH = 8;

const CHARACTER_HIT_HEIGHT = 24;

return { WALK_SPEED_PX_PER_SEC, WALK_FRAME_DURATION_SEC, TYPE_FRAME_DURATION_SEC, WANDER_PAUSE_MIN_SEC, WANDER_PAUSE_MAX_SEC, WANDER_MOVES_BEFORE_REST_MIN, WANDER_MOVES_BEFORE_REST_MAX, SEAT_REST_MIN_SEC, SEAT_REST_MAX_SEC, DEFAULT_MAX_CONTEXT_TOKENS, HELPER_FOLLOW_RADIUS_TILES, HELPER_STAND_UP_DELAY_SEC, BLINK_SHUT_SEC, BLINK_GAP_MIN_SEC, BLINK_GAP_MEAN_SEC, BLINK_GAP_MAX_SEC, BLINK_FOCUS_STRETCH, BLINK_DOUBLE_CHANCE, BLINK_DOUBLE_GAP_SEC, CHARACTER_SITTING_OFFSET_PX, CHARACTER_Z_SORT_OFFSET, OUTLINE_Z_SORT_OFFSET, SELECTED_OUTLINE_ALPHA, HOVERED_OUTLINE_ALPHA, SELECTION_OUTLINE_COLOR, FURNITURE_HOVER_OUTLINE_ALPHA, CHARACTER_HIT_HALF_WIDTH, CHARACTER_HIT_HEIGHT, VISIT_LINGER_MS: $['core/src/layout/constants'].VISIT_LINGER_MS };
})();

// ── webview-ui/src/office/types.ts (the declarations named below only)
$['webview-ui/src/office/types'] = (() => {
const CharacterState = {
  IDLE: 'idle',
  WALK: 'walk',
  TYPE: 'type',
};

return { CharacterState, TILE_SIZE: $['core/src/layout/constants'].TILE_SIZE, Direction: $['core/src/layout/types'].Direction, TileType: $['core/src/layout/types'].TileType };
})();

// ── webview-ui/src/office/toolUtils.ts (the declarations named below only)
$['webview-ui/src/office/toolUtils'] = (() => {
const providerCaps

  = {
  readingTools: new Set(),
  subagentToolNames: new Set(),
};

function setProviderCapabilities(caps

 ) {
  providerCaps.readingTools = new Set(caps.readingTools);
  providerCaps.subagentToolNames = new Set(caps.subagentToolNames);
}

function isReadingToolName(name) {
  return typeof name === 'string' && providerCaps.readingTools.has(name);
}

return { setProviderCapabilities, isReadingToolName };
})();

// ── webview-ui/src/office/engine/blink.ts
$['webview-ui/src/office/engine/blink'] = (() => {
const { BLINK_DOUBLE_CHANCE, BLINK_DOUBLE_GAP_SEC, BLINK_FOCUS_STRETCH, BLINK_GAP_MAX_SEC, BLINK_GAP_MEAN_SEC, BLINK_GAP_MIN_SEC, BLINK_SHUT_SEC } = $['webview-ui/src/constants'];

/**
 * Office blinks: each character keeps its own clock, so the room never blinks in step.
 * Gaps are random and skewed (mostly a few seconds, now and then much longer), some
 * blinks come in pairs, and characters working at their desk blink less often.
 */

const between = ([min, max], rand) => min + rand() * (max - min);

/** The wait before the next blink: a floor, then an exponential wait, capped. */
function blinkGap(focused, rand = Math.random) {
  const wait = -Math.log(1 - rand()) * BLINK_GAP_MEAN_SEC;
  const gap = Math.min(BLINK_GAP_MIN_SEC + wait, BLINK_GAP_MAX_SEC);
  return focused ? gap * BLINK_FOCUS_STRETCH : gap;
}

/** A fresh clock, its first blink anywhere in a normal gap (so new characters are out of step). */
function startBlink(rand = Math.random) {
  return { blinkIn: rand() * blinkGap(false, rand), blinkShut: 0 };
}

/** Advance a character's blink by `dt` seconds; returns whether its eyes are shut. */
function tickBlink(
  b,
  dt,
  focused,
  rand = Math.random,
) {
  if (b.blinkShut > 0) {
    b.blinkShut = Math.max(0, b.blinkShut - dt);
    return b.blinkShut > 0;
  }
  b.blinkIn -= dt;
  if (b.blinkIn > 0) return false;
  b.blinkShut = between(BLINK_SHUT_SEC, rand);
  // The next wait starts once the eyes open again (blinkIn doesn't run while shut).
  b.blinkIn =
    rand() < BLINK_DOUBLE_CHANCE ? between(BLINK_DOUBLE_GAP_SEC, rand) : blinkGap(focused, rand);
  return true;
}

return { blinkGap, startBlink, tickBlink };
})();

// ── webview-ui/src/office/engine/characters.ts
$['webview-ui/src/office/engine/characters'] = (() => {
const { findPath } = $['core/src/layout/tileMap'];
const { DEFAULT_MAX_CONTEXT_TOKENS, HELPER_FOLLOW_RADIUS_TILES, HELPER_STAND_UP_DELAY_SEC, SEAT_REST_MAX_SEC, SEAT_REST_MIN_SEC, TYPE_FRAME_DURATION_SEC, VISIT_LINGER_MS, WALK_FRAME_DURATION_SEC, WALK_SPEED_PX_PER_SEC, WANDER_MOVES_BEFORE_REST_MAX, WANDER_MOVES_BEFORE_REST_MIN, WANDER_PAUSE_MAX_SEC, WANDER_PAUSE_MIN_SEC } = $['webview-ui/src/constants'];
const { isReadingToolName } = $['webview-ui/src/office/toolUtils'];
const { CharacterState, Direction, TILE_SIZE } = $['webview-ui/src/office/types'];
const { startBlink } = $['webview-ui/src/office/engine/blink'];

/** Whether a tool should show the reading animation (vs typing). Taxonomy comes
 *  from the active HookProvider via the `providerCapabilities` message. */
function isReadingTool(tool) {
  if (!tool) return false;
  return isReadingToolName(tool);
}

/**
 * Mach: which hand is moved at `sec` on somebody's own clock: 0 none, 1 or 2. A few slow strokes,
 * one hand after the other, then a pause; reading, one small move now and then. `n` gives everybody
 * a round of another length, so the room never moves in step.
 */
function handAt(sec, n, reading) {
  const round = (reading ? 5.2 : 6.4) + (n % 7) * 0.45;
  const turn = Math.floor(sec / round);
  const at = sec - turn * round;
  if (reading) return at < 0.7 ? 1 + ((turn + n) % 2) : 0;
  const strokes = 3 + ((turn * 5 + n) % 3);
  const i = Math.floor(at);
  return i < strokes && at - i < 0.5 ? 1 + ((i + turn) % 2) : 0;
}

/** Pixel center of a tile */
function tileCenter(col, row) {
  return {
    x: col * TILE_SIZE + TILE_SIZE / 2,
    y: row * TILE_SIZE + TILE_SIZE / 2,
  };
}

/** Direction from one tile to an adjacent tile */
function directionBetween(
  fromCol,
  fromRow,
  toCol,
  toRow,
) {
  const dc = toCol - fromCol;
  const dr = toRow - fromRow;
  if (dc > 0) return Direction.RIGHT;
  if (dc < 0) return Direction.LEFT;
  if (dr > 0) return Direction.DOWN;
  return Direction.UP;
}

function createCharacter(
  id,
  palette,
  seatId,
  seat,
  repeat = 0,
) {
  const col = seat ? seat.seatCol : 1;
  const row = seat ? seat.seatRow : 1;
  const center = tileCenter(col, row);
  return {
    id,
    state: CharacterState.TYPE,
    dir: seat ? seat.facingDir : Direction.DOWN,
    x: center.x,
    y: center.y,
    tileCol: col,
    tileRow: row,
    path: [],
    moveProgress: 0,
    currentTool: null,
    palette,
    repeat,
    frame: 0,
    frameTimer: 0,
    handClock: 0,
    wanderTimer: 0,
    wanderCount: 0,
    wanderLimit: randomInt(WANDER_MOVES_BEFORE_REST_MIN, WANDER_MOVES_BEFORE_REST_MAX),
    isActive: true,
    seatId,
    bubbleType: null,
    bubbleTimer: 0,
    seatTimer: 0,
    isSubagent: false,
    helperIdleSec: 0,
    parentAgentId: null,
    matrixEffect: null,
    matrixEffectTimer: 0,
    matrixEffectSeeds: [],
    ...startBlink(),
    contextTokens: 0,
    maxContextTokens: DEFAULT_MAX_CONTEXT_TOKENS,
  };
}

function updateCharacter(
  ch,
  dt,
  walkableTiles,
  seats,
  tileMap,
  blockedTiles,
) {
  ch.frameTimer += dt;

  switch (ch.state) {
    case CharacterState.TYPE: {
      ch.handClock += dt;
      ch.frame = handAt(ch.handClock, ch.id, isReadingTool(ch.currentTool));
      // If no longer active, stand up and start wandering (after seatTimer expires).
      // An agent waiting on an answer stays seated: its turn isn't over.
      if (!ch.isActive && !ch.waitingAwaitingInput) {
        if (ch.seatTimer > 0) {
          ch.seatTimer -= dt;
          break;
        }
        ch.seatTimer = 0; // clear sentinel
        ch.state = CharacterState.IDLE;
        ch.frame = 0;
        ch.frameTimer = 0;
        ch.wanderTimer = randomRange(WANDER_PAUSE_MIN_SEC, WANDER_PAUSE_MAX_SEC);
        ch.wanderCount = 0;
        ch.wanderLimit = randomInt(WANDER_MOVES_BEFORE_REST_MIN, WANDER_MOVES_BEFORE_REST_MAX);
      }
      break;
    }

    case CharacterState.IDLE: {
      // No idle animation — static pose
      ch.frame = 0;
      if (ch.seatTimer < 0) ch.seatTimer = 0; // clear turn-end sentinel
      // If became active, pathfind to seat
      if (ch.isActive) {
        if (!ch.seatId) {
          // No seat assigned — type in place
          ch.state = CharacterState.TYPE;
          ch.frame = 0;
          ch.frameTimer = 0;
          break;
        }
        const seat = seats.get(ch.seatId);
        if (seat) {
          const path = findPath(
            ch.tileCol,
            ch.tileRow,
            seat.seatCol,
            seat.seatRow,
            tileMap,
            blockedTiles,
          );
          if (path.length > 0) {
            ch.path = path;
            ch.moveProgress = 0;
            ch.state = CharacterState.WALK;
            ch.frame = 0;
            ch.frameTimer = 0;
          } else {
            // Already at seat or no path — sit down
            ch.state = CharacterState.TYPE;
            ch.dir = seat.facingDir;
            ch.frame = 0;
            ch.frameTimer = 0;
          }
        }
        break;
      }
      // Countdown wander timer
      ch.wanderTimer -= dt;
      if (ch.wanderTimer <= 0) {
        // Check if we've wandered enough — return to seat for a rest
        if (ch.wanderCount >= ch.wanderLimit && ch.seatId) {
          const seat = seats.get(ch.seatId);
          if (seat) {
            const path = findPath(
              ch.tileCol,
              ch.tileRow,
              seat.seatCol,
              seat.seatRow,
              tileMap,
              blockedTiles,
            );
            if (path.length > 0) {
              ch.path = path;
              ch.moveProgress = 0;
              ch.state = CharacterState.WALK;
              ch.frame = 0;
              ch.frameTimer = 0;
              break;
            }
          }
        }
        if (walkableTiles.length > 0) {
          const target = walkableTiles[Math.floor(Math.random() * walkableTiles.length)];
          const path = findPath(
            ch.tileCol,
            ch.tileRow,
            target.col,
            target.row,
            tileMap,
            blockedTiles,
          );
          if (path.length > 0) {
            ch.path = path;
            ch.moveProgress = 0;
            ch.state = CharacterState.WALK;
            ch.frame = 0;
            ch.frameTimer = 0;
            ch.wanderCount++;
          }
        }
        ch.wanderTimer = randomRange(WANDER_PAUSE_MIN_SEC, WANDER_PAUSE_MAX_SEC);
      }
      break;
    }

    case CharacterState.WALK: {
      // Walk animation
      if (ch.frameTimer >= WALK_FRAME_DURATION_SEC) {
        ch.frameTimer -= WALK_FRAME_DURATION_SEC;
        ch.frame = (ch.frame + 1) % 4;
      }

      if (ch.path.length === 0) {
        // Path complete — snap to tile center and transition
        const center = tileCenter(ch.tileCol, ch.tileRow);
        ch.x = center.x;
        ch.y = center.y;

        if (ch.isActive) {
          if (!ch.seatId) {
            // No seat — type in place
            ch.state = CharacterState.TYPE;
          } else {
            const seat = seats.get(ch.seatId);
            if (seat && ch.tileCol === seat.seatCol && ch.tileRow === seat.seatRow) {
              ch.state = CharacterState.TYPE;
              ch.dir = seat.facingDir;
            } else {
              ch.state = CharacterState.IDLE;
            }
          }
        } else {
          // Check if arrived at assigned seat — sit down for a rest before wandering again
          if (ch.seatId) {
            const seat = seats.get(ch.seatId);
            if (seat && ch.tileCol === seat.seatCol && ch.tileRow === seat.seatRow) {
              ch.state = CharacterState.TYPE;
              ch.dir = seat.facingDir;
              // seatTimer < 0 is a sentinel from setAgentActive(false) meaning
              // "turn just ended" — skip the long rest so idle transition is immediate
              if (ch.seatTimer < 0) {
                ch.seatTimer = 0;
              } else {
                restInChair(ch);
              }
              ch.wanderCount = 0;
              ch.wanderLimit = randomInt(
                WANDER_MOVES_BEFORE_REST_MIN,
                WANDER_MOVES_BEFORE_REST_MAX,
              );
              ch.frame = 0;
              ch.frameTimer = 0;
              break;
            }
          }
          ch.state = CharacterState.IDLE;
          ch.wanderTimer = randomRange(WANDER_PAUSE_MIN_SEC, WANDER_PAUSE_MAX_SEC);
        }
        ch.frame = 0;
        ch.frameTimer = 0;
        break;
      }

      stepAlongPath(ch, dt);

      // If became active while wandering, repath to seat
      if (ch.isActive && ch.seatId) {
        const seat = seats.get(ch.seatId);
        if (seat) {
          const lastStep = ch.path[ch.path.length - 1];
          if (!lastStep || lastStep.col !== seat.seatCol || lastStep.row !== seat.seatRow) {
            const newPath = findPath(
              ch.tileCol,
              ch.tileRow,
              seat.seatCol,
              seat.seatRow,
              tileMap,
              blockedTiles,
            );
            if (newPath.length > 0) {
              ch.path = newPath;
              ch.moveProgress = 0;
            }
          }
        }
      }
      break;
    }
  }
}

/** One frame of walking `ch.path`, animated, for a character no FSM drives
 *  (the greeter); false once there is nothing left to walk. */
function walkAlong(ch, dt) {
  if (ch.path.length === 0) return false;
  ch.state = CharacterState.WALK;
  ch.frameTimer += dt;
  if (ch.frameTimer >= WALK_FRAME_DURATION_SEC) {
    ch.frameTimer -= WALK_FRAME_DURATION_SEC;
    ch.frame = (ch.frame + 1) % 4;
  }
  stepAlongPath(ch, dt);
  return true;
}

/** Move along `ch.path` for one frame; on reaching a tile, make it the character's tile. */
function stepAlongPath(ch, dt) {
  const nextTile = ch.path[0];
  ch.dir = directionBetween(ch.tileCol, ch.tileRow, nextTile.col, nextTile.row);

  ch.moveProgress += (WALK_SPEED_PX_PER_SEC / TILE_SIZE) * dt;

  const fromCenter = tileCenter(ch.tileCol, ch.tileRow);
  const toCenter = tileCenter(nextTile.col, nextTile.row);
  const t = Math.min(ch.moveProgress, 1);
  ch.x = fromCenter.x + (toCenter.x - fromCenter.x) * t;
  ch.y = fromCenter.y + (toCenter.y - fromCenter.y) * t;

  if (ch.moveProgress >= 1) {
    ch.tileCol = nextTile.col;
    ch.tileRow = nextTile.row;
    ch.x = toCenter.x;
    ch.y = toCenter.y;
    ch.path.shift();
    ch.moveProgress = 0;
  }
}

/** How a visit went this frame: still under way (walking, lingering or
 *  staying), over (the last stop's linger is done), or lost (a stop this
 *  office can't walk to — its layout may differ from the server's). */

/** The visit a character is walking now: its top errand's, or null. */
function currentVisit(ch) {
  const errands = ch.errands;
  return errands && errands.length > 0 ? errands[errands.length - 1].visit : null;
}

/**
 * A character on `visit` (its current errand's) for one frame: walk to the current stop,
 * face its way and stand there for its linger, then on to the next stop. At
 * the last stop of a visit that stays it holds until the visit is ended. Its
 * agent's work doesn't move it meanwhile — ending the visit hands it back to
 * the usual FSM (updateCharacter), which takes an active agent to its seat.
 */
function updateVisit(
  ch,
  visit,
  dt,
  tileMap,
  blockedTiles,
) {
  ch.frameTimer += dt;
  for (;;) {
    const stop = visit.stops[0];
    if (!stop) return 'over';
    if (visit.arrived) {
      if (stop.work && ch.frameTimer >= TYPE_FRAME_DURATION_SEC) {
        ch.frameTimer -= TYPE_FRAME_DURATION_SEC;
        ch.frame = (ch.frame + 1) % 2;
      }
      if (visit.then === 'stay' && visit.stops.length === 1) return 'visiting';
      visit.lingerLeft -= dt;
      if (visit.lingerLeft > 0) return 'visiting';
      if (stop.holdWhile?.()) return 'visiting';
      visit.stops.shift();
      visit.arrived = false;
      dt = 0; // the next stop's walk starts next frame
      if (visit.stops.length === 0) return 'over';
      // A stop beside someone (a Message show's) is aimed before it is walked:
      // until then it holds a placeholder tile, maybe the one underfoot.
      if (visit.stops[0].beside) return 'visiting';
      continue;
    }

    const end = ch.path[ch.path.length - 1];
    if (!end || end.col !== stop.col || end.row !== stop.row) {
      if (ch.moveProgress === 0 && ch.tileCol === stop.col && ch.tileRow === stop.row) {
        arriveAt(ch, visit, stop);
        continue;
      }
      // Mid-step, finish the step under way and set off from there.
      const next = ch.moveProgress > 0 ? ch.path[0] : undefined;
      const from = next ?? { col: ch.tileCol, row: ch.tileRow };
      const rest = findPath(from.col, from.row, stop.col, stop.row, tileMap, blockedTiles);
      const reached = rest.length > 0 || (from.col === stop.col && from.row === stop.row);
      if (!reached) return 'lost';
      ch.path = next ? [next, ...rest] : rest;
      if (ch.state !== CharacterState.WALK) {
        ch.state = CharacterState.WALK;
        ch.frame = 0;
        ch.frameTimer = 0;
      }
    }

    if (ch.frameTimer >= WALK_FRAME_DURATION_SEC) {
      ch.frameTimer -= WALK_FRAME_DURATION_SEC;
      ch.frame = (ch.frame + 1) % 4;
    }
    stepAlongPath(ch, dt);
    if (ch.path.length === 0) arriveAt(ch, visit, stop);
    return 'visiting';
  }
}

/** Stand at a visit's stop, facing its way, for its linger. */
function arriveAt(ch, visit, stop) {
  const center = tileCenter(stop.col, stop.row);
  ch.x = center.x;
  ch.y = center.y;
  ch.path = [];
  ch.moveProgress = 0;
  ch.dir = stop.dir;
  ch.state = CharacterState.IDLE;
  ch.frame = 0;
  ch.frameTimer = 0;
  visit.arrived = true;
  visit.lingerLeft = stop.lingerSec ?? VISIT_LINGER_MS / 1000;
  stop.onArrive?.();
}

/** Standing at a stop it works at (a Buildout's builder). */
function isAtWork(visit) {
  return visit !== null && visit.arrived && visit.stops[0]?.work === true;
}

/** Tiles between two tiles, counting diagonals as one step. */
function tileDistance(a, b) {
  return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));
}

/** Within range of home (the lead's seat), and not on home itself. */
function atHome(at, home) {
  const d = tileDistance(at, home);
  return d > 0 && d <= HELPER_FOLLOW_RADIUS_TILES;
}

/**
 * A helper (sub-agent) for one frame. It has no chair and never wanders: it
 * stays around `home` — its lead's seat, or the lead itself when the lead has
 * no seat — walks back when home moves, and settles there facing the way its
 * lead does (`facing`): sitting while it works (in the air: there is no chair
 * under it), standing while it waits. `pickSpot` names a free tile near home.
 */
function updateHelper(
  ch,
  dt,
  home,
  facing,
  pickSpot,
  tileMap,
  blockedTiles,
) {
  ch.frameTimer += dt;
  ch.helperIdleSec = ch.isActive ? 0 : ch.helperIdleSec + dt;

  if (ch.state === CharacterState.WALK && ch.path.length > 0) {
    if (ch.frameTimer >= WALK_FRAME_DURATION_SEC) {
      ch.frameTimer -= WALK_FRAME_DURATION_SEC;
      ch.frame = (ch.frame + 1) % 4;
    }
    stepAlongPath(ch, dt);
    const end = ch.path[ch.path.length - 1];
    // Mid-tile, or still headed home: keep walking. Otherwise (the path is
    // done, or home moved away from where it ends) decide again.
    if (ch.moveProgress > 0 || (end && (!home || atHome(end, home)))) return;
    ch.path = [];
  }

  if (home && !atHome({ col: ch.tileCol, row: ch.tileRow }, home)) {
    const spot = pickSpot();
    const path = spot
      ? findPath(ch.tileCol, ch.tileRow, spot.col, spot.row, tileMap, blockedTiles)
      : [];
    if (path.length > 0) {
      ch.path = path;
      ch.moveProgress = 0;
      if (ch.state !== CharacterState.WALK) {
        ch.state = CharacterState.WALK;
        ch.frame = 0;
        ch.frameTimer = 0;
      }
      return;
    }
    // No way to get closer: stay where we are.
  }

  if (ch.state === CharacterState.WALK || wantsState(ch) !== ch.state) {
    settle(ch, facing);
    return;
  }
  // Settled: turn with the lead (a reseated lead faces a new way).
  if (facing !== null) ch.dir = facing;
  if (ch.state === CharacterState.TYPE && ch.frameTimer >= TYPE_FRAME_DURATION_SEC) {
    ch.frameTimer -= TYPE_FRAME_DURATION_SEC;
    ch.frame = (ch.frame + 1) % 2;
  }
}

/** Sitting while working, standing while waiting. The gap between two tool
 *  calls is not waiting: standing up and sitting back down every few seconds
 *  swaps the seated sprite for the standing one and back, so a helper stands
 *  only once it has been idle for HELPER_STAND_UP_DELAY_SEC. */
function wantsState(ch) {
  const working = ch.isActive || ch.helperIdleSec < HELPER_STAND_UP_DELAY_SEC;
  return working ? CharacterState.TYPE : CharacterState.IDLE;
}

/** Stop on the current tile, facing the lead's way, in the pose the helper's work calls for. */
function settle(ch, facing) {
  const center = tileCenter(ch.tileCol, ch.tileRow);
  ch.x = center.x;
  ch.y = center.y;
  ch.path = [];
  ch.moveProgress = 0;
  if (facing !== null) ch.dir = facing;
  ch.state = wantsState(ch);
  ch.frame = 0;
  ch.frameTimer = 0;
}

/** Get the correct sprite frame for a character's current state and direction */
function getCharacterSprite(ch, sprites) {
  switch (ch.state) {
    case CharacterState.TYPE:
      // Resting in its chair (a turn over, or back from wandering). Helpers have no
      // chair: they stand once idle, and keep typing through the gaps between tools.
      if (!ch.isActive && !ch.isSubagent) return sprites.seated[ch.dir];
      if (isReadingTool(ch.currentTool)) {
        return sprites.reading[ch.dir][ch.frame % 3];
      }
      return sprites.typing[ch.dir][ch.frame % 3];
    case CharacterState.WALK:
      return sprites.walk[ch.dir][ch.frame % 4];
    case CharacterState.IDLE:
      // A builder at work (a Buildout): typing where it stands.
      if (isAtWork(currentVisit(ch))) return sprites.typing[ch.dir][ch.frame % 2];
      return sprites.walk[ch.dir][1];
    default:
      return sprites.walk[ch.dir][1];
  }
}

/** Sit out a usual rest in the chair before standing up to wander. */
function restInChair(ch) {
  ch.seatTimer = randomRange(SEAT_REST_MIN_SEC, SEAT_REST_MAX_SEC);
}

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

return { isReadingTool, handAt, createCharacter, updateCharacter, walkAlong, currentVisit, updateVisit, updateHelper, getCharacterSprite, restInChair };
})();

// ── webview-ui/src/office/sprites/spriteCache.ts
$['webview-ui/src/office/sprites/spriteCache'] = (() => {
const { SELECTION_OUTLINE_COLOR } = $['webview-ui/src/constants'];

const zoomCaches = new Map ();

// ── Outline sprite generation ─────────────────────────────────

const outlineCache = new WeakMap ();

/** Generate a 1px outline (SELECTION_OUTLINE_COLOR) SpriteData (2px larger in each dimension) */
function getOutlineSprite(sprite) {
  const cached = outlineCache.get(sprite);
  if (cached) return cached;

  const rows = sprite.length;
  const cols = sprite[0].length;
  // Expanded grid: +2 in each dimension for 1px border
  const outline = [];
  for (let r = 0; r < rows + 2; r++) {
    outline.push(new Array (cols + 2).fill(''));
  }

  // For each opaque pixel, mark its 4 cardinal neighbors as white
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (sprite[r][c] === '') continue;
      const er = r + 1;
      const ec = c + 1;
      if (outline[er - 1][ec] === '') outline[er - 1][ec] = SELECTION_OUTLINE_COLOR;
      if (outline[er + 1][ec] === '') outline[er + 1][ec] = SELECTION_OUTLINE_COLOR;
      if (outline[er][ec - 1] === '') outline[er][ec - 1] = SELECTION_OUTLINE_COLOR;
      if (outline[er][ec + 1] === '') outline[er][ec + 1] = SELECTION_OUTLINE_COLOR;
    }
  }

  // Clear pixels that overlap with original opaque pixels
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (sprite[r][c] !== '') {
        outline[r + 1][c + 1] = '';
      }
    }
  }

  outlineCache.set(sprite, outline);
  return outline;
}

function getCachedSprite(sprite, zoom) {
  let cache = zoomCaches.get(zoom);
  if (!cache) {
    cache = new WeakMap();
    zoomCaches.set(zoom, cache);
  }

  const cached = cache.get(sprite);
  if (cached) return cached;

  const rows = sprite.length;
  const cols = sprite[0].length;
  const canvas = document.createElement('canvas');
  canvas.width = cols * zoom;
  canvas.height = rows * zoom;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const color = sprite[r][c];
      if (color === '') continue;
      ctx.fillStyle = color;
      ctx.fillRect(c * zoom, r * zoom, zoom, zoom);
    }
  }

  cache.set(sprite, canvas);
  return canvas;
}

return { getOutlineSprite, getCachedSprite };
})();

// ── webview-ui/src/office/sprites/spriteData.ts (the declarations named below only)
$['webview-ui/src/office/sprites/spriteData'] = (() => {
const { SEATED_FRAME, SHEET_FRAMES } = $['core/src/assets/seatedFrame'];
const { Direction: Dir } = $['webview-ui/src/office/types'];

let loadedCharacters = null;

let variants = null;

/**
 * Set the character sprites (the cast's sheets, then external char_N.png) and
 * where their repeats come from, together: both describe the same cast.
 */
function setCharacterTemplates(
  data,
  variantSource = null,
) {
  loadedCharacters = data;
  variants = variantSource;
  // Clear cache so sprites are rebuilt from loaded data
  spriteCache.clear();
  templatesVersion++;
  for (const listener of templateListeners) listener();
}

let templatesVersion = 0;

const templateListeners = new Set ();

/** Flip a SpriteData horizontally (for generating left sprites from right) */
function flipSpriteHorizontal(sprite) {
  return sprite.map((row) => [...row].reverse());
}

const spriteCache = new Map ();

/**
 * Mach: the working frames of somebody who sits. All of them are `base`, pixel for pixel, except
 * for one hand: [still, first hand moved, second hand moved]. The moved hand is what a typing
 * frame draws differently from the still seated frame. Paper held in front of a hand stays in front.
 */
function handFrames(base, seated, typing) {
  return [
    base,
    ...typing.map((moved) =>
      base.map((row, y) =>
        row.map((ink, x) => (ink === seated[y][x] ? moved[y][x] : ink)),
      ),
    ),
  ];
}

/** Create a transparent placeholder sprite of given dimensions */
function emptySprite(w, h) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    rows.push(new Array(w).fill(''));
  }
  return rows;
}

/** A character's sprites: its own sheet, or the nth repeat's (its clothes recoloured),
 *  with its eyes shut when `blink`. */
function getCharacterSprites(
  paletteIndex,
  repeat = 0,
  blink = false,
) {
  const cacheKey = `${paletteIndex}:${repeat}:${blink ? 1 : 0}`;
  const cached = spriteCache.get(cacheKey);
  if (cached) return cached;

  let sprites;

  if (loadedCharacters) {
    // Use pre-colored character sprites directly (no palette swapping)
    const palette = paletteIndex % loadedCharacters.length;
    const variant = repeat || blink ? variants?.(palette, repeat, blink) : null;
    if (!variant && blink) {
      // No blink for this one: its open-eyed sprites, shared under this key too.
      sprites = getCharacterSprites(paletteIndex, repeat);
      spriteCache.set(cacheKey, sprites);
      return sprites;
    }
    const char = variant ?? loadedCharacters[palette];
    const d = char.down;
    const u = char.up;
    const rt = char.right;
    const flip = flipSpriteHorizontal;

    // A row's sprites at an animation's frames, one sprite per frame (same length).

    const at = (row, frames) =>
      frames.map((i) => row[i]);
    const flipped = (frames) =>
      frames.map((i) => flip(rt[i]));
    const { walk, type, read } = SHEET_FRAMES;
    // Typing starts from the still seated frame, reading from its first frame, whose head is in the same place.
    const working = (row, from) => handFrames(row[from], row[SEATED_FRAME], at(row, type));
    // From the side only the second typing frame moves a hand, so both strokes use it.
    const sideways = (from) => handFrames(rt[from], rt[SEATED_FRAME], at(rt, [type[1], type[1]]));

    sprites = {
      walk: {
        [Dir.DOWN]: at(d, walk),
        [Dir.UP]: at(u, walk),
        [Dir.RIGHT]: at(rt, walk),
        [Dir.LEFT]: flipped(walk),
      },
      typing: {
        [Dir.DOWN]: working(d, SEATED_FRAME),
        [Dir.UP]: working(u, SEATED_FRAME),
        [Dir.RIGHT]: sideways(SEATED_FRAME),
        [Dir.LEFT]: sideways(SEATED_FRAME).map(flip),
      },
      reading: {
        [Dir.DOWN]: working(d, read[0]),
        [Dir.UP]: working(u, read[0]),
        [Dir.RIGHT]: sideways(read[0]),
        [Dir.LEFT]: sideways(read[0]).map(flip),
      },
      seated: {
        [Dir.DOWN]: d[SEATED_FRAME],
        [Dir.UP]: u[SEATED_FRAME],
        [Dir.RIGHT]: rt[SEATED_FRAME],
        [Dir.LEFT]: flip(rt[SEATED_FRAME]),
      },
    };
  } else {
    // Fallback: return transparent placeholder sprites (16×32)
    const e = emptySprite(16, 32);
    const walkSet = [e, e, e, e];
    const pairSet = [e, e, e];
    sprites = {
      walk: {
        [Dir.DOWN]: walkSet,
        [Dir.UP]: walkSet,
        [Dir.RIGHT]: walkSet,
        [Dir.LEFT]: walkSet,
      },
      typing: {
        [Dir.DOWN]: pairSet,
        [Dir.UP]: pairSet,
        [Dir.RIGHT]: pairSet,
        [Dir.LEFT]: pairSet,
      },
      reading: {
        [Dir.DOWN]: pairSet,
        [Dir.UP]: pairSet,
        [Dir.RIGHT]: pairSet,
        [Dir.LEFT]: pairSet,
      },
      seated: { [Dir.DOWN]: e, [Dir.UP]: e, [Dir.RIGHT]: e, [Dir.LEFT]: e },
    };
  }

  spriteCache.set(cacheKey, sprites);
  return sprites;
}

return { setCharacterTemplates, getCharacterSprites };
})();

// ── webview-ui/src/characters/officeSprites.ts (the declarations named below only)
$['webview-ui/src/characters/officeSprites'] = (() => {
const { sheetToDirectionSprites } = $['core/src/assets/characterSheet'];
const { SHEET_FRAMES } = $['core/src/assets/seatedFrame'];
const { SHEET_W } = $['core/src/characters/sheet'];
const { canBlink } = $['core/src/characters/slots'];

/** A composed 128x96 character sheet as the office's per-direction frame sprites. */
function sheetToOfficeSprites(sheet) {
  return sheetToDirectionSprites(sheet, SHEET_W);
}

/** The reading frames in a sheet row. */
const READ_FRAMES = new Set (SHEET_FRAMES.read);

/** Each sheet's office sprites, converted once (sheets are cached, immutable buffers). */
const converted = new WeakMap ();

/** A sheet's office sprites, converted once per sheet. */
function officeSpritesOf(sheet) {
  let set = converted.get(sheet);
  if (!set) {
    set = sheetToOfficeSprites(sheet);
    converted.set(sheet, set);
  }
  return set;
}

/** Reading frames (5, 6 of each row) from `open`, the rest from `shut`. */
function withOpenReading(
  shut,
  open,
) {
  const mix = (s, o) =>
    s.map((f, i) => (READ_FRAMES.has(i) ? o[i] : f));
  return {
    down: mix(shut.down, open.down),
    up: mix(shut.up, open.up),
    right: mix(shut.right, open.right),
  };
}

/** `worn`'s sprites with the eyes shut, or null when `profile` can't blink. */
function blinkSprites(
  renderer,
  profile,
  worn,
) {
  if (!canBlink(profile, false)) return null;
  const shut = officeSpritesOf(renderer.sheet({ ...worn, blink: true }));
  if (canBlink(profile, true)) return shut;
  // Bare eyes keep their reading frames open: a blink there would flash the glasses.
  return withOpenReading(shut, officeSpritesOf(renderer.sheet(worn)));
}

return { sheetToOfficeSprites, officeSpritesOf, blinkSprites };
})();

// ── webview-ui/src/office/engine/renderer.ts (the declarations named below only)
$['webview-ui/src/office/engine/renderer'] = (() => {
const { CHARACTER_SITTING_OFFSET_PX, CHARACTER_Z_SORT_OFFSET, FURNITURE_HOVER_OUTLINE_ALPHA, HOVERED_OUTLINE_ALPHA, OUTLINE_Z_SORT_OFFSET, SELECTED_OUTLINE_ALPHA } = $['webview-ui/src/constants'];
const { getCachedSprite, getOutlineSprite } = $['webview-ui/src/office/sprites/spriteCache'];
const { getCharacterSprites } = $['webview-ui/src/office/sprites/spriteData'];
const { CharacterState, TILE_SIZE } = $['webview-ui/src/office/types'];
const { getCharacterSprite } = $['webview-ui/src/office/engine/characters'];

/** @internal */
function renderScene(
  ctx,
  furniture,
  characters,
  offsetX,
  offsetY,
  zoom,
  selection,
  pets = [],
  extras = [],
) {
  const { selectedAgentId, hoveredAgentId } = selection;
  const hoveredPieceUid = selection.hoveredPieceUid ?? null;
  const drawables = [];

  // A Buildout's removed walls and furniture, dissolving in matrix rain where they stood
  drawables.push(...extras);

  // Furniture
  for (const f of furniture) {
    const cached = getCachedSprite(f.sprite, zoom);
    const fx = offsetX + f.x * zoom;
    const fy = offsetY + f.y * zoom;
    // A hovered piece: a character's selection outline, faint, sorted just before it.
    if (hoveredPieceUid !== null && f.uid === hoveredPieceUid) {
      const outline = getCachedSprite(getOutlineSprite(f.sprite), zoom);
      const mirrored = f.mirrored === true;
      drawables.push({
        zY: f.zY - OUTLINE_Z_SORT_OFFSET,
        draw: (c) => {
          c.save();
          c.globalAlpha = FURNITURE_HOVER_OUTLINE_ALPHA;
          if (mirrored) {
            // The outline is the sprite's, a sprite pixel bigger all round: flip it the same way.
            c.translate(fx + cached.width + zoom, fy - zoom);
            c.scale(-1, 1);
            c.drawImage(outline, 0, 0);
          } else {
            c.drawImage(outline, fx - zoom, fy - zoom);
          }
          c.restore();
        },
      });
    }
    if (f.mirrored) {
      drawables.push({
        zY: f.zY,
        draw: (c) => {
          c.save();
          c.translate(fx + cached.width, fy);
          c.scale(-1, 1);
          c.drawImage(cached, 0, 0);
          c.restore();
        },
      });
    } else {
      drawables.push({
        zY: f.zY,
        draw: (c) => {
          c.drawImage(cached, fx, fy);
        },
      });
    }
  }

  // Characters
  for (const ch of characters) {
    if (ch.spawnHeld) continue; // not here yet: its launcher is on its way
    const sprites = getCharacterSprites(ch.palette, ch.repeat, ch.blinkShut > 0);
    const spriteData = getCharacterSprite(ch, sprites);
    const cached = getCachedSprite(spriteData, zoom);
    // Sitting offset: shift character down when seated so they visually sit in the chair
    const sittingOffset = ch.state === CharacterState.TYPE ? CHARACTER_SITTING_OFFSET_PX : 0;
    // Anchor at bottom-center of character — round to integer device pixels
    const drawX = Math.round(offsetX + ch.x * zoom - cached.width / 2);
    const drawY = Math.round(offsetY + (ch.y + sittingOffset) * zoom - cached.height);

    // Sort characters by bottom of their tile (not center) so they render
    // in front of same-row furniture (e.g. chairs) but behind furniture
    // at lower rows (e.g. desks, bookshelves that occlude from below).
    const charZY = ch.y + TILE_SIZE / 2 + CHARACTER_Z_SORT_OFFSET;

    // Headless agents (adopted, no terminal to focus) render translucent while
    // the "Display headless as ghosts" setting is on (read from the settings
    // store every frame, so a toggle shows on the next one).
    const alpha = 1;

    // Matrix spawn/despawn effect — skip outline, use per-pixel rendering


    // White outline: full opacity for selected, 50% for hover
    const isSelected = selectedAgentId !== null && ch.id === selectedAgentId;
    const isHovered = hoveredAgentId !== null && ch.id === hoveredAgentId;
    if (isSelected || isHovered) {
      const outlineAlpha = isSelected ? SELECTED_OUTLINE_ALPHA : HOVERED_OUTLINE_ALPHA;
      const outlineData = getOutlineSprite(spriteData);
      const outlineCached = getCachedSprite(outlineData, zoom);
      const olDrawX = drawX - zoom; // 1 sprite-pixel offset, scaled
      const olDrawY = drawY - zoom; // outline follows sitting offset via drawY
      drawables.push({
        zY: charZY - OUTLINE_Z_SORT_OFFSET, // sort just before character
        draw: (c) => {
          c.save();
          c.globalAlpha = outlineAlpha;
          c.drawImage(outlineCached, olDrawX, olDrawY);
          c.restore();
        },
      });
    }

    drawables.push({
      zY: charZY,
      draw: (c) => {
        if (alpha === 1) {
          c.drawImage(cached, drawX, drawY);
          return;
        }
        c.save();
        c.globalAlpha = alpha;
        c.drawImage(cached, drawX, drawY);
        c.restore();
      },
    });
  }



  // Sort by Y (lower = in front = drawn later)
  drawables.sort((a, b) => a.zY - b.zY);

  for (const d of drawables) {
    d.draw(ctx);
  }
}

return { renderScene };
})();
return $;
  })();
  // The wardrobe parts this office wears, as palette and run-length data. The pixels
  // are those of the upstream PNGs (tools/check-art.mjs compares every one).
  const pixelWardrobe={"parts":{"body":[{"id":"flat","label":"Flat","swaps":{"Pale":{"#493e38":"#705e56","#e9a384":"#fcd6c4","#fbbf97":"#ffede5","#e29878":"#cf9d86","#c5896e":"#e1aa91","#ffd8b2":"#fff6f2","#84523a":"#ba917e","#ffa172":"#fff7f4","#403632":"#403632","#ffc694":"#fff7f4"},"Tan":{"#493e38":"#423732","#e9a384":"#b67352","#fbbf97":"#e08d64","#e29878":"#ac6847","#c5896e":"#8c583f","#ffd8b2":"#ffa77c","#84523a":"#84523a","#ffa172":"#ffa172","#403632":"#403632","#ffc694":"#ffa172"},"Dark":{"#493e38":"#231e1d","#e9a384":"#5f4132","#fbbf97":"#75503d","#e29878":"#593b2c","#c5896e":"#493227","#ffd8b2":"#865e4c","#84523a":"#452e24","#ffa172":"#855b46","#403632":"#221e1c","#ffc694":"#855b46"}}},{"id":"bust","label":"Bust","swaps":{"Pale":{"#493e38":"#705e56","#e9a384":"#fcd6c4","#fbbf97":"#ffede5","#e29878":"#cf9d86","#c5896e":"#e1aa91","#ffd8b2":"#fff6f2","#bd8068":"#ba917e","#ffc694":"#fff7f4","#5e514c":"#403632"},"Tan":{"#493e38":"#423732","#e9a384":"#b67352","#fbbf97":"#e08d64","#e29878":"#ac6847","#c5896e":"#8c583f","#ffd8b2":"#ffa77c","#bd8068":"#84523a","#ffc694":"#ffa172","#5e514c":"#403632"},"Dark":{"#493e38":"#231e1d","#e9a384":"#5f4132","#fbbf97":"#75503d","#e29878":"#593b2c","#c5896e":"#493227","#ffd8b2":"#865e4c","#bd8068":"#452e24","#ffc694":"#855b46","#5e514c":"#221e1c"}}}],"pants":[{"id":"jeans","label":"Jeans","neutral":true},{"id":"shorts","label":"Shorts","neutral":true}],"top":[{"id":"long_sleeved_shirt","label":"Long-sleeved shirt","neutral":true},{"id":"tshirt","label":"T-Shirt","neutral":true},{"id":"turtleneck","label":"Turtleneck","neutral":true}],"jacket":[{"id":"open_shirt","label":"Open shirt","neutral":true,"swaps":{"Original":{"#424242":"#813302","#676767":"#c37300","#7a7a7a":"#e58700","#919191":"#ff9c0d"}}},{"id":"vest","label":"Vest","neutral":true,"swaps":{"Original":{"#151515":"#592700","#6c6c6c":"#e1721d","#6e6e6e":"#e87218","#707070":"#e8741b","#797979":"#f67d20","#878787":"#ff8b31"}}},{"id":"blazer","label":"Blazer","neutral":true,"swaps":{"Original":{"#464646":"#071c2e","#737373":"#0f406a","#7e7e7e":"#114978","#9f9f9f":"#1164a9"}}}],"shoes":[{"id":"sneakers","label":"Shoes","neutral":true,"swaps":{"White":{"#0e0e0e":"#120308","#525252":"#595959","#737373":"#d0d0d0","#8c8c8c":"#fff2ec"},"Black":{"#0e0e0e":"#000000","#525252":"#1a1a1a","#737373":"#353535","#8c8c8c":"#595959"}}},{"id":"boots","label":"Boots","neutral":true,"swaps":{"White":{"#060606":"#120308","#505050":"#595959","#717171":"#d0d0d0","#8c8c8c":"#fff2ec"},"Black":{"#060606":"#000000","#505050":"#1a1a1a","#717171":"#353535","#8c8c8c":"#595959"}}}],"full":[{"id":"business_suit","label":"Business suit"}],"hair":[{"id":"spiky","label":"Spiky","neutral":true,"swaps":{"Original":{"#434343":"#2f160f","#666666":"#432415","#686868":"#442414","#6b6b6b":"#421b19","#848484":"#57351a","#9f9f9f":"#69451b"}}},{"id":"parted","label":"Parted","neutral":true,"swaps":{"Black":{"#444444":"#181616","#727272":"#221e1e","#8b8b8b":"#282423","#9e9e9e":"#2b2827","#7f7f7f":"#252120","#565656":"#1b1a19"}}},{"id":"long_waves","label":"Long waves","neutral":true,"swaps":{"Original":{"#484848":"#891a21","#494949":"#8c1a22","#595959":"#b12c23","#686868":"#d63429","#808080":"#f8774d","#969696":"#ff9b80","#9e9e9e":"#ffc199"}}},{"id":"short","label":"Short","neutral":true,"swaps":{"Original":{"#3d3d3d":"#441319","#404040":"#451b1d","#616161":"#9e510d","#646464":"#9f5413","#7b7b7b":"#cc741d","#959595":"#fba327"}}},{"id":"mop","label":"Mop","neutral":true,"swaps":{"Original":{"#3d3d3d":"#32191d","#414141":"#341f20","#626262":"#6d4726","#646464":"#6f4a2a","#7d7d7d":"#8f6439","#979797":"#b18649"}}},{"id":"bob","label":"Bob","neutral":true,"swaps":{"Original":{"#3d3d3d":"#441319","#494949":"#591a22","#616161":"#9e510d","#6f6f6f":"#bd600f","#7b7b7b":"#cc741d","#888888":"#e8941e","#949494":"#fba327","#9a9a9a":"#fbf236"},"Black":{"#3d3d3d":"#0e0e0e","#616161":"#202020","#949494":"#414141","#494949":"#131313","#7b7b7b":"#303030","#888888":"#373737","#6f6f6f":"#282828","#9a9a9a":"#454545"}}},{"id":"long","label":"Long","neutral":true,"swaps":{"Original":{"#4e4e4e":"#7e4b29","#747474":"#be7743","#8e8e8e":"#e39f5a","#a6a6a6":"#f1c084"}}},{"id":"bowl_cut","label":"Bowl cut","neutral":true,"swaps":{"Original":{"#393939":"#000000","#5a5a5a":"#242424","#858585":"#464646"}}},{"id":"long_bangs","label":"Long with bangs","neutral":true},{"id":"high_ponytail","label":"High ponytail","neutral":true},{"id":"low_ponytail","label":"Low ponytail","neutral":true},{"id":"slicked_back","label":"Slicked back","neutral":true},{"id":"side_swept","label":"Side-swept","neutral":true,"swaps":{"Original":{"#454545":"#040404","#646464":"#342218","#929292":"#7c5a37"}}},{"id":"shoulder_length","label":"Shoulder-length","neutral":true,"swaps":{"Original":{"#313131":"#040404","#505050":"#4b1512","#6c6c6c":"#882c1f","#7d7d7d":"#b04e26","#919191":"#cf6f3e"}}}],"earrings":[{"id":"earrings","label":"Earrings"}],"shades":[{"id":"shades","label":"Sunglasses"},{"id":"glasses","label":"Glasses"}],"hairshades":[{"id":"hairshades","label":"Sunglasses on hair"}],"lanyard":[{"id":"lanyard","label":"Lanyard","neutral":true}],"beard":[{"id":"stubble","label":"Stubble"},{"id":"goatee","label":"Goatee"},{"id":"full_beard","label":"Full beard"}]},"palettes":{"body":{"squares":[{"label":"Pale","hex":"#fcd6c4"},{"label":"Light","hex":"#e9a384"},{"label":"Tan","hex":"#b67352"},{"label":"Dark","hex":"#5f4132"}],"values":{"flat":[{"h":0,"s":0,"b":0,"c":0,"palette":"Pale"},{"h":0,"s":0,"b":0,"c":0},{"h":0,"s":0,"b":0,"c":0,"palette":"Tan"},{"h":0,"s":0,"b":0,"c":0,"palette":"Dark"}],"bust":[{"h":0,"s":0,"b":0,"c":0,"palette":"Pale"},{"h":0,"s":0,"b":0,"c":0},{"h":0,"s":0,"b":0,"c":0,"palette":"Tan"},{"h":0,"s":0,"b":0,"c":0,"palette":"Dark"}]}},"pants":{"squares":[{"label":"Red","hex":"#c02126"},{"label":"Long-sleeved shirt","hex":"#b24737"},{"label":"Shorts","hex":"#ac9082"},{"label":"Orange","hex":"#f67d20"},{"label":"Open shirt","hex":"#e58700"},{"label":"Lime","hex":"#80c223"},{"label":"Green","hex":"#23c23e"},{"label":"Turtleneck","hex":"#366040"},{"label":"Teal","hex":"#23c2ad"},{"label":"Blazer","hex":"#114978"},{"label":"Low-cut Jeans","hex":"#247cc6"},{"label":"Navy","hex":"#49557e"},{"label":"Indigo","hex":"#2323c2"},{"label":"Purple","hex":"#8023c2"},{"label":"Pink","hex":"#c22380"},{"label":"White","hex":"#d4d4d4"},{"label":"Black","hex":"#252525"}],"values":{"jeans":[{"h":358,"s":72,"b":-13,"c":-21,"colorize":true},{"h":0,"s":54,"b":7,"c":8,"colorize":true},{"h":17,"s":16,"b":34,"c":34,"colorize":true},{"h":17,"s":77,"b":0,"c":-9,"colorize":true},{"h":33,"s":97,"b":-4,"c":-17,"colorize":true},{"h":85,"s":69,"b":-7,"c":1,"colorize":true},{"h":130,"s":69,"b":-7,"c":1,"colorize":true},{"h":136,"s":29,"b":-44,"c":-6,"colorize":true},{"h":172,"s":69,"b":-7,"c":1,"colorize":true},{"h":208,"s":76,"b":-45,"c":-40,"colorize":true},{"h":208,"s":75,"b":3,"c":11,"colorize":true},{"h":227,"s":29,"b":-34,"c":-24,"colorize":true},{"h":240,"s":69,"b":-7,"c":1,"colorize":true},{"h":275,"s":69,"b":-7,"c":1,"colorize":true},{"h":325,"s":69,"b":-7,"c":1,"colorize":true},{"h":180,"s":0,"b":82,"c":90,"colorize":true},{"h":7,"s":2,"b":-70,"c":-69,"colorize":true}],"shorts":[{"h":358,"s":72,"b":-13,"c":-21,"colorize":true},{"h":0,"s":54,"b":7,"c":8,"colorize":true},{"h":17,"s":16,"b":34,"c":34,"colorize":true},{"h":17,"s":77,"b":0,"c":-9,"colorize":true},{"h":33,"s":97,"b":-4,"c":-17,"colorize":true},{"h":85,"s":69,"b":-7,"c":1,"colorize":true},{"h":130,"s":69,"b":-7,"c":1,"colorize":true},{"h":136,"s":29,"b":-44,"c":-6,"colorize":true},{"h":172,"s":69,"b":-7,"c":1,"colorize":true},{"h":208,"s":76,"b":-45,"c":-40,"colorize":true},{"h":208,"s":75,"b":3,"c":11,"colorize":true},{"h":227,"s":29,"b":-34,"c":-24,"colorize":true},{"h":240,"s":69,"b":-7,"c":1,"colorize":true},{"h":275,"s":69,"b":-7,"c":1,"colorize":true},{"h":325,"s":69,"b":-7,"c":1,"colorize":true},{"h":180,"s":0,"b":82,"c":90,"colorize":true},{"h":7,"s":2,"b":-70,"c":-69,"colorize":true}]}},"top":{"squares":[{"label":"Red","hex":"#c02126"},{"label":"Long-sleeved shirt","hex":"#b24737"},{"label":"Shorts","hex":"#ac9082"},{"label":"Orange","hex":"#f67d20"},{"label":"Open shirt","hex":"#e58700"},{"label":"Lime","hex":"#80c223"},{"label":"Green","hex":"#23c23e"},{"label":"Turtleneck","hex":"#366040"},{"label":"Teal","hex":"#23c2ad"},{"label":"Blazer","hex":"#114978"},{"label":"Low-cut Jeans","hex":"#247cc6"},{"label":"Navy","hex":"#49557e"},{"label":"Indigo","hex":"#2323c2"},{"label":"Purple","hex":"#8023c2"},{"label":"Pink","hex":"#c22380"},{"label":"White","hex":"#d4d4d4"},{"label":"Black","hex":"#252525"}],"values":{"long_sleeved_shirt":[{"h":358,"s":71,"b":-10,"c":-24,"colorize":true},{"h":3,"s":53,"b":9,"c":7,"colorize":true},{"h":22,"s":19,"b":37,"c":33,"colorize":true},{"h":18,"s":78,"b":0,"c":-14,"colorize":true},{"h":34,"s":99,"b":-3,"c":-18,"colorize":true},{"h":85,"s":69,"b":-4,"c":1,"colorize":true},{"h":130,"s":69,"b":-4,"c":1,"colorize":true},{"h":136,"s":29,"b":-41,"c":-8,"colorize":true},{"h":172,"s":69,"b":-4,"c":1,"colorize":true},{"h":207,"s":76,"b":-43,"c":-38,"colorize":true},{"h":208,"s":73,"b":5,"c":7,"colorize":true},{"h":227,"s":28,"b":-28,"c":-21,"colorize":true},{"h":240,"s":69,"b":-4,"c":1,"colorize":true},{"h":275,"s":69,"b":-4,"c":1,"colorize":true},{"h":325,"s":69,"b":-4,"c":1,"colorize":true},{"h":347,"s":0,"b":93,"c":93,"colorize":true},{"h":180,"s":0,"b":-70,"c":-74,"colorize":true}],"tshirt":[{"h":358,"s":71,"b":-10,"c":-24,"colorize":true},{"h":3,"s":53,"b":9,"c":7,"colorize":true},{"h":22,"s":19,"b":37,"c":33,"colorize":true},{"h":18,"s":78,"b":0,"c":-14,"colorize":true},{"h":34,"s":99,"b":-3,"c":-18,"colorize":true},{"h":85,"s":69,"b":-4,"c":1,"colorize":true},{"h":130,"s":69,"b":-4,"c":1,"colorize":true},{"h":136,"s":29,"b":-41,"c":-8,"colorize":true},{"h":172,"s":69,"b":-4,"c":1,"colorize":true},{"h":207,"s":76,"b":-43,"c":-38,"colorize":true},{"h":208,"s":73,"b":5,"c":7,"colorize":true},{"h":227,"s":28,"b":-28,"c":-21,"colorize":true},{"h":240,"s":69,"b":-4,"c":1,"colorize":true},{"h":275,"s":69,"b":-4,"c":1,"colorize":true},{"h":325,"s":69,"b":-4,"c":1,"colorize":true},{"h":347,"s":0,"b":93,"c":93,"colorize":true},{"h":180,"s":0,"b":-70,"c":-74,"colorize":true}],"turtleneck":[{"h":358,"s":71,"b":-10,"c":-24,"colorize":true},{"h":3,"s":53,"b":9,"c":7,"colorize":true},{"h":22,"s":19,"b":37,"c":33,"colorize":true},{"h":18,"s":78,"b":0,"c":-14,"colorize":true},{"h":34,"s":99,"b":-3,"c":-18,"colorize":true},{"h":85,"s":69,"b":-4,"c":1,"colorize":true},{"h":130,"s":69,"b":-4,"c":1,"colorize":true},{"h":136,"s":29,"b":-41,"c":-8,"colorize":true},{"h":172,"s":69,"b":-4,"c":1,"colorize":true},{"h":207,"s":76,"b":-43,"c":-38,"colorize":true},{"h":208,"s":73,"b":5,"c":7,"colorize":true},{"h":227,"s":28,"b":-28,"c":-21,"colorize":true},{"h":240,"s":69,"b":-4,"c":1,"colorize":true},{"h":275,"s":69,"b":-4,"c":1,"colorize":true},{"h":325,"s":69,"b":-4,"c":1,"colorize":true},{"h":347,"s":0,"b":93,"c":93,"colorize":true},{"h":180,"s":0,"b":-70,"c":-74,"colorize":true}]}},"jacket":{"squares":[{"label":"Red","hex":"#c02126"},{"label":"Long-sleeved shirt","hex":"#b24737"},{"label":"Shorts","hex":"#ac9082"},{"label":"Orange","hex":"#f67d20"},{"label":"Open shirt","hex":"#e58700"},{"label":"Lime","hex":"#80c223"},{"label":"Green","hex":"#23c23e"},{"label":"Turtleneck","hex":"#366040"},{"label":"Teal","hex":"#23c2ad"},{"label":"Blazer","hex":"#114978"},{"label":"Low-cut Jeans","hex":"#247cc6"},{"label":"Navy","hex":"#49557e"},{"label":"Indigo","hex":"#2323c2"},{"label":"Purple","hex":"#8023c2"},{"label":"Pink","hex":"#c22380"},{"label":"White","hex":"#d4d4d4"},{"label":"Black","hex":"#252525"}],"values":{"open_shirt":[{"h":358,"s":71,"b":-14,"c":-32,"colorize":true},{"h":5,"s":53,"b":-1,"c":0,"colorize":true},{"h":24,"s":20,"b":28,"c":18,"colorize":true},{"h":20,"s":80,"b":-1,"c":-23,"colorize":true},{"h":34,"s":100,"b":-8,"c":-17,"colorize":true},{"h":85,"s":69,"b":-9,"c":0,"colorize":true},{"h":130,"s":69,"b":-9,"c":0,"colorize":true},{"h":136,"s":29,"b":-47,"c":-14,"colorize":true},{"h":172,"s":69,"b":-9,"c":0,"colorize":true},{"h":207,"s":76,"b":-46,"c":-25,"colorize":true},{"h":207,"s":74,"b":-3,"c":-1,"colorize":true},{"h":226,"s":28,"b":-34,"c":-30,"colorize":true},{"h":240,"s":69,"b":-9,"c":0,"colorize":true},{"h":275,"s":69,"b":-9,"c":0,"colorize":true},{"h":325,"s":69,"b":-9,"c":0,"colorize":true},{"h":180,"s":0,"b":76,"c":100,"colorize":true},{"h":347,"s":0,"b":-72,"c":-78,"colorize":true}],"vest":[{"h":358,"s":71,"b":-14,"c":-32,"colorize":true},{"h":5,"s":53,"b":-1,"c":0,"colorize":true},{"h":24,"s":20,"b":28,"c":18,"colorize":true},{"h":20,"s":80,"b":-1,"c":-23,"colorize":true},{"h":34,"s":100,"b":-8,"c":-17,"colorize":true},{"h":85,"s":69,"b":-9,"c":0,"colorize":true},{"h":130,"s":69,"b":-9,"c":0,"colorize":true},{"h":136,"s":29,"b":-47,"c":-14,"colorize":true},{"h":172,"s":69,"b":-9,"c":0,"colorize":true},{"h":207,"s":76,"b":-46,"c":-25,"colorize":true},{"h":207,"s":74,"b":-3,"c":-1,"colorize":true},{"h":226,"s":28,"b":-34,"c":-30,"colorize":true},{"h":240,"s":69,"b":-9,"c":0,"colorize":true},{"h":275,"s":69,"b":-9,"c":0,"colorize":true},{"h":325,"s":69,"b":-9,"c":0,"colorize":true},{"h":180,"s":0,"b":76,"c":100,"colorize":true},{"h":347,"s":0,"b":-72,"c":-78,"colorize":true}],"blazer":[{"h":358,"s":71,"b":-14,"c":-32,"colorize":true},{"h":5,"s":53,"b":-1,"c":0,"colorize":true},{"h":24,"s":20,"b":28,"c":18,"colorize":true},{"h":20,"s":80,"b":-1,"c":-23,"colorize":true},{"h":34,"s":100,"b":-8,"c":-17,"colorize":true},{"h":85,"s":69,"b":-9,"c":0,"colorize":true},{"h":130,"s":69,"b":-9,"c":0,"colorize":true},{"h":136,"s":29,"b":-47,"c":-14,"colorize":true},{"h":172,"s":69,"b":-9,"c":0,"colorize":true},{"h":207,"s":76,"b":-46,"c":-25,"colorize":true},{"h":207,"s":74,"b":-3,"c":-1,"colorize":true},{"h":226,"s":28,"b":-34,"c":-30,"colorize":true},{"h":240,"s":69,"b":-9,"c":0,"colorize":true},{"h":275,"s":69,"b":-9,"c":0,"colorize":true},{"h":325,"s":69,"b":-9,"c":0,"colorize":true},{"h":180,"s":0,"b":76,"c":100,"colorize":true},{"h":347,"s":0,"b":-72,"c":-78,"colorize":true}]}},"shoes":{"squares":[{"label":"Red","hex":"#c02126"},{"label":"Long-sleeved shirt","hex":"#b24737"},{"label":"Shorts","hex":"#ac9082"},{"label":"Orange","hex":"#f67d20"},{"label":"Open shirt","hex":"#e58700"},{"label":"Lime","hex":"#80c223"},{"label":"Green","hex":"#23c23e"},{"label":"Turtleneck","hex":"#366040"},{"label":"Teal","hex":"#23c2ad"},{"label":"Blazer","hex":"#114978"},{"label":"Low-cut Jeans","hex":"#247cc6"},{"label":"Navy","hex":"#49557e"},{"label":"Indigo","hex":"#2323c2"},{"label":"Purple","hex":"#8023c2"},{"label":"Pink","hex":"#c22380"},{"label":"White","hex":"#d4d4d4"},{"label":"Black","hex":"#252525"}],"values":{"sneakers":[{"h":358,"s":72,"b":-12,"c":-47,"colorize":true},{"h":13,"s":60,"b":-1,"c":-2,"colorize":true},{"h":344,"s":12,"b":36,"c":-6,"colorize":true},{"h":19,"s":82,"b":1,"c":-28,"colorize":true},{"h":31,"s":99,"b":0,"c":-43,"colorize":true},{"h":85,"s":69,"b":1,"c":1,"colorize":true},{"h":130,"s":69,"b":0,"c":0,"colorize":true},{"h":135,"s":28,"b":-43,"c":-41,"colorize":true},{"h":172,"s":69,"b":1,"c":1,"colorize":true},{"h":207,"s":77,"b":-40,"c":-56,"colorize":true},{"h":206,"s":78,"b":4,"c":2,"colorize":true},{"h":232,"s":25,"b":-36,"c":-42,"colorize":true},{"h":240,"s":69,"b":0,"c":0,"colorize":true},{"h":275,"s":69,"b":1,"c":1,"colorize":true},{"h":325,"s":69,"b":1,"c":1,"colorize":true},{"h":0,"s":0,"b":0,"c":0,"palette":"White"},{"h":0,"s":0,"b":0,"c":0,"palette":"Black"}],"boots":[{"h":358,"s":72,"b":-12,"c":-47,"colorize":true},{"h":13,"s":60,"b":-1,"c":-2,"colorize":true},{"h":344,"s":12,"b":36,"c":-6,"colorize":true},{"h":19,"s":82,"b":1,"c":-28,"colorize":true},{"h":31,"s":99,"b":0,"c":-43,"colorize":true},{"h":85,"s":69,"b":1,"c":1,"colorize":true},{"h":130,"s":69,"b":0,"c":0,"colorize":true},{"h":135,"s":28,"b":-43,"c":-41,"colorize":true},{"h":172,"s":69,"b":1,"c":1,"colorize":true},{"h":207,"s":77,"b":-40,"c":-56,"colorize":true},{"h":206,"s":78,"b":4,"c":2,"colorize":true},{"h":232,"s":25,"b":-36,"c":-42,"colorize":true},{"h":240,"s":69,"b":0,"c":0,"colorize":true},{"h":275,"s":69,"b":1,"c":1,"colorize":true},{"h":325,"s":69,"b":1,"c":1,"colorize":true},{"h":0,"s":0,"b":0,"c":0,"palette":"White"},{"h":0,"s":0,"b":0,"c":0,"palette":"Black"}]}},"full":{"squares":[{"label":"Red","hex":"#c02126"},{"label":"Long-sleeved shirt","hex":"#b24737"},{"label":"Shorts","hex":"#ac9082"},{"label":"Orange","hex":"#f67d20"},{"label":"Open shirt","hex":"#e58700"},{"label":"Lime","hex":"#80c223"},{"label":"Green","hex":"#23c23e"},{"label":"Turtleneck","hex":"#366040"},{"label":"Teal","hex":"#23c2ad"},{"label":"Blazer","hex":"#114978"},{"label":"Low-cut Jeans","hex":"#247cc6"},{"label":"Navy","hex":"#49557e"},{"label":"Indigo","hex":"#2323c2"},{"label":"Purple","hex":"#8023c2"},{"label":"Pink","hex":"#c22380"},{"label":"White","hex":"#d4d4d4"},{"label":"Black","hex":"#252525"}],"values":{"business_suit":[{"h":358,"s":72,"b":-34,"c":-73,"colorize":true},{"h":350,"s":72,"b":-26,"c":-47,"colorize":true},{"h":322,"s":12,"b":-3,"c":-50,"colorize":true},{"h":12,"s":89,"b":-16,"c":-53,"colorize":true},{"h":29,"s":100,"b":-24,"c":-67,"colorize":true},{"h":85,"s":69,"b":2,"c":0,"colorize":true},{"h":130,"s":69,"b":2,"c":0,"colorize":true},{"h":137,"s":28,"b":-69,"c":-70,"colorize":true},{"h":172,"s":69,"b":2,"c":0,"colorize":true},{"h":0,"s":0,"b":0,"c":0},{"h":208,"s":89,"b":-28,"c":-47,"colorize":true},{"h":235,"s":29,"b":-60,"c":-75,"colorize":true},{"h":240,"s":69,"b":2,"c":0,"colorize":true},{"h":275,"s":69,"b":2,"c":0,"colorize":true},{"h":325,"s":69,"b":2,"c":0,"colorize":true},{"h":-147,"s":-80,"b":82,"c":95},{"h":-147,"s":-74,"b":-79,"c":-91}]}},"hair":{"squares":[{"label":"Long waves","hex":"#8d2d27"},{"label":"Shoulder-length","hex":"#b04e26"},{"label":"Side-swept","hex":"#342218"},{"label":"Long","hex":"#be7743"},{"label":"Spiky","hex":"#57351a"},{"label":"Short","hex":"#cc741d"},{"label":"Mop","hex":"#8f6439"},{"label":"Yellow","hex":"#a59231"},{"label":"Lime","hex":"#75a531"},{"label":"Green","hex":"#31a544"},{"label":"Teal","hex":"#31a595"},{"label":"Blue","hex":"#3167a5"},{"label":"Indigo","hex":"#3131a5"},{"label":"Purple","hex":"#7531a5"},{"label":"Pink","hex":"#a53175"},{"label":"White","hex":"#daccc9"},{"label":"Bowl cut","hex":"#464646"},{"label":"Black","hex":"#221e1e"}],"values":{"spiky":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"parted":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"long_waves":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"short":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"mop":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"bob":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"long":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"bowl_cut":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"long_bangs":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"high_ponytail":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"low_ponytail":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"slicked_back":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"side_swept":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}],"shoulder_length":[{"h":4,"s":57,"b":-33,"c":-8,"colorize":true},{"h":15,"s":63,"b":-14,"c":37,"colorize":true},{"h":28,"s":38,"b":-47,"c":8,"colorize":true},{"h":27,"s":53,"b":9,"c":-5,"colorize":true},{"h":21,"s":52,"b":-57,"c":-61,"colorize":true},{"h":31,"s":80,"b":-7,"c":21,"colorize":true},{"h":29,"s":42,"b":-19,"c":1,"colorize":true},{"h":50,"s":54,"b":-14,"c":0,"colorize":true},{"h":85,"s":54,"b":-14,"c":0,"colorize":true},{"h":130,"s":54,"b":-14,"c":0,"colorize":true},{"h":172,"s":54,"b":-14,"c":0,"colorize":true},{"h":212,"s":54,"b":-14,"c":0,"colorize":true},{"h":240,"s":54,"b":-14,"c":0,"colorize":true},{"h":275,"s":54,"b":-14,"c":0,"colorize":true},{"h":325,"s":54,"b":-14,"c":0,"colorize":true},{"h":12,"s":12,"b":72,"c":-25,"colorize":true},{"h":347,"s":0,"b":-51,"c":-20,"colorize":true},{"h":9,"s":5,"b":-72,"c":-79,"colorize":true}]}},"earrings":{"squares":[{"label":"Gold","hex":"#f5d77a"},{"label":"Silver","hex":"#e3e7eb"},{"label":"Rose gold","hex":"#efbcae"},{"label":"Black","hex":"#444444"}],"values":{"earrings":[{"h":0,"s":0,"b":0,"c":0},{"h":0,"s":0,"b":0,"c":0,"palette":"Silver"},{"h":0,"s":0,"b":0,"c":0,"palette":"Rose gold"},{"h":0,"s":0,"b":0,"c":0,"palette":"Black"}]}},"shades":{"squares":[{"label":"Black","hex":"#2a3240"},{"label":"Tortoise","hex":"#6b3b1c"},{"label":"Aviator","hex":"#c99a2e"},{"label":"Pink","hex":"#e05a96"},{"label":"White","hex":"#eeeeee"}],"values":{"shades":[{"h":0,"s":0,"b":0,"c":0},{"h":0,"s":0,"b":0,"c":0,"palette":"Tortoise"},{"h":0,"s":0,"b":0,"c":0,"palette":"Aviator"},{"h":0,"s":0,"b":0,"c":0,"palette":"Pink"},{"h":0,"s":0,"b":0,"c":0,"palette":"White"}],"glasses":[{"h":0,"s":0,"b":0,"c":0},{"h":0,"s":0,"b":0,"c":0,"palette":"Tortoise"},{"h":0,"s":0,"b":0,"c":0,"palette":"Aviator"},{"h":0,"s":0,"b":0,"c":0,"palette":"Pink"},{"h":0,"s":0,"b":0,"c":0,"palette":"White"}]}},"hairshades":{"squares":[{"label":"Black","hex":"#2a3240"},{"label":"Tortoise","hex":"#6b3b1c"},{"label":"Aviator","hex":"#c99a2e"},{"label":"Pink","hex":"#e05a96"},{"label":"White","hex":"#eeeeee"}],"values":{"hairshades":[{"h":0,"s":0,"b":0,"c":0},{"h":0,"s":0,"b":0,"c":0,"palette":"Tortoise"},{"h":0,"s":0,"b":0,"c":0,"palette":"Aviator"},{"h":0,"s":0,"b":0,"c":0,"palette":"Pink"},{"h":0,"s":0,"b":0,"c":0,"palette":"White"}]}},"lanyard":{"squares":[{"label":"Red","hex":"#b11313"},{"label":"Orange","hex":"#b15d13"},{"label":"Yellow","hex":"#b19713"},{"label":"Lime","hex":"#6fb113"},{"label":"Green","hex":"#13b12d"},{"label":"Teal","hex":"#13b19c"},{"label":"Lanyard","hex":"#135ab1"},{"label":"Indigo","hex":"#1313b1"},{"label":"Purple","hex":"#6f13b1"},{"label":"Pink","hex":"#b1136f"}],"values":{"lanyard":[{"h":0,"s":81,"b":0,"c":0,"colorize":true},{"h":28,"s":81,"b":0,"c":0,"colorize":true},{"h":50,"s":81,"b":0,"c":0,"colorize":true},{"h":85,"s":81,"b":0,"c":0,"colorize":true},{"h":130,"s":81,"b":0,"c":0,"colorize":true},{"h":172,"s":81,"b":0,"c":0,"colorize":true},{"h":213,"s":78,"b":21,"c":88,"colorize":true},{"h":240,"s":81,"b":0,"c":0,"colorize":true},{"h":275,"s":81,"b":0,"c":0,"colorize":true},{"h":325,"s":81,"b":0,"c":0,"colorize":true}]}},"beard":{"squares":[{"label":"Long waves","hex":"#8d2d27"},{"label":"Shoulder-length","hex":"#b04e26"},{"label":"Side-swept","hex":"#342218"},{"label":"Long","hex":"#be7743"},{"label":"Spiky","hex":"#57351a"},{"label":"Short","hex":"#cc741d"},{"label":"Mop","hex":"#8f6439"},{"label":"Yellow","hex":"#a59231"},{"label":"Lime","hex":"#75a531"},{"label":"Green","hex":"#31a544"},{"label":"Teal","hex":"#31a595"},{"label":"Blue","hex":"#3167a5"},{"label":"Indigo","hex":"#3131a5"},{"label":"Purple","hex":"#7531a5"},{"label":"Pink","hex":"#a53175"},{"label":"White","hex":"#daccc9"},{"label":"Bowl cut","hex":"#464646"},{"label":"Black","hex":"#221e1e"}],"values":{"stubble":[{"h":0,"s":0,"b":0,"c":0,"palette":"Ginger"},{"h":-3,"s":21,"b":86,"c":71},{"h":0,"s":0,"b":0,"c":0},{"h":0,"s":0,"b":0,"c":0,"palette":"Blonde"},{"h":22,"s":52,"b":47,"c":76,"colorize":true},{"h":10,"s":31,"b":1,"c":-87},{"h":10,"s":-1,"b":22,"c":-27},{"h":30,"s":10,"b":-10,"c":-90},{"h":65,"s":10,"b":-1,"c":-75},{"h":110,"s":10,"b":-16,"c":-100},{"h":152,"s":10,"b":77,"c":56},{"h":-168,"s":10,"b":96,"c":88},{"h":-140,"s":10,"b":-16,"c":-100},{"h":-105,"s":10,"b":-1,"c":-75},{"h":-55,"s":10,"b":-1,"c":-75},{"h":0,"s":0,"b":0,"c":0,"palette":"White"},{"h":347,"s":0,"b":-50,"c":-100,"colorize":true},{"h":10,"s":7,"b":38,"c":86,"colorize":true}],"goatee":[{"h":0,"s":0,"b":0,"c":0,"palette":"Ginger"},{"h":-9,"s":18,"b":61,"c":31},{"h":0,"s":0,"b":0,"c":0},{"h":0,"s":0,"b":0,"c":0,"palette":"Blonde"},{"h":-1,"s":9,"b":-27,"c":-47},{"h":11,"s":42,"b":54,"c":10},{"h":9,"s":-1,"b":35,"c":-6},{"h":27,"s":10,"b":46,"c":2},{"h":62,"s":10,"b":50,"c":9},{"h":107,"s":9,"b":46,"c":2},{"h":149,"s":10,"b":46,"c":2},{"h":-171,"s":10,"b":50,"c":9},{"h":-142,"s":10,"b":46,"c":3},{"h":-108,"s":10,"b":46,"c":2},{"h":-58,"s":10,"b":50,"c":9},{"h":0,"s":0,"b":0,"c":0,"palette":"White"},{"h":-180,"s":-100,"b":-27,"c":-54},{"h":-10,"s":-38,"b":-60,"c":-78}],"full_beard":[{"h":0,"s":0,"b":0,"c":0,"palette":"Ginger"},{"h":-6,"s":20,"b":57,"c":25},{"h":0,"s":0,"b":0,"c":0},{"h":0,"s":0,"b":0,"c":0,"palette":"Blonde"},{"h":0,"s":9,"b":-28,"c":-49},{"h":11,"s":37,"b":47,"c":-3},{"h":10,"s":0,"b":31,"c":-11},{"h":28,"s":10,"b":47,"c":4},{"h":64,"s":10,"b":48,"c":6},{"h":109,"s":10,"b":45,"c":2},{"h":150,"s":10,"b":47,"c":4},{"h":-169,"s":10,"b":50,"c":9},{"h":-141,"s":11,"b":45,"c":2},{"h":-107,"s":10,"b":45,"c":1},{"h":-56,"s":10,"b":48,"c":6},{"h":0,"s":0,"b":0,"c":0,"palette":"White"},{"h":-180,"s":-100,"b":-25,"c":-53},{"h":-11,"s":-38,"b":-62,"c":-81}]}}},"art":{"beard/full_beard":"BQAAAAAuHBL/Siwd/2tDKf+KWjb/AP8A/wD/AP8A/wD/AP8AigEBAAgBAQAWAQEACAEBAFcBAQIBAAECAgABAgEBAQAHAQEACAEBAAcBAQIBAAECAgABAgEBAQBZAQECAQACAgEBAQAJAQECAQABAgIAAQIBAQEACQEBAgEAAgIBAQEAWwEBAgIBAQALAQECAQACAgEBAQALAQECAgEBAGwBAQICAQEAmQEBAAgBAQAGAQEACAEBAAYBAQAIAQEAFgEBAAgBAQA3AQECAQABAgIAAQIBAQEACAEBAgEAAQICAAECAQEBAAgBAQIBAAECAgABAgEBAQAHAQEACAEBAAcBAQIBAAECAgABAgEBAQA5AQECAQACAgEBAQAKAQECAQACAgEBAQAKAQECAQACAgEBAQAJAQECAQABAgIAAQIBAQEACQEBAgEAAgIBAQEAOwEBAgIBAQAMAQECAgEBAAwBAQICAQEACwEBAgEAAgIBAQEACwEBAgIBAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AkwEBAAoBAQAUAQEACgEBAAQBAQAKAQEABAEBAAoBAQAEAQEACgEBABQBAQAKAQEAFAEBAAoBAQBEAQEACgEBAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wC5AQEAbwEBAA8CAQAPAQEADwEBAA8BAQAPAQEAHwEBAA8CAQAPAgIAAgIBAAsCAQAPAgEADwIBAA8CAQAPAQEADwIBAA8CAgACAgEACgEBAgIDAwEBAAoCAgACAgEACwICAAICAQALAgIAAgIBAAsCAgACAgEACwIBAA8CAgACAgEACgEBAgIDAwEBAAoBAQIBAwEEAQEBAAoBAQICAwMBAQAJAQECAgMDAQEACQEBAgIDAwEBAAkBAQICAwMBAQAKAgIAAgIBAAoBAQICAwMBAQAKAQECAQMBBAEBAQAMAQECAQEBAAwBAQIBAwEEAQEBAAsBAQIBAwEEAQEBAAsBAQIBAwEEAQEBAAsBAQIBAwEEAQEBAAoBAQICAwMBAQAKAQECAQMBBAEBAQAMAQECAQEBAB0BAQIBAQEADQEBAgEBAQAdAQECAQEBAAwBAQIBAwEEAQEBAAwBAQIBAQEAbQEBAAEBAQD/AP8A/wD/AP8AGA==","beard/goatee":"BAAAAAAuHBL/a0Mp/4paNv8A/wD/AP8A/wD/AP8A/wD/AA4BAQICAQEAHAEBAgIBAQBcAQECAQMBAQEADAEBAgIBAQAMAQECAQMBAQEAXQECAA0BAQIBAwEBAQANAQIAbgECAP8AHgEBAgIBAQAMAQECAgEBAAwBAQICAQEAHAEBAgIBAQA8AQECAQMBAQEADAEBAgEDAQEBAAwBAQIBAwEBAQAMAQECAgEBAAwBAQIBAwEBAQA9AQIADgECAA4BAgANAQECAQMBAQEADQECAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AvgEBAgIBAQBsAQECAgEBAAwBAQIBAQEADQEBAgIBAQAMAQECAgEBAAwBAQICAQEADAEBAgIBAQAcAQECAgEBAAwBAQIBAQEADQECAA4BAQIBAQEADQEBAgEBAQANAQECAQEBAA0BAQIBAQEADQEBAgIBAQAMAQECAQEBAA0BAgAeAQIADgECAB4BAgAOAQECAQEBAA0BAgBvAQEA/wD/AP8A/wD/ABg=","beard/stubble":"AgAAAABKLB14AP8A/wD/AP8A/wD/AP8AiwEBAAYBAQAYAQEABgEBAFkBBgAJAQEABgEBAAkBBgBbAQQACwEGAAsBBABsAQQA/wAbAQEABgEBAAgBAQAGAQEACAEBAAYBAQAYAQEABgEBADkBBgAKAQYACgEGAAkBAQAGAQEACQEGADsBBAAMAQQADAEEAAsBBgALAQQAbAEEAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AMoBAQBvAQEADwECAAIBAQALAQEADwEBAA8BAQAPAQEAHwEBAA8BAgACAQEACgEFAAwBAgACAQEACwECAAIBAQALAQIAAgEBAAsBAgACAQEACwEBAA8BAgACAQEACgEFAAwBAwAMAQUACwEFAAsBBQALAQUADAECAAIBAQAKAQUADAEDAB0BAwANAQMADQEDAA0BAwAMAQUADAEDAG0BAwD/AP8A/wD/AP8AmQ==","body/bust":"CgAAAABJPjj/6aOE//u/l//imHj/xYlu///GlP//2LL/vYBo/15RTP8A/wAGAQYAGgEGAFkBAQIBAwQCAQEBAAkBBgAJAQECAQMEAgEBAQBXAQEDCAEBAAcBAQIBAwQCAQEBAAcBAQMIAQEAVQEBAwoBAQAFAQEDCAEBAAUBAQMKAQEAVAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEAVAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABwEGAAoBBgAKAQYAGgEGAAcBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAYBAQIBAwQCAQEBAAgBAQIBAwQCAQEBAAgBAQIBAwQCAQEBAAkBBgAJAQECAQMEAgEBAQAGAQECAQMIAgEBAQAEAQEDCgEBAAQBAQIBAwgCAQEBAAUBAQMIAQEABgEBAwgBAQAGAQEDCAEBAAcBAQIBAwQCAQEBAAcBAQMIAQEABQEBAgoBAQAEAQECAQMIAgEBAQAEAQECCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAUBAQMIAQEABQEBAwoBAQAEAQEEAQIIBAEBAQAEAQECCgEBAAQBAQQBAggEAQEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEFAQIIBQEBAQAEAQEEAQIIBAEBAQAEAQEFAQIIBQEBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBBQECAQMCAgIDAgIBBQEBAQAEAQEFAQIIBQEBAQAEAQEFAQIBAwICAgMCAgEFAQEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAFAQEDAQYBAgQGAQMBAQEABQEBBQECAQMCAgIDAgIBBQEBAQAFAQEDAQYBAgQGAQMBAQEABQEBAgEDCAIBAQEABAEBAgEDCAIBAQEABAEBAgEDCAIBAQEABAEBAwoBAQAEAQECAQMIAgEBAQAFAQECAQQBAwEHAgMBBAECAQEBAAYBAQMBBgECBAYBAwEBAQAGAQECAQQBAwEHAgMBBAECAQEBAAUBAQIKAQEABAEBAgoBAQAEAQECCgEBAAQBAQIBAwgCAQEBAAQBAQIKAQEABgEBBAEDAQICAwEEAQEBAAcBAQIBBAEDAQcCAwEEAQIBAQEABwEBBAEDAQICAwEEAQEBAAYBAQQBAggEAQEBAAQBAQQBAggEAQEBAAQBAQQBAggEAQEBAAQBAQIKAQEABAEBBAECCAQBAQEABQEBAgEBAggCAQICAQEBAAcBAQQBAwECAgMBBAEBAQAHAQECAQECCAIBAgIBAQEABQEBBQECCAUBAQEABAEBBQECCAUBAQEABAEBBQECCAUBAQEABAEBBAECCAQBAQEABAEBBQECCAUBAQEABAEBBQECAwUCAgMDAQEBAAUBAQIBAQIIAgECAgEBAQAFAQEDAQIDBQICAwUBAQEABAEBBQECAQMCAgIDAgIBBQEBAQAEAQEFAQIBAwICAgMCAgEFAQEBAAQBAQUBAgEDAgICAwICAQUBAQEABAEBBQECCAUBAQEABAEBBQECAQMCAgIDAgIBBQEBAQAEAQEDAQIGCAECAQUBAQEABAEBBQECAwUCAgMFAQEBAAQBAQUBAgEIAQIGAwEBAQAFAQEDAQYBAgQGAQMBAQEABgEBAwEGAQIEBgEDAQEBAAYBAQMBBgECBAYBAwEBAQAFAQEFAQIBAwICAgMCAgEFAQEBAAUBAQMBBgECBAYBAwEBAQAFAQEFAQgBAgEEAgICAQECAgEBAAQBAQMBCAEEAQIEBAEIAQMBAQEABAEBAgIBAQICBAICAQUCAQEABQEBAgEEAQMBBwIDAQQBAgEBAQAGAQECAQQBAwEHAgMBBAECAQEBAAYBAQIBBAEDAQcCAwEEAQIBAQEABgEBAwEGAQIEBgEDAQEBAAYBAQIBBAEDAQcCAwEEAQIBAQEABQEBAgEBAQgFAQECAQUBAQEAAwEBBQECAQkBBQECAQQCAgEFAQkBAgEFAQEBAAMBAQUBAgEBAQgEBQEBAQIBAQEABgEBBAEDAQICAwEEAQEBAAgBAQQBAwECAgMBBAEBAQAIAQEEAQMBAgIDAQQBAQEABwEBAgEEAQMBBwIDAQQBAgEBAQAHAQEEAQMBAgIDAQQBAQEABgEBAgEBAQIGAQIABAEBAgIBAQIBCAQCAQEBAgIBAQAEAQICBgEBAgEBAQAFAQECAQECCAIBAgIBAQEABgEBAgEBAggCAQICAQEBAAYBAQIBAQIIAgECAgEBAQAGAQIEAQMBAgIDAQQBAQIABgEBAgEBAggCAQICAQEBAAYBAgICBQICAgEBAAUBAQUBAgEBAQIGAQECAQUBAQEABQEBAgIFAgICAQIABQEBBQECAwUCAgMDAQEBAAQBAQMBAgMFAgIDBQEBAQAEAQEDAQAIAwEBAQAEAQEFAQAIBQEBAQAEAQEDAQIDBQICAwMBAQEABgEBAgIEAggBAgEBAQAGAQMCAgUCAgIBAwAGAQECAQgBBAICAgEBAAYBAQMBAggFAQEBAAQBAQUBAggDAQEBAAQBAQIBAAgCAQEBAAQBAQMBAAgFAQEBAAQBAQUBAggFAQEBAAYBAQICAQICAgEBAAgBAQIGAQEACAEBAgIBAgICAQEABgEBBQEIAQQBAgEEAgIBAQECAgEBAAQBAQICAQECAQQCAgEEAQgBBQEBAQAEAQECAQAIAgEBAQAEAQECAQAIAgEBAQAEAQECAgEBAgEEAgIBAQECAgEBAAYBAQICAQICAQUBAQEACAEBAgEFAQQCBQECAQEBAAgBAQUBAgEBAgICAQEABgEBAgEBAQgFAQECAQUBAQEABAEBBQECAQEBCAUBAQIBAQEABAEBBQEACAUBAQEABAEBBQEACAUBAQEABAEBBQECAQEBCAQBAQIBBQEBAQAGAQECAgEBAAEBAgAJAQECAgECAgIBAQAJAQIAAQEBAgIBAQAGAQECAQEBAgYBAgAGAQICBgEBAgEBAQAFAQEACAEBAAYBAQAIAQEABgECAgYBAgAHAQEFAQIBAQEADAEBAgIBAgICAQEADAEBAgEFAQEBAAcBAgICBQICAgEBAAgBAQICBQICAgECACcBAQICBQICAgEBAAkBAgANAQEFAQIBAQICAQUBAQEADQECAAkBAQIBBQEBAgUBAgEBAQAIAQECAQUBAQIFAQIBAQEAKAEBAgEFAQECBQECAQEBABkBAgACAQIAGQEBBQECAQECAgEFAQEBAAgBAQUBAgEBAgIBBQEBAQAIAQEFAQIBAQICAQUBAQEACAEBBQECAQECAgEFAQEBAAgBAQUBAgEBAgIBBQEBAQA5AQIAAgECAAoBAgACAQIACgECAAIBAgAKAQIAAgECAAoBAgACAQIA/wALAQYAGgEGAAoBBgAKAQYACgEGABoBBgAJAQECAQMEAgEBAQAJAQYACQEBAgEDBAIBAQEACAEBAgEDBAIBAQEACAEBAgEDBAIBAQEACAEBAgEDBAIBAQEACQEGAAkBAQIBAwQCAQEBAAcBAQMIAQEABwEBAgEDBAIBAQEABwEBAwgBAQAGAQEDCAEBAAYBAQMIAQEABgEBAwgBAQAHAQECAQMEAgEBAQAHAQEDCAEBAAUBAQMKAQEABQEBAwgBAQAFAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAUBAQMIAQEABQEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQECAQMIAgEBAQAEAQEDCgEBAAQBAQIBAwgCAQEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEFAQIIBQEBAQAEAQECAQMIAgEBAQAEAQEFAQIIBQEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQEDCgEBAAQBAQIBAwgCAQEBAAQBAQUCAgYFAgEBAAQBAQUBAggFAQEBAAQBAQUCAgYFAgEBAAQBAQUBAggFAQEBAAQBAQUBAggFAQEBAAQBAQUBAggFAQEBAAQBAQIBAwgCAQEBAAQBAQUBAggFAQEBAAQBAQUEAgIFBAEBAAQBAQUCAgYFAgEBAAQBAQUEAgIFBAEBAAQBAQUCAgYFAgEBAAQBAQUCAgYFAgEBAAQBAQUCAgYFAgEBAAQBAQUBAggFAQEBAAQBAQUCAgYFAgEBAAQBAQUKAQEABAEBBQQCAgUEAQEABAEBBQoBAQAEAQEFBAICBQQBAQAEAQEFBAICBQQBAQAEAQEFBAICBQQBAQAEAQEFAgIGBQIBAQAEAQEFBAICBQQBAQAFAQEFCAEBAAUBAQUKAQEABQEBBQgBAQAGAQEFCAEBAAYBAQUIAQEABgEBBQgBAQAFAQEFBAICBQQBAQAFAQEFCAEBAAYBAQUIAQEABgEBBQgBAQAGAQEFCAEBAAYBAQUIAQEABgEBBQgBAQAGAQEFCAEBAAYBAQUIAQEABgEBBQgBAQAHAQEFBgEBAAcBAQUIAQEABwEBBQYBAQAIAQEFBgEBAAgBAQUGAQEACAEBBQYBAQAHAQEFCAEBAAcBAQUGAQEABwEBBQgBAQAHAQEFBgEBAAcBAQUIAQEABgEBBQgBAQAGAQEFCAEBAAYBAQUIAQEABgEBBQgBAQAGAQEFCAEBAAUBAQUIAgEFAQEBAAUBAQUIAQEABQEBBQECAQUIAQEABAEBBQgCAQUBAQEABAEBBQgCAQUBAQEABAEBBQgCAQUBAQEABAEBBQgCAQUBAQEABAEBBQgCAQUBAQEABAEBAwEFBwIBAwEBAQAEAQEFCgEBAAQBAQMBAgEFBwMBAQEABAEBBQoBAQAEAQEFCgEBAAQBAQUKAQEABAEBBQoBAQAEAQEFCgEBAAQBAQIBBQkBAQAEAQEDAQUIAwEBAQAEAQEFCQIBAQEABAEBAwEFCAMBAQEABAEBAwEFCAMBAQEABAEBAwEFCAMBAQEABAEBAwEFCAMBAQEABAEBAwEFCAMBAQEABAEBBQEBAQIFAQECAgEBAAMBAQUMAQEAAwEBAgIBAQIFAQEFAQEBAAQBAQIBAQEFBAICAQEFAQEBAAQBAQUBAQECAgUEAQECAQEBAAQBAQUBAQECAgUCAgIBAQUBAQEABAEBBQEBAQICBQICAgEBBQEBAQAEAQEFAQEBAgIFAgICAQEFAQEBAAUBAgUBAgQBAQIBBQEBAQADAQECAgEBAgYBAQICAQEAAwEBBQECAQEBAgQFAQECAAUBAQUBAgEFAQIFAQIABgECAgUFAQIBBQEBAQAFAQICBgECAAYBAgIGAQIABgECAgYBAgAHAQEFAQIEBQEBAgAEAQEFAQIBAQEFAQIEBQEBAQIBBQEBAQAEAQIFAQIEBQEBAQAHAQIFAQIEBQEBAQAIAQEFAQIEBQEBAgAHAQEFAQIEBQEBAQAIAQEFAQIEBQEBAQAIAQEFAQIEBQEBAQAIAQEFBgEBAAYBAwUBAgQFAQEDAAYBAQUGAQEACAEBBQECAQUEAQEACAEBBQQCAQUBAQEACAEBBQYBAQAIAQEFBgEBAAgBAQUGAQEACAEBBQYBAQAIAQEFBgEBAAgBAQUGAQEACQECBQIBAgAKAQIFAgECAAoBAgUCAQIACgECBQIBAgAKAQIFAgECAAkBAQICBQEBAQIBBQEBAQAIAQEFBgEBAAgBAQUBAgEBAQUBAgIBAQBYAQECAgEBAAEBAgAJAQECAgUCAgIBAQAJAQIAAQEBAgIBAQBYAQEFAQIBAQEADAEBAgIBAgICAQEADAEBAgEFAQEBAFkBAgANAQEFAQIBAQICAQUBAQEADQECAGoBAgACAQIA/wD/AP4BBABsAQQACgECBgQBAQALAQQADAEEAAwBBAAMAQQAHAEEAAoBAgYEAQEACAEBBAECAQMEBgEBAQAIAQIGBAEBAAkBAgYEAQEACQECBgQBAQAJAQIGBAEBAAsBBAAKAQIGBAEBAAgBAQQBAgEDBAYBAQEABgEBBAECAgMFBgEBAQAGAQEEAQIBAwQGAQEBAAcBAQQBAgEDBAYBAQEABwEBBAECAQMEBgEBAQAHAQEEAQIBAwQGAQEBAAgBAgYEAQEACAEBBAECAQMEBgEBAQAGAQEEAQICAwUGAQEBAAUBAQQBAgMDBQYBAQEABAEBBAECAgMFBgEBAQAFAQEEAQICAwUGAQEBAAUBAQQBAgIDBQYBAQEABQEBBAECAgMFBgEBAQAGAQEEAQIBAwQGAQEBAAYBAQQBAgIDBQYBAQEABQEBBAECAwMFBgEBAQADAQEEAQIFAwQGAQEBAAQBAQQBAgMDBQYBAQEABAEBBAECAwMFBgEBAQAEAQEEAQIDAwUGAQEBAAQBAQQBAgMDBQYBAQEABAEBBAECAgMFBgEBAQAFAQEEAQIDAwUGAQEBAAMBAQQBAgUDBAYBAQEAAwEBBAECBgMDBgEBAQADAQEEAQIFAwQGAQEBAAMBAgIFAwQGAQEBAAMBAgIFAwQGAQEBAAMBAgIFAwQGAQEBAAQBAQQBAgMDBQYBAQEAAwECAgUDBAYBAQEAAwEBBAECBgMDBgEBAQADAQEEAQIHAwIGAQEBAAMBAQQBAgYDAwYBAQEAAwEBBAECBgMDBgEBAQADAQEEAQIGAwMGAQEBAAMBAQQBAgYDAwYBAQEAAwECAgUDAQIBAwIGAQEBAAMBAQQBAgYDAwYBAQEAAwEBBAECBwMCBgEBAQADAQEEAQIIAwEGAQEBAAMBAQQBAgcDAgYBAQEAAwEBBAECBgMDBgEBAQADAQEEAQIGAwMGAQEBAAMBAQQBAgYDAwYBAQEAAwEBBAECBgMDBgEBAQADAQEEAQIGAwMGAQEBAAMBAQQBAggDAQYBAQEABAEBBAECCAEBAAQBAQQBAggDAQYBAQEAAwEBBAICBwMBBgEBAQADAQEEAgIHAwEGAQEBAAMBAQQCAgcDAQYBAQEAAwEBBAECBgMDBgEBAQADAQEEAgIHAwEGAQEBAAQBAQQBAggBAQAFAQEEAgIBAQECBQEBAAUBAQQBAggBAQAFAQEEAQIIAQEABQEBBAECCAEBAAUBAQQBAggBAQAEAQEEAgIHAwEGAQEBAAQBAQQBAggBAQAFAQEEAgIBAQECBQEBAAYBAQQBAQEFAQQBAgEDAQICAwEBAQAEAQEEAgIBAQECBQEBAAUBAQQCAgEBAQIFAQEABQEBBAICAQEBAgUBAQAFAQEEAgIBAQECBgAFAQEEAQIIAQEABQEBBAICAQEBAgUBAQAGAQEEAQEBBQEEAQIBAwECAgMBAQEABgECBQEEAQIDAQECAQEBAAUBAQQBAQEFAQQBAgEDAQICAwEBAQAFAQEEAQEBBQEEAQIBAwECAgMBAQEABQEBBAEBAQUBBAECAQMBAgIDAQEBAAUBAQQBAQEFAQQBAgEDAQICAwEBAQAEAQEEAgIBAQECBgAGAQEEAQEBBQEEAQIBAwECAgMBAQEABgECBQEEAQIDAQECAQEBAAcBAgUBAgMEAQEBAAcBAgUBBAECAwEBAgEBAQAGAQIFAQQBAgMBAQIBAQEABgECBQEEAQIDAQECAQEBAAYBAgUBBAECAwEBAgEBAQAFAQEEAQEBBQEEAQIBAwECAgMBAQEABgECBQEEAQIDAQECAQEBAAcBAgUBAgMEAQEBAAkBAQIBBAIBAgAJAQIFAQIDBAEBAQAIAQIFAQIDBAEBAQAIAQIFAQIDBAEBAQAIAQIFAQIDBAEBAQAHAQIFAQQBAgMBAQIBAQEABwECBQECAwQBAQEACQEBAgEEAgECAAkBAQICAQIADAEBAgEEAgECAAoBAQIBBAIBAgAKAQECAQQCAQIACgEBAgEEAgECAAkBAgUBAgMEAQEBAAkBAQIBBAIBAgAJAQEFAQICAQMACQEBAwECAQEBCAEACwEBAgIBAgALAQECAgECAAsBAQIDAQMACQEBAgIBAgALAQICAQQCAQIACQEBAgIBAgALAQEDAQICAQECAgEBAAcBAgUCAQECAQgBAAkJAQEBAgMBAwAJAQECAwEDAAkBAQICAwEFAQICAQEACAEBAgMBAgAKAQECAwECAAoBAQIDAQMACAEBBQECAgEBAgEIAQUBAQEABwECAgIBAQUBCAEACAkBAQECAwMBBQECAgEBAAcBAQUBAgIDAQUBAgIBAQAHAQEFAQICAQEFAQIBBQEBAQAHAQEFAQICAwEFAQICAAgBAQUBAgIDAQUBAgIACAEBBQECAgMBBQECAgEBAAYBAQICBQEBAQIBBQEIAQEBAAgBAgUBAgEBAQIBAQEACAkBAQECAwEBBQECAQUBAQEABwEBBQECAgEBBQECAQUBAQEABwEBBQECAwEDAAgBAQUBAgIBAQUBAgEFAQEBAAcBAQUBAgIBAQUBAgEFAQEBAAcBAQUBAgIBAQUBAgEFAQEBAAYBAQUBAgEBAQIDAQEACQEBAgEBAgICAQEACQEBBQECAgUBAQMACAEBBQECAwEDAAgBAQUBAgQBAQAJAQEFAQIDAQMACAEBBQECAwEDAAgBAQUBAgMBAwAIAQICBAEBAAoBAQIDAQEACgEBAgQBAQAKAQECBQEBAAkBAQIFAQEACQEBAgUBAQAJAQECBQEBAAkBAQIFAQEACQEBAgQBAQALAQECAgEBAAsBAQIFAQIACAEBAgQBAwAIAQECBAEDAAgBAQIEAQMACAEBAgQBAwAIAQECBAEDAAcBAQIGAQIACQEBAgIBAQALAQECAwEBAgMBAQAIAQECAgEBAgMBAQAIAQECAgEBAgMBAQAIAQECAgEBAgMBAQAIAQECAgEBAgMBAQAIAQECAgEBAgMBAQAFAQECAwEDAgMBAQAIAQECAgEBAAoBAQIDAQEAAQEBAgEFAQEBAAwBAQIBBQEBAQAMAQECAQUBAQEADAEBAgEFAQEBAAwBAQIBBQEBAQAMAQECAQUBAQEABQEBBQECAQEBAAMBAQIBBQEBAQAIAQECAQUBAQEACgEBBQECAQEBAAMBAgAOAQIADgECAA4BAgAOAQIADgECAAcBAgAFAQIACgECAAwBAgDZ","body/flat":"CwAAAABJPjj/6aOE//u/l//imHj/xYlu///GlP//2LL/hFI6//+hcv9ANjL/AP8ABgEGABoBBgBZAQECAQMEAgEBAQAJAQYACQEBAgEDBAIBAQEAVwEBAwgBAQAHAQECAQMEAgEBAQAHAQEDCAEBAFUBAQMKAQEABQEBAwgBAQAFAQEDCgEBAFQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAFQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAcBBgAKAQYACgEGABoBBgAHAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAGAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAJAQYACQEBAgEDBAIBAQEABgEBAgEDCAIBAQEABAEBAwoBAQAEAQECAQMIAgEBAQAFAQEDCAEBAAYBAQMIAQEABgEBAwgBAQAHAQECAQMEAgEBAQAHAQEDCAEBAAUBAQIKAQEABAEBAgEDCAIBAQEABAEBAgoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAFAQEDCAEBAAUBAQMKAQEABAEBBAECCAQBAQEABAEBAgoBAQAEAQEEAQIIBAEBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBBQECCAUBAQEABAEBBAECCAQBAQEABAEBBQECCAUBAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQUBAgEDAgICAwICAQUBAQEABAEBBQECCAUBAQEABAEBBQECAQMCAgIDAgIBBQEBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABQEBAwEGAQIEBgEDAQEBAAUBAQUBAgEDAgICAwICAQUBAQEABQEBAwEGAQIEBgEDAQEBAAUBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQMKAQEABAEBAgEDCAIBAQEABQEBAgEEAQMBBwIDAQQBAgEBAQAGAQEDAQYBAgQGAQMBAQEABgEBAgEEAQMBBwIDAQQBAgEBAQAFAQECCgEBAAQBAQIKAQEABAEBAgoBAQAEAQECAQMIAgEBAQAEAQECCgEBAAYBAQQBAwECAgMBBAEBAQAHAQECAQQBAwEHAgMBBAECAQEBAAcBAQQBAwECAgMBBAEBAQAGAQEEAQIIBAEBAQAEAQEEAQIIBAEBAQAEAQEEAQIIBAEBAQAEAQECCgEBAAQBAQQBAggEAQEBAAUBAQMBAQIIAgECAwEBAQAHAQEEAQMBAgIDAQQBAQEABwEBAwEBAggCAQIDAQEBAAUBAQUBAggFAQEBAAQBAQUBAggFAQEBAAQBAQUBAggFAQEBAAQBAQQBAggEAQEBAAQBAQUBAggFAQEBAAQBAQUBAgIFBAICAwEBAQAFAQEDAQECCAIBAgMBAQEABQEBAwECAgUEAgIFAQEBAAQBAQUBAgEDAgICAwICAQUBAQEABAEBBQECAQMCAgIDAgIBBQEBAQAEAQEFAQMDAgIDAwUBAQEABAEBBQECCAUBAQEABAEBBQECAQMCAgIDAgIBBQEBAQAEAQEDAQIHBQIBAQAEAQEFAQICBQQCAgUBAQEABAEBBQICBwMBAQEABQEBAwEGAQIEBgEDAQEBAAYBAQMBBgECBAYBAwEBAQAGAQEDAQYBAgQGAQMBAQEABQEBBQECAQMCAgIDAgIBBQEBAQAFAQEDAQYBAgQGAQMBAQEABQEBBQECBgEBAgIBAQAEAQEDAQIIAwEBAQAEAQECAgEBAgYFAQEBAAUBAQIBBAEDAQcCAwEEAQIBAQEABgEBAgEEAQMBBwIDAQQBAgEBAQAGAQECAQQBAwEHAgMBBAECAQEBAAYBAQMBBgECBAYBAwEBAQAGAQECAQQBAwEHAgMBBAECAQEBAAUBAQIBAQEFAgICBQEBAQIBBQEBAQADAQEFAQIKBQEBAQADAQEFAQIBAQEFAQICBQIBAQIBAQEABgEBBAEDAQICAwEEAQEBAAgBAQQBAwECAgMBBAEBAQAIAQEEAQMBAgIDAQQBAQEABwEBAgEEAQMBBwIDAQQBAgEBAQAHAQEEAQMBAgIDAQQBAQEABgEBBQEBAQIGAQIABAEBAgIBAQUCAgIFAgEBAgIBAQAEAQICBgEBBQEBAQAFAQEDAQECCAIBAgMBAQEABgEBAwEBAggCAQIDAQEBAAYBAQMBAQIIAgECAwEBAQAGAQIEAQMBAgIDAQQBAQIABgEBAwEBAggCAQIDAQEBAAYBAgICBQICAgEBAAUBAQUBAgEBAQIGAQECAQUBAQEABQEBAgIFAgICAQIABQEBBQECAgUEAgIDAQEBAAQBAQMBAgIFBAICBQEBAQAEAQEDAQAIAwEBAQAEAQEFAQAIBQEBAQAEAQEDAQICBQQCAgMBAQEABgEBAgYBAQAGAQMCAgUCAgIBAwAGAQECBgEBAAYBAQMBAggFAQEBAAQBAQUBAggDAQEBAAQBAQIBAAgCAQEBAAQBAQMBAAgFAQEBAAQBAQUBAggFAQEBAAYBAQIGAQEACAEBAgYBAQAIAQECBgEBAAYBAQUBAgYBAQICAQEABAEBAgIBAQIGBQEBAQAEAQECAQAIAgEBAQAEAQECAQAIAgEBAQAEAQECAgEBAgQBAQICAQEABgEBAgMBAQIBBQEBAQAIAQECBgEBAAgBAQUBAgEBAQIDAQEABgEBAgEBAQUCAgIFAQEBAgEFAQEBAAQBAQUBAgEBAQUBAgIFAgEBAgEBAQAEAQEFAQAIBQEBAQAEAQEFAQAIBQEBAQAEAQEFAQIBAQEFAQICBQEBAQIBBQEBAQAGAQECAgEBAAEBAgAJAQECAQUBAgIFAQIBAQEACQECAAEBAQICAQEABgEBBQEBAQIGAQIABgECAgYBAQUBAQEABQEBAAgBAQAGAQEACAEBAAYBAgIGAQIABwEBBQECAQEBAAwBAQICAQICAgEBAAwBAQIBBQEBAQAHAQICAgUCAgIBAQAIAQECAgUCAgIBAgAnAQECAgUCAgIBAQAJAQIADQEBBQECAQECAgEFAQEBAA0BAgAJAQECAQUBAgIFAQIBAQEACAEBAgEFAQICBQECAQEBACgBAQIBBQECAgUBAgEBAQAZAQIAAgECABkBAQUBAgEBAgIBBQEBAQAIAQEFAQIBAQICAQUBAQEACAEBBQECAQECAgEFAQEBAAgBAQUBAgEBAgIBBQEBAQAIAQEFAQIBAQICAQUBAQEAOQECAAIBAgAKAQIAAgECAAoBAgACAQIACgECAAIBAgAKAQIAAgECAP8ACwEGABoBBgAKAQYACgEGAAoBBgAaAQYACQEBAgEDBAIBAQEACQEGAAkBAQIBAwQCAQEBAAgBAQIBAwQCAQEBAAgBAQIBAwQCAQEBAAgBAQIBAwQCAQEBAAkBBgAJAQECAQMEAgEBAQAHAQEDCAEBAAcBAQIBAwQCAQEBAAcBAQMIAQEABgEBAwgBAQAGAQEDCAEBAAYBAQMIAQEABwEBAgEDBAIBAQEABwEBAwgBAQAFAQEDCgEBAAUBAQMIAQEABQEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAFAQEDCAEBAAUBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBAgEDCAIBAQEABAEBAwoBAQAEAQECAQMIAgEBAQAEAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAQBAQMKAQEABAEBBQECCAUBAQEABAEBAgEDCAIBAQEABAEBBQECCAUBAQEABAEBAgEDCAIBAQEABAEBAgEDCAIBAQEABAEBAgEDCAIBAQEABAEBAwoBAQAEAQECAQMIAgEBAQAEAQEFAgIGBQIBAQAEAQEFAQIIBQEBAQAEAQEFAgIGBQIBAQAEAQEFAQIIBQEBAQAEAQEFAQIIBQEBAQAEAQEFAQIIBQEBAQAEAQECAQMIAgEBAQAEAQEFAQIIBQEBAQAEAQEFBAICBQQBAQAEAQEFAgIGBQIBAQAEAQEFBAICBQQBAQAEAQEFAgIGBQIBAQAEAQEFAgIGBQIBAQAEAQEFAgIGBQIBAQAEAQEFAQIIBQEBAQAEAQEFAgIGBQIBAQAEAQEFCgEBAAQBAQUEAgIFBAEBAAQBAQUKAQEABAEBBQQCAgUEAQEABAEBBQQCAgUEAQEABAEBBQQCAgUEAQEABAEBBQICBgUCAQEABAEBBQQCAgUEAQEABQEBBQgBAQAFAQEFCgEBAAUBAQUIAQEABgEBBQgBAQAGAQEFCAEBAAYBAQUIAQEABQEBBQQCAgUEAQEABQEBBQgBAQAGAQEFCAEBAAYBAQUIAQEABgEBBQgBAQAGAQEFCAEBAAYBAQUIAQEABgEBBQgBAQAGAQEFCAEBAAYBAQUIAQEABwEBBQYBAQAHAQEFCAEBAAcBAQUGAQEACAEBBQYBAQAIAQEFBgEBAAgBAQUGAQEABwEBBQgBAQAHAQEFBgEBAAcBAQMBBQYDAQEBAAcBAQUGAQEABwEBAwEFBgMBAQEABgEBAwEFBgMBAQEABgEBAwEFBgMBAQEABgEBAwEFBgMBAQEABgEBAwEFBgMBAQEABgEBAwEFBgMBAQEABQEBBQECCAUBAQEABQEBAwEFBgMBAQEABQEBBQECCAUBAQEABAEBBQECCAUBAQEABAEBBQECCAUBAQEABAEBBQECCAUBAQEABAEBBQECCAUBAQEABAEBBQECCAUBAQEABAEBAwECCAMBAQEABAEBBQECCAUBAQEABAEBAwECCAMBAQEABAEBBQECBgQBAgEFAQEBAAQBAQUBAgEEAQIGBQEBAQAEAQEFAQIIBQEBAQAEAQEFAQIIBQEBAQAEAQEFAQIBBAECBAQBAgEFAQEBAAQBAQUCAgQFAQIBBQIBAQAEAQEDAQIIAwEBAQAEAQEFAgIBBQECBAUBAgEBAQAEAQEDAQIBBAECBAUBAgEDAQEBAAQBAQMBAgEFAQIEBAECAQMBAQEABAEBAwECAQQBAgQEAQIBAwEBAQAEAQEDAQIBBAECBAQBAgEDAQEBAAQBAQMBAgEFAQIEBQECAQMBAQEABAEBAgEBAQIFAQECAgEBAAMBAQUCAgEFAQIEBQECAQUCAQEAAwEBAgIBAQIFAQEFAQEBAAQBAQIBAQEFAQIEBQEBAQUBAQEABAEBAgEBAQUBAgQFAQEBAgEBAQAEAQECAQEBBQECBAUBAQEFAQEBAAQBAQIBAQEFAQIEBQEBAQUBAQEABAEBAgEBAQUBAgQFAQEBBQEBAQAFAQIFAQIEAQECAQUBAQEAAwEBAgIBAQIGAQECAgEBAAMBAQUBAgEBAQIEBQEBAgAFAQEFAQIBBQECBAUBAQIABgECBQECBAUBAgEFAQEBAAUBAgUBAgQFAQECAAYBAgUBAgQFAQECAAYBAgUBAgQFAQECAAcBAQUBAgQFAQECAAQBAQUBAgEBAQUBAgQFAQEBAgEFAQEBAAQBAgUBAgQFAQEBAAcBAgUBAgQFAQEBAAgBAQUBAgQFAQECAAcBAQUBAgQFAQEBAAgBAQUBAgQFAQEBAAgBAQUBAgQFAQEBAAgBAQUGAQEABgEDBQECBAUBAQMABgEBBQYBAQAIAQEFBgEBAAgBAQUGAQEACAEBBQYBAQAIAQEFBgEBAAgBAQUGAQEACAEBBQYBAQAIAQEFBgEBAAgBAQUGAQEACQECBQIBAgAKAQIFAgECAAoBAgUCAQIACgECBQIBAgAKAQIFAgECAAkBAQIBBQIBAQIBBQEBAQAIAQEFBgEBAAgBAQUBAgEBAQUCAgEBAQBYAQECAgEBAAEBAgAJAQECAQUEAgEBAQAJAQIAAQEBAgIBAQBYAQEFAQIBAQEADAEBAgIBAgICAQEADAEBAgEFAQEBAFkBAgANAQEFAQIBAQICAQUBAQEADQECAGoBAgACAQIA/wD/AP4BBABsAQQACgECCQQBAQALAQQADAEEAAwBBAAMAQQAHAEEAAoBAgkEAQEACAEBBAECAQMECQEBAQAIAQIJBAEBAAkBAgkEAQEACQECCQQBAQAJAQIJBAEBAAsBBAAKAQIJBAEBAAgBAQQBAgEDBAkBAQEABgEBBAECAgMFCQEBAQAGAQEEAQIBAwQJAQEBAAcBAQQBAgEDBAkBAQEABwEBBAECAQMECQEBAQAHAQEEAQIBAwQJAQEBAAgBAgkEAQEACAEBBAECAQMECQEBAQAGAQEEAQICAwUJAQEBAAUBAQQBAgMDBQkBAQEABAEBBAECAgMFCQEBAQAFAQEEAQICAwUJAQEBAAUBAQQBAgIDBQkBAQEABQEBBAECAgMFCQEBAQAGAQEEAQIBAwQJAQEBAAYBAQQBAgIDBQkBAQEABQEBBAECAwMFCQEBAQADAQEEAQIFAwQJAQEBAAQBAQQBAgMDBQkBAQEABAEBBAECAwMFCQEBAQAEAQEEAQIDAwUJAQEBAAQBAQQBAgMDBQkBAQEABAEBBAECAgMFCQEBAQAFAQEEAQIDAwUJAQEBAAMBAQQBAgUDBAkBAQEAAwEBBAECBgMDCQEBAQADAQEEAQIFAwQJAQEBAAMBAgIFAwQJAQEBAAMBAgIFAwQJAQEBAAMBAgIFAwQJAQEBAAQBAQQBAgMDBQkBAQEAAwECAgUDBAkBAQEAAwEBBAECBgMDCQEBAQADAQEEAQIHAwIJAQEBAAMBAQQBAgYDAwkBAQEAAwEBBAECBgMDCQEBAQADAQEEAQIGAwMJAQEBAAMBAQQBAgYDAwkBAQEAAwECAgUDAQIBAwIJAQEBAAMBAQQBAgYDAwkBAQEAAwEBBAECBwMCCQEBAQADAQEEAQIIAwEJAQEBAAMBAQQBAgcDAgkBAQEAAwEBBAECBgMDCQEBAQADAQEEAQIGAwMJAQEBAAMBAQQBAgYDAwkBAQEAAwEBBAECBgMDCQEBAQADAQEEAQIGAwMJAQEBAAMBAQQBAggDAQkBAQEABAEBBAECCAEBAAQBAQQBAggDAQkBAQEAAwEBBAICBwMBCQEBAQADAQEEAgIHAwEJAQEBAAMBAQQCAgcDAQkBAQEAAwEBBAECBgMDCQEBAQADAQEEAgIHAwEJAQEBAAQBAQQBAggBAQAFAQEEAgIBAQECBQEBAAUBAQQBAggBAQAFAQEEAQIIAQEABQEBBAECCAEBAAUBAQQBAggBAQAEAQEEAgIHAwEJAQEBAAQBAQQBAggBAQAFAQEEAgIBAQECBQEBAAYBAQQBAQEFAQQBAgEDAQICAwEBAQAEAQEEAgIBAQECBQEBAAUBAQQCAgEBAQIFAQEABQEBBAICAQEBAgUBAQAFAQEEAgIBAQECBgAFAQEEAQIIAQEABQEBBAICAQEBAgUBAQAGAQEEAQEBBQEEAQIBAwECAgMBAQEABgECBQEEAQIDAQECAQEBAAUBAQQBAQEFAQQBAgEDAQICAwEBAQAFAQEEAQEBBQEEAQIBAwECAgMBAQEABQEBBAEBAQUBBAECAQMBAgIDAQEBAAUBAQQBAQEFAQQBAgEDAQICAwEBAQAEAQEEAgIBAQECBgAGAQEEAQEBBQEEAQIBAwECAgMBAQEABgECBQEEAQIDAQECAQEBAAcBAgUBAgMEAQEBAAcBAgUBBAECAwEBAgEBAQAGAQIFAQQBAgMBAQIBAQEABgECBQEEAQIDAQECAQEBAAYBAgUBBAECAwEBAgEBAQAFAQEEAQEBBQEEAQIBAwECAgMBAQEABgECBQEEAQIDAQECAQEBAAcBAgUBAgMEAQEBAAkBAQIBBAIBAgAJAQIFAQIDBAEBAQAIAQIFAQIDBAEBAQAIAQIFAQIDBAEBAQAIAQIFAQIDBAEBAQAHAQIFAQQBAgMBAQIBAQEABwECBQECAwQBAQEACQEBAgEEAgECAAkBAQICAQIADAEBAgEEAgECAAoBAQIBBAIBAgAKAQECAQQCAQIACgEBAgEEAgECAAkBAgUBAgMEAQEBAAkBAQIBBAIBAgAJAQEFAQICAQMACQEBAwECAQECAAsBAQUBAgEBAgALAQEFAQIBAQIACwEBBQECAgEDAAkBAQUBAgEBAgALAQICAQQCAQIACQEBBQECAQECAAsBAQMBAgIBAQICAQEABwECBQECAQEBAgEBAQAJCgEBAQUBAgIBAwAJAQECAwEDAAkBAQICAwEFAQICAQEACAEBAgMBAgAKAQECAwECAAoBAQIDAQMACAEBBQECAgEBAgEBAQUBAQEABwECAgIBAQUBAQEACAoBAQEFAQICAwEFAQICAQEABwEBBQECAgMBBQECAgEBAAcBAQUBAgIBAQUBAgEFAQEBAAcBAQUBAgIDAQUBAgIACAEBBQECAgMBBQECAgAIAQEFAQICAwEFAQICAQEABgEBAgIFAQEBAgEFAQECAAgBAgUBAgEBAQIBAQEACAoBAQECAwEBBQECAQUBAQEABwEBBQECAgEBBQECAQUBAQEABwEBBQECAwEDAAgBAQUBAgIBAQUBAgEFAQEBAAcBAQUBAgIBAQUBAgEFAQEBAAcBAQUBAgIBAQUBAgEFAQEBAAYBAQUBAgEBAQIDAQEACQEBAgEBAgICAQEACQEBBQECAgUBAQMACAEBBQECAwEDAAgBAQUBAgQBAQAJAQEFAQIDAQMACAEBBQECAwEDAAgBAQUBAgMBAwAIAQICBAEBAAoBAQIDAQEACgEBAgQBAQAKAQECBQEBAAkBAQIFAQEACQEBAgUBAQAJAQECBQEBAAkBAQIFAQEACQEBAgQBAQALAQECAgEBAAsBAQIFAQIACAEBAgQBAwAIAQECBAEDAAgBAQIEAQMACAEBAgQBAwAIAQECBAEDAAcBAQIGAQIACQEBAgIBAQALAQECAwEBAgMBAQAIAQECAgEBAgMBAQAIAQECAgEBAgMBAQAIAQECAgEBAgMBAQAIAQECAgEBAgMBAQAIAQECAgEBAgMBAQAFAQECAwEDAgMBAQAIAQECAgEBAAoBAQIDAQEAAQEBAgEFAQEBAAwBAQIBBQEBAQAMAQECAQUBAQEADAEBAgEFAQEBAAwBAQIBBQEBAQAMAQECAQUBAQEABQEBBQECAQEBAAMBAQIBBQEBAQAIAQECAQUBAQEACgEBBQECAQEBAAMBAgAOAQIADgECAA4BAgAOAQIADgECAAcBAgAFAQIACgECAAwBAgDZ","earrings/earrings":"AwAAAADZqDr/9dd6/wD/AP8A/wD/AP8A/wD/AIkBAQAKAQEAFAEBAAoBAQBUAgEACgIBAAQBAQAKAQEABAIBAAoCAQBkAgEACgIBAP8AlQEBAAoBAQAEAQEACgEBAAQBAQAKAQEAFAEBAAoBAQA0AgEACgIBAAQCAQAKAgEABAIBAAoCAQAEAQEACgEBAAQCAQAKAgEAZAIBAAoCAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AnwEBAAoBAQAUAQEACgEBAAQBAQAKAQEABAEBAAoBAQAEAQEACgEBABQBAQAKAQEABAIBAAoCAQAEAQEACgEBAAQCAQAKAgEABAIBAAoCAQAEAgEACgIBAAQCAQAKAgEABAEBAAoBAQAEAgEACgIBABQCAQAKAgEARAIBAAoCAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wA3AQEAbwEBAA8CAQAPAQEADwEBAA8BAQAPAQEAHwEBAA8CAQAfAgEADwIBAA8CAQAPAgEADwEBAA8CAQBvAgEA/wD/AP8A/wD/AP8Anw==","eyes/closed/iris.both":"AgAAAABPT0//AP8A/wD/AP8A/wD/AP8A/wD/AN8BAQACAQEAjAEBAAIBAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/ALs=","eyes/closed/iris.top":"AgAAAABPT0//AP8A/wD/AP8A/wD/AP8A/wD/AN8BAQACAQEAjAEBAAIBAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/ALs=","eyes/closed/lashes":"AgAAAAAAAAD/AP8A/wD/AP8A/wD/AP8AjAECAAIBAgAaAQIAAgECAGoBAgACAQIA/wD/ABwBAgACAQIACgECAAIBAgAKAQIAAgECABoBAgACAQIAagECAAIBAgD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ATQECAG4BAgAeAQIADgECAA4BAgAOAQIAHgECAG4BAgD/AP8A/wD/AP8A/wCZ","eyes/closed/whites":"AwAAAAD/////AAAA/wD/AP8A/wD/AP8A/wD/AP8A/wDeAQECAQACAgEBAQCKAQECAQACAgEBAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/ALo=","eyes/lashes/iris.both":"AgAAAABPT0//AP8A/wD/AP8A/wD/AP8ADQEBAAIBAQAcAQEAAgEBAFwBAQACAQEADAEBAAIBAQAMAQEAAgEBAGwBAQACAQEA/wCdAQEAAgEBAAwBAQACAQEADAEBAAIBAQAcAQEAAgEBADwBAQACAQEADAEBAAIBAQAMAQEAAgEBAAwBAQACAQEADAEBAAIBAQBsAQEAAgEBAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AzgEBAG8BAQAPAQEADwEBAA8BAQAPAQEADwEBAB8BAQAPAQEAHwEBAA8BAQAPAQEADwEBAA8BAQAPAQEAbwEBAP8A/wD/AP8A/wD/AJk=","eyes/lashes/iris.bottom":"AgAAAABPT0//AP8A/wD/AP8A/wD/AP8AjQEBAAIBAQAcAQEAAgEBAGwBAQACAQEA/wD/AB4BAQACAQEADAEBAAIBAQAMAQEAAgEBABwBAQACAQEAbAEBAAIBAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ATwEBAG8BAQAfAQEADwEBAA8BAQAPAQEAHwEBAG8BAQD/AP8A/wD/AP8A/wCZ","eyes/lashes/iris.top":"AgAAAABPT0//AP8A/wD/AP8A/wD/AP8ADQEBAAIBAQAcAQEAAgEBAGwBAQACAQEA/wD/AB4BAQACAQEADAEBAAIBAQAMAQEAAgEBABwBAQACAQEAbAEBAAIBAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ATwEBAG8BAQAfAQEADwEBAA8BAQAPAQEAHwEBAG8BAQD/AP8A/wD/AP8A/wD/ABo=","eyes/lashes/lashes":"AgAAAAAAAAD/AP8A/wD/AP8A/wD/AIsBAgACAQIAGgECAAIBAgBZAQEABgEBAAkBAgACAQIACQEBAAYBAQBoAQEABgEBAP8AmgECAAIBAgAKAQIAAgECACoBAgACAQIAOQEBAAYBAQAIAQEABgEBAAgBAQAGAQEAGAEBAAYBAQBoAQEABgEBAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AywECAG4BAgANAQEAEAECAA4BAgAOAQIALgECAA0BAQAfAQEADwEBAA8BAQAPAQEAHwEBAG8BAQD/AP8A/wD/AP8A/wD/ABw=","eyes/lashes/whites":"AwAAAAD/////AAAA/wD/AP8A/wD/AP8A/wD/AAwBAQIBAAICAQEBABoBAQIBAAICAQEBAFoBAQIBAAICAQEBAAoBAQIBAAICAQEBAAoBAQIBAAICAQEBAGoBAQIBAAICAQEBAP8AmwEBAgEAAgIBAQEACgEBAgEAAgIBAQEACgEBAgEAAgIBAQEAGgEBAgEAAgIBAQEAOgEBAgEAAgIBAQEACgEBAgEAAgIBAQEACgEBAgEAAgIBAQEACgEBAgEAAgIBAQEACgEBAgEAAgIBAQEAagEBAgEAAgIBAQEA/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wDMAQECAQBuAQECAQAOAQECAQAOAQECAQAOAQECAQAOAQECAQAOAQECAQAeAQECAQAOAQECAQAeAQECAQAOAQECAQAOAQECAQAOAQECAQAOAQECAQAOAQECAQBuAQECAQD/AP8A/wD/AP8A/wCZ","eyes/plain/iris.both":"AgAAAABPT0//AP8A/wD/AP8A/wD/AP8ADQEBAAIBAQAcAQEAAgEBAFwBAQACAQEADAEBAAIBAQAMAQEAAgEBAGwBAQACAQEA/wCdAQEAAgEBAAwBAQACAQEADAEBAAIBAQAcAQEAAgEBADwBAQACAQEADAEBAAIBAQAMAQEAAgEBAAwBAQACAQEADAEBAAIBAQBsAQEAAgEBAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AzgEBAG8BAQAPAQEADwEBAA8BAQAPAQEADwEBAB8BAQAPAQEAHwEBAA8BAQAPAQEADwEBAA8BAQAPAQEAbwEBAP8A/wD/AP8A/wD/AJk=","eyes/plain/iris.bottom":"AgAAAABPT0//AP8A/wD/AP8A/wD/AP8AjQEBAAIBAQAcAQEAAgEBAGwBAQACAQEA/wD/AB4BAQACAQEADAEBAAIBAQAMAQEAAgEBABwBAQACAQEAbAEBAAIBAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ATwEBAG8BAQAfAQEADwEBAA8BAQAPAQEAHwEBAG8BAQD/AP8A/wD/AP8A/wCZ","eyes/plain/iris.top":"AgAAAABPT0//AP8A/wD/AP8A/wD/AP8ADQEBAAIBAQAcAQEAAgEBAGwBAQACAQEA/wD/AB4BAQACAQEADAEBAAIBAQAMAQEAAgEBABwBAQACAQEAbAEBAAIBAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ATwEBAG8BAQAfAQEADwEBAA8BAQAPAQEAHwEBAG8BAQD/AP8A/wD/AP8A/wD/ABo=","eyes/plain/lashes":"AgAAAAAAAAD/AP8A/wD/AP8A/wD/AIsBAgACAQIAGgECAAIBAgBqAQIAAgECAP8A/wAcAQIAAgECAAoBAgACAQIAKgECAAIBAgD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AvQECAG4BAgAeAQIADgECAA4BAgAuAQIA/wD/AP8A/wD/AP8A/wD/AAs=","eyes/plain/whites":"AwAAAAD/////AAAA/wD/AP8A/wD/AP8A/wD/AAwBAQIBAAICAQEBABoBAQIBAAICAQEBAFoBAQIBAAICAQEBAAoBAQIBAAICAQEBAAoBAQIBAAICAQEBAGoBAQIBAAICAQEBAP8AmwEBAgEAAgIBAQEACgEBAgEAAgIBAQEACgEBAgEAAgIBAQEAGgEBAgEAAgIBAQEAOgEBAgEAAgIBAQEACgEBAgEAAgIBAQEACgEBAgEAAgIBAQEACgEBAgEAAgIBAQEACgEBAgEAAgIBAQEAagEBAgEAAgIBAQEA/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wDMAQECAQBuAQECAQAOAQECAQAOAQECAQAOAQECAQAOAQECAQAOAQECAQAeAQECAQAOAQECAQAeAQECAQAOAQECAQAOAQECAQAOAQECAQAOAQECAQAOAQECAQBuAQECAQD/AP8A/wD/AP8A/wCZ","full/business_suit":"CQAAAAAHHC7/EWSp/xFJeP//////BAYF/5+fn/8PQGr/AAAA/wD/AP8A/wD/AP8A/wD/AP8AiwEBAgEABgIBAQEAFgEBAgEABgIBAQEAVQEBAgEDAgQBBQIEAQMCAgEBAQAFAQECAQAGAgEBAQAFAQECAQMCBAEFAgQBAwICAQEBAFQBAQMDBAEFAgQBAwEEAgYBAAQBAQIBAwIEAQUCBAEDAgIBAQEABAYBBAIDAQQBBQIEAQMDAQEAVAYBBAEHAQMBBAEFAgQBAAgBAQMDBAEFAgQBAwMBAQAIBAEFAgQBAwEHAQQBBgEAVgEBBwEEAQUCBAEABwYBBAIHAQMBBAEFAgQBAwEHAQQCBgEABwQBBQIEAQcBAQEAWAEBBwEEAQUCBAEDAQAJAQEHAQQBBQIEAQcBAQEACQMBBAEFAgQBBwEBAQAHAQECAQAGAgEBAQAGAQECAQAGAgEBAQAGAQECAQAGAgEBAQAGAQEACAEBAAYBAQIBAAYCAQEBAAcBAQcBBAQHAQEBAAgBAQcBBAEFAgQBBwEBAQAIAQEHAQQEBwEBAQAGAQEEAQMCBAEFAgQBAwMBAQAEAQEDAwQBBQIEAQMCBAEBAQAEAQEDAQAIAwEBAQAEAQEEAQAIBAEBAQAEAQEDAwQBBQIEAQMDAQEABgEIAAgBAQcBBAQHAQEBAAgBCAAGAQEDAQcBAwEEAQUCBAEDAQcBBAEBAQAEAQEEAQcBAwEEAQUCBAEDAQcBAwEBAQAEAQEEAQAIBAEBAQAEAQEDAQAIBAEBAQAEAQEEAQcBAwEEAQUCBAEDAQcBBAEBAQAGAQEHAQMEBwEIAQAIAQgACAgBBwEDBAcBAQEABgEBBAEHAQMBBAEFAgQBAAwEAQUCBAEDAQcBBAEBAQAoBAEFAgQBAAoBAQcBAwEBAQgBAAsBAQcBAwQHAQEBAAsIAQEBAwEHAQEBAAgBAQcBBAEFAgQBAAwEAQUCBAEHAQEBACoEAQUCBAEAGgEBBwEDAQECAwEHAQEBABgBAQcBBAEFAgQBBwEACgcBBAEFAgQBBwEBAQApBwEEAQUCBAEHAQAcCAIAGwEBBwEEBAcBAQEACAEBBwEEBAcBAQEAKAEBBwEEBAcBAQEAOAEBBwEDBAcBAAoHAQMEBwEBAQApBwEDBAcBAD0IAQAOCAEADwgBAA8IAQAPCAIAPQgBAAIIAQAMCAEAAggBAAwIAQACCAEADAgBAAIIAQAMCAEAAggBAP8A/wD/AP8A/wD/AP8A/wCRAQECAQMGAgEBAQAWAQECAQMGAgEBAQAGAQECAQMGAgEBAQAGAQECAQMGAgEBAQAGAQECAQMGAgEBAQAGAQECAQMGAgEBAQAGAQECAQMGAgEBAQAFAQECAQMIAgEBAQAFAQECAQMGAgEBAQAFAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQEDCgEBAAQBAQIBAwgCAQEBAAQBAQMKAQEABAEBAgEDCAIBAQEABAEBAgEDCAIBAQEABAEBAgEDCAIBAQEABAEBAgEDCAIBAQEABAEBAgEDCAIBAQEABAYBBAEHAQMGBwEEAQYBAAQBAQMKAQEABAYBBAEHAQMGBwEEAQYBAAQGAQMKBgEABAYBAwoGAQAEAQEDCgEBAAQBAQMKAQEABAYBAwoGAQAGAQEHAQMEBwEBAQAFBgEEAgcBAwYHAQQCBgEABQEBBwEDBAcBAQEACAcBAwUHAQEBAAgBAQcBAwUHAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQEHAQMEBwEBAQAIAQgACAEBBwEDBAcBAQEACAEIAAgBAQcBAwEBAQMBAQEHAQEBAAgBAQcBAQEDAQEBAwEHAQEBAAgBAQcBAQEDAgEBBwEBAQAIAQEHAQEBAwIBAQcBAQEACAEBBwEBAQMCAQEHAQEBAAgBAQcBAwQHAQgBAAgBCAAICAEHAQMEBwEBAQAJAQYACgEGAAoBBgAKAQYACgEGAAkBAQcBAwEBAQgBAAsBAQcBAwQHAQEBAAsIAQEBAwEHAQEBAGgBAQcBAwEBAgMBBwEBAQB7CAIA/wD/AP8A/wD/AP8A/wD/AP8A/wD/AAoCAQBvAgEADQEBAgEDAQQBCAEADQIBAA8CAQAPAgEADwIBAB8CAQANAQECAQMBBAEIAQALAQEDAgQBCAEACwEBAgEDAggBAAsBAQIBAwIIAQALAQECAQMCCAEACwEBAgEDAggBAAsBAQABAwEADQEBAgEDAggBAAsBAQMCBAEIAQAKAQEGAQQCBgEFAQgBAAoBAQMDCAEACwEBAwMIAQALAQEDAwQBAAsBAQMDCAEACwEBAwMIAQALAQEDAwgBAAoBAQYBAwIBAQUBCAEACQEBAAQFAQgBAAkBAQMEBAEACgEBAwQEAQAKAQEDBAQBAAoBAQMEBAEACgEBAwQEAQAKAQEDBAQBAAwEAQEBAwEFAQgBAAkBAQAEBQEIAQAJAQEDBAQBAAoBAQMEBAEACgEBAwQIAQAKAQEDBAQBAAoBAQMEBAEACgEBAwQEAQAMAQEDAgUBCAEACQEBBwEAAgMBBAEIAQAJAQEDBAgBAAoBAQMECAEACgEBAwQEAQgBAAkBAQMECAEACgEBAwQIAQAKAQEDBAgBAAwDAwQBCAEACgEECAEACgEBBwEDAwQBCAEACQEBBwEDAQECBAEIAQAJAQEHAQMBAQIEAQgBAAkBAQcBAwEBAgQBCAEACQEBBwEDAQECBAEIAQAJAQEHAQMBAQIEAQgBAAkBBQgBAAsBAQcBAwEBAQALAQUIAwAIAQUIAwAIAQUIAwAIAQUIAwAIAQUIAwAIAQUIAwAHAQEHAQMFAAsBAQcBAwEBAQALAQEHAQMDAAwBAQMCAQEADAEBAwIBAQAMAQEDAgEBAAwBAQMCAQEADAEBAwIBAQAMAwEIAwMBABwIAQECAP8A1w==","hair/bob":"CQAAAAA9PT3/YWFh/5SUlP9JSUn/e3t7/4iIiP9vb2//mpqa/wD/AAYBBgAaAQYAWAECAgQDAgECAAgBBgAIAQICBAMCAQIAVQEBAgIEAQUCBgEHAgICAQEABQECAgQDAgECAAUBAQICBAEFAgYBBwICAgEBAFQBAQUCBAECAwMCBgMBAQADAQECAgQBBQIGAQcCAgIBAQAEAQEFAgQBAgMDAgYDAQEAUgEBAwECAgQBBQIGAQcCAgMBAQADAQEFAgQBAgMDAgYDAQEAAgEBAwECAgQBBQIGAQcCAgMBAQBSAQECAQUCAQICAgMCBgMBAQACAQEDAQICBAEFAgYBBwICAwEBAAIBAQIBBQIBAgICAwIGAwEBAAYBBgAKAQYACgEGABoBBgAGAQEFAQICAQEFAgYBBwICAwEBAAIBAQIBBQIBAgICAwIGAwEBAAIBAQUBAgIBAQUCBgEHAgIDAQEABAECAgQDAgECAAYBAgIEAwIBAgAGAQICBAMCAQIACAEGAAgBAgIEAwIBAgAEAQECAQUDAQECAgMCBgMBAQACAQEFAQICAQEFAgYBBwICAwEBAAIBAQIBBQMBAQICAwIGAwEBAAMBAQICBAEFAgYBBwICAgEBAAQBAQICBAEFAgYBBwICAgEBAAQBAQICBAEFAgYBBwICAgEBAAUBAgIEAwIBAgAFAQECAgQBBQIGAQcCAgIBAQADAQEFAQIDAQEFAQYBBwICAwEBAAIBAQIBBQMBAQICAwIGAwEBAAIBAQUBAgMBAQUBBgEHAgIDAQEAAwEBBQIEAQIDAwIGAwEBAAMBAQUCBAECAwMCBgMBAQADAQEFAgQBAgMDAgYDAQEAAwEBAgIEAQUCBgEHAgICAQEABAEBBQIEAQIDAwIGAwEBAAEBAQYBAgEGAgEBAAEBAQYBAwIGAwUBAQEAAQEBBQECAwEBBQEGAQcCAgMBAQABAQEGAQIBBgIBAQABAQEGAQMCBgMFAQEBAAEBAQMBAgIEAQUCBgEHAgIDAQEAAgEBAwECAgQBBQIGAQcCAgMBAQACAQEDAQICBAEFAgYBBwICAwEBAAMBAQUCBAECAwMCBgMBAQACAQEDAQICBAEFAgYBBwICAwEBAAEBAQYCAQIAAwEBAwEBAwIBBQEBAgYBAgEGAgEBAAEBAQYBAwIGAwUBAQIGAgECAAMBAQMBAQMCAQUBAQEAAQEBAgEFAgECAgIDAgYDAQEAAgEBAgEFAgECAgIDAgYDAQEAAgEBAgEFAgECAgIDAgYDAQEAAgEBAwECAgQBBQIGAQcCAgMBAQACAQECAQUCAQICAgMCBgMBAQABAQECAgAKAQECAQECBgIBAgADAQEDAQEDAgEFAQECAgIACgEBAgEBAQABAQEFAQICAQEFAgYBBwICAwEBAAIBAQUBAgIBAQUCBgEHAgIDAQEAAgEBBQECAgEBBQIGAQcCAgMBAQACAQECAQUCAQICAgMCBgMBAQACAQEFAQICAQEFAgYBBwICAwEBAAIBAgAKAQIAAQEBAgIACgEBAgEBAQABAQIACgECAAIBAQIBBQMBAQICAwIGAwEBAAIBAQIBBQMBAQICAwIGAwEBAAIBAQIBBQMBAQICAwIGAwEBAAIBAQUBAgIBAQUCBgEHAgIDAQEAAgEBAgEFAwEBAgIDAgYDAQEABAgBAAgIAQAEAQIACgECAAQIAQAICAEABAEBBQECAwEBBQEGAQcCAgMBAQACAQEFAQIDAQEFAQYBBwICAwEBAAIBAQUBAgMBAQUBBgEHAgIDAQEAAgEBAgEFAwEBAgIDAgYDAQEAAgEBBQECAwEBBQEGAQcCAgMBAQAUCAEACAgBABMBAQYBAgEGAgEBAAEBAQYBAwIGAwUBAQIGAQIBBgIBAQABAQEGAQMCBgMFAQECBgECAQYCAQEAAQEBBgEDAgYDBQEBAQABAQEFAQIDAQEFAQYBBwICAwEBAAEBAQYBAgEGAgEBAAEBAQYBAwIGAwUBAQEAMAEBBgIBAgADAQEDAQEDAgEFAQECBgIBAgADAQEDAQEDAgEFAQECBgIBAgADAQEDAQEDAgEFAQECBgECAQYCAQEAAQEBBgEDAgYDBQEBAgYCAQIAAwEBAwEBAwIBBQEBAQAwAQECAgAKAQECAQECAgIACgEBAgEBAgICAAoBAQIBAQIGAgECAAMBAQMBAQMCAQUBAQICAgAKAQECAQEBADEBAgAKAQIAAgECAAoBAgACAQIACgECAAEBAQICAAoBAQIBAQEAAQECAAoBAgA0CAEACAgBAAYIAQAICAEABggBAAgIAQAEAQIACgECAAQIAQAICAEAZggBAAgIAQD/AP8A/wD/AP8A/wAeAQYAGgEGAAoBBgAKAQYACgEGABoBBgAIAQIDAgIEAQIACAEGAAgBAgMCAgQBAgAGAQIDAgIEAQIABgECAwICBAECAAYBAgMCAgQBAgAIAQYACAECAwICBAECAAUBAQICBwIGAQUCBAECAgEBAAUBAgMCAgQBAgAFAQECAgcCBgEFAgQBAgIBAQAEAQECAgcCBgEFAgQBAgIBAQAEAQECAgcCBgEFAgQBAgIBAQAEAQECAgcCBgEFAgQBAgIBAQAFAQIDAgIEAQIABQEBAgIHAgYBBQIEAQICAQEAAwEBBgMDAgIDBAEFAgEBAAQBAQICBwIGAQUCBAECAgEBAAMBAQYDAwICAwQBBQIBAQADAQEGAwMCAgMEAQUCAQEAAwEBBgMDAgIDBAEFAgEBAAMBAQYDAwICAwQBBQIBAQAEAQECAgcCBgEFAgQBAgIBAQADAQEGAwMCAgMEAQUCAQEAAwEBAgMHAgYBBQIEAQICAwEBAQACAQEGAwMCAgMEAQUCAQEAAwEBAgMHAgYBBQIEAQICAwEBAQACAQECAwcCBgEFAgQBAgIDAQEBAAIBAQIDBwIGAQUCBAECAgMBAQEAAgEBAgMHAgYBBQIEAQICAwEBAQACAQEGAwMCAgMEAQUCAQEAAwEBAgMHAgYBBQIEAQICAwEBAQACAQEGAwMCAgIBAgUCAgEBAQACAQECAwcCBgEFAgQBAgIDAQEBAAIBAQYDAwICAgECBQICAQEBAAIBAQYDAwICAgECBQICAQEBAAIBAQYDAwICAgECBQICAQEBAAIBAQYDAwICAgECBQICAQEBAAIBAQIDBwIGAQUCBAECAgMBAQEAAgEBBgMDAgICAQIFAgIBAQEAAgEBAgMHAgYBBQIBAQICBQEBAQACAQEGAwMCAgIBAgUCAgEBAQACAQECAwcCBgEFAgEBAgIFAQEBAAIBAQIDBwIGAQUCAQECAgUBAQEAAgEBAgMHAgYBBQIBAQICBQEBAQACAQECAwcCBgEFAgEBAgIFAQEBAAIBAQYDAwICAgECBQICAQEBAAIBAQIDBwIGAQUCAQECAgUBAQEAAgEBBgMDAgICAQEFAwIBAQEAAgEBAgMHAgYBBQIBAQICBQEBAQACAQEGAwMCAgIBAQUDAgEBAQACAQEGAwMCAgIBAQUDAgEBAQACAQEGAwMCAgIBAQUDAgEBAQACAQEGAwMCAgIBAQUDAgEBAQACAQECAwcCBgEFAgEBAgIFAQEBAAIBAQYDAwICAgEBBQMCAQEBAAIBAQIDBwIGAQUBAQECAwUBAQEAAgEBBgMDAgICAQEFAwIBAQEAAgEBAgMHAgYBBQEBAQIDBQEBAQACAQECAwcCBgEFAQEBAgMFAQEBAAIBAQIDBwIGAQUBAQECAwUBAQEAAgEBAgMHAgYBBQEBAQIDBQEBAQACAQEGAwMCAgIBAQUDAgEBAQACAQECAwcCBgEFAQEBAgMFAQEBAAEBAQUBBgMDAgICBQIGAgIBBgEBAQABAQECAwcCBgEFAQEBAgMFAQEBAAEBAQUBBgMDAgICBQIGAgIBBgEBAgUBBgMDAgICBQIGAgIBBgEBAgUBBgMDAgICBQIGAgIBBgEBAgUBBgMDAgICBQIGAgIBBgEBAQABAQECAwcCBgEFAQEBAgMFAQEBAAEBAQUBBgMDAgICBQIGAgIBBgEBAgUBAgMHCAYBAgEBAgUBBgMDAgICBQIGAgIBBgEBAgUBAgMHCAYBAgEBAgUBAgMHCAYBAgEBAgUBAgMHCAYBAgEBAgUBAgMHCAYBAgEBAgUBBgMDAgICBQIGAgIBBgEBAgUBAgMHCAYBAgEBAgIBBQEDAQUBAgYHAQMBAgIBAgUBAgMHCAYBAgEBAgIBBQEDAQUBAgYHAQMBAgIBAgIBBQEDAQUBAgYHAQMBAgIBAgIBBQEDAQUBAgYHAQMBAgIBAgIBBQEDAQUBAgYHAQMBAgIBAgUBAgMHCAYBAgEBAgIBBQEDAQUBAgYHAQMBAgIBAQABAQICAQUBAwQFAQMCAgEBAgABAQECAQUBAwEFAQIGBwEDAQICAQEAAQECAgEFAQMEBQEDAgIBAQIAAgECAgEFAQMEBQEDAgIBAQIAAgECAgEFAQMEBQEDAgIBAQIAAgECAgEFAQMEBQEDAgIBAQIAAQEBAgEFAQMBBQECBgcBAwECAgEBAAEBAgIBBQEDBAUBAwICAQECAAQBAQIIAQEABAECAgEFAQMEBQEDAgIBAQIABAEBAggBAQAGAQECCAEBAAYBAQIIAQEABgEBAggBAQAEAQICAQUBAwQFAQMCAgEBAgAEAQECCAEBAAcBCAAHAQECCAEBAAcBCAAIAQgACAEIAAgBCAAHAQECCAEBAAcBCAAYAQgASAEIAP8A/wD/AP8A/wD/AP8A/wCyAQYAagEGAAgBAgMCAgQBAgAIAQYACgEGAAoBBgAKAQYAGgEGAAgBAgMCAgQBAgAFAQECAgcCBgEFAwICAQEABQECAwICBAECAAYBAgMCAgQBAgAGAQIDAgIEAQIABgECAwICBAECAAgBBgAIAQIDAgIEAQIABQEBAgIHAgYBBQMCAgEBAAQBAQYCAwICBAUCAQEABAEBAgIHAgYBBQMCAgEBAAQBAQICBwIGAQUDAgIBAQAEAQECAgcCBgEFAwICAQEABAEBAgIHAgYBBQMCAgEBAAUBAgMCAgQBAgAFAQECAgcCBgEFAwICAQEABAEBBgIDAgIEBQIBAQADAQEGAgIBBwIGAQUDAgIDAQEBAAMBAQYCAwICBAUCAQEABAEBBgIDAgIEBQIBAQAEAQEGAgMCAgQFAgEBAAQBAQYCAwICBAUCAQEABAEBAgIHAgYBBQMCAgEBAAQBAQYCAwICBAUCAQEAAwEBBgICAQcCBgEFAwICAwEBAQACAQEGAQIBBgEDAgIEBQICAQEBAAIBAQYCAgEHAgYBBQMCAgMBAQEAAgEBBgICAQcCBgEFAwICAwEBAQACAQEGAgIBBwIGAQUDAgIDAQEBAAIBAQYCAgEHAgYBBQMCAgMBAQEAAwEBBgIDAgIEBQIBAQADAQEGAgIBBwIGAQUDAgIDAQEBAAIBAQYBAgEGAQMCAgQFAgIBAQEAAgEBBgICAQcCBgEFAwICBQEBAQACAQEGAQIBBgEDAgIEBQICAQEBAAIBAQYBAgEGAQMCAgQFAgIBAQEAAgEBBgECAQYBAwICBAUCAgEBAQACAQEGAQIBBgEDAgIEBQICAQEBAAIBAQYCAgEHAgYBBQMCAgMBAQEAAgEBBgECAQYBAwICBAUCAgEBAQACAQEGAgIBBwIGAQUDAgIFAQEBAAIBAQICBgEDAgIDBQMCAQEBAAIBAQYCAgEHAgYBBQMCAgUBAQEAAgEBBgICAQcCBgEFAwICBQEBAQACAQEGAgIBBwIGAQUDAgIFAQEBAAIBAQYCAgEHAgYBBQMCAgUBAQEAAgEBBgECAQYBAwICBAUCAgEBAQACAQEGAgIBBwIGAQUDAgIFAQEBAAIBAQICBgEDAgIDBQMCAQEBAAIBAQYDBwIGAQUCAgMFAQEBAAIBAQICBgEDAgIDBQMCAQEBAAIBAQICBgEDAgIDBQMCAQEBAAIBAQICBgEDAgIDBQMCAQEBAAIBAQICBgEDAgIDBQMCAQEBAAIBAQYCAgEHAgYBBQMCAgUBAQEAAgEBAgIGAQMCAgMFAwIBAQEAAgEBBgMHAgYBBQICAwUBAQEAAgEBAgIGAQMCAgIDAQUBAAEFAQEBAAMBAQYDBwIGAQUCAgMFAQEBAAIBAQYDBwIGAQUCAgMFAQEBAAIBAQYDBwIGAQUCAgMFAQEBAAIBAQYDBwIGAQUCAgMFAQEBAAIBAQICBgEDAgIDBQMCAQEBAAIBAQYDBwIGAQUCAgMFAQEBAAIBAQICBgEDAgICAwEFAQABBQEBAQACAQEFAQIBBgIHAgMBBQIABwEBAgIGAQMCAgIDAQUBAAEFAQEBAAMBAQICBgEDAgICAwEFAQABBQEBAQADAQECAgYBAwICAgMBBQEAAQUBAQEAAwEBAgIGAQMCAgIDAQUBAAEFAQEBAAMBAQYDBwIGAQUCAgMFAQEBAAIBAQICBgEDAgICAwEFAQABBQEBAQACAQEFAQIBBgIHAgMBBQIABgEBBQEGAQICBQEDAQUBAQEABwEBBQECAQYCBwIDAQUCAAYBAQUBAgEGAgcCAwEFAgAGAQEFAQIBBgIHAgMBBQIABgEBBQECAQYCBwIDAQUCAAcBAQICBgEDAgICAwEFAQABBQEBAQACAQEFAQIBBgIHAgMBBQIABgEBBQEGAQICBQEDAQUBAQEABwEBBQEDBAUBAQEACAEBBQEGAQICBQEDAQUBAQEABwEBBQEGAQICBQEDAQUBAQEABwEBBQEGAQICBQEDAQUBAQEABwEBBQEGAQICBQEDAQUBAQEABwEBBQECAQYCBwIDAQUCAAYBAQUBBgECAgUBAwEFAQEBAAcBAQUBAwQFAQEBAAgBAQIBBQUACQEBBQEDBAUBAQEACAEBBQEDBAUBAQEACAEBBQEDBAUBAQEACAEBBQEDBAUBAQEACAEBBQEGAQICBQEDAQUBAQEABwEBBQEDBAUBAQEACAEBAgEFBQAKAQMFAgEBAAkBAQIBBQUACQEBAgEFBQAJAQECAQUFAAkBAQIBBQUACQEBBQEDBAUBAQEACAEBAgEFBQAKAQMFAgEBAAsBBAALAQMFAgEBAAoBAwUCAQEACgEDBQIBAQAKAQMFAgEBAAkBAQIBBQUACgEDBQIBAQALAQQAHAEEAAsBBQALAQUACwEFAAsBAwUCAQEACgEFAD4BAQAPAQEADwEBAAwBBQAOAQEAbwEBAP8A/wD/AP8A/wAf","hair/bowl_cut":"BAAAAAA5OTn/hYWF/1paWv8AhQEGABoBBgBYAQICBgECAAgBBgAIAQICBgECAFUBAQIKAQEABQECAgYBAgAFAQECCgEBAFMBAQIMAQEAAwEBAgoBAQADAQECDAEBAFIBAQIMAQEAAgEBAgwBAQACAQECDAEBAFIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAYBBgAKAQYACgEGABoBBgAGAQECDAEBAAIBAQIMAQEAAgEBAgwBAQAEAQICBgECAAYBAgIGAQIABgECAgYBAgAIAQYACAECAgYBAgAEAQEDAQIKAwEBAQACAQECDAEBAAIBAQMBAgoDAQEBAAMBAQIKAQEABAEBAgoBAQAEAQECCgEBAAUBAgIGAQIABQEBAgoBAQADAQEDAwIGAwMBAQACAQEDAQIKAwEBAQACAQEDAwIGAwMBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQADAQECCgEBAAMBAQIMAQEAAgEBAwwBAQACAQEDAwIGAwMBAQACAQEDDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQMDAAYDAwEBAAIBAQMMAQEAAgEBAwMABgMDAQEAAgEBAwECCgMBAQEAAgEBAwECCgMBAQEAAgEBAwECCgMBAQEAAgEBAgwBAQACAQEDAQIKAwEBAQADAQEDAQAIAwEBAQADAQEDAwAGAwMBAQADAQEDAQAIAwEBAQADAQEDAwIGAwMBAQACAQEDAwIGAwMBAQACAQEDAwIGAwMBAQACAQEDAQIKAwEBAQACAQEDAwIGAwMBAQATAQEDAQAIAwEBAQATAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDAwIGAwMBAQACAQEDDAEBADIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQAyAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAMgEBAwMABgMDAQEAAgEBAwMABgMDAQEAAgEBAwMABgMDAQEAAgEBAwwBAQACAQEDAwAGAwMBAQAzAQEDAQAIAwEBAQAEAQEDAQAIAwEBAQAEAQEDAQAIAwEBAQADAQEDAwAGAwMBAQADAQEDAQAIAwEBAQBkAQEDAQAIAwEBAQD/AP8A/wD/AP8A/wAdAQYAGgEGAAoBBgAKAQYACgEGABoBBgAIAQICBgECAAgBBgAIAQICBgECAAYBAgIGAQIABgECAgYBAgAGAQICBgECAAgBBgAIAQICBgECAAUBAQIKAQEABQECAgYBAgAFAQECCgEBAAQBAQIKAQEABAEBAgoBAQAEAQECCgEBAAUBAgIGAQIABQEBAgoBAQADAQECDAEBAAMBAQIKAQEAAwEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQADAQECCgEBAAMBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAwECCgMBAQEAAgEBAgwBAQACAQEDAQIKAwEBAQACAQEDAQIKAwEBAQACAQEDAQIKAwEBAQACAQEDAQIKAwEBAQACAQECDAEBAAIBAQMBAgoDAQEBAAIBAQMDAgYDAwEBAAIBAQMBAgoDAQEBAAIBAQMDAgYDAwEBAAIBAQMDAgYDAwEBAAIBAQMDAgYDAwEBAAIBAQMDAgYDAwEBAAIBAQMBAgoDAQEBAAIBAQMDAgYDAwEBAAIBAQMMAQEAAgEBAwMCBgMDAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDAwIGAwMBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAIBAQMMAQEAAgEBAwwBAQACAQEDDAEBAAMBAQMKAQEAAwEBAwwBAQADAQEDCgEBAAQBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAMBAQMMAQEAAwEBAwoBAQAHAwYABwEBAwoBAQAHAwYACgMGAAoDBgAKAwYABwEBAwoBAQAHAwYACwMEAAsDBgALAwQADAMEAAwDBAAMAwQACwMGAAsDBAAcAwQATAMEAP8A/wD/AP8A/wD/AP8A/wA0AQUAawEFAAkBAgIFAQIACQEFAAsBBQALAQUACwEFABsBBQAJAQICBQECAAYBAQIJAQEABgECAgUBAgAHAQICBQECAAcBAgIFAQIABwECAgUBAgAJAQUACQECAgUBAgAGAQECCQEBAAQBAQILAQEABAEBAgkBAQAFAQECCQEBAAUBAQIJAQEABQEBAgkBAQAGAQICBQECAAYBAQIJAQEABAEBAgsBAQADAQECCwEBAAMBAQILAQEAAwEBAgsBAQADAQECCwEBAAMBAQILAQEABAEBAgkBAQAEAQECCwEBAAMBAQILAQEAAwEBAgsBAQADAQECCwEBAAMBAQILAQEAAwEBAgsBAQADAQECCwEBAAMBAQILAQEAAwEBAgsBAQADAQECCwEBAAMBAQILAQEAAwEBAgsBAQADAQECCwEBAAMBAQILAQEAAwEBAgsBAQADAQECCwEBAAMBAQILAQEAAwEBAgsBAQADAQEDAQIJAwEBAQADAQECCwEBAAMBAQILAQEAAwEBAgsBAQADAQECCwEBAAMBAQILAQEAAwEBAgsBAQADAQEDAQIJAwEBAQADAQEDAwIFAwMBAQADAQEDAQIJAwEBAQADAQEDAQIJAwEBAQADAQEDAQIJAwEBAQADAQEDAQIJAwEBAQADAQECCwEBAAMBAQMBAgkDAQEBAAMBAQMDAgUDAwEBAAMBAQMLAQEAAwEBAwMCBQMDAQEAAwEBAwMCBQMDAQEAAwEBAwMCBQMDAQEAAwEBAwMCBQMDAQEAAwEBAwECCQMBAQEAAwEBAwMCBQMDAQEAAwEBAwsBAQADAQEDCwEBAAMBAQMLAQEAAwEBAwsBAQADAQEDCwEBAAMBAQMLAQEAAwEBAwMCBQMDAQEAAwEBAwsBAQADAQEDCwEBAAMBAQMLAQEAAwEBAwsBAQADAQEDCwEBAAMBAQMLAQEAAwEBAwsBAQADAQEDCwEBAAMBAQMLAQEAAwEBAwsBAQADAQEDCAAHAQEDCwEBAAMBAQMLAQEAAwEBAwsBAQADAQEDCwEBAAMBAQMLAQEAAwEBAwsBAQADAQEDCAAIAQEDBgAIAQEDCAAHAQEDCAAHAQEDCAAHAQEDCAAHAQEDCwEBAAMBAQMIAAgBAQMGAAwDBAAJAQEDBgAJAQEDBgAJAQEDBgAJAQEDBgAIAQEDCAAIAQEDBgAMAwQADQMCAA0DBAAMAwQADAMEAAwDBAAJAQEDBgAMAwQADQMCAB4DAgAOAwIADgMCAA4DAgANAwQADQMCAG4DAgD/AP8A/wD/AP8A/wAd","hair/high_ponytail":"CAAAAABKSkr/gICA/4iIiP8TExP/bm5u/1tbW/8BAQH/AAcBAgAeAQIAXQEBAgEDAQEBAA0BAgANAQECAQMBAQEAWwECBAIBAgALAQECAQMBAQEACwECBAIBAgBYAQIFBgECAAgBAgQCAQIACAECBQYBAgBVAQECCgEBAAUBAgUGAQIABQEBAgoBAQBUBgECAgMCBgEDAwICBgEABAEBAgoBAQAEBgECAgMCBgEDAwICBgEACQECAA4BAgAOAQIAHgECAAgBAQIBAwICAgYBAgYBAQADBgECAgMCBgEDAwICBgEAAwEBAgEDAgICBgECBgEBAAcBAQIBAwEBAQAMAQECAQMBAQEADAEBAgEDAQEBAA0BAgANAQECAQMBAQEABwEBAgIFAQICBgECAwUBAgIBAQACAQECAQMCAgIGAQIGAQEAAgEBAgIFAQICBgECAwUBAgIBAQAGAQIEAgECAAoBAgQCAQIACgECBAIBAgALAQECAQMBAQEACwECBAIBAgAGAQECAwUBAgEBAQICBQECAwEBAAIBAQICBQECAgYBAgMFAQICAQEAAgEBAgMFAQIBAQECAgUBAgMBAQAEAQIFBgECAAYBAgUGAQIABgECBQYBAgAIAQIEAgECAAgBAgUGAQIABAEBAgIFAQYBAQEEAQECBgEFAQICAQEAAgEBAgMFAQIBAQECAgUBAgMBAQACAQECAgUBBgEBAQQBAQIGAQUBAgIBAQADAQECCgEBAAQBAQIKAQEABAEBAgoBAQAFAQIFBgECAAUBAQIKAQEAAwQBBQECAQEBAAYBAQIBBQEEAQACAQECAgUBBgEBAQQBAQIGAQUBAgIBAQACBAEFAQIBAQEABgEBAgEFAQQBAAMGAQICAwIGAQMDAgIGAQAEBgECAgMCBgEDAwICBgEABAYBAgIDAgYBAwMCAgYBAAQBAQIKAQEABAYBAgIDAgYBAwMCAgYBAAMEAQYBAQIABgECBQEEAQACBAEFAQIBAQEABgEBAgEFAQQBAAIEAQYBAQIABgECBQEEAQACAQECAQMCAgIGAQIGAQEAAgEBAgEDAgICBgECBgEBAAIBAQIBAwICAgYBAgYBAQADBgECAgMCBgEDAwICBgEAAwEBAgEDAgICBgECBgEBAAIHAQYBAQEACAEBBgEHAQACBAEGAQECAAYBAgUBBAEAAgcBBgEBAQAIAQEGAQcBAAIBAQICBQECAgYBAgMFAQICAQEAAgEBAgIFAQICBgECAwUBAgIBAQACAQECAgUBAgIGAQIDBQECAgEBAAIBAQIBAwICAgYBAgYBAQACAQECAgUBAgIGAQIDBQECAgEBAAMHAQAKBwEAAwcBBgEBAQAIAQEGAQcBAAMHAQAKBwEAAwEBAgMFAQIBAQECAgUBAgMBAQACAQECAwUBAgEBAQICBQECAwEBAAIBAQIDBQECAQEBAgIFAQIDAQEAAgEBAgIFAQICBgECAwUBAgIBAQACAQECAwUBAgEBAQICBQECAwEBABMHAQAKBwEAEwEBAgIFAQYBAQEEAQECBgEFAQICAQEAAgEBAgIFAQYBAQEEAQECBgEFAQICAQEAAgEBAgIFAQYBAQEEAQECBgEFAQICAQEAAgEBAgMFAQIBAQECAgUBAgMBAQACAQECAgUBBgEBAQQBAQIGAQUBAgIBAQAyBAEFAQIBAQEABgEBAgEFAQQBAAIEAQUBAgEBAQAGAQECAQUBBAEAAgQBBQECAQEBAAYBAQIBBQEEAQACAQECAgUBBgEBAQQBAQIGAQUBAgIBAQACBAEFAQIBAQEABgEBAgEFAQQBADIEAQYBAQIABgECBQEEAQACBAEGAQECAAYBAgUBBAEAAgQBBgEBAgAGAQIFAQQBAAIEAQUBAgEBAQAGAQECAQUBBAEAAgQBBgEBAgAGAQIFAQQBADIHAQYBAQEACAEBBgEHAQACBwEGAQEBAAgBAQYBBwEAAgcBBgEBAQAIAQEGAQcBAAIEAQYBAQIABgECBQEEAQACBwEGAQEBAAgBAQYBBwEAMwcBAAoHAQAEBwEACgcBAAQHAQAKBwEAAwcBBgEBAQAIAQEGAQcBAAMHAQAKBwEAZAcBAAoHAQD/AP8A/wD/AP8A/wD/AB4BBgAaAQYACgEGAAoBBgAKAQYAGgEGAAgBAgICBAICAgECAAgBBgAIAQICAgQCAgIBAgAGAQICAgQCAgIBAgAGAQICAgQCAgIBAgAGAQICAgQCAgIBAgAIAQYACAECAgIEAgICAQIABQEBAgQEAgMBAgMBAQAFAQICAgQCAgIBAgAFAQECBAQCAwECAwEBAAQBAQIEBAIDAQIDAQEABAEBAgQEAgMBAgMBAQAEAQECBAQCAwECAwEBAAUBAgICBAICAgECAAUBAQIEBAIDAQIDAQEAAwEBAgIDAgEBAgIBAQMCAgIBAQADAQECBAQCAwECAwEBAAMBAQICAwIBAQICAQEDAgICAQEAAgEBAgIDAgEBAgIBAQMCAgIBAQACAQECAgMCAQECAgEBAwICAgEBAAIBAQICAwIBAQICAQEDAgICAQEAAwEBAgQEAgMBAgMBAQADAQECAgMCAQECAgEBAwICAgEBAAIBAQIBAwECAgEBAwIBAQIEAQEAAgEBAgIDAgEBAgIBAQMCAgIBAQACAQECAQMBAgIBAQMCAQECBAEBAAIBAQIBAwECAgEBAwIBAQIEAQEAAgEBAgEDAQICAQEDAgEBAgQBAQACAQECAQMBAgIBAQMCAQECBAEBAAIBAQICAwIBAQICAQEDAgICAQEAAgEBAgEDAQICAQEDAgEBAgQBAQACAQECBAEBAgIBAQUBAgMBAQACAQECAQMBAgIBAQMCAQECBAEBAAIBAQIEAQECAgEBBQECAwEBAAIBAQIEAQECAgEBBQECAwEBAAIBAQIEAQECAgEBBQECAwEBAAIBAQIEAQECAgEBBQECAwEBAAIBAQIBAwECAgEBAwIBAQIEAQEAAgEBAgQBAQICAQEFAQIDAQEAAgEBAgMBAQUCAQEFAgIDAQEAAgEBAgQBAQICAQEFAQIDAQEAAgEBAgMFAQIBAQEFAgEBAgMBAQACAQECAwUBAQEFAgEBBQECAwEBAAIBAQIDBQEBAQUCAQEFAQIDAQEAAgEBAgMFAQEBBQIBAQUBAgMBAQACAQECBAEBAgIBAQUBAgMBAQACAQECAwUBAQEFAgEBBQECAwEBAAIBAQUBAgIBAQUBBgEBAQUBAgMFAQEBAAIBAQIDBQEBAQUCAQEFAQIDAQEAAgEBBQECAwUBAQEFAQYBAQECAgUBAQEAAgEBBQECAwEBBQEGAQEBAgMFAQEBAAIBAQUBAgMBAQUBBgEBAQIDBQEBAQACAQEFAQIDAQEFAQYBAQECAwUBAQEAAgEBAgMFAQEBBQIBAQUBAgMBAQACAQEFAQIDAQEFAQYBAQECAwUBAQEAAgEBBQICAQYBBQEGAQUBAgMFAgEBAAIBAQUBAgMBAQUBBgEBAQIDBQEBAQACAQEFAgIDBgEFAQYBAgIFAgEBAAIBAQUCAgIGAQUBBgECAwUCAQEAAgEBBQICAgYBBQEGAQIDBQIBAQACAQEFAgICBgEFAQYBAgMFAgEBAAIBAQUBAgMBAQUBBgEBAQIDBQEBAQACAQEFAgICBgEFAQYBAgMFAgEBAAIBAQYBBQMGAQIDBQMGAQEBAAIBAQUCAgIGAQUBBgECAwUCAQEAAgEBBgEFAwICBgECAQUDBgEBAQACAQEGAQUDAgEGAQICBQMGAQEBAAIBAQYBBQMCAQYBAgIFAwYBAQEAAgEBBgEFAwIBBgECAgUDBgEBAQACAQEFAgICBgEFAQYBAgMFAgEBAAIBAQYBBQMCAQYBAgIFAwYBAQEAAgQBBgEFBAICBQQGAQQBAAIBAQYBBQMCAQYBAgIFAwYBAQEAAgQBBgEFBAICBQQGAQQBAAIEAQYBBQQCAgUEBgEEAQACBAEGAQUEAgIFBAYBBAEAAgQBBgEFBAICBQQGAQQBAAIBAQYBBQMCAQYBAgIFAwYBAQEAAgQBBgEFBAICBQQGAQQBAAMEAQYBBQMBAgUDBgEEAQADBAEGAQUEAgIFBAYBBAEAAwQBBgEFAwECBQMGAQQBAAQEAQYBBQMBAgUDBgEEAQAEBAEGAQUDAQIFAwYBBAEABAQBBgEFAwECBQMGAQQBAAMEAQYBBQQCAgUEBgEEAQADBAEGAQUDAQIFAwYBBAEABQQBAQEGAQUEBgEBAQQBAAUEAQYBBQMBAgUDBgEEAQAFBAEBAQYBBQQGAQEBBAEABgQBAQEGAQUEBgEBAQQBAAYEAQEBBgEFBAYBAQEEAQAGBAEBAQYBBQQGAQEBBAEABQQBBgEFAwECBQMGAQQBAAUEAQEBBgEFBAYBAQEEAQAWBAEBAQYBBQQGAQEBBAEAGAUFBgEACgUFBgEACgUFBgEACAQBAQEGAQUEBgEBAQQBAAgFBQYBAD0FAQAPBQEADwUBAAwFBAABBgEADQUBAP8A/wD/AP8A/wD/AP8A/wCiAQMAbQEDAAsBAgIBBAIADQEDAA0BAwANAQMADQEDAB0BAwALAQICAQQCAAoBAQIBAwEBAwUGAAUBAgIBBAIACwECAgEEAgALAQICAQQCAAsBAgIBBAIADQEDAAsBAgIBBAIACgEBAgEDAQEDBQYABAEBAwECAQECAgcFAQADAQECAQMBAQMFBgAEAQECAQMBAQMFBgAEAQECAQMBAQMFBgAEAQECAQMBAQMFBgAFAQICAQQCAAoBAQIBAwEBAwUGAAQBAQMBAgEBAgIHBQEAAwEBAgEBAgMCAgIDAwICBQEAAgEBAwECAQECAgcFAQADAQEDAQIBAQICBwUBAAMBAQMBAgEBAgIHBQEAAwEBAwECAQECAgcFAQADAQECAQMBAQMFBgAEAQEDAQIBAQICBwUBAAMBAQIBAQIDAgICAwMCAgUBAAIBAQIBAQICBQUCAgMBAQABAQECAQECAwICAgMDAgIFAQACAQECAQECAwICAgMDAgIFAQACAQECAQECAwICAgMDAgIFAQACAQECAQECAwICAgMDAgIFAQACAQEDAQIBAQICBwUBAAMBAQIBAQIDAgICAwMCAgUBAAIBAQIBAQICBQUCAgMBAQABAQEFAQEBBQECBwUBAgEFAQEBAAEBAQIBAQICBQUCAgMBAQABAQECAQECAgUFAgIDAQEAAQEBAgEBAgIFBQICAwEBAAEBAQIBAQICBQUCAgMBAQABAQECAQECAwICAgMDAgIFAQACAQECAQECAgUFAgIDAQEAAQEBBQEBAQUBAgcFAQIBBQEBAQABAQEFAQEBBQICBwUBAQEAAgEBBQEBAQUBAgcFAQIBBQEBAQABAQEFAQEBBQECBwUBAgEFAQEBAAEBAQUBAQEFAQIHBQECAQUBAQEAAQEBBQEBAQUBAgcFAQIBBQEBAQABAQECAQECAgUFAgIDAQEAAQEBBQEBAQUBAgcFAQIBBQEBAQABAQEFAQEBBQICBwUBAQEAAgEBBgEBAQYBBQICAgUDBgEABAEBBQEBAQUCAgcFAQEBAAIBAQUBAQEFAgIHBQEBAQACAQEFAQEBBQICBwUBAQEAAgEBBQEBAQUCAgcFAQEBAAIBAQUBAQEFAQIHBQECAQUBAQEAAQEBBQEBAQUCAgcFAQEBAAIBAQYBAQEGAQUCAgIFAwYBAAQFAgEBBgEFBAICBQEABQEBBgEBAQYBBQICAgUDBgEABAEBBgEBAQYBBQICAgUDBgEABAEBBgEBAQYBBQICAgUDBgEABAEBBgEBAQYBBQICAgUDBgEABAEBBQEBAQUCAgcFAQEBAAIBAQYBAQEGAQUCAgIFAwYBAAQFAgEBBgEFBAICBQEABwEBBgIBAgUEAAUFAgEBBgEFBAICBQEABQUCAQEGAQUEAgIFAQAFBQIBAQYBBQQCAgUBAAUFAgEBBgEFBAICBQEABQEBBgEBAQYBBQICAgUDBgEABAUCAQEGAQUEAgIFAQAHAQEGAgECBQQABwEBBgEBAQACBQIBAQAIAQEGAgECBQQABwEBBgIBAgUEAAcBAQYCAQIFBAAHAQEGAgECBQQABQUCAQEGAQUEAgIFAQAHAQEGAgECBQQABwEBBgEBAQACBQIBAQAOBQEACQEBBgEBAQACBQIBAQAIAQEGAQEBAAIFAgEBAAgBAQYBAQEAAgUCAQEACAEBBgEBAQACBQIBAQAIAQEGAgECBQQABwEBBgEBAQACBQIBAQAOBQEAHwUBAA8FAQAPBQEADwUBAAkBAQYBAQEAAgUCAQEADgUBAG8FAQD/AP8A/wD/AP8A/wD/AJ4=","hair/long":"BQAAAABOTk7/jo6O/6ampv90dHT/AP8ABgEGABoBBgBYAQICAgMCAQECAQECAAgBBgAIAQICAgMCAQECAQECAFUBAQQBAgEBBgIBBAEBAQAFAQICAgMCAQECAQECAAUBAQQBAgEBBgIBBAEBAQBUAQMCAgMCAQECAQEDAAQBAQQBAgEBBgIBBAEBAQAEAQMCAgMCAQECAQEDAFMBAQQCAgEBBgIBBAIBAQADAQMCAgMCAQECAQEDAAMBAQQCAgEBBgIBBAIBAQBSAQQCAgMCAQECAQEEAAIBAQQCAgEBBgIBBAIBAQACAQQCAgMCAQECAQEEAAYBBgAKAQYACgEGABoBBgAGAQEEAgIBAQYCAQQCAQEAAgEEAgIDAgEBAgEBBAACAQEEAgIBAQYCAQQCAQEABAECAgIDAgEBAgEBAgAGAQICAgMCAQECAQECAAYBAgICAwIBAQIBAQIACAEGAAgBAgICAwIBAQIBAQIABAEEAgIDAgEBAgEBBAACAQEEAgIBAQYCAQQCAQEAAgEEAgIDAgEBAgEBBAADAQEEAQIBAQYCAQQBAQEABAEBBAECAQEGAgEEAQEBAAQBAQQBAgEBBgIBBAEBAQAFAQICAgMCAQECAQECAAUBAQQBAgEBBgIBBAEBAQADAQEEAgIBAQYCAQQCAQEAAgEEAgIDAgEBAgEBBAACAQEEAgIBAQYCAQQCAQEAAwEDAgIDAgEBAgEBAwAEAQMCAgMCAQECAQEDAAQBAwICAwIBAQIBAQMABAEBBAECAQEGAgEEAQEBAAQBAwICAwIBAQIBAQMAAwEGAwIBBgACAQEEAgIBAQYCAQQCAQEAAgEGAwIBBgACAQEEAgIBAQYCAQQCAQEAAgEBBAICAQEGAgEEAgEBAAIBAQQCAgEBBgIBBAIBAQADAQMCAgMCAQECAQEDAAMBAQQCAgEBBgIBBAIBAQACAQEEAgEBAAIBAgACAQEEAgEBAAIBBgMCAQYAAgEBBAIBAQACAQIAAgEBBAIBAQACAQQCAgMCAQECAQEEAAIBBAICAwIBAQIBAQQAAgEEAgIDAgEBAgEBBAACAQEEAgIBAQYCAQQCAQEAAgEEAgIDAgEBAgEBBAABAQQAAwEBAAQBAgIBAQEAAQEBBAIBAQACAQIAAgEBBAIBAQABAQQAAwEBAAQBAgIBAQEAAQEBBAICAQEGAgEEAgEBAAIBAQQCAgEBBgIBBAIBAQACAQEEAgIBAQYCAQQCAQEAAgEEAgIDAgEBAgEBBAACAQEEAgIBAQYCAQQCAQEAAQEBAgEEAQEBAAgBAQQBAgEBBQADAQEABAECAgEBAgIBBAEBAQAIAQEEAQIBAQEAAQEEAgIDAgEBAgEBBAACAQQCAgMCAQECAQEEAAIBBAICAwIBAQIBAQQAAgEBBAICAQEGAgEEAgEBAAIBBAICAwIBAQIBAQQAAQEDBAEBAQAGAQYCAQQBAQEACAEBBAECAQEEBAEBAQAGAQUAAQEBBAICAQEGAgEEAgEBAAIBAQQCAgEBBgIBBAIBAQACAQEEAgIBAQYCAQQCAQEAAgEEAgIDAgEBAgEBBAACAQEEAgIBAQYCAQQCAQEAAQEBAgEEAgEBAAYBAQQCAgEBBAQBAQEABgEGAgEEAgEBAAYBAQQCAgEBAQABAQYDAgEGAAIBBgMCAQYAAgEGAwIBBgACAQEEAgIBAQYCAQQCAQEAAgEGAwIBBgABAQQACAEFAgEEAgEBAAYBAQQCAgEBBQAIAQQAAQEBBAIBAQACAQIAAgEBBAIBAQACAQEEAgEBAAIBAgACAQEEAgEBAAIBAQQCAQEAAgECAAIBAQQCAQEAAgEGAwIBBgACAQEEAgEBAAIBAgACAQEEAgEBAAIBAgAKAQIAAQEEAAgBBAABAQIACgECAAEBBAADAQEABAECAgEBBQADAQEABAECAgEBBQADAQEABAECAgEBAQABAQEEAgEBAAIBAgACAQEEAgEBAAEBBAADAQEABAECAgEBAQARAQIACgECABEBAQIBBAEBAQAIAQEEAQIBAQICAQQBAQEACAEBBAECAQECAgEEAQEBAAgBAQQBAgEBBQADAQEABAECAgEBAgIBBAEBAQAIAQEEAQIBAQEAMAEDBAEBAQAGAQgEAQEBAAYBCAQBAQEABgEGAgEEAQEBAAgBAQQBAgEBBAQBAQEABgEFADABAQIBBAIBAQAGAQEEAgIBAQICAQQCAQEABgEBBAICAQECAgEEAgEBAAYBAQQCAgEBBAQBAQEABgEGAgEEAgEBAAYBAQQCAgEBAQAwAQQACAEIAAgBCAAIAQUCAQQCAQEABgEBBAICAQEFAAgBBAAxAQIACgECAAIBAgAKAQIAAgECAAoBAgABAQQACAEEAAEBAgAKAQIAYgECAAoBAgD/AP8A/wD/AJoBBgAaAQYACgEGAAoBBgAKAQYAGgEGAAgBAgIBAQEDAgICAQIACAEGAAgBAgIBAQEDAgICAQIABgECAgEBAQMCAgIBAgAGAQICAQEBAwICAgECAAYBAgIBAQEDAgICAQIACAEGAAgBAgIBAQEDAgICAQIABQEBBAECAQEGAgEEAQEBAAUBAgIBAQEDAgICAQIABQEBBAECAQEGAgEEAQEBAAQBAQQBAgEBBgIBBAEBAQAEAQEEAQIBAQYCAQQBAQEABAEBBAECAQEGAgEEAQEBAAUBAgIBAQEDAgICAQIABQEBBAECAQEGAgEEAQEBAAQBAwIBAQEDAgICAQMABAEBBAECAQEGAgEEAQEBAAQBAwIBAQEDAgICAQMABAEDAgEBAQMCAgIBAwAEAQMCAQEBAwICAgEDAAQBAwIBAQEDAgICAQMABAEBBAECAQEGAgEEAQEBAAQBAwIBAQEDAgICAQMAAwEBBAICAQEGAgEEAgEBAAMBAwIBAQEDAgICAQMAAwEBBAICAQEGAgEEAgEBAAIBAQQCAgEBBgIBBAIBAQACAQEEAgIBAQYCAQQCAQEAAgEBBAICAQEGAgEEAgEBAAMBAwIBAQEDAgICAQMAAwEBBAICAQEGAgEEAgEBAAIBBAIBAQEDAgICAQQAAgEBBAICAQEGAgEEAgEBAAIBBAIBAQEDAgICAQQAAgEEAgEBAQMCAgIBBAACAQQCAQEBAwICAgEEAAIBBAIBAQEDAgICAQQAAgEBBAICAQEGAgEEAgEBAAIBBAIBAQEDAgICAQQAAgEBBAICAQEGAgEEAgEBAAIBBAIBAQEDAgICAQQAAgEBBAICAQEGAgEEAgEBAAIBAQQCAgEBBgIBBAIBAQACAQEEAgIBAQYCAQQCAQEAAgEBBAICAQEGAgEEAgEBAAIBBAIBAQEDAgICAQQAAgEBBAICAQEGAgEEAgEBAAIBAQQBAQICAQEBAwICAgECBAEBAQACAQEEAgIBAQYCAQQCAQEAAgEBBAEBAgIBAQEDAgICAQIEAQEBAAIBAQQBAQICAQEBAwICAgECBAEBAQACAQEEAQECAgEBAQMCAgIBAgQBAQEAAgEBBAEBAgIBAQEDAgICAQIEAQEBAAIBAQQCAgEBBgIBBAIBAQACAQEEAQECAgEBAQMCAgIBAgQBAQEAAgECBAECAQEDAwECAwQBAQIAAgEBBAEBAgIBAQEDAgICAQIEAQEBAAIBAgQBAgEBAwMBAgMEAQECAAIBAgQBAgEBAwMBAgMEAQECAAIBAgQBAgEBAwMBAgMEAQECAAIBAgQBAgEBAwMBAgMEAQECAAIBAQQBAQICAQEBAwICAgECBAEBAQACAQIEAQIBAQMDAQIDBAEBAgACAQEEAgEBAwEBAQMBAQECAgEBBAIBAQACAQIEAQIBAQMDAQIDBAEBAgACAQEEAgEBAwEBAQMBAQECAgEBBAIBAQACAQEEAgEBAwEBAQMBAQECAgEBBAIBAQACAQEEAgEBAwEBAQMBAQECAgEBBAIBAQACAQEEAgEBAwEBAQMBAQECAgEBBAIBAQACAQIEAQIBAQMDAQIDBAEBAgACAQEEAgEBAwEBAQMBAQECAgEBBAIBAQACAQEEAQEBAgIBAQICAQEEAQIBAQEEAQEBAAIBAQQCAQEDAQEBAwEBAQICAQEEAgEBAAIBAQQBAQECAgEBAgIBAQQBAgEBAQQBAQEAAgEBBAEBAQICAQECAgEBBAECAQEBBAEBAQACAQEEAQEBAgIBAQICAQEEAQIBAQEEAQEBAAIBAQQBAQECAgEBAgIBAQQBAgEBAQQBAQEAAgEBBAIBAQMBAQEDAQEBAgIBAQQCAQEAAgEBBAEBAQICAQECAgEBBAECAQEBBAEBAQABAQECAQQBAQEEAQIBAQECAQQCAQEEAgECAAIBAQQBAQECAgEBAgIBAQQBAgEBAQQBAQEAAQEBAgEEAQEBBAECAQEBAgEEAgEBBAIBAgABAQECAQQBAQEEAQIBAQECAQQCAQEEAgECAAEBAQIBBAEBAQQBAgEBAQIBBAIBAQQCAQIAAQEBAgEEAQEBBAECAQEBAgEEAgEBBAIBAgACAQEEAQEBAgIBAQICAQEEAQIBAQEEAQEBAAEBAQIBBAEBAQQBAgEBAQIBBAIBAQQCAQIAAQEBAgEBAQQBAQEEAgEBBAMBAQQCAgEBAgIBBAEBAQQBAgEBAQIBBAIBAQQCAQIAAQEBAgEBAQQBAQEEAgEBBAMBAQQCAgEBAgIBAQEEAQEBBAIBAQQDAQEEAgIBAQICAQEBBAEBAQQCAQEEAwEBBAICAQECAgEBAQQBAQEEAgEBBAMBAQQCAgEBAgIBBAEBAQQBAgEBAQIBBAIBAQQCAQIAAQEBAgEBAQQBAQEEAgEBBAMBAQQCAgEBAgICBAEBAQQDAQEEAwEBBAECAQECAgEBAQQBAQEEAgEBBAMBAQQCAgEBAgICBAEBAQQDAQEEAwEBBAECAQECAgIEAQEBBAMBAQQDAQEEAQIBAQICAgQBAQEEAwEBBAMBAQQBAgEBAgICBAEBAQQDAQEEAwEBBAECAQECAgEBAQQBAQEEAgEBBAMBAQQCAgEBAgICBAEBAQQDAQEEAwEBBAECAQECAgEEAQICAQECAwEBBAECBAECAgIEAQEBBAMBAQQDAQEEAQIBAQICAQQBAgIBAQIDAQEEAQIEAQICAQQBAgIBAQIDAQEEAQIEAQICAQQBAgIBAQIDAQEEAQIEAQICAQQBAgIBAQIDAQEEAQIEAQICAgQBAQEEAwEBBAMBAQQBAgEBAgIBBAECAgEBAgMBAQQBAgQBAQABAQMECAEDAAEBAQIBBAECAgEBAgMBAQQBAgQBAQABAQMECAEDAAEBBAQIAQgECAEIBAgBBQIBBAECAgEBAgMBAQQBAgQBBQQIAQQABAEIAAUBAwQIAQMABQEIAAUBAQACAQgAAgEBAAIBAQACAQgAAgEBAAIBAQACAQgAAgEBAAIBAwQIAQMAAgEBAAIBCAACAQEAFQEIABgBCAAIAQgACAEIAAgBCAAIAQgA/wD/AP8A/wD/AP8A/wChAQYAagEGAAgBAgIBAQEDAgICAQIACAEGAAoBBgAKAQYACgEGABoBBgAIAQICAQEBAwICAgECAAUBAQQBAgEBBgIBBAEBAQAFAQICAQEBAwICAgECAAYBAgIBAQEDAgICAQIABgECAgEBAQMCAgIBAgAGAQICAQEBAwICAgECAAgBBgAIAQICAQEBAwICAgECAAUBAQQBAgEBBgIBBAEBAQAEAQMCAQEBAwICAgEDAAQBAQQBAgEBBgIBBAEBAQAEAQEEAQIBAQYCAQQBAQEABAEBBAECAQEGAgEEAQEBAAQBAQQBAgEBBgIBBAEBAQAFAQICAQEBAwICAgECAAUBAQQBAgEBBgIBBAEBAQAEAQMCAQEBAwICAgEDAAMBAQQCAgEBBgIBBAIBAQADAQMCAQEBAwICAgEDAAQBAwIBAQEDAgICAQMABAEDAgEBAQMCAgIBAwAEAQMCAQEBAwICAgEDAAQBAQQBAgEBBgIBBAEBAQAEAQMCAQEBAwICAgEDAAMBAQQCAgEBBgIBBAIBAQACAQEEAQECAgEDAwICAQQAAgEBBAICAQEGAgEEAgEBAAIBAQQCAgEBBgIBBAIBAQACAQEEAgIBAQYCAQQCAQEAAgEBBAICAQEGAgEEAgEBAAMBAwIBAQEDAgICAQMAAwEBBAICAQEGAgEEAgEBAAIBAQQBAQICAQMDAgIBBAACAQICAgEGAgEEAgEBAAIBAQQBAQICAQMDAgIBBAACAQEEAQECAgEDAwICAQQAAgEBBAEBAgIBAwMCAgEEAAIBAQQBAQICAQMDAgIBBAACAQEEAgIBAQYCAQQCAQEAAgEBBAEBAgIBAwMCAgEEAAIBAgICAQYCAQQCAQEAAgEBBAECAQEBAgEDAwICAQQAAgECAgIBBgIBBAIBAQACAQICAgEGAgEEAgEBAAIBAgICAQYCAQQCAQEAAgECAgIBBgIBBAIBAQACAQEEAQECAgEDAwICAQQAAgECAgIBBgIBBAIBAQACAQEEAQIBAQECAQMDAgIBBAACAQEEAQEBAgIBBQIBBAIBAQACAQEEAQIBAQECAQMDAgIBBAACAQEEAQIBAQECAQMDAgIBBAACAQEEAQIBAQECAQMDAgIBBAACAQEEAQIBAQECAQMDAgIBBAACAQICAgEGAgEEAgEBAAIBAQQBAgEBAQIBAwMCAgEEAAIBAQQBAQECAgEFAgEEAgEBAAIBAgQBAQMDAgICAQMAAwEBBAEBAQICAQUCAQQCAQEAAgEBBAEBAQICAQUCAQQCAQEAAgEBBAEBAQICAQUCAQQCAQEAAgEBBAEBAQICAQUCAQQCAQEAAgEBBAECAQEBAgEDAwICAQQAAgEBBAEBAQICAQUCAQQCAQEAAgECBAEBAwMCAgIBAwADAQEEAgEBAwIEAwEBAAYBAgQBAQMDAgICAQMAAwECBAEBAwMCAgIBAwADAQIEAQEDAwICAgEDAAMBAgQBAQMDAgICAQMAAwEBBAEBAQICAQUCAQQCAQEAAgECBAEBAwMCAgIBAwADAQEEAgEBAwIEAwEBAAYBAQIBAQEDAQQDAQIABwEBBAIBAQMCBAMBAQAGAQEEAgEBAwIEAwEBAAYBAQQCAQEDAgQDAQEABgEBBAIBAQMCBAMBAQAGAQIEAQEDAwICAgEDAAMBAQQCAQEDAgQDAQEABgEBAgEBAQMBBAMBAgAHAQECAQEBBAEBAwQBAAgBAQIBAQEDAQQDAQIABwEBAgEBAQMBBAMBAgAHAQECAQEBAwEEAwECAAcBAQIBAQEDAQQDAQIABwEBBAIBAQMCBAMBAQAGAQECAQEBAwEEAwECAAcBAQIBAQEEAQEDBAEABwEBAgEBAQIBAQEAAQQBAQIACAEBAgEBAQQBAQMEAQAHAQICAQEBBAEBAwQBAAcBAgIBAQEEAQEDBAEABwECAgEBAQQBAQMEAQAHAQICAQEBAwEEAwECAAYBAgIBAQEEAQEDBAEABwEBAgEBAQIBAQEAAQQBAQIABwEBAgEBAQQCAAEEAQEBAAgBAQIBAQECAQEBAAEEAQECAAcBAQIBAQECAQEBAAEEAQECAAcBAQIBAQECAQEBAAEEAQECAAcBAQIBAQECAQEBAAEEAQECAAcBAgIBAQEEAQEDBAEABwEBAgEBAQIBAQEAAQQBAQIABwEBAgEBAQQCAAEEAQEBBAEABwEBAgIBAQQBAQEACgEBAgEBAQQCAAEEAQEBBAEABwEBAgEBAQQCAAEEAQEBAAgBAQIBAQEEAgABBAEBAQAIAQECAQEBBAIAAQQBAQEACAEBAgEBAQIBAQEAAQQBAQIABwEBAgEBAQQCAAEEAQEBAAgBAQICAQEEAQEBAAsBBAALAQECAgEBBAEBAQAKAQECAgEBBAEBAQAKAQECAgEBBAEBAQAKAQECAgEBBAEBAQAKAQECAQEBBAIAAQQBAQEACAEBAgIBAQQBAQEACwEEABwBBAAMAQQADAEEAAwBBAALAQECAgEBBAEBAQALAQQAbAEEAP8A/wD/AP8A/wAf","hair/long_bangs":"CQAAAABlZWX/hISE/3R0dP9UVFT/mpqa/5KSkv82Njb/Jycn/wD/AAYBBgAaAQYAWAECAgYBAgAIAQYACAECAgYBAgBVAQECCQMBAQEABQECAgYBAgAFAQECCQMBAQEAVAMBAgoDAQAEAQECCQMBAQEABAMBAgoDAQBTBAECAQUBAgoEAQADAwECCgMBAAMEAQIBBQECCgQBAFIEAQICAwEFAQIGBgIEAQACBAECAQUBAgoEAQACBAECAgMBBQECBgYCBAEABgEGAAoBBgAKAQYAGgEGAAYEAQICBAECAQUDBgEFAgIBAQEEAQACBAECAgMBBQECBgYCBAEAAgQBAgIEAQIBBQMGAQUCAgEBAQQBAAQBAgIGAQIABgECAgYBAgAGAQICBgECAAgBBgAIAQICBgECAAQEAQMBAgEEAQMBAgYDAQEBBAEAAgQBAgIEAQIBBQMGAQUCAgEBAQQBAAIEAQMBAgEEAQMBAgYDAQEBBAEAAwEBAgkDAQEBAAQBAQIJAwEBAQAEAQECCQMBAQEABQECAgYBAgAFAQECCQMBAQEAAgQCAwEEAQABBAEDBgECBAIAAQQBAwECAQQBAwECBgMBAQEEAQABBAIDAQQBAAEEAQMGAQIEAgACAwECCgMBAAQDAQIKAwEABAMBAgoDAQAEAQECCQMBAQEABAMBAgoDAQACBAIBAQQBAAEEAgEGBwEEBAMBBAEAAQQBAwYBAgQEAQEEAQABBAIBBgcBBAIAAQQBAgEFAQIKBAEAAgQBAgEFAQIKBAEAAgQBAgEFAQIKBAEAAwMBAgoDAQADBAECAQUBAgoEAQABBwEEAgcBAAIEBQcBAQEHAQgBBwEEAgEBBAEAAQQCAQYHAQQFBwEAAgQFBwEBAQcBCAEHAQABBAECAgMBBQECBgYCBAEAAgQBAgIDAQUBAgYGAgQBAAIEAQICAwEFAQIGBgIEAQACBAECAQUBAgoEAQACBAECAgMBBQECBgYCBAEAAQcBBAEIAgAICAIEAgcBBAIHAQACBAUHAQEBBwEIAQcCBAEIAgAICAIEAgABBAECAgQBAgEFAwYBBQICAQEBBAEAAgQBAgIEAQIBBQMGAQUCAgEBAQQBAAIEAQICBAECAQUDBgEFAgIBAQEEAQACBAECAgMBBQECBgYCBAEAAgQBAgIEAQIBBQMGAQUCAgEBAQQBAAEHAQQBBwEACQgBBwEEAQcCBAEIAgAICAIEAgcBBAIIAQAJBwEEAgABBAEDAQIBBAEDAQIGAwEBAQQBAAIEAQMBAgEEAQMBAgYDAQEBBAEAAgQBAwECAQQBAwECBgMBAQEEAQACBAECAgQBAgEFAwYBBQICAQEBBAEAAgQBAwECAQQBAwECBgMBAQEEAQABBwEEAgAKBAIHAgQBBwEACggBBAEHAQABBwEEAQAKBAIHAQQCAwEEAQABBAEDBgECBAQDAQQBAAEEAQMGAQIEBAMBBAEAAQQBAwYBAgQCAAEEAQMBAgEEAQMBAgYDAQEBBAEAAQQCAwEEAQABBAEDBgECBAQHAgAIBwIEAQcCBAIACgQCBwEAAQgBBAEHAQAIBwIEAQcBBAIBAQQBAAEEAgEGBwEEBAEBBAEAAQQCAQYHAQQEAQEEAQABBAIBBgcBBAQDAQQBAAEEAQMGAQIEBAEBBAEAAQQCAQYHAQQCBwMACgcCAAEHAQQBBwIACAcCBAEHAQABCAEHAQAKBwQEAgcBAAIEBQcBAQEHAQgBBwIEAgcBAAIEBQcBAQEHAQgBBwIEAgcBAAIEBQcBAQEHAQgBBwEEAgEBBAEAAQQCAQYHAQQCBwEEAgcBAAIEBQcBAQEHAQgBBwEIAQcBAAwHAQABCAEHAQgBAAoIAQcBCAEAAQgBAAwHAQgBBwEEAQgCAAgIAgQCBwEEAQgCAAgIAgQCBwEEAQgCAAgIAgQCBwEEAgcBAAIEBQcBAQEHAQgBBwIEAQgCAAgIAgQCCAEHAQAMCAEAAQgBBwEIAQAKCAEHAQgBAAEIAQAMBwEIAQcBBAEHAQAKCAEEAQcCBAEHAQAKCAEEAQcCBAEHAQAKCAEEAQcCBAEIAgAICAIEAgcBBAEHAQAKCAEEAQcBCAIADAgBAAEIAQcBCAEACggDAA4IAgcBBAIACgQCBwIEAgAKBAIHAgQCAAoEAgcCBAEHAQAKCAEEAQcCBAIACgQCBwEAEQgBAAwIAQARBwEEAQcBAAoHAQQBBwIEAQcBAAoHAQQBBwIEAQcBAAoHAQQBBwIEAgAKBAIHAgQBBwEACgcBBAEHAQAwCAEHAQgBAAoIAQcBCAIHAQgBAAoIAQcBCAIHAQgBAAoIAQcBCAEHAQQBBwEACgcBBAEHAQgBBwEIAQAKCAEHAQgBADAIAQcBCAEACggBBwEIAgcBCAEACggBBwEIAgcBCAEACggBBwEIAgcBCAEACggBBwEIAgcBCAEACggBBwEIAQAwCAEHAQgBAAoIAgcBCAEHAQgBAAoIAgcBCAEHAQgBAAoIAgcBCAEHAQgBAAoIAQcBCAIHAQgBAAoIAgcBADEIAgALCAEAAggBAAsIAgACCAEADAgBAAEIAQcBCAEACggCBwEAAQgBAAwIAQBiCAEADAgBAEwIAQA/CAEA/wD/AP8ADAEGABoBBgAKAQYACgEGAAoBBgAaAQYACAECAgYBAgAIAQYACAECAgYBAgAGAQICBgECAAYBAgIGAQIABgECAgYBAgAIAQYACAECAgYBAgAFAQECCQMBAQEABQECAgYBAgAFAQECCQMBAQEABAEBAgkDAQEBAAQBAQIJAwEBAQAEAQECCQMBAQEABQECAgYBAgAFAQECCQMBAQEABAIMAAQBAQIJAwEBAQAEAgwABAIMAAQCDAAEAgwABAEBAgkDAQEBAAQCDAADBAECAQUBAgoEAQADAgwAAwQBAgEFAQIKBAEAAgQBAgEFAQIKBAEAAgQBAgEFAQIKBAEAAgQBAgEFAQIKBAEAAwIMAAMEAQIBBQECCgQBAAIEAQICAwEFAQIGBgIEAQACBAECAQUBAgoEAQACBAECAgMBBQECBgYCBAEAAgQBAgIDAQUBAgYGAgQBAAIEAQICAwEFAQIGBgIEAQACBAECAgMBBQECBgYCBAEAAgQBAgEFAQIKBAEAAgQBAgIDAQUBAgYGAgQBAAIEAQICBAECAQUDBgEFAgIBAwEEAQACBAECAgMBBQECBgYCBAEAAgQBAgIEAQIBBQMGAQUCAgEDAQQBAAIEAQICBAECAQUDBgEFAgIBAwEEAQACBAECAgQBAgEFAwYBBQICAQMBBAEAAgQBAgIEAQIBBQMGAQUCAgEDAQQBAAIEAQICAwEFAQIGBgIEAQACBAECAgQBAgEFAwYBBQICAQMBBAEAAgQBAgEDAQEBAwECBgMCBAEAAgQBAgIEAQIBBQMGAQUCAgEDAQQBAAIEAQIBAwEBAQMBAgYDAgQBAAIEAQIBAwEBAQMBAgYDAgQBAAIEAQIBAwEBAQMBAgYDAgQBAAIEAQIBAwEBAQMBAgYDAgQBAAIEAQICBAECAQUDBgEFAgIBAwEEAQACBAECAQMBAQEDAQIGAwIEAQACBAECAQMLBAEAAgQBAgEDAQEBAwECBgMCBAEAAgQBAgEDCwQBAAIEAQIBAwsEAQACBAECAQMLBAEAAgQBAgEDCwQBAAIEAQIBAwEBAQMBAgYDAgQBAAIEAQIBAwsEAQABBwEDAQEBAwEBAQMJAQEHAQABBAECAQMLBAEAAQcBAwEBAQMBAQEDCQEBBwIDAQEBAwEBAQMJAQEHAgMBAQEDAQEBAwkBAQcCAwEBAQMBAQEDCQEBBwEAAQQBAgEDCwQBAAEHAQMBAQEDAQEBAwkBAQcCAQIDAQEBAwkBAQcCAwEBAQMBAQEDCQEBBwIBAgMBAQEDCQEBBwIBAgMBAQEDCQEBBwIBAgMBAQEDCQEBBwIBAgMBAQEDCQEBBwIDAQEBAwEBAQMJAQEHAgECAwEBAQMJAQEHAgEEAwEBAQMGAQEEAQcCAQIDAQEBAwkBAQcCAQQDAQEBAwYBAQQBBwIBBAMBAQEDBgEBBAEHAgEEAwEBAQMGAQEEAQcCAQQDAQEBAwYBAQQBBwIBAgMBAQEDCQEBBwIBBAMBAQEDBgEBBAEHAQQCAQMDAQEBAwYEAgABBwEBBAMBAQEDBgEBBAEHAQABBwEEAQEDAwEBAQMGAQEEAQcBBAEBAwMBAQEDBgEBBAEHAgQBAQMDAQEBAwYBAQQBBwIEAQEDAwEBAQMGAQEEAQcCAQQDAQEBAwYBAQQBBwIEAQEDAwEBAQMGAQEEAQcCBAEBBQMFBAMHAgQBAQMDAQEBAwYBAQQBBwEAAQcBBAEBBQMFAQEEAgcBBAEBBQMFAQEEAgcCBAEBBQMFAQEEAgcCBAEBBQMFAQEEAgcCBAEBAwMBAQEDBgEBBAEHAgQBAQUDBQEBBAIHAgQCAQkEAQcBAAIHAQQBAQUDBQEBBAIHAQACBwEEAQEGAwEBAwQBBwMEAQEGAwEBAwQBBwQEAQEGAwEBAwQBBwQEAQEGAwEBAwQBBwMEAQEFAwUBAQQCBwMEAQEGAwEBAwQBBwIIAQQDAQgHAQgBAAMHAQQBAQYDAQEDBAEHAQADCAEEAgEIBAEHAQgBAAEIAQQCAQgEAQcBCAEAAggBBAIBCAQBBwEIAQACCAEEAgEIBAEHAQgBAAIHAQQBAQYDAQEDBAEHAQACCAEEAgEIBAEHAQgBAAMHAQQCAQYEAQcBAAQIAQQCAQgEAQcBCAEABAcBBAIBBgQCBwEAAggBBwEEAgEGBAIHAQgBAAIIAQcBBAIBBgQCBwEIAQACCAEHAQQCAQYEAgcBCAEAAggBBAIBCAQBBwEIAQACCAEHAQQCAQYEAgcBCAEAAggBBwEECQcBAAUHAQQCAQYEAgcBAAUIAQcBBAgHAQAECAEHAQQIBwEABQgBBwEECAcBAAUIAQcBBAgHAQAFBwEEAgEGBAIHAQAECAEHAQQIBwEABwgHAAcIAQcBBAgHAQAICAgABgcBCAgHAQAGBwEICAcBAAUIAQcBCAgHAQAFCAEHAQQIBwEABgcBCAgHAQAXCAgASAgIAP8A/wD/AP8A/wD/ALABBgBqAQYACAECAgYBAgAIAQYACgEGAAoBBgAKAQYAGgEGAAgBAgIGAQIABQEBAgkDAQEBAAUBAgIGAQIABgECAgYBAgAGAQICBgECAAYBAgIGAQIACAEGAAgBAgIGAQIABQEBAgkDAQEBAAMDAQIMAAQBAQIJAwEBAQAEAQECCQMBAQEABAEBAgkDAQEBAAQBAQIJAwEBAQAFAQICBgECAAUBAQIJAwEBAQADAwECDAADBAECAQUBAgEBAQIIBAEAAgMBAgwAAwMBAgwAAwMBAgwAAwMBAgwABAEBAgkDAQEBAAMDAQIMAAMEAQIBBQECAQEBAggEAQACBAECAwQBAgYGAgQBAAIEAQIBBQECAQEBAggEAQACBAECAQUBAgEBAQIIBAEAAgQBAgEFAQIBAQECCAQBAAIEAQIBBQECAQEBAggEAQACAwECDAADBAECAQUBAgEBAQIIBAEAAgQBAgMEAQIGBgIEAQABBAEBAQIBAwECAgMBBQIGAQUCAgEDAQQBAAIEAQIDBAECBgYCBAEAAgQBAgMEAQIGBgIEAQACBAECAwQBAgYGAgQBAAIEAQIDBAECBgYCBAEAAgQBAgEFAQIBAQECCAQBAAIEAQIDBAECBgYCBAEAAQQBAQECAQMBAgIDAQUCBgEFAgIBAwEEAQABBAEBAQMDAgQEAQICAwIEAQABBAEBAQIBAwECAgMBBQIGAQUCAgEDAQQBAAEEAQEBAgEDAQICAwEFAgYBBQICAQMBBAEAAQQBAQECAQMBAgIDAQUCBgEFAgIBAwEEAQABBAEBAQIBAwECAgMBBQIGAQUCAgEDAQQBAAIEAQIDBAECBgYCBAEAAQQBAQECAQMBAgIDAQUCBgEFAgIBAwEEAQABBAEBAQMDAgQEAQICAwIEAQABBAEBAQMHCAEEAQMBAQEDAQQBAAEEAQEBAwMCBAQBAgIDAgQBAAEEAQEBAwMCBAQBAgIDAgQBAAEEAQEBAwMCBAQBAgIDAgQBAAEEAQEBAwMCBAQBAgIDAgQBAAEEAQEBAgEDAQICAwEFAgYBBQICAQMBBAEAAQQBAQEDAwIEBAECAgMCBAEAAQQBAQIDBggBBAEDAQEBAwEEAQcBAQEEAQEBAwUBAQACBwEBAgQBAAEEAQECAwUBAQgBBAEDAQEBAwEEAQABBAEBAQMHCAEEAQMBAQEDAQQBAAEEAQEBAwcIAQQBAwEBAQMBBAEAAQQBAQEDBwgBBAEDAQEBAwEEAQABBAEBAQMDAgQEAQICAwIEAQABBAEBAQMHCAEEAQMBAQEDAQQBBwEBAQQBAQIDBAEBAAIHAQECBAEHAQEBBAIBAQMDAQEEAQADBAEHAwEBBAEBAgMDAQIAAgcBAQIEAQcBAQEEAQEBAwUBAQACBwEBAgQBBwEBAQQBAQEDBQEBAAIHAQECBAEHAQEBBAEBAQMFAQEAAgcBAQIEAQABBAEBAQMHCAEEAQMBAQEDAQQBBwEBAQQBAQEDBQEBAAIHAQECBAEHAQEBBAIBBQQBAAMEAQcDBAQBAwQBBwEABgcBAQEEAgEFBAEAAwQBBwMBAQQCAQEDAwEBBAEAAwQBBwMBAQQCAQEDAwEBBAEAAwQBBwMBAQQCAQEDAwEBBAEAAwQBBwMBAQQBAQEDBQEBAAIHAQECBAEHAQEBBAIBAQMDAQEEAQADBAEHAwQEAQMEAQcBAAYHAQQIBwEABgcBBAQBAwQBBwEABgcBBAQBAwQBBwEABgcBBAQBAwQBBwEABgcBBAQBAwQBBwEABgcBAQEEAgEBAwMBAQQBAAMEAQcDBAQBAwQBBwEABggBBAYIAQAIBwEEBwcBAAcIAQQHBwEABwcBBAgHAQAGBwEECAcBAAYHAQQIBwEABgcBBAQBAwQBBwEABgcBBAgHAQAGCAEEBQgBAAkIAQQGBwEACAgBBwEEBQgBAAgHAQQHBwEABwcBBAcHAQAHBwEEBwcBAAcHAQQIBwEABgcBBAcHAQAHCAEEBAgBAAoIAQQFBwEACggBBwEEAwcBCAEACAgBBAYHAQAICAEEBgcBAAgIAQQGBwEACAcBBAcHAQAHCAEEBgcBAAgIAQcBBAIHAggBAAkIAQcBBAMHAQAMCAEHAQQCCAEACQgBBAUHAQAJCAEEBQcBAAkIAQQFBwEACQgBBAYHAQAICAEEBQcBAAoIBQALCAEHBAANCAMACggBBwEEAwcBAAoIAQcBBAMHAQAKCAEHAQQDBwEACggBBAUHAQAJCAEHAQQDBwEAOwgBBwQACwgBBwQACwgBBwQACggBBwEEAwcBAAsIAQcEAGsIAQcEAP8A/wD/AP8Ang==","hair/long_waves":"CAAAAABISEj/SUlJ/1lZWf+enp7/gICA/5aWlv9oaGj/AP8ABgEGABoBBgBYAQICAQMDBAIBAgAIAQYACAECAgEDAwQCAQIAVQEBAwICAQUCBgEHAgMCAQEABQECAgEDAwQCAQIABQEBAwICAQUCBgEHAgMCAQEAVAEBBQICAQMDBAIGAgEBAAQBAQMCAgEFAgYBBwIDAgEBAAQBAQUCAgEDAwQCBgIBAQBTAQEFAQMCAgEFAgYBBwIDAwEBAAMBAQUCAgEDAwQCBgIBAQADAQEFAQMCAgEFAgYBBwIDAwEBAFIBAQMBBQICAQMDBAIGAwEBAAIBAQUBAwICAQUCBgEHAgMDAQEAAgEBAwEFAgIBAwMEAgYDAQEABgEGAAoBBgAKAQYAGgEGAAYBAQUBAwICAQUCBgEHAgMDAQEAAgEBAwEFAgIBAwMEAgYDAQEAAgEBBQEDAgIBBQIGAQcCAwMBAQAEAQICAQMDBAIBAgAGAQICAQMDBAIBAgAGAQICAQMDBAIBAgAIAQYACAECAgEDAwQCAQIABAEBBwEFAgIBAQEDAgQCBgMBAQACAQEFAQMCAgEFAgYBBwIDAwEBAAIBAQcBBQICAQEBAwIEAgYDAQEAAwEBAwICAQUCBgEHAgMCAQEABAEBAwICAQUCBgEHAgMCAQEABAEBAwICAQUCBgEHAgMCAQEABQECAgEDAwQCAQIABQEBAwICAQUCBgEHAgMCAQEAAgEBBgEFAQMCAQEAAQEBBgEHAgMCBgEFAQEBAAEBAQcBBQICAQEBAwIEAgYDAQEAAQEBBgEFAQMCAQEAAQEBBgEHAgMCBgEFAQEBAAIBAQUCAgEDAwQCBgIBAQAEAQEFAgIBAwMEAgYCAQEABAEBBQICAQMDBAIGAgEBAAQBAQMCAgEFAgYBBwIDAgEBAAQBAQUCAgEDAwQCBgIBAQACAQEGAQMBAQIAAwEBAAEBAwMBBQEBAgYBBQEDAgEBAAEBAQYBBwIDAgYBBQEBAgYBAwEBAgADAQEAAQEDAwEFAQEBAAEBAQUBAwICAQUCBgEHAgMDAQEAAgEBBQEDAgIBBQIGAQcCAwMBAQACAQEFAQMCAgEFAgYBBwIDAwEBAAMBAQUCAgEDAwQCBgIBAQADAQEFAQMCAgEFAgYBBwIDAwEBAAEBAQMBBwEFAQEBAAYBAQUBAQEDAQECBgEDAQECAAMBAQABAQMDAQUBAQIDAQcBBQEBAQAGAQEFAQEBAwEBAQABAQEDAQUCAgEDAwQCBgMBAQACAQEDAQUCAgEDAwQCBgMBAQACAQEDAQUCAgEDAwQCBgMBAQACAQEFAQMCAgEFAgYBBwIDAwEBAAIBAQMBBQICAQMDBAIGAwEBAAEBAQYBBQIBAQAGAQEFAgYBAQIDAQcBBQEBAQAGAQEFAQEBAwEBAgYBBQIBAQAGAQEFAgYBAQEAAQEBBQEDAgIBBQIGAQcCAwMBAQACAQEFAQMCAgEFAgYBBwIDAwEBAAIBAQUBAwICAQUCBgEHAgMDAQEAAgEBAwEFAgIBAwMEAgYDAQEAAgEBBQEDAgIBBQIGAQcCAwMBAQABAQEGAQUCAAgFAgYBAQIGAQUCAQEABgEBBQIGAQECBgEFAgAIBQIGAQEBAAEBAQcBBQICAQEBAwIEAgYDAQEAAgEBBwEFAgIBAQEDAgQCBgMBAQACAQEHAQUCAgEBAQMCBAIGAwEBAAIBAQUBAwICAQUCBgEHAgMDAQEAAgEBBwEFAgIBAQEDAgQCBgMBAQABAQEGAQUCAQEABgEBBQIGAQECBgEFAgAIBQIGAQECBgEFAgEBAAYBAQUCBgEBAgYBBQEDAgEDBgEHAgMCBgEFAQECBgEFAQMCAQMGAQcCAwIGAQUBAQIGAQUBAwIBAwYBBwIDAgYBBQEBAQABAQEHAQUCAgEBAQMCBAIGAwEBAAEBAQYBBQEDAgEDBgEHAgMCBgEFAQECBgEFAQEBAAgBAQUBBgEBAgYBBQIBAQAGAQEFAgYBAQIGAQUBAQEACAEBBQEGAQECBgEDAQEEAAEBBQMBBQEBAgYBAwEBBAABAQUDAQUBAQIGAQMBAQQAAQEFAwEFAQECBgEFAQMCAQEAAQEBBgEHAgMCBgEFAQECBgEDAQEEAAEBBQMBBQEBAQABAQIACgECAAEBAQYBBQEBAQAIAQEFAQYBAQEAAQECAAoBAgABAQEDAQcBBQEBAQAGAQEFAQEBAwEBAgMBBwEFAQEBAAYBAQUBAQEDAQECAwEHAQUBAQEABgEBBQEBAQMBAQIGAQMBAQIAAQEBAAEBAQABAQMDAQUBAQIDAQcBBQEBAQAGAQEFAQEBAwEBAQARAQIACgECABEBAQYBBQIBAQAGAQEFAgYBAQIGAQUCAQEABgEBBQIGAQECBgEFAgEBAAYBAQUCBgEBAgMBBwEFAQEBAAYBAQUBAQEDAQECBgEFAgEBAAYBAQUCBgEBAQAwAQEGAQUCAAgFAgYBAQIGAQUCAAgFAgYBAQIGAQUCAAgFAgYBAQIGAQUCAQEABgEBBQIGAQECBgEFAgAIBQIGAQEBADABAQYBBQIBAQAGAQEFAgYBAQIGAQUCAQEABgEBBQIGAQECBgEFAgEBAAYBAQUCBgEBAgYBBQIACAUCBgEBAgYBBQIBAQAGAQEFAgYBAQEAMAEBBgEFAQEBAAgBAQUBBgEBAgYBBQEBAQAIAQEFAQYBAQIGAQUBAQEACAEBBQEGAQECBgEFAgEBAAYBAQUCBgEBAgYBBQEBAQAIAQEFAQYBAQEAMQECAAoBAgACAQIACgECAAIBAgAKAQIAAQEBBgEFAQEBAAgBAQUBBgEBAQABAQIACgECAGIBAgAKAQIA/wD/AP8A/wD/ABsBBgAaAQYACgEGAAoBBgAKAQYAGgEGAAgBAgQCAwMCAQECAAgBBgAIAQIEAgMDAgEBAgAGAQIEAgMDAgEBAgAGAQIEAgMDAgEBAgAGAQIEAgMDAgEBAgAIAQYACAECBAIDAwIBAQIABQEBAwIHAgYBBQICAQMCAQEABQECBAIDAwIBAQIABQEBAwIHAgYBBQICAQMCAQEABAEBAwIHAgYBBQICAQMCAQEABAEBAwIHAgYBBQICAQMCAQEABAEBAwIHAgYBBQICAQMCAQEABQECBAIDAwIBAQIABQEBAwIHAgYBBQICAQMCAQEABAEBBgIEAgMDAgEFAgEBAAQBAQMCBwIGAQUCAgEDAgEBAAQBAQYCBAIDAwIBBQIBAQAEAQEGAgQCAwMCAQUCAQEABAEBBgIEAgMDAgEFAgEBAAQBAQYCBAIDAwIBBQIBAQAEAQEDAgcCBgEFAgIBAwIBAQAEAQEGAgQCAwMCAQUCAQEAAwEBAwMHAgYBBQICAQMCBQEBAQADAQEGAgQCAwMCAQUCAQEAAwEBAwMHAgYBBQICAQMCBQEBAQACAQEDAwcCBgEFAgIBAwIFAQEBAAIBAQMDBwIGAQUCAgEDAgUBAQEAAgEBAwMHAgYBBQICAQMCBQEBAQADAQEGAgQCAwMCAQUCAQEAAwEBAwMHAgYBBQICAQMCBQEBAQACAQEGAwQCAwMCAQUCAwECAQACAQEDAwcCBgEFAgIBAwIFAQEBAAIBAQYDBAIDAwIBBQIDAQIBAAIBAQYDBAIDAwIBBQIDAQIBAAIBAQYDBAIDAwIBBQIDAQIBAAIBAQYDBAIDAwIBBQIDAQIBAAIBAQMDBwIGAQUCAgEDAgUBAQEAAgEBBgMEAgMDAgEFAgMBAgEAAgEBAwMHAgYBBQICAQMCBQECAQACAQEGAwQCAwMCAQUCAwECAQACAQEDAwcCBgEFAgIBAwIFAQIBAAIBAQMDBwIGAQUCAgEDAgUBAgEAAgEBAwMHAgYBBQICAQMCBQECAQACAQEDAwcCBgEFAgIBAwIFAQIBAAIBAQYDBAIDAwIBBQIDAQIBAAIBAQMDBwIGAQUCAgEDAgUBAgEAAgEBBgMEAgMCAQECAQUCBwECAQACAQEDAwcCBgEFAgIBAwIFAQIBAAIBAQYDBAIDAgEBAgEFAgcBAgEAAgEBBgMEAgMCAQECAQUCBwECAQACAQEGAwQCAwIBAQIBBQIHAQIBAAIBAQYDBAIDAgEBAgEFAgcBAgEAAgEBAwMHAgYBBQICAQMCBQECAQACAQEGAwQCAwIBAQIBBQIHAQIBAAEBAQUBBgEDAgcCBgEFAgEBAwIFAgEBAAEBAQYDBAIDAgEBAgEFAgcBAgEAAQEBBQEGAQMCBwIGAQUCAQEDAgUCAQIFAQYBAwIHAgYBBQIBAQMCBQIBAgUBBgEDAgcCBgEFAgEBAwIFAgECBQEGAQMCBwIGAQUCAQEDAgUCAQEAAQEBBgMEAgMCAQECAQUCBwECAQABAQEFAQYBAwIHAgYBBQIBAQMCBQIBAgUBAwEBAQQDBwEFAQECBQIDAQUBAQIFAQYBAwIHAgYBBQIBAQMCBQIBAgUBAwEBAQQDBwEFAQECBQIDAQUBAQIFAQMBAQEEAwcBBQEBAgUCAwEFAQECBQEDAQEBBAMHAQUBAQIFAgMBBQEBAgUBAwEBAQQDBwEFAQECBQIDAQUBAQIFAQYBAwIHAgYBBQIBAQMCBQIBAgUBAwEBAQQDBwEFAQECBQIDAQUBAQIDAQEBBQEGAQQBBwEFAgEBBQMHAQUBAQIFAQMBAQEEAwcBBQEBAgUCAwEFAQECAwEBAQUBBgEEAQcBBQIBAQUDBwEFAQECAwEBAQUBBgEEAQcBBQIBAQUDBwEFAQECAwEBAQUBBgEEAQcBBQIBAQUDBwEFAQECAwEBAQUBBgEEAQcBBQIBAQUDBwEFAQECBQEDAQEBBAMHAQUBAQIFAgMBBQEBAgMBAQEFAQYBBAEHAQUCAQEFAwcBBQEBAgcBBQIHAQMBBQMBAQUBAwEHAQUCAQIDAQEBBQEGAQQBBwEFAgEBBQMHAQUBAQIHAQUCBwEDAQUDAQEFAQMBBwEFAgECBwEFAgcBAwEFAwEBBQEDAQcBBQIBAgcBBQIHAQMBBQMBAQUBAwEHAQUCAQIHAQUCBwEDAQUDAQEFAQMBBwEFAgECAwEBAQUBBgEEAQcBBQIBAQUDBwEFAQECBwEFAgcBAwEFAwEBBQEDAQcBBQIBAgcBBQEHAQMBBwIDAQcBAwEHAgMBBQEHAQECBwEFAgcBAwEFAwEBBQEDAQcBBQIBAgcBBQEHAQMBBwIDAQcBAwEHAgMBBQEHAQECBwEFAQcBAwEHAgMBBwEDAQcCAwEFAQcBAQIHAQUBBwEDAQcCAwEHAQMBBwIDAQUBBwEBAgcBBQEHAQMBBwIDAQcBAwEHAgMBBQEHAQECBwEFAgcBAwEFAwEBBQEDAQcBBQIBAgcBBQEHAQMBBwIDAQcBAwEHAgMBBQEHAQECBwUDAQcCAwEHAgMBBwIBAgcBBQEHAQMBBwIDAQcBAwEHAgMBBQEHAQECBwUDAQcCAwEHAgMBBwIBAgcFAwEHAgMBBwIDAQcCAQIHBQMBBwIDAQcCAwEHAgECBwUDAQcCAwEHAgMBBwIBAgcBBQEHAQMBBwIDAQcBAwEHAgMBBQEHAQECBwUDAQcCAwEHAgMBBwIBAQABAgIBAQcCAwEHAgMBBwIDAQICAAEBAQcFAwEHAgMBBwIDAQcCAQEAAQICAQEHAgMBBwIDAQcCAwECAgABAQECAgEBBwIDAQcCAwEHAgMBAgIBAgICAQEHAgMBBwIDAQcCAwECAgECAgIBAQcCAwEHAgMBBwIDAQICAQIHBQMBBwIDAQcCAwEHAgECAgIBAQcCAwEHAgMBBwIDAQICAQEAAwICAQgABAICAQEHAgMBBwIDAQcCAwECAgAEAgIBCAAEAgQBCAICAAICBAEIAgIAAgIEAQgCAgACAgIBAQcCAwEHAgMBBwIDAQICAAICBAEIAgIAFAICAQgARAIBAAECAgEIAAECAQD/AP8A/wD/AP8A/wD/AP8ALwEGAGoBBgAIAQIEAgMDAgEBAQAJAQYACgEGAAoBBgAKAQYAGgEGAAgBAgQCAwMCAQEBAAYBAQMCBwIGAQUCAgEDAQEBAAYBAgQCAwMCAQEBAAcBAgQCAwMCAQEBAAcBAgQCAwMCAQEBAAcBAgQCAwMCAQEBAAkBBgAIAQIEAgMDAgEBAQAGAQEDAgcCBgEFAgIBAwEBAQAFAQEGAgQCAwMCAQUCAQEABAEBAwIHAgYBBQICAQMBAQEABQEBAwIHAgYBBQICAQMBAQEABQEBAwIHAgYBBQICAQMBAQEABQEBAwIHAgYBBQICAQMBAQEABgECBAIDAwIBAQEABgEBAwIHAgYBBQICAQMBAQEABQEBBgIEAgMDAgEFAgEBAAMBAQMDBwIGAQUCAgEDAgEBAAQBAQYCBAIDAwIBBQIBAQAEAQEGAgQCAwMCAQUCAQEABAEBBgIEAgMDAgEFAgEBAAQBAQYCBAIDAwIBBQIBAQAEAQEDAgcCBgEFAgIBAwEBAQAFAQEGAgQCAwMCAQUCAQEAAwEBAwMHAgYBBQICAQMCAQEAAwEBBgMEAgMCAgIFAgEBAAMBAQMDBwIGAQUCAgEDAgEBAAMBAQMDBwIGAQUCAgEDAgEBAAMBAQMDBwIGAQUCAgEDAgEBAAMBAQMDBwIGAQUCAgEDAgEBAAQBAQYCBAIDAwIBBQIBAQADAQEDAwcCBgEFAgIBAwIBAQADAQEGAwQCAwICAgUCAQEAAwEBAwMHAgYBAgEFAgMCAQEAAwEBBgMEAgMCAgIFAgEBAAMBAQYDBAIDAgICBQIBAQADAQEGAwQCAwICAgUCAQEAAwEBBgMEAgMCAgIFAgEBAAMBAQMDBwIGAQUCAgEDAgEBAAMBAQYDBAIDAgICBQIBAQADAQEDAwcCBgECAQUCAwIBAQADAQEGAwQCAgEDAwUCAQEAAwEBAwMHAgYBAgEFAgMCAQEAAwEBAwMHAgYBAgEFAgMCAQEAAwEBAwMHAgYBAgEFAgMCAQEAAwEBAwMHAgYBAgEFAgMCAQEAAwEBBgMEAgMCAgIFAgEBAAMBAQMDBwIGAQIBBQIDAgEBAAMBAQYDBAICAQMDBQIBAQACAQEFAQYBAwIHAQIBBgEFAwMCAQEAAwEBBgMEAgIBAwMFAgEBAAMBAQYDBAICAQMDBQIBAQADAQEGAwQCAgEDAwUCAQEAAwEBBgMEAgIBAwMFAgEBAAMBAQMDBwIGAQIBBQIDAgEBAAMBAQYDBAICAQMDBQIBAQACAQEFAQYBAwIHAQIBBgEFAwMCAQEAAgEBBQEDAQEBBAMFAgcBBQMBAQACAQEFAQYBAwIHAQIBBgEFAwMCAQEAAgEBBQEGAQMCBwECAQYBBQMDAgEBAAIBAQUBBgEDAgcBAgEGAQUDAwIBAQACAQEFAQYBAwIHAQIBBgEFAwMCAQEAAwEBBgMEAgIBAwMFAgEBAAIBAQUBBgEDAgcBAgEGAQUDAwIBAQACAQEFAQMBAQEEAwUCBwEFAwEBAAIBAQMBAQEFAQYBBAEFAgcBBQMBAQADAQEFAQMBAQEEAwUCBwEFAwEBAAIBAQUBAwEBAQQDBQIHAQUDAQEAAgEBBQEDAQEBBAMFAgcBBQMBAQACAQEFAQMBAQEEAwUCBwEFAwEBAAIBAQUBBgEDAgcBAgEGAQUDAwIBAQACAQEFAQMBAQEEAwUCBwEFAwEBAAIBAQMBAQEFAQYBBAEFAgcBBQMBAQADAQEHAQUCBwEDAQUBBwEFAgAGAQEDAQEBBQEGAQQBBQIHAQUDAQEAAwEBAwEBAQUBBgEEAQUCBwEFAwEBAAMBAQMBAQEFAQYBBAEFAgcBBQMBAQADAQEDAQEBBQEGAQQBBQIHAQUDAQEAAwEBBQEDAQEBBAMFAgcBBQMBAQACAQEDAQEBBQEGAQQBBQIHAQUDAQEAAwEBBwEFAgcBAwEFAQcBBQIABgEBBwEFAQcBAwEHAgMBBwEABwEBBwEFAgcBAwEFAQcBBQIABgEBBwEFAgcBAwEFAQcBBQIABgEBBwEFAgcBAwEFAQcBBQIABgEBBwEFAgcBAwEFAQcBBQIABgEBAwEBAQUBBgEEAQUCBwEFAwEBAAMBAQcBBQIHAQMBBQEHAQUCAAYBAQcBBQEHAQMBBwIDAQcBAAcBAQcDAwEHAgICAQEABgEBBwEFAQcBAwEHAgMBBwEABwEBBwEFAQcBAwEHAgMBBwEABwEBBwEFAQcBAwEHAgMBBwEABwEBBwEFAQcBAwEHAgMBBwEABwEBBwEFAgcBAwEFAQcBBQIABgEBBwEFAQcBAwEHAgMBBwEABwEBBwMDAQcCAgIBAQAHAgIBAQcBAwEHAgAIAQEHAwMBBwICAgEBAAYBAQcDAwEHAgICAQEABgEBBwMDAQcCAgIBAQAGAQEHAwMBBwICAgEBAAYBAQcBBQEHAQMBBwIDAQcBAAcBAQcDAwEHAgICAQEABwICAQEHAQMBBwIACwICAQMACQICAQEHAQMBBwIACQICAQEHAQMBBwIACQICAQEHAQMBBwIACQICAQEHAQMBBwIACAEBBwMDAQcCAgIBAQAHAgIBAQcBAwEHAgALAgIBAwAbAgIBAwAKAgMBAwAKAgMBAwAKAgMBAwAJAgIBAQcBAwEHAgAKAgMBAwA8AgEADwIBAA8CAQANAgMBAwAMAgEAbwIBAP8A/wD/AP8A/wAf","hair/low_ponytail":"CAAAAABGRkb/bGxs/35+fv9YWFj/h4eH/w0NDf8AAAD/AP8ABgEGABoBBgBYAQICBgECAAgBBgAIAQICBgECAFUBAQMKAQEABQECAgYBAgAFAQEDCgEBAFQEAQMCBQIEAQUDAwIEAQAEAQEDCgEBAAQEAQMCBQIEAQUDAwIEAQBTAQEDAQUCAwIEAQMGAQEAAwQBAwIFAgQBBQMDAgQBAAMBAQMBBQIDAgQBAwYBAQBSAQEDAgIBAwIEAQMDAgEDAgEBAAIBAQMBBQIDAgQBAwYBAQACAQEDAgIBAwIEAQMDAgEDAgEBAAYBBgAKAQYACgEGABoBBgAGAQEDAwIBAwEBAQMCAgEDAwEBAAIBAQMCAgEDAgQBAwMCAQMCAQEAAgEBAwMCAQMBAQEDAgIBAwMBAQAEAQICBgECAAYBAgIGAQIABgECAgYBAgAIAQYACAECAgYBAgAEAQEDAgIBBAEBAQYBAQIEAQIBAwIBAQACAQEDAwIBAwEBAQMCAgEDAwEBAAIBAQMCAgEEAQEBBgEBAgQBAgEDAgEBAAMBAQMKAQEABAEBAwoBAQAEAQEDCgEBAAUBAgIGAQIABQEBAwoBAQADBgECAQMBAQEABgEBAwECAQYBAAIBAQMCAgEEAQEBBgEBAgQBAgEDAgEBAAIGAQIBAwEBAQAGAQEDAQIBBgEAAwQBAwIFAgQBBQMDAgQBAAQEAQMCBQIEAQUDAwIEAQAEBAEDAgUCBAEFAwMCBAEABAEBAwoBAQAEBAEDAgUCBAEFAwMCBAEAAwYBBAEBAgAGAQICAQYBAAIGAQIBAwEBAQAGAQEDAQIBBgEAAgYBBAEBAgAGAQICAQYBAAIBAQMBBQIDAgQBAwYBAQACAQEDAQUCAwIEAQMGAQEAAgEBAwEFAgMCBAEDBgEBAAMEAQMCBQIEAQUDAwIEAQADAQEDAQUCAwIEAQMGAQEAAgcBBAEBAQAIAQEEAQcBAAIGAQQBAQIABgECAgEGAQACBwEEAQEBAAgBAQQBBwEAAgEBAwICAQMCBAEDAwIBAwIBAQACAQEDAgIBAwIEAQMDAgEDAgEBAAIBAQMCAgEDAgQBAwMCAQMCAQEAAgEBAwEFAgMCBAEDBgEBAAIBAQMCAgEDAgQBAwMCAQMCAQEAAwcBAAoHAQADBwEEAQEBAAgBAQQBBwEAAwcBAAoHAQADAQEDAwIBAwEBAQMCAgEDAwEBAAIBAQMDAgEDAQEBAwICAQMDAQEAAgEBAwMCAQMBAQEDAgIBAwMBAQACAQEDAgIBAwIEAQMDAgEDAgEBAAIBAQMDAgEDAQEBAwICAQMDAQEAEwcBAAoHAQATAQEDAgIBBAEBAQYBAQIEAQIBAwIBAQACAQEDAgIBBAEBAQYBAQIEAQIBAwIBAQACAQEDAgIBBAEBAQYBAQIEAQIBAwIBAQACAQEDAwIBAwEBAQMCAgEDAwEBAAIBAQMCAgEEAQEBBgEBAgQBAgEDAgEBADIGAQIBAwEBAQAGAQEDAQIBBgEAAgYBAgEDAQEBAAYBAQMBAgEGAQACBgECAQMBAQEABgEBAwECAQYBAAIBAQMCAgEEAQEBBgEBAgQBAgEDAgEBAAIGAQIBAwEBAQAGAQEDAQIBBgEAMgYBBAEBAgAGAQICAQYBAAIGAQQBAQIABgECAgEGAQACBgEEAQECAAYBAgIBBgEAAgYBAgEDAQEBAAYBAQMBAgEGAQACBgEEAQECAAYBAgIBBgEAMgcBBAEBAQAIAQEEAQcBAAIHAQQBAQEACAEBBAEHAQACBwEEAQEBAAgBAQQBBwEAAgYBBAEBAgAGAQICAQYBAAIHAQQBAQEACAEBBAEHAQAzBwEACgcBAAQHAQAKBwEABAcBAAoHAQADBwEEAQEBAAgBAQQBBwEAAwcBAAoHAQBkBwEACgcBAP8A/wD/AP8A/wD/AP8AHgEGABoBBgAKAQYACgEGAAoBBgAaAQYACAECAwYBAgAIAQYACAECAwYBAgAGAQIDBgECAAYBAgMGAQIABgECAwYBAgAIAQYACAECAwYBAgAFAQEDBAUDAwMBAQAFAQIDBgECAAUBAQMEBQMDAwEBAAQBAQMEBQMDAwEBAAQBAQMEBQMDAwEBAAQBAQMEBQMDAwEBAAUBAgMGAQIABQEBAwQFAwMDAQEAAwEBAwIFAgMDBQMDAgEBAAMBAQMEBQMDAwEBAAMBAQMCBQIDAwUDAwIBAQACAQEDAgUCAwMFAwMCAQEAAgEBAwIFAgMDBQMDAgEBAAIBAQMCBQIDAwUDAwIBAQADAQEDBAUDAwMBAQADAQEDAgUCAwMFAwMCAQEAAgEBAwEFAQMKAQEAAgEBAwIFAgMDBQMDAgEBAAIBAQMBBQEDCgEBAAIBAQMBBQEDCgEBAAIBAQMBBQEDCgEBAAIBAQMBBQEDCgEBAAIBAQMCBQIDAwUDAwIBAQACAQEDAQUBAwoBAQACAQEDCAIBAwMBAQACAQEDAQUBAwoBAQACAQEDCAIBAwMBAQACAQEDCAIBAwMBAQACAQEDCAIBAwMBAQACAQEDCAIBAwMBAQACAQEDAQUBAwoBAQACAQEDCAIBAwMBAQACAQEDAwIBAwMCAgMDAQEAAgEBAwgCAQMDAQEAAgEBAwMCAQMDAgIDAwEBAAIBAQMDAgEDAwICAwMBAQACAQEDAwIBAwMCAgMDAQEAAgEBAwMCAQMDAgIDAwEBAAIBAQMIAgEDAwEBAAIBAQMDAgEDAwICAwMBAQACAQECAQMDAgQDAwIBAQEAAgEBAwMCAQMDAgIDAwEBAAIBAQIBAwMCBAMDAgEBAQACAQECAQMDAgQDAwIBAQEAAgEBAgEDAwIEAwMCAQEBAAIBAQIBAwMCBAMDAgEBAQACAQEDAwIBAwMCAgMDAQEAAgEBAgEDAwIEAwMCAQEBAAIBAQICAwMCAgMDAgIBAQACAQECAQMDAgQDAwIBAQEAAgEBAgIDAwICAwMCAgEBAAIBAQICAwMCAgMDAgIBAQACAQECAgMDAgIDAwICAQEAAgEBAgIDAwICAwMCAgEBAAIBAQIBAwMCBAMDAgEBAQACAQECAgMDAgIDAwICAQEAAgEBBAECAwMEAgMEAQEBAAIBAQICAwMCAgMDAgIBAQACAQEEAQIDAwQCAwQBAQEAAgEBBAECAwMEAgMEAQEBAAIBAQQBAgMDBAIDBAEBAQACAQEEAQIDAwQCAwQBAQEAAgEBAgIDAwICAwMCAgEBAAIBAQQBAgMDBAIDBAEBAQACBgEEAQIEAwICBAQBBgEAAgEBBAECAwMEAgMEAQEBAAIGAQQBAgQDAgIEBAEGAQACBgEEAQIEAwICBAQBBgEAAgYBBAECBAMCAgQEAQYBAAIGAQQBAgQDAgIEBAEGAQACAQEEAQIDAwQCAwQBAQEAAgYBBAECBAMCAgQEAQYBAAMGAQQBAgMBAgIDBAEGAQADBgEEAQIEAwICBAQBBgEAAwYBBAECAwECAgMEAQYBAAQGAQQBAgMBAgIDBAEGAQAEBgEEAQIDAQICAwQBBgEABAYBBAECAwECAgMEAQYBAAMGAQQBAgQDAgIEBAEGAQADBgEEAQIDAQICAwQBBgEABQYBAQEEAQIBBgICAQQBAQEGAQAFBgEEAQIDAQICAwQBBgEABQYBAQEEAQIBBgICAQQBAQEGAQAGBgEBAQQBAgEGAgIBBAEBAQYBAAYGAQEBBAECAQYCAgEEAQEBBgEABgYBAQEEAQIBBgICAQQBAQEGAQAFBgEEAQIDAQICAwQBBgEABQYBAQEEAQIBBgICAQQBAQEGAQAKBgIACgYBAQEEAQIBBgICAQQBAQEGAQAKBgIADAICBgICAQQBAAoCAgYCAgEEAQAKAgIGAgIBBAEACAYBAQEEAQIBBgICAQQBAQEGAQAIAgIGAgIBBAEACwEBAwIBAQANBgIADQEBAwIBAQAMAQEDAgEBAAwBAQMCAQEADAEBAwIBAQALAgIGAgABBAEACwEBAwIBAQAMAQEFAgEBAAwBAQMCAQEADAEBBQIBAQAMAQEFAgEBAAwBAQUCAQEADAEBBQIBAQAMAQEDAgEBAAwBAQUCAQEACwEBAwIBAQANAQEFAgEBAA0BAQMCAQEACwEBAwIBAQAMAQEDAgEBAAwBAQMCAQEADAEBBQIBAQAMAQEDAgEBAAsBAQICAQEADQEBAwIBAQANAQECAgEBAAsBAQICAQEADAEBAgIBAQAMAQECAgEBAAwBAQMCAQEADAEBAgIBAQALAQECAQQBAQEADQEBAgIBAQANAQECAQQBAQEACwEBAgEEAQEBAAwBAQIBBAEBAQAMAQECAQQBAQEADAEBAgIBAQAMAQECAQQBAQEACwQBAgEEAQAOAQECAQQBAQEADQQBAgEEAQAMBAECAQQBAA0EAQIBBAEBAQAMBAECAQQBAA0BAQIBBAEBAQAMBAECAQQBAA0EAQAPBAECAQQBAA8EAQANAgEEAwAMAgEEAwAMAgEEAwAMBAECAQQCAAwCAQQDAB0EAQBPBAEA/wD/AP8A/wD/AP8AMwEBAgYAaQEBAgYACAEBAwcCAQAIAQECBgAJAQECBgAJAQECBgAJAQECBgAZAQECBgAIAQEDBwIBAAYBAQUCAwIFAwMCAgEABgEBAwcCAQAHAQEDBwIBAAcBAQMHAgEABwEBAwcCAQAIAQECBgAIAQEDBwIBAAYBAQUCAwIFAwMCAgEABQEBAwUCAgMDAQEABAEBBQIDAgUDAwICAQAFAQEFAgMCBQMDAgIBAAUBAQUCAwIFAwMCAgEABQEBBQIDAgUDAwICAQAGAQEDBwIBAAYBAQUCAwIFAwMCAgEABQEBAwUCAgMDAQEAAwEBAgEDBwIBAwECAQEBAAQBAQMFAgIDAwEBAAQBAQMFAgIDAwEBAAQBAQMFAgIDAwEBAAQBAQMFAgIDAwEBAAQBAQUCAwIFAwMCAgEABQEBAwUCAgMDAQEAAwEBAgEDBwIBAwECAQEBAAMBAQICAwcCAQEBAAQBAQIBAwcCAQMBAgEBAQADAQECAQMHAgEDAQIBAQEAAwEBAgEDBwIBAwECAQEBAAMBAQIBAwcCAQMBAgEBAQAEAQEDBQICAwMBAQADAQECAQMHAgEDAQIBAQEAAwEBAgIDBwIBAQEABAEBBAECAgMCAgMEAQAGAQECAgMHAgEBAQAEAQECAgMHAgEBAQAEAQECAgMHAgEBAQAEAQECAgMHAgEBAQAEAQECAQMHAgEDAQIBAQEAAwEBAgIDBwIBAQEABAEBBAECAgMCAgMEAQAGAQEEAQIEAwICAQAHAQEEAQICAwICAwQBAAYBAQQBAgIDAgIDBAEABgEBBAECAgMCAgMEAQAGAQEEAQICAwICAwQBAAYBAQICAwcCAQEBAAQBAQQBAgIDAgIDBAEABgEBBAECBAMCAgEACAQCAQICBAAHAQEEAQIEAwICAQAHAQEEAQIEAwICAQAHAQEEAQIEAwICAQAHAQEEAQIEAwICAQAHAQEEAQICAwICAwQBAAYBAQQBAgQDAgIBAAgEAgECAgQABwEBAwEGAQACAgIBAQAJBAIBAgIEAAgEAgECAgQACAQCAQICBAAIBAIBAgIEAAcBAQQBAgQDAgIBAAgEAgECAgQABwEBAwEGAQACAgIBAQAHAQEDAQUBAQEAAwIBAAkBAQMBBgEAAgICAQEABwECAwEGAQACAgIBAQAHAQIDAQYBAAICAgEBAAcBAgMBBgEAAgICAQEACQQCAQICBAAGAQIDAQYBAAICAgEBAAcBAQMBBQEBAQADAgEACAEBAwEFAQEBAAwBAQMBBQEBAQADAgEACAEBAwEFAQEBAAMCAQAIAQEDAQUBAQEAAwIBAAgBAQMBBQEBAQADAgEACAECAwEGAQACAgIBAQAHAQEDAQUBAQEAAwIBAAgBAQMBBQEBAQAMAQEFAQMBAQEADAEBAwEFAQEBAAwBAQMBBQEBAQAMAQEDAQUBAQEADAEBAwEFAQEBAAwBAQMBBQEBAQADAgEACAEBAwEFAQEBAAwBAQUBAwEBAQAMAQEDAQIBAQEADAEBBQEDAQEBAAwBAQUBAwEBAQAMAQEFAQMBAQEADAEBBQEDAQEBAAwBAQMBBQEBAQAMAQEFAQMBAQEADAEBAwECAQEBAAwBAQICAQEADAEBAwECAQEBAAwBAQMBAgEBAgALAQEDAQIBAQIACwEBAwECAQECAAsBAQUBAwEBAQAMAQEDAQIBAQIACwEBAgIBAQAMAQECAQEBAA0BAQICAQEADAEBAgIBAgMBAAoBAQICAQIDAQAKAQECAgECAwEACgEBAwECAQECAAsBAQICAQIDAQAKAQECAQEBAA4CAgANAQECAQEBAA0BAQIBAQEADQEBAgEBAQANAQECAQEBAA0BAQICAQIACwEBAgEBAQAOAgIAHgICAA4CAgAOAgIADgICAA0BAQIBAQEADgICAG4CAgD/AP8A/wD/AKA=","hair/mop":"BwAAAAA9PT3/l5eX/319ff9iYmL/QUFB/2RkZP8A/wAFAQcAGQEHAFgBAQIDAwEBAQMBBAEBAwAGAQcACAEBAgMDAQEBAwEEAQEDAFQBAQQDAwEEAQUBAgEDAQQDAQEABAEBAgMDAQEBAwEEAQEDAAQBAQQDAwEEAQUBAgEDAQQDAQEAUgUBBAECAQMCBgIDAQUBAgEDAwUBAAMBAQQDAwEEAQUBAgEDAQQDAQEAAgUBBAECAQMCBgIDAQUBAgEDAwUBAFIFAQQBAgEDAgQBAwIEAQUBBAIDAQUBAAIFAQQBAgEDAgYCAwEFAQIBAwMFAQACBQEEAQIBAwIEAQMCBAEFAQQCAwEFAQBSBQEEAQIBAwYBAQMDBQEAAgUBBAECAQMCBAEDAgQBBQEEAgMBBQEAAgUBBAECAQMGAQEDAwUBAAUBBwAJAQcACQEHABkBBwAGBQEEAQIBAwYBAQMDBQEAAgUBBAECAQMGAQEDAwUBAAIFAQQBAgEDBgEBAwMFAQAEAQECAwMBAQEDAQQBAQMABQEBAgMDAQEBAwEEAQEDAAUBAQIDAwEBAQMBBAEBAwAGAQcACAEBAgMDAQEBAwEEAQEDAAMFAQQBAgEDBgEBAwMFAQACBQEEAQIBAwYBAQMDBQEAAgUBBAECAQMGAQEDAwUBAAMBAQQDAwEEAQUBAgEDAQQDAQEAAwEBBAMDAQQBBQECAQMBBAMBAQADAQEEAwMBBAEFAQIBAwEEAwEBAAQBAQIDAwEBAQMBBAEBAwAEAQEEAwMBBAEFAQIBAwEEAwEBAAIFAQQBAwEEAgIDAwEFAQICBAEFAQACBQEEAQIBAwYBAQMDBQEAAgUBBAEDAQQCAgMDAQUBAgIEAQUBAAIFAQQBAgEDAgYCAwEFAQIBAwMFAQACBQEEAQIBAwIGAgMBBQECAQMDBQEAAgUBBAECAQMCBgIDAQUBAgEDAwUBAAMBAQQDAwEEAQUBAgEDAQQDAQEAAgUBBAECAQMCBgIDAQUBAgEDAwUBAAIFAQQBAwEGAgECAwEBAgMDBQEAAgUBBAEDAQQCAgMDAQUBAgIEAQUBAAIFAQQBAwEGAgECAwEBAgMDBQEAAgUBBAECAQMCBAEDAgQBBQEEAgMBBQEAAgUBBAECAQMCBAEDAgQBBQEEAgMBBQEAAgUBBAECAQMCBAEDAgQBBQEEAgMBBQEAAgUBBAECAQMCBgIDAQUBAgEDAwUBAAIFAQQBAgEDAgQBAwIEAQUBBAIDAQUBAAIBAQMBBgEBAgACAQEAAgECBgEFAQACBQEEAQMBBgIBAgMBAQIDAwUBAAIBAQMBBgEBAgACAQEAAgECBgEFAQACBQEEAQIBAwYBAQMDBQEAAgUBBAECAQMGAQEDAwUBAAIFAQQBAgEDBgEBAwMFAQACBQEEAQIBAwIEAQMCBAEFAQQCAwEFAQACBQEEAQIBAwYBAQMDBQEAAwECAAkBAQADAQEDAQYBAQIAAgEBAAIBAgYBBQEAAwECAAkBAQADBQEEAQIBAwYBAQMDBQEAAgUBBAECAQMGAQEDAwUBAAIFAQQBAgEDBgEBAwMFAQACBQEEAQIBAwYBAQMDBQEAAgUBBAECAQMGAQEDAwUBABMBAgAJAQEAEwUBBAECAQMGAQEDAwUBAAIFAQQBAgEDBgEBAwMFAQACBQEEAQIBAwYBAQMDBQEAAgUBBAECAQMGAQEDAwUBAAIFAQQBAgEDBgEBAwMFAQAyBQEEAQMBBAICAwMBBQECAgQBBQEAAgUBBAEDAQQCAgMDAQUBAgIEAQUBAAIFAQQBAwEEAgIDAwEFAQICBAEFAQACBQEEAQIBAwYBAQMDBQEAAgUBBAEDAQQCAgMDAQUBAgIEAQUBADIFAQQBAwEGAgECAwEBAgMDBQEAAgUBBAEDAQYCAQIDAQECAwMFAQACBQEEAQMBBgIBAgMBAQIDAwUBAAIFAQQBAwEEAgIDAwEFAQICBAEFAQACBQEEAQMBBgIBAgMBAQIDAwUBADIBAQMBBgEBAgACAQEAAgECBgEFAQACAQEDAQYBAQIAAgEBAAIBAgYBBQEAAgEBAwEGAQECAAIBAQACAQIGAQUBAAIFAQQBAwEGAgECAwEBAgMDBQEAAgEBAwEGAQECAAIBAQACAQIGAQUBADMBAgAJAQEABAECAAkBAQAEAQIACQEBAAMBAQMBBgEBAgACAQEAAgECBgEFAQADAQIACQEBAGQBAgAJAQEA/wD/AP8A/wD/AP8A/wAeAQcAGQEHAAkBBwAJAQcACQEHABkBBwAGAQMEAQMBAQEDAQIDAQEACAEHAAYBAwQBAwEBAQMBAgMBAQAFAQMEAQMBAQEDAQIDAQEABQEDBAEDAQEBAwECAwEBAAUBAwQBAwEBAQMBAgMBAQAIAQcABgEDBAEDAQEBAwECAwEBAAQBAQQDAwECAQUBBAEDAQQDAQEABAEDBAEDAQEBAwECAwEBAAQBAQQDAwECAQUBBAEDAQQDAQEAAwEBBAMDAQIBBQEEAQMBBAMBAQADAQEEAwMBAgEFAQQBAwEEAwEBAAMBAQQDAwECAQUBBAEDAQQDAQEABAEDBAEDAQEBAwECAwEBAAQBAQQDAwECAQUBBAEDAQQDAQEAAwUBAwMCAQUBAwEGAgMCAgEEAQUBAAIBAQQDAwECAQUBBAEDAQQDAQEAAwUBAwMCAQUBAwEGAgMCAgEEAQUBAAIFAQMDAgEFAQMBBgIDAgIBBAEFAQACBQEDAwIBBQEDAQYCAwICAQQBBQEAAgUBAwMCAQUBAwEGAgMCAgEEAQUBAAIBAQQDAwECAQUBBAEDAQQDAQEAAwUBAwMCAQUBAwEGAgMCAgEEAQUBAAIFAQMBBAIFAQQBAwIEAQMCAgEEAQUBAAIFAQMDAgEFAQMBBgIDAgIBBAEFAQACBQEDAQQCBQEEAQMCBAEDAgIBBAEFAQACBQEDAQQCBQEEAQMCBAEDAgIBBAEFAQACBQEDAQQCBQEEAQMCBAEDAgIBBAEFAQACBQEDAQQCBQEEAQMCBAEDAgIBBAEFAQACBQEDAwIBBQEDAQYCAwICAQQBBQEAAgUBAwEEAgUBBAEDAgQBAwICAQQBBQEAAgUBAwMBAQMGAgEEAQUBAAIFAQMBBAIFAQQBAwIEAQMCAgEEAQUBAAIFAQMDAQEDBgIBBAEFAQACBQEDAwEBAwYCAQQBBQEAAgUBAwMBAQMGAgEEAQUBAAIFAQMDAQEDBgIBBAEFAQACBQEDAQQCBQEEAQMCBAEDAgIBBAEFAQACBQEDAwEBAwYCAQQBBQEAAgUBAwMBAQMGAgEEAQUBAAIFAQMDAQEDBgIBBAEFAQACBQEDAwEBAwYCAQQBBQEAAgUBAwMBAQMGAgEEAQUBAAIFAQMDAQEDBgIBBAEFAQACBQEDAwEBAwYCAQQBBQEAAgUBAwMBAQMGAgEEAQUBAAIFAQMDAQEDBgIBBAEFAQACBQEDAwEBAwYCAQQBBQEAAgUBAwMBAQMGAgEEAQUBAAIFAQMDAQEDBgIBBAEFAQACBQEDAwEBAwYCAQQBBQEAAgUBAwMBAQMGAgEEAQUBAAIFAQMDAQEDBgIBBAEFAQACBQEDAwEBAwYCAQQBBQEAAgUBAwMBAQMGAgEEAQUBAAIFAQQBAgIFAQMBAgMEAgMBBAEFAQACBQEDAwEBAwYCAQQBBQEAAgUBBAECAgUBAwECAwQCAwEEAQUBAAIFAQQBAgIFAQMBAgMEAgMBBAEFAQACBQEEAQICBQEDAQIDBAIDAQQBBQEAAgUBBAECAgUBAwECAwQCAwEEAQUBAAIFAQMDAQEDBgIBBAEFAQACBQEEAQICBQEDAQIDBAIDAQQBBQEAAgUBAwMBAgMBAQIGAgMBBAEFAQACBQEEAQICBQEDAQIDBAIDAQQBBQEAAgUBAwMBAgMBAQIGAgMBBAEFAQACBQEDAwECAwEBAgYCAwEEAQUBAAIFAQMDAQIDAQECBgIDAQQBBQEAAgUBAwMBAgMBAQIGAgMBBAEFAQACBQEEAQICBQEDAQIDBAIDAQQBBQEAAgUBAwMBAgMBAQIGAgMBBAEFAQACBQEGCwMBAQEAAgUBAwMBAgMBAQIGAgMBBAEFAQACBQEGCwMBAQEAAgUBBgsDAQEBAAIFAQYLAwEBAQACBQEGCwMBAQEAAgUBAwMBAgMBAQIGAgMBBAEFAQACBQEGCwMBAQEAAwEBBgkBAgADBQEGCwMBAQEAAwEBBgkBAgAEAQEGCQECAAQBAQYJAQIABAEBBgkBAgADBQEGCwMBAQEAAwEBBgkBAgAHBgYABwEBBgkBAgAHBgYACQYIAAgGCAAIBggABgEBBgkBAgAGBggACgYEAAsGBgALBgQACwYGAAoGBgAKBgYACQYIAAkGBgAbBgQAHQYCAA4GAgAOBgIADAYGAAwGAgD/AP8A/wD/AP8A/wD/AP8A/wClAQcAaQEHAAcBAgQBAwEBAQMBAgMBAQAIAQcACQEHAAkBBwAJAQcAGQEHAAcBAgQBAwEBAQMBAgMBAQAFAQEEAgMBAgEFAQQBAwEEAwEBAAUBAgQBAwEBAQMBAgMBAQAGAQIEAQMBAQEDAQIDAQEABgECBAEDAQEBAwECAwEBAAYBAgQBAwEBAQMBAgMBAQAIAQcABwECBAEDAQEBAwECAwEBAAUBAQQCAwECAQUBBAEDAQQDAQEABAUBAwICAQUBAwEGAgMCAgEEAQUBAAMBAQQCAwECAQUBBAEDAQQDAQEABAEBBAIDAQIBBQEEAQMBBAMBAQAEAQEEAgMBAgEFAQQBAwEEAwEBAAQBAQQCAwECAQUBBAEDAQQDAQEABQECBAEDAQEBAwECAwEBAAUBAQQCAwECAQUBBAEDAQQDAQEABAUBAwICAQUBAwEGAgMCAgEEAQUBAAMFAQMBBAEFAQQBAwUCAQQBBQEAAwUBAwICAQUBAwEGAgMCAgEEAQUBAAMFAQMCAgEFAQMBBgIDAgIBBAEFAQADBQEDAgIBBQEDAQYCAwICAQQBBQEAAwUBAwICAQUBAwEGAgMCAgEEAQUBAAMBAQQCAwECAQUBBAEDAQQDAQEABAUBAwICAQUBAwEGAgMCAgEEAQUBAAMFAQMBBAEFAQQBAwUCAQQBBQEAAwUBAwIBAQMGAgEEAQUBAAMFAQMBBAEFAQQBAwUCAQQBBQEAAwUBAwEEAQUBBAEDBQIBBAEFAQADBQEDAQQBBQEEAQMFAgEEAQUBAAMFAQMBBAEFAQQBAwUCAQQBBQEAAwUBAwICAQUBAwEGAgMCAgEEAQUBAAMFAQMBBAEFAQQBAwUCAQQBBQEAAwUBAwIBAQMGAgEEAQUBAAMFAQMCAQEDBgIBBAEFAQADBQEDAgEBAwYCAQQBBQEAAwUBAwIBAQMGAgEEAQUBAAMFAQMCAQEDBgIBBAEFAQADBQEDAgEBAwYCAQQBBQEAAwUBAwEEAQUBBAEDBQIBBAEFAQADBQEDAgEBAwYCAQQBBQEAAwUBAwIBAQMGAgEEAQUBAAMFAQMCAQEDBgIBBAEFAQADBQEDAgEBAwYCAQQBBQEAAwUBAwIBAQMGAgEEAQUBAAMFAQMCAQEDBgIBBAEFAQADBQEDAgEBAwYCAQQBBQEAAwUBAwIBAQMGAgEEAQUBAAMFAQMCAQEDBgIBBAEFAQADBQEDAgEBAwYCAQQBBQEAAwUBBAECAQUBAwECAwQCAwEEAQUBAAMFAQMCAQEDBgIBBAEFAQADBQEDAgEBAwYCAQQBBQEAAwUBAwIBAQMGAgEEAQUBAAMFAQMCAQEDBgIBBAEFAQADBQEDAgEBAwYCAQQBBQEAAwUBAwIBAQMGAgEEAQUBAAMFAQQBAgEFAQMBAgMEAgMBBAEFAQADBQEDAwEBAwMGAgMBBAEFAQADBQEEAQIBBQEDAQIDBAIDAQQBBQEAAwUBBAECAQUBAwECAwQCAwEEAQUBAAMFAQQBAgEFAQMBAgMEAgMBBAEFAQADBQEEAQIBBQEDAQIDBAIDAQQBBQEAAwUBAwIBAQMGAgEEAQUBAAMFAQQBAgEFAQMBAgMEAgMBBAEFAQADBQEDAwEBAwMGAgMBBAEFAQADBQEGAgMDBgMAAwEBAAMFAQMDAQEDAwYCAwEEAQUBAAMFAQMDAQEDAwYCAwEEAQUBAAMFAQMDAQEDAwYCAwEEAQUBAAMFAQMDAQEDAwYCAwEEAQUBAAMFAQQBAgEFAQMBAgMEAgMBBAEFAQADBQEDAwEBAwMGAgMBBAEFAQADBQEGAgMDBgMAAwEBAAQBAQYFAAkFAQYCAwMGAwADAQEAAwUBBgIDAwYDAAMBAQADBQEGAgMDBgMAAwEBAAMFAQYCAwMGAwADAQEAAwUBAwMBAQMDBgIDAQQBBQEAAwUBBgIDAwYDAAMBAQAEAQEGBQAMBgQACgEBBgUACgEBBgUACgEBBgUACgEBBgUACQUBBgIDAwYDAAMBAQAEAQEGBQAMBgQADQYCAA0GBAAMBgQADAYEAAwGBAAKAQEGBQAMBgQADQYCAB4GAgAOBgIADgYCAA4GAgANBgQADQYCAG4GAgD/AP8A/wD/AP8A/wAe","hair/parted":"BwAAAABERET/cnJy/4uLi/+enp7/f39//1ZWVv8A/wAFAQcAGQEHAFgBAwIBAwEEAwECAAcBBwAIAQMCAQMBBAMBAgBVAQEEAQICAQEDAQIDAwIBAQAFAQMCAQMBBAMBAgAFAQEEAQICAQEDAQIDAwIBAQBUAQEEAQICAQEDAQIDAwIBAQAEAQEEAQICAQEDAQIDAwIBAQAEAQEEAQICAQEDAQIDAwIBAQBTAQEEAQIBBQIBAQMBBQICAwQBAQEAAwEBBAECAgEBAwECAwMCAQEAAwEBBAECAQUCAQEDAQUCAgMEAQEBAFIBAQMBBQECAgEBAwECAgUBAgIEAQEBAAIBAQQBAgEFAgEBAwEFAgIDBAEBAQACAQEDAQUBAgIBAQMBAgIFAQICBAEBAQAFAQcACQEHAAkBBwAZAQcABgEBAwECAwEBAwECBQQBAQEAAgEBAwEFAQICAQEDAQICBQECAgQBAQEAAgEBAwECAwEBAwECBQQBAQEABAEDAgEDAQQDAQIABgEDAgEDAQQDAQIABgEDAgEDAQQDAQIABwEHAAgBAwIBAwEEAwECAAQBAQMBAgEBBAYDAgIEAQEBAAIBAQMBAgMBAQMBAgUEAQEBAAIBAQMBAgEBBAYDAgIEAQEBAAMBAQQBAgIBAQMBAgMDAgEBAAQBAQQBAgIBAQMBAgMDAgEBAAQBAQQBAgIBAQMBAgMDAgEBAAUBAwIBAwEEAwECAAUBAQQBAgIBAQMBAgMDAgEBAAMBAQMBAQEABAEDBgIEAQEBAAIBAQMBAgEBBAYDAgIEAQEBAAIBAQMBAQEABAEDBgIEAQEBAAMBAQQBAgIBAQMBAgMDAgEBAAQBAQQBAgIBAQMBAgMDAgEBAAQBAQQBAgIBAQMBAgMDAgEBAAQBAQQBAgIBAQMBAgMDAgEBAAQBAQQBAgIBAQMBAgMDAgEBAAMBAQMBAQEABwECAwEBAQACAQEDAQEBAAQBAwYCBAEBAQACAQEDAQEBAAcBAgMBAQEAAgEBBAECAQUCAQEDAQUCAgMEAQEBAAIBAQQBAgEFAgEBAwEFAgIDBAEBAQACAQEEAQIBBQIBAQMBBQICAwQBAQEAAwEBBAECAgEBAwECAwMCAQEAAwEBBAECAQUCAQEDAQUCAgMEAQEBAAIBAQMBAQEABwECAwEBAQACAQEDAQEBAAcBAgMBAQEAAgEBAwEBAQAHAQIDAQEBAAIBAQMBBQECAgEBAwECAgUBAgIEAQEBAAIBAQMBBQECAgEBAwECAgUBAgIEAQEBAAIBAQMBBQECAgEBAwECAgUBAgIEAQEBAAIBAQQBAgEFAgEBAwEFAgIDBAEBAQACAQEDAQUBAgIBAQMBAgIFAQICBAEBAQADAQEACgEBAAMBAQMBAQEABwECAwEBAQADAQEACgEBAAMBAQMBAgMBAQMBAgUEAQEBAAIBAQMBAgMBAQMBAgUEAQEBAAIBAQMBAgMBAQMBAgUEAQEBAAIBAQMBBQECAgEBAwECAgUBAgIEAQEBAAIBAQMBAgMBAQMBAgUEAQEBABMBAQAKAQEAEwEBAwECAQEEBgMCAgQBAQEAAgEBAwECAQEEBgMCAgQBAQEAAgEBAwECAQEEBgMCAgQBAQEAAgEBAwECAwEBAwECBQQBAQEAAgEBAwECAQEEBgMCAgQBAQEAMgEBAwEBAQAEAQMGAgQBAQEAAgEBAwEBAQAEAQMGAgQBAQEAAgEBAwEBAQAEAQMGAgQBAQEAAgEBAwECAQEEBgMCAgQBAQEAAgEBAwEBAQAEAQMGAgQBAQEAMgEBAwEBAQAHAQIDAQEBAAIBAQMBAQEABwECAwEBAQACAQEDAQEBAAcBAgMBAQEAAgEBAwEBAQAEAQMGAgQBAQEAAgEBAwEBAQAHAQIDAQEBADIBAQMBAQEABwECAwEBAQACAQEDAQEBAAcBAgMBAQEAAgEBAwEBAQAHAQIDAQEBAAIBAQMBAQEABwECAwEBAQACAQEDAQEBAAcBAgMBAQEAMwEBAAoBAQAEAQEACgEBAAQBAQAKAQEAAwEBAwEBAQAHAQIDAQEBAAMBAQAKAQEAZAEBAAoBAQD/AP8A/wD/AP8A/wD/AB4BBwAZAQcACQEHAAkBBwAJAQcAGQEHAAcBAgQDAwECAQEDAAgBBwAHAQIEAwMBAgEBAwAGAQIEAwMBAgEBAwAGAQIEAwMBAgEBAwAGAQIEAwMBAgEBAwAIAQcABwECBAMDAQIBAQMABQEBAwICAwMBAQECAgQBAQEABQECBAMDAQIBAQMABQEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABQECBAMDAQIBAQMABQEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEAAwEBBAECAwUCAwEBAQUCAgEEAQEBAAMBAQMCAgMDAQEBAgIEAQEBAAMBAQQBAgMFAgMBAQEFAgIBBAEBAQACAQEEAQIDBQIDAQEBBQICAQQBAQEAAgEBBAECAwUCAwEBAQUCAgEEAQEBAAIBAQQBAgMFAgMBAQEFAgIBBAEBAQADAQEDAgIDAwEBAQICBAEBAQADAQEEAQIDBQIDAQEBBQICAQQBAQEAAgEBBAECAgUBAgIDAQEBAgIFAQMBAQEAAgEBBAECAwUCAwEBAQUCAgEEAQEBAAIBAQQBAgIFAQICAwEBAQICBQEDAQEBAAIBAQQBAgIFAQICAwEBAQICBQEDAQEBAAIBAQQBAgIFAQICAwEBAQICBQEDAQEBAAIBAQQBAgIFAQICAwEBAQICBQEDAQEBAAIBAQQBAgMFAgMBAQEFAgIBBAEBAQACAQEEAQICBQECAgMBAQECAgUBAwEBAQACAQEEAQIFAwEBAQIDAwEBAQACAQEEAQICBQECAgMBAQECAgUBAwEBAQACAQEEAQIFAwEBAQIDAwEBAQACAQEEAQIFAwEBAQIDAwEBAQACAQEEAQIFAwEBAQIDAwEBAQACAQEEAQIFAwEBAQIDAwEBAQACAQEEAQICBQECAgMBAQECAgUBAwEBAQACAQEEAQIFAwEBAQIDAwEBAQACAQEEAQIFAQECAQEBAgIDAQEBAAIBAQQBAgUDAQEBAgMDAQEBAAIBAQQBAgUBAQIBAQECAgMBAQEAAgEBBAECBQEBAgEBAQICAwEBAQACAQEEAQIFAQECAQEBAgIDAQEBAAIBAQQBAgUBAQIBAQECAgMBAQEAAgEBBAECBQMBAQECAwMBAQEAAgEBBAECBQEBAgEBAQICAwEBAQACAQEEAQIKAwEBAQACAQEEAQIFAQECAQEBAgIDAQEBAAIBAQQBAgoDAQEBAAIBAQQBAgoDAQEBAAIBAQQBAgoDAQEBAAIBAQQBAgoDAQEBAAIBAQQBAgUBAQIBAQECAgMBAQEAAgEBBAECCgMBAQEAAgEBAwEGCgMBAQEAAgEBBAECCgMBAQEAAgEBAwEGCgMBAQEAAgEBAwEGCgMBAQEAAgEBAwEGCgMBAQEAAgEBAwEGCgMBAQEAAgEBBAECCgMBAQEAAgEBAwEGCgMBAQEAAgEBAwEGCQEBAwEBAQACAQEDAQYKAwEBAQACAQEDAQYJAQEDAQEBAAIBAQMBBgkBAQMBAQEAAgEBAwEGCQEBAwEBAQACAQEDAQYJAQEDAQEBAAIBAQMBBgoDAQEBAAIBAQMBBgkBAQMBAQEAAwEBBgoBAQADAQEDAQYJAQEDAQEBAAMBAQYKAQEABAEBBgoBAQAEAQEGCgEBAAQBAQYKAQEAAwEBAwEGCQEBAwEBAQADAQEGCgEBAAYGCAAGAQEGCgEBAAYGCAAIBggACAYIAAgGCAAGAQEGCgEBAAYGCAAIBggACAYIAAgGCAAIBggACAYIAAgGCAAIBggACAYIAAsGAgALBggACwYCAA4GAgAOBgIADgYCAAsGCAALBgIAHgYCAE4GAgD/AP8A/wD/AP8A/wD/AP8AtQEHAGkBBwAHAQIEAwMBAgEBAwAIAQcACQEHAAkBBwAJAQcAGQEHAAcBAgQDAwECAQEDAAUBAQMCAgMDAQEBAgIEAQEBAAUBAgQDAwECAQEDAAYBAgQDAwECAQEDAAYBAgQDAwECAQEDAAYBAgQDAwECAQEDAAgBBwAHAQIEAwMBAgEBAwAFAQEDAgIDAwEBAQICBAEBAQAEAQEDAgIDAwEBAQICBAEBAQAEAQEDAgIDAwEBAQICBAEBAQAEAQEDAgIDAwEBAQICBAEBAQAEAQEDAgIDAwEBAQICBAEBAQAEAQEDAgIDAwEBAQICBAEBAQAFAQIEAwMBAgEBAwAFAQEDAgIDAwEBAQICBAEBAQAEAQEDAgIDAwEBAQICBAEBAQADAQEEAQIDBQIBAQIBBQICAQQBAQEAAwEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEABAEBAwICAwMBAQECAgQBAQEAAwEBBAECAwUCAQECAQUCAgEEAQEBAAIBAQQBAgIFAQIBAQEDAQIDBQEDAQEBAAIBAQQBAgMFAgEBAgEFAgIBBAEBAQACAQEEAQIDBQIBAQIBBQICAQQBAQEAAgEBBAECAwUCAQECAQUCAgEEAQEBAAIBAQQBAgMFAgEBAgEFAgIBBAEBAQADAQEDAgIDAwEBAQICBAEBAQADAQEEAQIDBQIBAQIBBQICAQQBAQEAAgEBBAECAgUBAgEBAQMBAgMFAQMBAQEAAgEBBAECAwEBAgEDAQIEAwEBAQACAQEEAQICBQECAQEBAwECAwUBAwEBAQACAQEEAQICBQECAQEBAwECAwUBAwEBAQACAQEEAQICBQECAQEBAwECAwUBAwEBAQACAQEEAQICBQECAQEBAwECAwUBAwEBAQACAQEEAQIDBQIBAQIBBQICAQQBAQEAAgEBBAECAgUBAgEBAQMBAgMFAQMBAQEAAgEBBAECAwEBAgEDAQIEAwEBAQACAQEDAQIDAQECBgMBAQEAAgEBBAECAwEBAgEDAQIEAwEBAQACAQEEAQIDAQECAQMBAgQDAQEBAAIBAQQBAgMBAQIBAwECBAMBAQEAAgEBBAECAwEBAgEDAQIEAwEBAQACAQEEAQICBQECAQEBAwECAwUBAwEBAQACAQEEAQIDAQECAQMBAgQDAQEBAAIBAQMBAgMBAQIGAwEBAQACAQEDAQYCAgEBAQIGAwEBAQACAQEDAQIDAQECBgMBAQEAAgEBAwECAwEBAgYDAQEBAAIBAQMBAgMBAQIGAwEBAQACAQEDAQIDAQECBgMBAQEAAgEBBAECAwEBAgEDAQIEAwEBAQACAQEDAQIDAQECBgMBAQEAAgEBAwEGAgIBAQECBgMBAQEAAgEBAwEGAwAFAgIBAQADAQEDAQYCAgEBAQIGAwEBAQACAQEDAQYCAgEBAQIGAwEBAQACAQEDAQYCAgEBAQIGAwEBAQACAQEDAQYCAgEBAQIGAwEBAQACAQEDAQIDAQECBgMBAQEAAgEBAwEGAgIBAQECBgMBAQEAAgEBAwEGAwAFAgIBAQADAQEDAQYDAAYBAQAEAQEDAQYDAAUCAgEBAAMBAQMBBgMABQICAQEAAwEBAwEGAwAFAgIBAQADAQEDAQYDAAUCAgEBAAMBAQMBBgICAQEBAgYDAQEBAAIBAQMBBgMABQICAQEAAwEBAwEGAwAGAQEABQEBBgQACgEBAwEGAwAGAQEABAEBAwEGAwAGAQEABAEBAwEGAwAGAQEABAEBAwEGAwAGAQEABAEBAwEGAwAFAgIBAQADAQEDAQYDAAYBAQAFAQEGBAANBgMACwEBBgQACwEBBgQACwEBBgQACwEBBgQACgEBAwEGAwAGAQEABQEBBgQADQYDAA0BAQYCAA0GAwANBgMADQYDAA0GAwALAQEGBAANBgMADQEBBgIAHQEBBgIADQEBBgIADQEBBgIADQEBBgIADQYDAA0BAQYCAG0BAQYCAP8A/wD/AP8A/wD/AJ4=","hair/short":"BwAAAAA9PT3/YWFh/3t7e/+VlZX/QEBA/2RkZP8A/wAGAQcAGQEHAFcBAgIBAwEBAQMBBAMBAQAIAQcABwECAgEDAQEBAwEEAwEBAFUBAQICAwEEAQUBAwQCAQEBAAUBAgIBAwEBAQMBBAMBAQAFAQECAgMBBAEFAQMEAgEBAQBUAQEDAgQBBQEDAQYCAwIEAQIBAQEAAwEBAgIDAQQBBQEDBAIBAQEABAEBAwIEAQUBAwEGAgMCBAECAQEBAFIBAQMBBAIFAQMIAQEAAwEBAwIEAQUBAwEGAgMCBAECAQEBAAIBAQMBBAIFAQMIAQEAUgEBBAMFAQMIAQEAAgEBAwEEAgUBAwgBAQACAQEEAwUBAwgBAQAGAQcACQEHAAkBBwAZAQcABQEBBAIDAQUBAwgBAQACAQEEAwUBAwgBAQACAQEEAgMBBQEDCAEBAAQBAgIBAwEBAQMBBAMBAQAGAQICAQMBAQEDAQQDAQEABgECAgEDAQEBAwEEAwEBAAgBBwAHAQICAQMBAQEDAQQDAQEABAEBAwMFAQMIAQEAAgEBBAIDAQUBAwgBAQACAQEDAwUBAwgBAQADAQECAgMBBAEFAQMEAgEBAQAEAQECAgMBBAEFAQMEAgEBAQAEAQECAgMBBAEFAQMEAgEBAQAFAQICAQMBAQEDAQQDAQEABQEBAgIDAQQBBQEDBAIBAQEAAwUBAwMBAgMBAQIGAgMCAQEAAgEBAwMFAQMIAQEAAgUBAwMBAgMBAQIGAgMCAQEAAwEBAwIEAQUBAwEGAgMCBAECAQEBAAMBAQMCBAEFAQMBBgIDAgQBAgEBAQADAQEDAgQBBQEDAQYCAwIEAQIBAQEAAwEBAgIDAQQBBQEDBAIBAQEABAEBAwIEAQUBAwEGAgMCBAECAQEBAAIFAQYBAQIAAQEBAwEBAQABAQIGAQMBAQEAAgUBAwMBAgMBAQIGAgMCAQEAAgUBBgEBAgABAQEDAQEBAAEBAgYBAwEBAQACAQEDAQQCBQEDCAEBAAIBAQMBBAIFAQMIAQEAAgEBAwEEAgUBAwgBAQADAQEDAgQBBQEDAQYCAwIEAQIBAQEAAgEBAwEEAgUBAwgBAQADAQEABAEBAAQBAgADBQEGAQECAAEBAQMBAQEAAQECBgEDAQEBAAMBAQAEAQEABAECAAMBAQQDBQEDCAEBAAIBAQQDBQEDCAEBAAIBAQQDBQEDCAEBAAIBAQMBBAIFAQMIAQEAAgEBBAMFAQMIAQEAEwEBAAQBAQAEAQIAEwEBBAIDAQUBAwgBAQACAQEEAgMBBQEDCAEBAAIBAQQCAwEFAQMIAQEAAgEBBAMFAQMIAQEAAgEBBAIDAQUBAwgBAQAyAQEDAwUBAwgBAQACAQEDAwUBAwgBAQACAQEDAwUBAwgBAQACAQEEAgMBBQEDCAEBAAIBAQMDBQEDCAEBADIFAQMDAQIDAQECBgIDAgEBAAIFAQMDAQIDAQECBgIDAgEBAAIFAQMDAQIDAQECBgIDAgEBAAIBAQMDBQEDCAEBAAIFAQMDAQIDAQECBgIDAgEBADIFAQYBAQIAAQEBAwEBAQABAQIGAQMBAQEAAgUBBgEBAgABAQEDAQEBAAEBAgYBAwEBAQACBQEGAQECAAEBAQMBAQEAAQECBgEDAQEBAAIFAQMDAQIDAQECBgIDAgEBAAIFAQYBAQIAAQEBAwEBAQABAQIGAQMBAQEAMwEBAAQBAQAEAQIABAEBAAQBAQAEAQIABAEBAAQBAQAEAQIAAwUBBgEBAgABAQEDAQEBAAEBAgYBAwEBAQADAQEABAEBAAQBAgBkAQEABAEBAAQBAgD/AP8A/wD/AP8A/wD/AJ0BBwAZAQcACQEHAAkBBwAJAQcAGQEHAAgBAQQDAwEBAQMBAgEBAgAHAQcACAEBBAMDAQEBAwECAQECAAYBAQQDAwEBAQMBAgEBAgAGAQEEAwMBAQEDAQIBAQIABgEBBAMDAQEBAwECAQECAAcBBwAIAQEEAwMBAQEDAQIBAQIABQEBAgEDBAUBBAEDAQICAQEABQEBBAMDAQEBAwECAQECAAUBAQIBAwQFAQQBAwECAgEBAAQBAQIBAwQFAQQBAwECAgEBAAQBAQIBAwQFAQQBAwECAgEBAAQBAQIBAwQFAQQBAwECAgEBAAUBAQQDAwEBAQMBAgEBAgAFAQECAQMEBQEEAQMBAgIBAQADAQECAQQBAwIGAgMBBQEEAQMCAQEABAEBAgEDBAUBBAEDAQICAQEAAwEBAgEEAQMCBgIDAQUBBAEDAgEBAAMBAQIBBAEDAgYCAwEFAQQBAwIBAQADAQECAQQBAwIGAgMBBQEEAQMCAQEAAwEBAgEEAQMCBgIDAQUBBAEDAgEBAAQBAQIBAwQFAQQBAwECAgEBAAMBAQIBBAEDAgYCAwEFAQQBAwIBAQADAQEDCAUBBAIDAQEBAAIBAQIBBAEDAgYCAwEFAQQBAwIBAQADAQEDCAUBBAIDAQEBAAIBAQMIBQEEAgMBAQEAAgEBAwgFAQQCAwEBAQACAQEDCAUBBAIDAQEBAAIBAQIBBAEDAgYCAwEFAQQBAwIBAQADAQEDCAUBBAIDAQEBAAIBAQMIBQEEAwEBAAIBAQMIBQEEAgMBAQEAAgEBAwgFAQQDAQEAAgEBAwgFAQQDAQEAAgEBAwgFAQQDAQEAAgEBAwgFAQQDAQEAAgEBAwgFAQQCAwEBAQACAQEDCAUBBAMBAQACAQEDCAUBAwEEAgEBAAIBAQMIBQEEAwEBAAIBAQMIBQEDAQQCAQEAAgEBAwgFAQMBBAIBAQACAQEDCAUBAwEEAgEBAAIBAQMIBQEDAQQCAQEAAgEBAwgFAQQDAQEAAgEBAwgFAQMBBAIBAQACAQEDCAUBAwMBAQACAQEDCAUBAwEEAgEBAAIBAQMIBQEDAwEBAAIBAQMIBQEDAwEBAAIBAQMIBQEDAwEBAAIBAQMIBQEDAwEBAAIBAQMIBQEDAQQCAQEAAgEBAwgFAQMDAQEAAgEBAwIGBgEBBgIDAQUBAAIBAQMIBQEDAwEBAAIBAQMCBgYBAQYCAwEFAQACAQEDAgYGAQEGAgMBBQEAAgEBAwIGBgEBBgIDAQUBAAIBAQMCBgYBAQYCAwEFAQACAQEDCAUBAwMBAQACAQEDAgYGAQEGAgMBBQEAAgEBAwEGBgEBBgQFAQACAQEDAgYGAQEGAgMBBQEAAgEBAwEGBgEBBgQFAQACAQEDAQYGAQEGBAUBAAIBAQMBBgYBAQYEBQEAAgEBAwEGBgEBBgQFAQACAQEDAgYGAQEGAgMBBQEAAgEBAwEGBgEBBgQFAQADAQEGBQEBBgQBAQADAQEDAQYGAQEGBAUBAAMBAQYFAQEGBAEBAAMBAgYFAQEGBAEBBQEAAgECBgUBAQYEAQEFAQACAQIGBQEBBgQBAQUBAAIBAQMBBgYBAQYEBQEAAgECBgUBAQYEAQEFAQAFBggABgEBBgUBAQYEAQEABgYIAAcGCgAGBgoABgYKAAUBAQYFAQEGBAEBAAUGCgAIBgYACQYIAAkGBgAJBggACAYIAAgGCAAIBgkABwYIAAoGBAALBgYACwYEAAsGBgAKBgYACgYGAAkGCAAJBgYAGwYEAB0GAgAOBgIADgYCAAwGBgAMBgIA/wD/AP8A/wD/AP8A/wD/AP8AJgEHAGkBBwAHAQICAQMBAQEDAQQDAQEACAEHAAkBBwAJAQcACQEHABkBBwAHAQICAQMBAQEDAQQDAQEABQEBAgIDAQQBBQEDBAIBAQEABQECAgEDAQEBAwEEAwEBAAYBAgIBAwEBAQMBBAMBAQAGAQICAQMBAQEDAQQDAQEABgECAgEDAQEBAwEEAwEBAAgBBwAHAQICAQMBAQEDAQQDAQEABQEBAgIDAQQBBQEDBAIBAQEABAEBAwIEAQUBAwEGAgMCBAECAQEBAAMBAQICAwEEAQUBAwQCAQEBAAQBAQICAwEEAQUBAwQCAQEBAAQBAQICAwEEAQUBAwQCAQEBAAQBAQICAwEEAQUBAwQCAQEBAAUBAgIBAwEBAQMBBAMBAQAFAQECAgMBBAEFAQMEAgEBAQAEAQEDAgQBBQEDAQYCAwIEAQIBAQEAAgEBAwEEAgUBAwgBAQADAQEDAgQBBQEDAQYCAwIEAQIBAQEAAwEBAwIEAQUBAwEGAgMCBAECAQEBAAMBAQMCBAEFAQMBBgIDAgQBAgEBAQADAQEDAgQBBQEDAQYCAwIEAQIBAQEAAwEBAgIDAQQBBQEDBAIBAQEABAEBAwIEAQUBAwEGAgMCBAECAQEBAAIBAQMBBAIFAQMIAQEAAgEBBAMFAQMIAQEAAgEBAwEEAgUBAwgBAQACAQEDAQQCBQEDCAEBAAIBAQMBBAIFAQMIAQEAAgEBAwEEAgUBAwgBAQADAQEDAgQBBQEDAQYCAwIEAQIBAQEAAgEBAwEEAgUBAwgBAQACAQEEAwUBAwgBAQACAQEEAgMBBQEDCAEBAAIBAQQDBQEDCAEBAAIBAQQDBQEDCAEBAAIBAQQDBQEDCAEBAAIBAQQDBQEDCAEBAAIBAQMBBAIFAQMIAQEAAgEBBAMFAQMIAQEAAgEBBAIDAQUBAwgBAQACAQEDAwUBAwgBAQACAQEEAgMBBQEDCAEBAAIBAQQCAwEFAQMIAQEAAgEBBAIDAQUBAwgBAQACAQEEAgMBBQEDCAEBAAIBAQQDBQEDCAEBAAIBAQQCAwEFAQMIAQEAAgEBAwMFAQMIAQEAAgUBAwEGAgEBBQIGBAMCAQEAAgEBAwMFAQMIAQEAAgEBAwMFAQMIAQEAAgEBAwMFAQMIAQEAAgEBAwMFAQMIAQEAAgEBBAIDAQUBAwgBAQACAQEDAwUBAwgBAQACBQEDAQYCAQEFAgYEAwIBAQACBQEGBAIBBQEGBQMBAQEAAgUBAwEGAgEBBQIGBAMCAQEAAgUBAwEGAgEBBQIGBAMCAQEAAgUBAwEGAgEBBQIGBAMCAQEAAgUBAwEGAgEBBQIGBAMCAQEAAgEBAwMFAQMIAQEAAgUBAwEGAgEBBQIGBAMCAQEAAgUBBgQCAQUBBgUDAQEBAAMBAQYDAgEABgEBAAMFAQYEAgEFAQYFAwEBAQACBQEGBAIBBQEGBQMBAQEAAgUBBgQCAQUBBgUDAQEBAAIFAQYEAgEFAQYFAwEBAQACBQEDAQYCAQEFAgYEAwIBAQACBQEGBAIBBQEGBQMBAQEAAwEBBgMCAQAGAQEABAEBBgQACwEBBgMCAQAGAQEABAEBBgMCAQAGAQEABAEBBgMCAQAGAQEABAEBBgMCAQAGAQEAAwUBBgQCAQUBBgUDAQEBAAMBAQYDAgEABgEBAAQBAQYEAAwBAQYBAA0BAQYEAAsBAQYEAAsBAQYEAAsBAQYEAAsBAQYDAgEABgEBAAQBAQYEAAwBAQYBAA8BAQAOAQEGAQAOAQEGAQAOAQEGAQAOAQEGAQANAQEGBAAMAQEGAQAPAQEAHwEBAA8BAQABBgEADQEBAAEGAQANAQEAAQYBAAwBAQYBAA8BAQABBgEAbQEBAAEGAQD/AP8A/wD/AP8A/wCe","hair/shoulder_length":"BgAAAABQUFD/fX19/5GRkf9sbGz/MTEx/wD/AAYBBgAaAQYAWAECAgYBAgAIAQYACAECAgYBAgBVAQECBAMBAgUBAQAFAQICBgECAAUBAQIEAwECBQEBAFQBAQICAwICBgEBAAQBAQIEAwECBQEBAAQBAQICAwICBgEBAFMBAQQBAgEDAwIHAQEAAwEBAgIDAgIGAQEAAwEBBAECAQMDAgcBAQBSAQEEAQMBBAEDAgIHAQEAAgEBBAECAQMDAgcBAQACAQEEAQMBBAEDAgIHAQEABgEGAAoBBgAKAQYAGgEGAAYFAQQDAwICBQQBAgEFAQACAQEEAQMBBAEDAgIHAQEAAgUBBAMDAgIFBAECAQUBAAQBAgIGAQIABgECAgYBAgAGAQICBgECAAgBBgAIAQICBgECAAQFAQQDAwECAwQBAQECAQEBAgEFAQACBQEEAwMCAgUEAQIBBQEAAgUBBAMDAQIDBAEBAQIBAQECAQUBAAMBAQIEAwECBQEBAAQBAQIEAwECBQEBAAQBAQIEAwECBQEBAAUBAgIGAQIABQEBAgQDAQIFAQEAAwUBBAEFAQQCAQECAQQBAQEEAQEBBQECAQUBAAIFAQQDAwECAwQBAQECAQEBAgEFAQACBQEEAQUBBAIBAQIBBAEBAQQBAQEFAQIBBQEAAwEBAgIDAgIGAQEABAEBAgIDAgIGAQEABAEBAgIDAgIGAQEABAEBAgQDAQIFAQEABAEBAgIDAgIGAQEAAwUBBAEFAQQBAQEEAgADAQEFAQIBBQEAAgUBBAEFAQQCAQECAQQBAQEEAQEBBQECAQUBAAIFAQQBBQEEAQEBBAIAAwEBBQECAQUBAAIBAQQBAgEDAwIHAQEAAgEBBAECAQMDAgcBAQACAQEEAQIBAwMCBwEBAAMBAQICAwICBgEBAAMBAQQBAgEDAwIHAQEAAgUBBAEFAQEBAAcFAQIBBQEAAgUBBAEFAQQBAQEEAgADAQEFAQIBBQEAAgUBBAEFAQEBAAcFAQIBBQEAAgEBBAEDAQQBAwICBwEBAAIBAQQBAwEEAQMCAgcBAQACAQEEAQMBBAEDAgIHAQEAAgEBBAECAQMDAgcBAQACAQEEAQMBBAEDAgIHAQEAAgUBBAEFAQAIBQEEAQUBAAIFAQQBBQEBAQAHBQECAQUBAAIFAQQBBQEACAUBBAEFAQACBQEEAwMCAgUEAQIBBQEAAgUBBAMDAgIFBAECAQUBAAIFAQQDAwICBQQBAgEFAQACAQEEAQMBBAEDAgIHAQEAAgUBBAMDAgIFBAECAQUBAAIFAQQBAAoEAQUBAAIFAQQBBQEACAUBBAEFAQACBQEEAQAKBAEFAQACBQEEAwMBAgMEAQEBAgEBAQIBBQEAAgUBBAMDAQIDBAEBAQIBAQECAQUBAAIFAQQDAwECAwQBAQECAQEBAgEFAQACBQEEAwMCAgUEAQIBBQEAAgUBBAMDAQIDBAEBAQIBAQECAQUBAAMFAQAKBQEAAwUBBAEACgQBBQEAAwUBAAoFAQADBQEEAQUBBAIBAQIBBAEBAQQBAQEFAQIBBQEAAgUBBAEFAQQCAQECAQQBAQEEAQEBBQECAQUBAAIFAQQBBQEEAgEBAgEEAQEBBAEBAQUBAgEFAQACBQEEAwMBAgMEAQEBAgEBAQIBBQEAAgUBBAEFAQQCAQECAQQBAQEEAQEBBQECAQUBAAIFAQQCBQEABwUBBAEFAQADBQEACgUBAAMFAQQBBQEABwUBBAIFAQACBQEEAQUBBAEBAQQCAAMBAQUBAgEFAQACBQEEAQUBBAEBAQQCAAMBAQUBAgEFAQACBQEEAQUBBAEBAQQCAAMBAQUBAgEFAQACBQEEAQUBBAIBAQIBBAEBAQQBAQEFAQIBBQEAAgUBBAEFAQQBAQEEAgADAQEFAQIBBQEAAwUCAAkFAQADBQEEAgUBAAYFAQQCBQEAAwUBAAkFAgADBQEEAQUBAQEABwUBAgEFAQACBQEEAQUBAQEABwUBAgEFAQACBQEEAQUBAQEABwUBAgEFAQACBQEEAQUBBAEBAQQCAAMBAQUBAgEFAQACBQEEAQUBAQEABwUBAgEFAQATBQIACAUCABMFAQQBBQEACAUBBAEFAQACBQEEAQUBAAgFAQQBBQEAAgUBBAEFAQAIBQEEAQUBAAIFAQQBBQEBAQAHBQECAQUBAAIFAQQBBQEACAUBBAEFAQAyBQEEAQAKBAEFAQACBQEEAQAKBAEFAQACBQEEAQAKBAEFAQACBQEEAQUBAAgFAQQBBQEAAgUBBAEACgQBBQEAMwUBAAoFAQAEBQEACgUBAAQFAQAKBQEAAwUBBAEACgQBBQEAAwUBAAoFAQAzBQEEAgUBAAYFAQQCBQEAAgUBBAIFAQAGBQEEAgUBAAIFAQQCBQEABgUBBAIFAQADBQEACgUBAAMFAQQCBQEABgUBBAIFAQAzBQIACAUCAAQFAgAIBQIABAUCAAgFAgADBQEEAgUBAAYFAQQCBQEAAwUCAAgFAgBkBQIACAUCAP8A/wD/AP8A/wAcAQYAGgEGAAoBBgAKAQYACgEGABoBBgAIAQICBgECAAgBBgAIAQICBgECAAYBAgIGAQIABgECAgYBAgAGAQICBgECAAgBBgAIAQICBgECAAUBAQICAwMEAQIEAQEABQECAgYBAgAFAQECAgMDBAECBAEBAAQBAQICAwMEAQIEAQEABAEBAgIDAwQBAgQBAQAEAQECAgMDBAECBAEBAAUBAgIGAQIABQEBAgIDAwQBAgQBAQAEAQECAQMDBAICBAEBAAQBAQICAwMEAQIEAQEABAEBAgEDAwQCAgQBAQAEAQECAQMDBAICBAEBAAQBAQIBAwMEAgIEAQEABAEBAgEDAwQCAgQBAQAEAQECAgMDBAECBAEBAAQBAQIBAwMEAgIEAQEAAwEBBAECAQMBAgkBAQADAQECAQMDBAICBAEBAAMBAQQBAgEDAQIJAQEAAgEBBAECAQMBAgkBAQACAQEEAQIBAwECCQEBAAIBAQQBAgEDAQIJAQEAAwEBAgEDAwQCAgQBAQADAQEEAQIBAwECCQEBAAIBAQQBAwECCgEBAAIBAQQBAgEDAQIJAQEAAgEBBAEDAQIKAQEAAgEBBAEDAQIKAQEAAgEBBAEDAQIKAQEAAgEBBAEDAQIKAQEAAgEBBAECAQMBAgkBAQACAQEEAQMBAgoBAQACBQEEAgIKBQEAAgEBBAEDAQIKAQEAAgUBBAICCgUBAAIFAQQCAgoFAQACBQEEAgIKBQEAAgUBBAICCgUBAAIBAQQBAwECCgEBAAIFAQQCAgoFAQACBQEEAgIKBQEAAgUBBAICCgUBAAIFAQQCAgoFAQACBQEEAgIKBQEAAgUBBAICCgUBAAIFAQQCAgoFAQACBQEEAgIKBQEAAgUBBAICCgUBAAIFAQQDAgkFAQACBQEEAgIKBQEAAgUBBAMCCQUBAAIFAQQDAgkFAQACBQEEAwIJBQEAAgUBBAMCCQUBAAIFAQQCAgoFAQACBQEEAwIJBQEAAgUBBAQCCAUBAAIFAQQDAgkFAQACBQEEBAIIBQEAAgUBBAQCCAUBAAIFAQQEAggFAQACBQEEBAIIBQEAAgUBBAMCCQUBAAIFAQQEAggFAQACBQEEBQIHBQEAAgUBBAQCCAUBAAIFAQQFAgcFAQACBQEEBQIHBQEAAgUBBAUCBwUBAAIFAQQFAgcFAQACBQEEBAIIBQEAAgUBBAUCBwUBAAIFAQQHAgQEAQUBAAIFAQQFAgcFAQACBQEEBwIEBAEFAQACBQEEBwIEBAEFAQACBQEEBwIEBAEFAQACBQEEBwIEBAEFAQACBQEEBQIHBQEAAgUBBAcCBAQBBQEAAgUBBAwFAQACBQEEBwIEBAEFAQACBQEEDAUBAAIFAQQMBQEAAgUBBAwFAQACBQEEDAUBAAIFAQQHAgQEAQUBAAIFAQQMBQEAAwUBBAoFAQADBQEEDAUBAAMFAQQKBQEABAUBBAoFAQAEBQEECgUBAAQFAQQKBQEAAwUBBAwFAQADBQEECgUBAAMFAQQGAgMEAwUBAAMFAQQKBQEAAwUBBAYCAwQDBQEAAgUBBAYCAwQDBQEAAgUBBAYCAwQDBQEAAgUBBAYCAwQDBQEAAwUBBAoFAQADBQEEBgIDBAMFAQADBQIECAUCAAMFAQQGAgMEAwUBAAMFAgQIBQIABAUCBAgFAgAEBQIECAUCAAQFAgQIBQIAAwUBBAYCAwQDBQEAAwUCBAgFAgAGBQgABgUCBAgFAgAGBQgACAUIAAgFCAAIBQgABgUCBAgFAgAGBQgAGAUIAEgFCAD/AP8A/wD/AP8A/wD/AP8AMQEHAGkBBwAIAQEEAQIGAQIABwEHAAkBBwAJAQcACQEHABkBBwAIAQEEAQIGAQIABQEBBAECAwMBAgUBAQAFAQEEAQIGAQIABgEBBAECBgECAAYBAQQBAgYBAgAGAQEEAQIGAQIABwEHAAgBAQQBAgYBAgAFAQEEAQIDAwECBQEBAAQEAQICAwICBwEBAAMBAQQBAgMDAQIFAQEABAEBBAECAwMBAgUBAQAEAQEEAQIDAwECBQEBAAQBAQQBAgMDAQIFAQEABQEBBAECBgECAAUBAQQBAgMDAQIFAQEABAQBAgIDAgIHAQEAAgEBBAECAQMCAgIEAQIFAQEAAwQBAgIDAgIHAQEAAwQBAgIDAgIHAQEAAwQBAgIDAgIHAQEAAwQBAgIDAgIHAQEAAwEBBAECAwMBAgUBAQAEBAECAgMCAgcBAQACAQEEAQIBAwICAgQBAgUBAQACBQECBQQBAgYBAQACAQEEAQIBAwICAgQBAgUBAQACAQEEAQIBAwICAgQBAgUBAQACAQEEAQIBAwICAgQBAgUBAQACAQEEAQIBAwICAgQBAgUBAQADBAECAgMCAgcBAQACAQEEAQIBAwICAgQBAgUBAQACBQECBQQBAgYBAQACBQEEAQIDBAICAQQBAgEEAQIBBAEBAQACBQECBQQBAgYBAQACBQECBQQBAgYBAQACBQECBQQBAgYBAQACBQECBQQBAgYBAQACAQEEAQIBAwICAgQBAgUBAQACBQECBQQBAgYBAQACBQEEAQIDBAICAQQBAgEEAQIBBAEBAQACBQEEAQICBAMCAQQCBQEEAgEBAAIFAQQBAgMEAgIBBAECAQQBAgEEAQEBAAIFAQQBAgMEAgIBBAECAQQBAgEEAQEBAAIFAQQBAgMEAgIBBAECAQQBAgEEAQEBAAIFAQQBAgMEAgIBBAECAQQBAgEEAQEBAAIFAQIFBAECBgEBAAIFAQQBAgMEAgIBBAECAQQBAgEEAQEBAAIFAQQBAgIEAwIBBAIFAQQCAQEAAgUBBAQFAQQDBQEEAQUBAQEAAwUBBAECAgQDAgEEAgUBBAIBAQACBQEEAQICBAMCAQQCBQEEAgEBAAIFAQQBAgIEAwIBBAIFAQQCAQEAAgUBBAECAgQDAgEEAgUBBAIBAQACBQEEAQIDBAICAQQBAgEEAQIBBAEBAQACBQEEAQICBAMCAQQCBQEEAgEBAAIFAQQEBQEEAwUBBAEFAQEBAAMFAQQDBQIEAQUCAAcFAQQEBQEEAwUBBAEFAQEBAAMFAQQEBQEEAwUBBAEFAQEBAAMFAQQEBQEEAwUBBAEFAQEBAAMFAQQEBQEEAwUBBAEFAQEBAAMFAQQBAgIEAwIBBAIFAQQCAQEAAgUBBAQFAQQDBQEEAQUBAQEAAwUBBAMFAgQBBQIABwUBBAIFAQACBQEACQUBBAMFAgQBBQIABwUBBAMFAgQBBQIABwUBBAMFAgQBBQIABwUBBAMFAgQBBQIABwUBBAQFAQQDBQEEAQUBAQEAAwUBBAMFAgQBBQIABwUBBAIFAQACBQEACQUBBAIFAQAMBQEEAgUBAAIFAQAJBQEEAgUBAAIFAQAJBQEEAgUBAAIFAQAJBQEEAgUBAAIFAQAJBQEEAwUCBAEFAgAHBQEEAgUBAAIFAQAJBQEEAgUBAAwFAQQDBQEACwUBBAIFAQAMBQEEAgUBAAwFAQQCBQEADAUBBAIFAQAMBQEEAgUBAAIFAQAJBQEEAgUBAAwFAQQDBQEADAUBBAIFAQALBQEEAwUBAAsFAQQDBQEACwUBBAMFAQALBQEEAwUBAAsFAQQCBQEADAUBBAMFAQAMBQEEAgUBAAsFAQQDBQEADAUBBAIFAQAMBQEEAgUBAAwFAQQCBQEADAUBBAIFAQALBQEEAwUBAAwFAQQCBQEACwUBBAMFAQAMBQQACwUBBAMFAQALBQEEAwUBAAsFAQQDBQEACwUBBAMFAQAMBQEEAgUBAAsFAQQDBQEADAUEABwFBAAMBQMADQUDAA0FAwAMBQEEAwUBAAwFAwBtBQMA/wD/AP8A/wD/AB8=","hair/side_swept":"BAAAAABFRUX/ZGRk/5KSkv8A/wAFAQcAGQEHAFgBAQICAwQCAQECAAcBBwAIAQECAgMEAgEBAgBVAQECAgMDAgIDAQEBAgEBAQAFAQECAgMEAgEBAgAFAQECAgMDAgIDAQEBAgEBAQBTAQECAgMDAgcBAQADAQECAgMDAgIDAQEBAgEBAQADAQECAgMDAgcBAQBSAQECAgMCAgYDAQIBAQEAAgEBAgIDAwIHAQEAAgEBAgIDAgIGAwECAQEBAFIBAQIBAwMCBgMBAgEBAQACAQECAgMCAgYDAQIBAQEAAgEBAgEDAwIGAwECAQEBAAUBBwAJAQcACQEHABkBBwAGAQECAQMDAgYDAQIBAQEAAgEBAgEDAwIGAwECAQEBAAIBAQIBAwMCBgMBAgEBAQAEAQECAgMEAgEBAgAGAQECAgMEAgEBAgAGAQECAgMEAgEBAgAHAQcACAEBAgIDBAIBAQIABAEBAgEDAgIGAQEDAQIBAQEAAgEBAgEDAwIGAwECAQEBAAIBAQIBAwICBgEBAwECAQEBAAMBAQICAwMCAgMBAQECAQEBAAQBAQICAwMCAgMBAQECAQEBAAQBAQICAwMCAgMBAQECAQEBAAUBAQICAwQCAQECAAUBAQICAwMCAgMBAQECAQEBAAMBAQIBAwECAQEHAwECAQEBAAIBAQIBAwICBgEBAwECAQEBAAIBAQIBAwECAQEHAwECAQEBAAIBAQICAwMCBwEBAAIBAQICAwMCBwEBAAIBAQICAwMCBwEBAAMBAQICAwMCAgMBAQECAQEBAAMBAQICAwMCBwEBAAIBAQICAQEABwICAQEAAgEBAgEDAQIBAQcDAQIBAQEAAgEBAgIBAQAHAgIBAQACAQECAgMCAgYDAQIBAQEAAgEBAgIDAgIGAwECAQEBAAIBAQICAwICBgMBAgEBAQACAQECAgMDAgcBAQACAQECAgMCAgYDAQIBAQEAAgEBAgEBAQAIAgIBAQACAQECAgEBAAcCAgEBAAIBAQIBAQEACAICAQEAAgEBAgEDAwIGAwECAQEBAAIBAQIBAwMCBgMBAgEBAQACAQECAQMDAgYDAQIBAQEAAgEBAgIDAgIGAwECAQEBAAIBAQIBAwMCBgMBAgEBAQADAQEACgEBAAMBAQIBAQEACAICAQEAAwEBAAoBAQADAQECAQMDAgYDAQIBAQEAAgEBAgEDAwIGAwECAQEBAAIBAQIBAwMCBgMBAgEBAQACAQECAQMDAgYDAQIBAQEAAgEBAgEDAwIGAwECAQEBABMBAQAKAQEAEwEBAgEDAgIGAQEDAQIBAQEAAgEBAgEDAgIGAQEDAQIBAQEAAgEBAgEDAgIGAQEDAQIBAQEAAgEBAgEDAwIGAwECAQEBAAIBAQIBAwICBgEBAwECAQEBADIBAQIBAwECAQEHAwECAQEBAAIBAQIBAwECAQEHAwECAQEBAAIBAQIBAwECAQEHAwECAQEBAAIBAQIBAwICBgEBAwECAQEBAAIBAQIBAwECAQEHAwECAQEBADIBAQICAQEABwICAQEAAgEBAgIBAQAHAgIBAQACAQECAgEBAAcCAgEBAAIBAQIBAwECAQEHAwECAQEBAAIBAQICAQEABwICAQEAMgEBAgEBAQAIAgIBAQACAQECAQEBAAgCAgEBAAIBAQIBAQEACAICAQEAAgEBAgIBAQAHAgIBAQACAQECAQEBAAgCAgEBADMBAQAKAQEABAEBAAoBAQAEAQEACgEBAAMBAQIBAQEACAICAQEAAwEBAAoBAQBkAQEACgEBAP8A/wD/AP8A/wD/AP8AHgEGABoBBgAKAQYACgEGAAoBBgAaAQYACAECAgEDBgEBAAgBBgAIAQICAQMGAQEABgECAgEDBgEBAAYBAgIBAwYBAQAGAQICAQMGAQEACAEGAAgBAgIBAwYBAQAFAQEDAQICAwcBAQAFAQICAQMFAQIABQEBAwECAgMHAQEABAEBAwECAgMHAQEABAEBAwECAgMHAQEABAEBAwECAgMHAQEABQECAgEDBQECAAUBAQMBAgIDBwEBAAQCBQMHAAQBAQMBAgIDBwEBAAQCBQMHAAQCBQMHAAQCBQMHAAQCBQMHAAQBAQMBAgIDBwEBAAQCBQMHAAMBAQICAwECAQMIAQEAAwIFAwcAAwEBAgIDAQIBAwgBAQACAQECAgMBAgEDCAEBAAIBAQICAwECAQMIAQEAAgEBAgIDAQIBAwgBAQADAgUDBwADAQECAgMBAgEDCAEBAAIBAQICAwECAQMGAgIBAQACAQECAgMBAgEDCAEBAAIBAQICAwECAQMGAgIBAQACAQECAgMBAgEDBgICAQEAAgEBAgIDAQIBAwYCAgEBAAIBAQICAwECAQMGAgIBAQACAQECAgMBAgEDCAEBAAIBAQICAwECAQMGAgIBAQACAQECBAMGAgIBAQACAQECAgMBAgEDBgICAQEAAgEBAgQDBgICAQEAAgEBAgQDBgICAQEAAgEBAgQDBgICAQEAAgEBAgQDBgICAQEAAgEBAgIDAQIBAwYCAgEBAAIBAQIEAwYCAgEBAAIBAQIEAwYCAgEBAAIBAQIEAwYCAgEBAAIBAQIEAwYCAgEBAAIBAQIEAwYCAgEBAAIBAQIEAwYCAgEBAAIBAQIEAwYCAgEBAAIBAQIEAwYCAgEBAAIBAQIEAwYCAgEBAAIBAQIFAwECAQMBAgQBAQACAQECBAMGAgIBAQACAQECBQMBAgEDAQIEAQEAAgEBAgUDAQIBAwECBAEBAAIBAQIFAwECAQMBAgQBAQACAQECBQMBAgEDAQIEAQEAAgEBAgQDBgICAQEAAgEBAgUDAQIBAwECBAEBAAIBAQIMAQEAAgEBAgUDAQIBAwECBAEBAAIBAQIMAQEAAgEBAgwBAQACAQECDAEBAAIBAQIMAQEAAgEBAgUDAQIBAwECBAEBAAIBAQIMAQEAAgECAgoBAgACAQECDAEBAAIBAgIKAQIAAgECAgoBAgACAQICCgECAAIBAgIKAQIAAgEBAgwBAQACAQICCgECAAMBAgIIAQIAAwECAgoBAgADAQICCAECAAQBAgIIAQIABAECAggBAgAEAQICCAECAAMBAgIKAQIAAwECAggBAgAFAQECCAEBAAUBAgIIAQIABQEBAggBAQAGAQECCAEBAAYBAQIIAQEABgEBAggBAQAFAQICCAECAAUBAQIIAQEABgEKAAYBAQIIAQEABgEKAAYBCgAGAQoABgEKAAYBAQIIAQEABgEKABYBCgBGAQoA/wD/AP8A/wD/AP8A/wD/AP8AsQEHAGkBBwAHAQIDBwECAAcBBwAJAQcACQEHAAkBBwAZAQcABwECAwcBAgAEAQECAQMDAgEDBgEBAAQBAgMHAQIABQECAwcBAgAFAQIDBwECAAUBAgMHAQIABwEHAAcBAgMHAQIABAEBAgEDAwIBAwYBAQADAQECAQMCAgEDAQICAwQBAQADAQECAQMDAgEDBgEBAAMBAQIBAwMCAQMGAQEAAwEBAgEDAwIBAwYBAQADAQECAQMDAgEDBgEBAAQBAgMHAQIABAEBAgEDAwIBAwYBAQADAQECAQMCAgEDAQICAwQBAQADAQECBgMFAQEAAwEBAgEDAgIBAwECAgMEAQEAAwEBAgEDAgIBAwECAgMEAQEAAwEBAgEDAgIBAwECAgMEAQEAAwEBAgEDAgIBAwECAgMEAQEAAwEBAgEDAwIBAwYBAQADAQECAQMCAgEDAQICAwQBAQADAQECBgMFAQEAAwEBAgcDBAEBAAMBAQIGAwUBAQADAQECBgMFAQEAAwEBAgYDBQEBAAMBAQIGAwUBAQADAQECAQMCAgEDAQICAwQBAQADAQECBgMFAQEAAwEBAgcDBAEBAAMBAQIFAQECAQMCAgIBAQADAQECBwMEAQEAAwEBAgcDBAEBAAMBAQIHAwQBAQADAQECBwMEAQEAAwEBAgYDBQEBAAMBAQIHAwQBAQADAQECBQEBAgEDAgICAQEAAwEBAgMBAgICAwEBBAADAQECBQEBAgEDAgICAQEAAwEBAgUBAQIBAwICAgEBAAMBAQIFAQECAQMCAgIBAQADAQECBQEBAgEDAgICAQEAAwEBAgcDBAEBAAMBAQIFAQECAQMCAgIBAQADAQECAwECAgIDAQEEAAMBAQIDAQMCAQECAAYBAQIDAQICAgMBAQQAAwEBAgMBAgICAwEBBAADAQECAwECAgIDAQEEAAMBAQIDAQICAgMBAQQAAwEBAgUBAQIBAwICAgEBAAMBAQIDAQICAgMBAQQAAwEBAgMBAwIBAQIABgEBAgIBAQADAQIABwEBAgMBAwIBAQIABgEBAgMBAwIBAQIABgEBAgMBAwIBAQIABgEBAgMBAwIBAQIABgEBAgMBAgICAwEBBAADAQECAwEDAgEBAgAGAQECAgEBAAMBAgAIAQECAQEBAAMBAQAIAQECAgEBAAMBAgAHAQECAgEBAAMBAgAHAQECAgEBAAMBAgAHAQECAgEBAAMBAgAHAQECAwEDAgEBAgAGAQECAgEBAAMBAgAIAQECAQEBAAMBAQAJAQECAgEBAAwBAQIBAQEAAwEBAAkBAQIBAQEAAwEBAAkBAQIBAQEAAwEBAAkBAQIBAQEAAwEBAAgBAQICAQEAAwECAAgBAQIBAQEAAwEBAAkBAQICAQEADAEEAAwBAQICAQEADAEBAgIBAQAMAQECAgEBAAwBAQICAQEADAEBAgEBAQADAQEACQEBAgIBAQAMAQQAHAEEAAwBBAAMAQQADAEEAAwBAQICAQEADAEEAGwBBAD/AP8A/wD/AP8A/wCf","hair/slicked_back":"CAAAAABGRkb/fn5+/1hYWP+Hh4f/bGxs/w0NDf8AAAD/AP8ABgEGABoBBgBYAQICBgECAAgBBgAIAQICBgECAFUBAQIKAQEABQECAgYBAgAFAQECCgEBAFQDAQICBAICAQQDAgIDAQAEAQECCgEBAAQDAQICBAICAQQDAgIDAQBTAQECAQQCAgkBAQADAwECAgQCAgEEAwICAwEAAwEBAgEEAgIJAQEAUgEBAgIFAQIGBQECAgEBAAIBAQIBBAICCQEBAAIBAQICBQECBgUBAgIBAQAGAQYACgEGAAoBBgAaAQYABgEBAgMFAQIBAQECAgUBAgMBAQACAQECAgUBAgYFAQICAQEAAgEBAgMFAQIBAQECAgUBAgMBAQAEAQICBgECAAYBAgIGAQIABgECAgYBAgAIAQYACAECAgYBAgAEAQECAwMBAQEGAQECAwECAwEBAAIBAQIDBQECAQEBAgIFAQIDAQEAAgEBAgMDAQEBBgEBAgMBAgMBAQADAQECCgEBAAQBAQIKAQEABAEBAgoBAQAFAQICBgECAAUBAQIKAQEAAwYBBQECAgAGAgIFAQYBAAIBAQIDAwEBAQYBAQIDAQIDAQEAAgYBBQECAgAGAgIFAQYBAAMDAQICBAICAQQDAgIDAQAEAwECAgQCAgEEAwICAwEABAMBAgIEAgIBBAMCAgMBAAQBAQIKAQEABAMBAgIEAgIBBAMCAgMBAAQDAQUCAAYFAwADBgEFAQICAAYCAgUBBgEAAwMBBQIABgUDAAMBAQIBBAICCQEBAAIBAQIBBAICCQEBAAIBAQIBBAICCQEBAAMDAQICBAICAQQDAgIDAQADAQECAQQCAgkBAQADAwEHAQAIAQEHAQAEAwEFAgAGBQMABAMBBwEACAEBBwEAAwEBAgIFAQIGBQECAgEBAAIBAQICBQECBgUBAgIBAQACAQECAgUBAgYFAQICAQEAAgEBAgEEAgIJAQEAAgEBAgIFAQIGBQECAgEBAAMHAQAKBwEABAMBBwEACAEBBwEABAcBAAoHAQADAQECAwUBAgEBAQICBQECAwEBAAIBAQIDBQECAQEBAgIFAQIDAQEAAgEBAgMFAQIBAQECAgUBAgMBAQACAQECAgUBAgYFAQICAQEAAgEBAgMFAQIBAQECAgUBAgMBAQATBwEACgcBABMBAQIDAwEBAQYBAQIDAQIDAQEAAgEBAgMDAQEBBgEBAgMBAgMBAQACAQECAwMBAQEGAQECAwECAwEBAAIBAQIDBQECAQEBAgIFAQIDAQEAAgEBAgMDAQEBBgEBAgMBAgMBAQAyBgEFAQICAAYCAgUBBgEAAgYBBQECAgAGAgIFAQYBAAIGAQUBAgIABgICBQEGAQACAQECAwMBAQEGAQECAwECAwEBAAIGAQUBAgIABgICBQEGAQAzAwEFAgAGBQMABAMBBQIABgUDAAQDAQUCAAYFAwADBgEFAQICAAYCAgUBBgEAAwMBBQIABgUDADQDAQcBAAgBAQcBAAQDAQcBAAgBAQcBAAQDAQcBAAgBAQcBAAQDAQUCAAYFAwAEAwEHAQAIAQEHAQA0BwEACgcBAAQHAQAKBwEABAcBAAoHAQAEAwEHAQAIAQEHAQAEBwEACgcBAGQHAQAKBwEA/wD/AP8A/wD/AP8A/wAeAQYAGgEGAAoBBgAKAQYACgEGABoBBgAIAQICBgECAAgBBgAIAQICBgECAAYBAgIGAQIABgECAgYBAgAGAQICBgECAAgBBgAIAQICBgECAAUBAQIEBAECAQQBAgMBAQAFAQICBgECAAUBAQIEBAECAQQBAgMBAQAEAQECBAQBAgEEAQIDAQEABAEBAgQEAQIBBAECAwEBAAQBAQIEBAECAQQBAgMBAQAFAQICBgECAAUBAQIEBAECAQQBAgMBAQADAQECAgQCAgMEAwICAQEAAwEBAgQEAQIBBAECAwEBAAMBAQICBAICAwQDAgIBAQACAQECAgQCAgMEAwICAQEAAgEBAgIEAgIDBAMCAgEBAAIBAQICBAICAwQDAgIBAQADAQECBAQBAgEEAQIDAQEAAwEBAgIEAgIDBAMCAgEBAAIBAQIBBAECCgEBAAIBAQICBAICAwQDAgIBAQACAQECAQQBAgoBAQACAQECAQQBAgoBAQACAQECAQQBAgoBAQACAQECAQQBAgoBAQACAQECAgQCAgMEAwICAQEAAgEBAgEEAQIKAQEAAgEBAggFAQIDAQEAAgEBAgEEAQIKAQEAAgEBAggFAQIDAQEAAgEBAggFAQIDAQEAAgEBAggFAQIDAQEAAgEBAggFAQIDAQEAAgEBAgEEAQIKAQEAAgEBAggFAQIDAQEAAgEBAgMFAQIDBQICAwEBAAIBAQIIBQECAwEBAAIBAQIDBQECAwUCAgMBAQACAQECAwUBAgMFAgIDAQEAAgEBAgMFAQIDBQICAwEBAAIBAQIDBQECAwUCAgMBAQACAQECCAUBAgMBAQACAQECAwUBAgMFAgIDAQEAAwcBAgMFAgIBBQECAwcBAAMBAQIDBQECAwUCAgMBAQADBwECAwUCAgEFAQIDBwEABAcBAgMFAgIBBQECAwcBAAQHAQIDBQICAQUBAgMHAQAEBwECAwUCAgEFAQIDBwEAAwEBAgMFAQIDBQICAwEBAAMHAQIDBQICAQUBAgMHAQAEBwEFAQIDBQECBAUBBwEABAcBAgMFAgIBBQECAwcBAAQHAQUBAgMFAQIEBQEHAQAEBwEFAQIDBQECBAUBBwEABAcBBQECAwUBAgQFAQcBAAQHAQUBAgMFAQIEBQEHAQAEBwECAwUCAgEFAQIDBwEABAcBBQECAwUBAgQFAQcBAAQDAQUDAgQFAwMBAAQHAQUBAgMFAQIEBQEHAQAEAwEFAwIEBQMDAQAEAwEFAwIEBQMDAQAEAwEFAwIEBQMDAQAEAwEFAwIEBQMDAQAEBwEFAQIDBQECBAUBBwEABAMBBQMCBAUDAwEABAMBBQoDAQAEAwEFAwIEBQMDAQAEAwEFCgMBAAQDAQUKAwEABAMBBQoDAQAEAwEFCgMBAAQDAQUDAgQFAwMBAAQDAQUKAwEABAYBAwEFCAMBBgEABAMBBQoDAQAEBgEDAQUIAwEGAQAEBgEDAQUIAwEGAQAEBgEDAQUIAwEGAQAEBgEDAQUIAwEGAQAEAwEFCgMBAAQGAQMBBQgDAQYBAAUGAQEBBQYBAQYBAAUGAQMBBQgDAQYBAAUGAQEBBQYBAQYBAAYGAQEBBQYBAQYBAAYGAQEBBQYBAQYBAAYGAQEBBQYBAQYBAAUGAQMBBQgDAQYBAAUGAQEBBQYBAQYBAAgFBgAIBgEBAQUGAQEGAQAIBQYACgUGAAoFBgAKBQYACAYBAQEFBgEBBgEACAUGABoFBgBKBQYA/wD/AP8A/wD/AP8A/wD/AP8AswEBBQYAaQEBBQYACAEBAgcFAQAIAQEFBgAJAQEFBgAJAQEFBgAJAQEFBgAZAQEFBgAIAQECBwUBAAYBAQQCAgIEAwICBQEABgEBAgcFAQAHAQECBwUBAAcBAQIHBQEABwEBAgcFAQAIAQEFBgAIAQECBwUBAAYBAQQCAgIEAwICBQEABQEBAgUFAgIDAQEABAEBBAICAgQDAgIFAQAFAQEEAgICBAMCAgUBAAUBAQQCAgIEAwICBQEABQEBBAICAgQDAgIFAQAGAQECBwUBAAYBAQQCAgIEAwICBQEABQEBAgUFAgIDAQEAAwEBBQECBwUBAgEFAQEBAAQBAQIFBQICAwEBAAQBAQIFBQICAwEBAAQBAQIFBQICAwEBAAQBAQIFBQICAwEBAAQBAQQCAgIEAwICBQEABQEBAgUFAgIDAQEAAwEBBQECBwUBAgEFAQEBAAMBAQUCAgcFAQEBAAQBAQUBAgcFAQIBBQEBAQADAQEFAQIHBQECAQUBAQEAAwEBBQECBwUBAgEFAQEBAAMBAQUBAgcFAQIBBQEBAQAEAQECBQUCAgMBAQADAQEFAQIHBQECAQUBAQEAAwEBBQICBwUBAQEABAEBAwEFAgICBQMDAQAGAQEFAgIHBQEBAQAEAQEFAgIHBQEBAQAEAQEFAgIHBQEBAQAEAQEFAgIHBQEBAQAEAQEFAQIHBQECAQUBAQEAAwEBBQICBwUBAQEABAEBAwEFAgICBQMDAQAGAQEDAQUEAgIFAQAHAQEDAQUCAgIFAwMBAAYBAQMBBQICAgUDAwEABgEBAwEFAgICBQMDAQAGAQEDAQUCAgIFAwMBAAYBAQUCAgcFAQEBAAQBAQMBBQICAgUDAwEABgEBAwEFBAICBQEABwcBBgEDAQEBBQUABwEBAwEFBAICBQEABwEBAwEFBAICBQEABwEBAwEFBAICBQEABwEBAwEFBAICBQEABwEBAwEFAgICBQMDAQAGAQEDAQUEAgIFAQAHBwEGAQMBAQEFBQAIBwEGAwUCAQEACAcBBgEDAQEBBQUABwcBBgEDAQEBBQUABwcBBgEDAQEBBQUABwcBBgEDAQEBBQUABwEBAwEFBAICBQEABwcBBgEDAQEBBQUACAcBBgMFAgEBAAkHAQYDAAEFAQAKBwEGAwUCAQEACQcBBgMFAgEBAAkHAQYDBQIBAQAJBwEGAwUCAQEACAcBBgEDAQEBBQUACAcBBgMFAgEBAAkHAQYDAAEFAQALBwEGAQADBQEACQcBBgMAAQUBAAoHAQYDAAEFAQAKBwEGAwABBQEACgcBBgMAAQUBAAoHAQYDBQIBAQAJBwEGAwABBQEACwcBBgEAAwUBAAsHAQAOBwEGAQADBQEACgcBBgEAAwUBAAoHAQYBAAMFAQAKBwEGAQADBQEACQcBBgMAAQUBAAsHAQYBAAMFAQALBwEAEAcBAA4HAQAPBwEADwcBAA8HAQAOBwEGAQADBQEACwcBABAHAQAfBwEADwcBAA8HAQAPBwEADgcBABAHAQBvBwEA/wD/AP8A/wD/AP8AHw==","hair/spiky":"BwAAAABDQ0P/n5+f/4SEhP9mZmb/a2tr/2hoaP8ABQEBAAMBAQAbAQEAAwEBAFoBAQIBAQEDAQEBAwEBAQAKAQEAAwEBAAoBAQIBAQEDAQEBAwEBAQBZAQECAQMCAQEDAQEBAAkBAQIBAQEDAQEBAwEBAQAJAQECAQMCAQEDAQEBAFgBAgMBAQIDAgQBAQIABwEBAgEDAgEBAwEBAQAIAQIDAQECAwIEAQECAFUBAQIBAQEDBgICAQEABQECAwEBAgMCBAEBAgAFAQECAQEBAwYCAgEBAFMBAQIBAwEBAQMBBAUDAwEBAAMBAQIBAQEDBgICAQEAAwEBAgEDAQEBAwEEBQMDAQEABgEBAAMBAQALAQEAAwEBAAsBAQADAQEAGwEBAAMBAQAGAQECAQMCAQEDAQQFAwMBAQACAQECAQMBAQEDAQQFAwMBAQABAQECAQMCAQEDAQQFAwMBAQAFAQECAQEBAwEBAQMBAQEACQEBAgEBAQMBAQEDAQEBAAkBAQIBAQEDAQEBAwEBAQAKAQEAAwEBAAoBAQIBAQEDAQEBAwEBAQAFAQECAQMCAQEDAQQEAwQBAQABAQECAQMCAQEDAQQFAwMBAQABAQECAQMCAQEDAQQEAwQBAQAFAQECAQMCAQEDAQEBAAkBAQIBAwIBAQMBAQEACQEBAgEDAgEBAwEBAQAJAQECAQEBAwEBAQMBAQEACQEBAgEDAgEBAwEBAQAFAQECAQMCAQEDAQQEAwQBAQABAQECAQMCAQEDAQQEAwQBAQABAQECAQMCAQEDAQQEAwQBAQAEAQIDAQECAwIEAQECAAYBAgMBAQIDAgQBAQIABgECAwEBAgMCBAEBAgAHAQECAQMCAQEDAQEBAAgBAgMBAQIDAgQBAQIAAwEBAgEDAwQFAwMEAQEBAAEBAQIBAwIBAQMBBAQDBAEBAAEBAQIBAwMEBQMDBAEBAQADAQECAQEBAwYCAgEBAAQBAQIBAQEDBgICAQEABAEBAgEBAQMGAgIBAQAFAQIDAQECAwIEAQECAAUBAQIBAQEDBgICAQEAAgIBAwIEAwECBAEBAgMCBAEBAQABAQECAQMDBAUDAwQBAQEAAQIBAwIEAwECBAEBAgMCBAEBAQACAQECAQMBAQEDAQQFAwMBAQACAQECAQMBAQEDAQQFAwMBAQACAQECAQMBAQEDAQQFAwMBAQADAQECAQEBAwYCAgEBAAMBAQIBAwEBAQMBBAUDAwEBAAEBAQQCAQEEAQEBAAIBAQACAQQAAQIBAwIEAwECBAEBAgMCBAEBAQABAQEEAgEBBAEBAQACAQEAAgEEAAEBAQIBAwIBAQMBBAUDAwEBAAEBAQIBAwIBAQMBBAUDAwEBAAEBAQIBAwIBAQMBBAUDAwEBAAIBAQIBAwEBAQMBBAUDAwEBAAEBAQIBAwIBAQMBBAUDAwEBAAIBAgABAQIABwUBAQEAAQEBBAIBAQQBAQEAAgEBAAIBBAACAQIAAQECAAcFAQEBAAEBAQIBAwIBAQMBBAQDBAEBAAEBAQIBAwIBAQMBBAQDBAEBAAEBAQIBAwIBAQMBBAQDBAEBAAEBAQIBAwIBAQMBBAUDAwEBAAEBAQIBAwIBAQMBBAQDBAEBAAMBAQABAQEACAUBAAMBAgABAQIABwUBAQEAAwEBAAEBAQAIBQEAAgEBAgEDAgEBAwEEBAMEAQEAAQEBAgEDAgEBAwEEBAMEAQEAAQEBAgEDAgEBAwEEBAMEAQEAAQEBAgEDAgEBAwEEBAMEAQEAAQEBAgEDAgEBAwEEBAMEAQEAEwEBAAEBAQAIBQEAEgEBAgEDAwQFAwMEAQEBAAEBAQIBAwMEBQMDBAEBAQABAQECAQMDBAUDAwQBAQEAAQEBAgEDAgEBAwEEBAMEAQEAAQEBAgEDAwQFAwMEAQEBADECAQMCBAMBAgQBAQIDAgQBAQEAAQIBAwIEAwECBAEBAgMCBAEBAQABAgEDAgQDAQIEAQECAwIEAQEBAAEBAQIBAwMEBQMDBAEBAQABAgEDAgQDAQIEAQECAwIEAQEBADEBAQQCAQEEAQEBAAIBAQACAQQAAQEBBAIBAQQBAQEAAgEBAAIBBAABAQEEAgEBBAEBAQACAQEAAgEEAAECAQMCBAMBAgQBAQIDAgQBAQEAAQEBBAIBAQQBAQEAAgEBAAIBBAAyAQIAAQECAAcFAQEBAAIBAgABAQIABwUBAQEAAgECAAEBAgAHBQEBAQABAQEEAgEBBAEBAQACAQEAAgEEAAIBAgABAQIABwUBAQEAMwEBAAEBAQAIBQEABAEBAAEBAQAIBQEABAEBAAEBAQAIBQEAAwECAAEBAgAHBQEBAQADAQEAAQEBAAgFAQBkAQEAAQEBAAgFAQD/AP8A/wD/AP8A/wAeAQEAAwEBABsBAQADAQEACwEBAAMBAQALAQEAAwEBAAsBAQADAQEAGwEBAAMBAQAKAQEDAQEBAwEBAQIBAQEACgEBAAMBAQAKAQEDAQEBAwEBAQIBAQEACQEBAwEBAQMBAQECAQEBAAkBAQMBAQEDAQEBAgEBAQAJAQEDAQEBAwEBAQIBAQEACgEBAAMBAQAKAQEDAQEBAwEBAQIBAQEACQEBAwEBAQMCAgEBAQAJAQEDAQEBAwEBAQIBAQEACQEBAwEBAQMCAgEBAQAJAQEDAQEBAwICAQEBAAkBAQMBAQEDAgIBAQEACQEBAwEBAQMCAgEBAQAJAQEDAQEBAwEBAQIBAQEACQEBAwEBAQMCAgEBAQAHAQIEAQMCAQIDAQECAAgBAQMBAQEDAgIBAQEABwECBAEDAgECAwEBAgAGAQIEAQMCAQIDAQECAAYBAgQBAwIBAgMBAQIABgECBAEDAgECAwEBAgAIAQEDAQEBAwICAQEBAAcBAgQBAwIBAgMBAQIABQEBAgIDBwIBAQEABQECBAEDAgECAwEBAgAFAQECAgMHAgEBAQAEAQECAgMHAgEBAQAEAQECAgMHAgEBAQAEAQECAgMHAgEBAQAFAQIEAQMCAQIDAQECAAUBAQICAwcCAQEBAAMBAQMDBAIDBgIBAQEAAwEBAgIDBwIBAQEAAwEBAwMEAgMGAgEBAQACAQEDAwQCAwYCAQEBAAIBAQMDBAIDBgIBAQEAAgEBAwMEAgMGAgEBAQADAQECAgMHAgEBAQADAQEDAwQCAwYCAQEBAAIBAQMDBAMDBgIBAQEAAQEBAwMEAgMGAgEBAQACAQEDAwQDAwYCAQEBAAEBAQMDBAMDBgIBAQEAAQEBAwMEAwMGAgEBAQABAQEDAwQDAwYCAQEBAAEBAQMDBAIDBgIBAQEAAgEBAwMEAwMGAgEBAQABAQEDBAQDAwUCAQEBAAEBAQMDBAMDBgIBAQEAAQEBAwQEAwMFAgEBAQABAQEDBAQDAwUCAQEBAAEBAQMEBAMDBQIBAQEAAQEBAwQEAwMFAgEBAQABAQEDAwQDAwYCAQEBAAEBAQMEBAMDBQIBAQEAAQEBAwQEBAMEAgEBAQABAQEDBAQDAwUCAQEBAAEBAQMEBAQDBAIBAQEAAQEBAwQEBAMEAgEBAQABAQEDBAQEAwQCAQEBAAEBAQMEBAQDBAIBAQEAAQEBAwQEAwMFAgEBAQABAQEDBAQEAwQCAQEBAAEBAQQBAwMEBQMDAgEBAQABAQEDBAQEAwQCAQEBAAEBAQQBAwMEBQMDAgEBAQABAQEEAQMDBAUDAwIBAQEAAQEBBAEDAwQFAwMCAQEBAAEBAQQBAwMEBQMDAgEBAQABAQEDBAQEAwQCAQEBAAEBAQQBAwMEBQMDAgEBAQABAQEEAQMBBAkDAgIBAAEBAQQBAwMEBQMDAgEBAQABAQEEAQMBBAkDAgIBAAEBAQQBAwEECQMCAgEAAQEBBAEDAQQJAwICAQABAQEEAQMBBAkDAgIBAAEBAQQBAwMEBQMDAgEBAQABAQEEAQMBBAkDAgIBAAEBAQQNAQEAAQEBBAEDAQQJAwICAQABAQEEDQEBAAEBAQQNAQEAAQEBBA0BAQABAQEEDQEBAAEBAQQBAwEECQMCAgEAAQEBBA0BAQABAQEFAQQKAQIAAgEBBA0BAQABAQEFAQQKAQIAAgEBBQEECgECAAIBAQUBBAoBAgACAQEFAQQKAQIAAgEBBA0BAQABAQEFAQQKAQIAAwEBBAoBAQADAQEFAQQKAQIAAwEBBAoBAQAEAQEECgEBAAQBAQQKAQEABAEBBAoBAQADAQEFAQQKAQIAAwEBBAoBAQAFAQEECAEBAAUBAQQKAQEABQEBBAgBAQAGAQEECAEBAAYBAQQIAQEABgEBBAgBAQAFAQEECgEBAAUBAQQIAQEABwEBBAYBAQAHAQEECAEBAAcBAQQGAQEACAEBBAYBAQAIAQEEBgEBAAgBAQQGAQEABwEBBAgBAQAHAQEEBgEBABgBAQQGAQEAGwQCAA4EAgAOBAIACwEBBAYBAQALBAIA/wD/AP8A/wD/AP8A/wD/AP8AKQEBAAEBAgBsAQEAAQECAAgBBAIBAwECAQQBAQEACwEBAAEBAgAMAQEAAQECAAwBAQABAQIADAEBAAEBAgAcAQEAAQECAAgBBAIBAwECAQQBAQEABgEBBAEDAQQCAwEBAQMCBAEBAQAGAQQCAQMBAgEEAQEBAAcBBAIBAwECAQQBAQEABwEEAgEDAQIBBAEBAQAHAQQCAQMBAgEEAQEBAAsBAQABAQIACAEEAgEDAQIBBAEBAQAGAQEEAQMBBAIDAQEBAwIEAQEBAAQBAQIBBAQDAQEBAwMBAQAFAQEEAQMBBAIDAQEBAwIEAQEBAAUBAQQBAwEEAgMBAQEDAgQBAQEABQEBBAEDAQQCAwEBAQMCBAEBAQAFAQEEAQMBBAIDAQEBAwIEAQEBAAYBBAIBAwECAQQBAQEABgEBBAEDAQQCAwEBAQMCBAEBAQAEAQECAQQEAwEBAQMDAQEAAwEBAgEDAQEBAwEEAgEBBAIDAgEBAAQBAQIBBAQDAQEBAwMBAQAEAQECAQQEAwEBAQMDAQEABAEBAgEEBAMBAQEDAwEBAAQBAQIBBAQDAQEBAwMBAQAFAQEEAQMBBAIDAQEBAwIEAQEBAAQBAQIBBAQDAQEBAwMBAQADAQECAQMBAQEDAQQCAQEEAgMCAQEAAwEBAgEDAgQFAwIEAQEBAAMBAQIBAwEBAQMBBAIBAQQCAwIBAQADAQECAQMBAQEDAQQCAQEEAgMCAQEAAwEBAgEDAQEBAwEEAgEBBAIDAgEBAAMBAQIBAwEBAQMBBAIBAQQCAwIBAQAEAQECAQQEAwEBAQMDAQEAAwEBAgEDAQEBAwEEAgEBBAIDAgEBAAMBAQIBAwIEBQMCBAEBAQADAQECAQMBBAYDAgQBAQEAAwEBAgEDAgQFAwIEAQEBAAMBAQIBAwIEBQMCBAEBAQADAQECAQMCBAUDAgQBAQEAAwEBAgEDAgQFAwIEAQEBAAMBAQIBAwEBAQMBBAIBAQQCAwIBAQADAQECAQMCBAUDAgQBAQEAAwEBAgEDAQQGAwIEAQEBAAMBAQIBAwEEBgMCBAEBAQADAQECAQMBBAYDAgQBAQEAAwEBAgEDAQQGAwIEAQEBAAMBAQIBAwEEBgMCBAEBAQADAQECAQMBBAYDAgQBAQEAAwEBAgEDAgQFAwIEAQEBAAMBAQIBAwEEBgMCBAEBAQADAQECAQMBBAYDAgQBAQEAAwEBAwEEAwECBAEBAgMBBAEBAQADAQECAQMBBAYDAgQBAQEAAwEBAgEDAQQGAwIEAQEBAAMBAQIBAwEEBgMCBAEBAQADAQECAQMBBAYDAgQBAQEAAwEBAgEDAQQGAwIEAQEBAAMBAQIBAwEEBgMCBAEBAQADAQEDAQQDAQIEAQECAwEEAQEBAAMBAQQBAQEEAQEBAAIBAQACAQMAAwEBAwEEAwECBAEBAgMBBAEBAQADAQEDAQQDAQIEAQECAwEEAQEBAAMBAQMBBAMBAgQBAQIDAQQBAQEAAwEBAwEEAwECBAEBAgMBBAEBAQADAQECAQMBBAYDAgQBAQEAAwEBAwEEAwECBAEBAgMBBAEBAQADAQEEAQEBBAEBAQACAQEAAgEDAAQBAgYBAQIABAEBAAUBAQQBAQEEAQEBAAIBAQACAQMAAwEBBAEBAQQBAQEAAgEBAAIBAwADAQEEAQEBBAEBAQACAQEAAgEDAAMBAQQBAQEEAQEBAAIBAQACAQMAAwEBAwEEAwECBAEBAgMBBAEBAQADAQEEAQEBBAEBAQACAQEAAgEDAAQBAgYBAQIABAEBAAYBAQUBAwEBAQAMAQIGAQECAAQBAQAGAQIGAQECAAQBAQAGAQIGAQECAAQBAQAGAQIGAQECAAQBAQAFAQEEAQEBBAEBAQACAQEAAgEDAAQBAgYBAQIABAEBAAYBAQUBAwEBAQANBAEDAQEBAAwBAQUBAwEBAQAMAQEFAQMBAQEADAEBBQEDAQEBAAwBAQUBAwEBAQAMAQIGAQECAAQBAQAGAQEFAQMBAQEADQQBAwEBAQANAQIADgQBAwEBAQANBAEDAQEBAA0EAQMBAQEADQQBAwEBAQAMAQEFAQMBAQEADQQBAwEBAQANAQIAHgECAA4BAgAOAQIADgECAA4EAQMBAQEADQECAG4BAgD/AP8A/wD/AP8A/wCg","hairshades/hairshades":"BAAAAAAWFhb/an+Z/yoyQP8A/wD/AIQBDAAUAQwAVQEBAgEDAgECAgEDAgEBAAUBDAAFAQECAQMCAQICAQMCAQEAVwMDAAIDAwAHAQECAQMCAQICAQMCAQEABwMDAAIDAwBoAwMAAgMDAP8AFwEMAAQBDAAEAQwAFAEMADUBAQIBAwIBAgIBAwIBAQAGAQECAQMCAQICAQMCAQEABgEBAgEDAgECAgEDAgEBAAUBDAAFAQECAQMCAQICAQMCAQEANwMDAAIDAwAIAwMAAgMDAAgDAwACAwMABwEBAgEDAgECAgEDAgEBAAcDAwACAwMAaAMDAAIDAwD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AoQEBAAoBAQAUAQEACgEBAAQBAQAKAQEABAEBAAoBAQAEAQEACgEBABQBAQAKAQEAAwEBAAwBAQADAQEACgEBAAMBAQAMAQEAAgEBAAwBAQACAQEADAEBAAIBAQAMAQEAAwEBAAoBAQADAQEADAEBABIBAQAMAQEAQgEBAAwBAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ANQEHAGkBBwAIAQEAAwIBAwIBAQAJAQcACQEHAAkBBwAJAQcAGQEHAAgBAQADAgEDAgEBAAcBAQAQAQEAAwIBAwIBAQAIAQEAAwIBAwIBAQAIAQEAAwIBAwIBAQAIAQEAAwIBAwIBAQAJAQcACAEBAAMCAQMCAQEABwEBAB8BAQAPAQEADwEBAA8BAQAQAQEAAwIBAwIBAQAHAQEAbwEBAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wCm","jacket/blazer":"BQAAAABGRkb/n5+f/35+fv9zc3P/AP8A/wD/AP8A/wD/AP8A/wCLAQECAQAGAgEBAQAWAQECAQAGAgEBAQBVAQECAQMCAAQDAgIBAQEABQEBAgEABgIBAQEABQEBAgEDAgAEAwICAQEBAFQBAQMDAAQDAQAHAQECAQMCAAQDAgIBAQEABwMBAAQDAwEBAFYEAQMBAAwBAQMDAAQDAwEBAAwDAQQBAFgBAQQBAA4EAQMBAAQDAQQBAA4EAQEBAFgBAQQBAAQDAQAJAQEEAQAEBAEBAQAJAwEABAQBAQEABwEBAgEABgIBAQEABgEBAgEABgIBAQEABgEBAgEABgIBAQEABgEBAAgBAQAGAQECAQAGAgEBAQAHAQEEAQAEBAEBAQAIAQEEAQAEBAEBAQAIAQEEAQAEBAEBAQAGAQEAAQMCAAQDAwEBAAQBAQMDAAQDAgABAQEABAEBAwEACAMBAQEABAEBAAoBAQAEAQEDAwAEAwMBAQAGAQIABAECAAgBAQQBAAQEAQEBAAgBAgAEAQIABgEBAwEEAQMBAAQDAQQBAAEBAQAEAQEAAQQBAwEABAMBBAEDAQEBAAQBAQAKAQEABAEBAwEACQEBAAQBAQABBAEDAQAEAwEEAQABAQEAFgECAAQBAgAWAQEAAQQBAwEAFAMBBAEAAQEBAGYBAQQBABQEAQEBAGgBAQQBAAQEAQAKBAEABAQBAQEAKQQBAAQEAQA5AQEABgEBAAgBAQAGAQEAKAEBAAYBAQD/AP8A/wD/AP8A/wD/AP8A/wD/ABEBAQIBAwYCAQEBABYBAQIBAwYCAQEBAAYBAQIBAwYCAQEBAAYBAQIBAwYCAQEBAAYBAQIBAwYCAQEBAAYBAQIBAwYCAQEBAAYBAQIBAwYCAQEBAAUBAQIBAwgCAQEBAAUBAQIBAwYCAQEBAAUBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQMKAQEABAEBAgEDCAIBAQEABAEBAwoBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAGBAEDBgQBAAYBAQMKAQEABgQBAwYEAQAHAwoABgMKAAUBAQMKAQEABAEBAwoBAQAFAwoABwEBBAEDBAQBAQEACAQBAwYEAQAIAQEEAQMEBAEBAQAIBAEDBQQBAQEACAEBBAEDBQQBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBAQQBAwQEAQEBAAgBCAAIAQEEAQMEBAEBAQAIAQgACAEBBAEDBAQBAQEACAEBBAEDBAQBAQEACAEBBAEDBAQBAQEACAEBBAEDBAQBAQEACAEBBAEDBAQBAQEAGAEIABkBAgQCAQIACgECBAIBAgAKAQIEAgECAAoBAgQCAQIACgECBAIBAgD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wApAgEAbwIBAA0BAQIBAwEADwIBAA8CAQAPAgEADwIBAB8CAQANAQECAQMBAA0BAQMCAA0BAQIBAwIADAEBAgEDAgAMAQECAQMCAAwBAQIBAwIADAEBAAEDAQANAQECAQMCAAwBAQMCAAwBAQAQAQEDAwAMAQEDAwAMAQEDAwAMAQEDAwAMAQEDAwAMAQEDAwALAQEAAQMCAQEACwEBAA8BAQMEAAsBAQMEAAsBAQMEAAsBAQMEAAsBAQMEAAsBAQMEAA4BAQMBAAsBAQAPAQEDBAALAQEDBAALAQEDBAALAQEDBAALAQEDBAALAQEDBAANAQEDAgALAQEEAQACAwEACwEBAwQACwEBAwQACwEBAwQACwEBAwQACwEBAwQACwEBAwQADQMDAAwBBAALAQEEAQMDAAsBAQQBAwEBAgALAQEEAQMBAQIACwEBBAEDAQECAAsBAQQBAwEBAgALAQEEAQMBAQIACwEFABsBBQAMAQQADAEEAAwBBAAMAQQADAEEAP8A/wCI","jacket/open_shirt":"BQAAAABCQkL/kZGR/3p6ev9nZ2f/AP8A/wD/AP8A/wD/AP8A/wCLAQECAQAGAgEBAQAWAQECAQAGAgEBAQBVAQECAQMCBAEAAgQBAwICAQEBAAUBAQIBAAYCAQEBAAUBAQIBAwIEAQACBAEDAgIBAQEAVAEBAgEDAwACAwMCAQEBAAQBAQIBAwIEAQACBAEDAgIBAQEABAEBAgEDAwACAwMCAQEBAFQBAQIBAwEEAQMBAAIDAQAIAQECAQMDAAIDAwIBAQEACAMBAAIDAQQBAwECAQEBAFYBAQIBBAEAAgQBAAcBAQIBAwIEAQMBAAIDAQQBAwICAQEBAAcEAQACBAECAQEBAFgBAQIBAwEAAgMBAgEACQEBAgEEAQACBAECAQEBAAkCAQMBAAIDAQIBAQEABwEBAgEABgIBAQEABgEBAgEABgIBAQEABgEBAgEABgIBAQEABgEBAAgBAQAGAQECAQAGAgEBAQAHAQMAAgEDAAgBAQIBAwEAAgMBAgEBAQAIAQMAAgEDAAYBAQIBAwIEAQACBAEDAgIBAQEABAEBAgEDAgQBAAIEAQMCAgEBAQAEAQECAQAIAgEBAQAEAQECAQAIAgEBAQAEAQECAQMCBAEAAgQBAwICAQEBABYBAwACAQMAFgEBAgEDAwACAwMCAQEBAAQBAQIBAwMAAgMDAgEBAQAEAQECAQAIAgEBAQAEAQECAQAIAgEBAQAEAQECAQMDAAIDAwIBAQEANAEBAgEDAQQBAwEAAgMBAAwDAQACAwEEAQMBAgEBAQAoAwEAAgMBADoBAQIBBAEAAgQBAAwEAQACBAECAQEBACoEAQACBAEAOgEBAgEDAQACAwECAQAKAgEDAQACAwECAQEBACkCAQMBAAIDAQIBADkBAQABAQEAAgEBAAwBAQACAQEAAQEBACoBAQACAQEA/wD/AP8A/wD/AP8A/wD/AP8A/wATAQECAQQGAgEBAQAWAQECAQQGAgEBAQAGAQECAQQGAgEBAQAGAQECAQQGAgEBAQAGAQECAQQGAgEBAQAGAQECAQQGAgEBAQAGAQECAQQGAgEBAQAFAQECAQMIAgEBAQAFAQECAQQGAgEBAQAFAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMBBAEDBAQBAwECAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwEEAQMEBAEDAQIBAQEABAEBAgEDAQQBAwQEAQMBAgEBAQAEAQECAQMBBAEDBAQBAwECAQEBAAQBAQIBAwEEAQMEBAEDAQIBAQEABAEBAgEDAQQBAwQEAQMBAgEBAQAEAQECAQMBBAEDBAQBAwECAQEBAAYBAQIBBAEDAgQBAgEBAQAFAQECAQMCBAEDBAQBAwICAQEBAAUBAQIBBAEDAgQBAgEBAQAIAwUEAQIBAQEACAEBAgEEAQMFAAgBAQIBBAEDAgQBAgEBAQAIAQECAQQBAwIEAQIBAQEACAEBAgEEAQMCBAECAQEBAAgBAQIBAwQCAQEBAAgBAQIBBAEDAgQBAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQgACAEBAgEDBAIBAQEACAEIAAgBCAAIAQgACAEIAAgBCAAIAQgAGAEIAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ACQIBAG8CAQANAQECAQMBAQEADgIBAA8CAQAPAgEADwIBAB8CAQANAQECAQMCAAEBAQAKAQECAQMBAQEADAEBAwICAQAMAQEDAgIBAAwBAQMCAgEBAQALAQEDAgIBAAwBAQABAwEADQEBAwICAQAMAQECAQMCAQECAQAJAQICAQMBAQEADAEBAwICAQEBAAsBAQMCAgEBAQALAQEDBAALAQEDAgIBAQEACwEBAwICAQEBAAsBAQMCAgEBAQAMAwIBAQALAQEADwEBAwQCAQAKAQEDBQAKAQEDBQAKAQEDBQAKAQEDBQAKAQEDBQAOAwEACwEBAA8BAQMFAAoBAQMFAAoBAQMEAQEACgEBAwUACgEBAwUACgEBAwUADQMCAAsBAQIBAAIDAQALAQEDBAEBAAoBAQMEAQEACgEBAwQACwEBAwQBAQAKAQEDBAEBAAoBAQMEAQEADAMDABsBAQMEAAsBAQMCAA0BAQMCAA0BAQMCAA0BAQMCAA0BAQMCAP8A/wD/AAs=","jacket/vest":"BwAAAABwcHD/eXl5/25ubv9sbGz/h4eH/xUVFf8A/wD/AP8A/wD/AP8A/wD/AIwBAQAGAQEAGAEBAAYBAQBYAgEBAQAEAQECAQAIAQEABgEBAAgCAQEBAAQBAQIBAFkCAQMBAAIDAQIBAAkCAQEBAAQBAQIBAAkCAQMBAAIDAQIBAFoCAQMBAAIDAQALAgEDAQACAwECAQALAwEAAgMBAgEAWgIBAwEAAgMBAAsCAQMBAAIDAQIBAAsDAQACAwECAQBaAgEDAQACAwECAQAKAgEDAQACAwECAQAKAgEDAQACAwECAQAJAQEABgEBAAgBAQAGAQEACAEBAAYBAQAYAQEABgEBAAkCAQMBAAIDAQIBAAoCAQMBAAIDAQIBAAoCAQMBAAIDAQIBAAkCAQEBAAQBAQIBAAgCAQEBAAQBAQIBACgCAQEBAAQBAQIBABkCAQMBAAIDAQIBABoCAQMBAAIDAQIBAAoCAQMBAAIDAQIBACoCAQMBAAIDAQIBADoCAQMBAAIDAQAMAwEAAgMBAgEAKwMBAAIDAQA7AgEDAQACAwEADAMBAAIDAQIBACsDAQACAwEAOwIBAwEAAgMBAgEACgIBAwEAAgMBAgEAKgIBAwEAAgMBAgEAOwMBAAIDAQAMAwEAAgMBACwDAQACAwEA/wD/AP8A/wD/AP8A/wD/AP8A/wAVBAECBAQBABoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQUBAgIFAQALBAECBAQBAAsFAQICBQEEAQAKBAECAwUBBAEACgQBBQECAwQBAAoEAQUBAgIFAQQBAAoEAQUBAgIFAQQBAAoEAQUBAgIFAQQBAAoEAQIEAAsEAQUBAgIFAQQBAAsCBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEACgQBAgQEAQAKBAECBAQBAAoEAQIEBAEAGgQBAgQEAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AAoBAQBvAQEADQYBAAIGAQAOAQEADwEBAA8BAQAPAQEAHwEBAA0GAQABAgEBAQAMBgEAAgYBAAwGAQIDAAwGAQIDAAwGAQICAQEADAYBAgMADAYBAAECAQANBgECAwAMBgEAAQIBAQEACwYCAAIGAQAMBgECAgEBAAwGAQICAQEADAYBAgIBAQAMBgECAgEBAAwGAQICAQEADAYBAgIBAQALBgEAAgIBAQEACwYBAA8GAQEBAgIBAQALBgEBAQICAQEACwYBAQECAgEBAAsGAQEBAgIBAQALBgEBAQICAQEACwYBAQECAgEBAA8BAQALBgEADwYBAQECAgEBAAsGAQEBAgIBAQALBgEBAQICAQEACwYBAQECAgEBAAsGAQEBAgIBAQALBgEBAQICAQEADgIBAQEACwYBAgEAAgEBAAsGAQEBAgIBAQALBgEBAQICAQEACwYBAQECAgEBAAsGAQEBAgIBAQALBgEBAQICAQEACwYBAQECAgEBAA0CAgEBABsGAQEBAgIBAQALBgEBAQIBAA0GAQEBAgEADQYBAQECAQANBgEBAQIBAA0GAQEBAgEA/wD/AP8ACw==","lanyard/lanyard":"BAAAAABiYmL/BAQE/05OTv8A/wD/AP8A/wD/AP8A/wD/AP8ADwEBAAIBAQAcAQEAAgEBAF0BAgANAQEAAgEBAA0BAgBeAQIADgECAA4BAgBeAQIADgECAA4BAgBuAQIAnQEBAAIBAQAMAQEAAgEBACwBAQACAQEAPQECAA4BAgAuAQIAPgECAA4BAgAuAQIAPgECAA4BAgAuAQIA/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AOgIBAG8CAQAPAwEAAQIBAA0CAQAPAgEADwIBAA8CAQAfAgEADwMBAAECAQAOAQEAAQIBABwDAQABAgEADQMBAAECAQANAwEAAQIBAA0CAQAPAwEAAQIBAA4BAQABAgEADAIBAAEBAQIBAB4BAQAfAQEADwIBAA8BAQAPAQECAQANAgEAAQEBAG8BAQANAgEAAQEBAG8BAQAOAgEBAQBvAQEAPwEBAD8CAQD/AP8A/wB3","pants/jeans":"BgAAAAA6Ojr/iIiI/11dXf9ycnL/DAwM/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AjwEBAgEDAQEBAwICAQEBABgBAQIBAwEBAQQBAwECAQEBAFgBAQIBBAIDAQQBAgEBAQAIAQECAQMBAQEEAQMBAgEBAQAIAQECAQQBAwEEAgIBAQEAWAEBAgEEAQEBBQEEAQIBAQEACAEBAgEEBAIBAQEACAEBAgEEAQUBAQEEAQIBAQEAWAEBAgEEAQECAAsBAQIBBAEFAQEBBAECAQEBAAsBAgQBAgEBAQBYAQECAQMBAQEADAEBAgEEAQECBAECAQEBAAwBAQMBAgEBAQAJAgEABAIBAQEACAEBAgEABAIBACkBAQIBAAQCAQEBABgBAQIBAwEBAgMBAgEBAQAYAQECAQQBAwEEAgIBAQEACAEBAgEEAQMBBAICAQEBACgBAQIBBAEDAQQCAgEBAQA4AQECAQQBBQIEAQIBAAoCAQQBBQIEAQIBAQEAKQIBBAEFAgQBAgEAPAUCAA4FAgAMAQIFAgECAAoBAgUCAQIADAUCADwBAgACAQIACgECAAIBAgAKAQIAAgECAAoBAgACAQIACgECAAIBAgD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AlAEBAgEDAQQCAwEEAQEBABgBAQQBAwEEAgMBAgEBAQAIAQECAQMBBAEBAQQBAgEBAQAIAQECAQMBBAEBAQQBAgEBAQAIAQECAQMBBAIDAQIBAQEACAEBAgEDAQQCAwECAQEBAAgBAQIBAwEEAQEBBAECAQEBAAgBAQIBBAIDAgQBAQEACAEBAgEDAQQCAwECAQEBAAgBAQQBAwIEAgIBAQEACAEBBAYBAQAIAQEEBgEBAAgBAQQGAQEACAEBBAYBAQAIAQEEBgEBAAgBAQIBBAIBAQMBBAEBAQAIAQECAQQEAgEBAQAIAQEEAQMBAQEEAgIBAQEACQECBAIBAgAKAQIEAgECAAoBAgQCAQIACgECBAIBAgAKAQIEAgECAAkBAQIBBAEBAQUBAAsBAQIBBAEBAgQBAgEBAQALBQEBAQQBAgEBAQBYAQECAQMBAQEADAEBAgEEAQECBAECAQEBAAwBAQMBAgEBAQBoAQECAQMBAQIDAQIBAQEA/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AAgBAQQCAgEBAQAdBAIADgQCAA4EAgAOBAIADgQCAAsBAQQDAgEBAQALAQEEAQIBAQIACgEBBAMCAQEBAAoBAQQDAgEEAQAKAQEEAwIBBAEACgEBBAMCAQQBAAoBAQQDAgEEAQAKAQEEAwIBBAEACgECBAECAwALAQEEAQIBAQEACwEBBAICAQECAAoBAgIBBAECAQMBBAEACQECAgEEAQIBAwEEAQAJAQICAQQBAgEDAQQBAAkBAgIBBAECAQMBBAEACQECAgEEAQIBAwEEAQAJAQEEAQECBAECAgAKAQEEAQIBAQEACgECBAEDAQIBAQIACwECAgEDAgEBAAoBAgIBAwIBAQAKAQICAQMCAQEACgECAgEDAgEBAAoBAgIBAwIBAQAKBAEDAQECBAEACwEBBAECAQEBAAoBAQQCAgIADgECAA4BAgAOAQIADgECAA4BAgAuAQEA/wBZ","pants/shorts":"BQAAAAAwMDD/goKC/1BQUP9wcHD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/ABABAQIBAwEEAQEBAwECAQEBABgBAQIBAwEBAQQBAwECAQEBAFgBAQIBBAIBAQALAQECAQMBBAIDAQIBAQEACwEBBAICAQEBAFgBAQIBAwEBAQAMAQECAQQEAgEBAQAMAQEDAQIBAQEAaAEBAgEDAQECAwECAQEBAJkCAQAEAgEBAQAIAQECAQAEAgEAKQEBAgEABAIBAQEAOAEBAgEDAQQBAQEDAQIBAAoCAQMBAQEEAQMBAgEBAQApAgEDAQECAwECAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/ABYBAQIBAwEEAQEBAwECAQEBABgBAQIBAwEBAQQBAwECAQEBAAgBAQMCBAIDAgEBAAgBAQMCBAIDAgEBAAgBAQMCBAIDAgEBAAgBAQMCBAIDAgEBAAgBAQMCBAIDAgEBAAgBAQIBBAIBAQALAQECAQMBBAIDAQIBAQEACwEBBAICAQEBAAkBBgAKAQYACgEGAAoBBgAKAQYACQEBAgEDAQEBAAwBAQIBBAQCAQEBAAwBAQMBAgEBAQBoAQECAQMBAQIDAQIBAQEA/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ACQEBAgIEAQEBAB0EAgAOBAIADgQCAA4EAgAOBAIACwEBBAMCAQEBAAsBAQIBBAEBAQALAQEEAwIBAQEACgEBBAMCAQEBAAoBAQQDAgEBAQAKAQEEAwIBAQEACgEBBAMCAQEBAAoBAQQDAgEBAQALBAMCAQEBAAsBAQIBBAEBAQAKAQEEAwIBAQEADAEBBAIBAQAMAQEEAgEBAAwBAQQCAQEADAEBBAIBAQAMAQEEAgEBAA0CAgEBAP8A9w==","props/paper":"BQAAAAA5FiT/4ePp//////+iqq//AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wDfAQgACAEIAGgBAQIBAwQCAQEBAAgBAQIBAwQCAQEBAGgBAQMBAQMEAQMBAQEACAEBAwEBAwQBAwEBAQBoAQEDBgEBAAgBAQMGAQEAaAEBAwEBAQQBAQIDAQEBAAgBAQMBAQEEAQECAwEBAQBoAQECAQMEAgEBAQAIAQECAQMEAgEBAQBoAQgACAEIAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wCNAQEADwEBAG4BAQMBAA4BAQMBAG0BAQMBAQEADQEBAwEBAQBsAQEDAQEBAA0BAQMBAQEAbgEBAA8BAQD/AP8A/wD/AJY=","props/reading-glasses":"AgAAAAAAAAD/AP8A/wD/AP8A/wD/AP8A/wD/AF0BAwACAQMAdgECAAMBAgADAQIABgEDAAIBAwB2AQIAAwECAAMBAgBmAQMAAgEDAIgBAwACAQMA/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wCIAQYAfwEBAAoBBgBvAQEADwEBAH8BAQD/AP8A/wD/AP8A/wCY","shades/glasses":"AgAAAAAWFhb/AP8A/wD/AP8A/wD/AIoBAwACAQMAGAEDAAIBAwBWAQIAAwECAAMBAgAGAQMAAgEDAAYBAgADAQIAAwECAFUBAQADAQIAAwEBAAUBAgADAQIAAwECAAUBAQADAQIAAwEBAFcBAwACAQMABwEBAAMBAgADAQEABwEDAAIBAwBoAQMAAgEDAJgBAwACAQMACAEDAAIBAwAIAQMAAgEDABgBAwACAQMANgECAAMBAgADAQIABAECAAMBAgADAQIABAECAAMBAgADAQIABgEDAAIBAwAGAQIAAwECAAMBAgA1AQEAAwECAAMBAQAGAQEAAwECAAMBAQAGAQEAAwECAAMBAQAFAQIAAwECAAMBAgAFAQEAAwECAAMBAQA3AQMAAgEDAAgBAwACAQMACAEDAAIBAwAHAQEAAwECAAMBAQAHAQMAAgEDAGgBAwACAQMA/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AxgEHAGkBBwAPAQIACAEHAAkBBwAJAQcACQEHABkBBwAPAQIADgEBAA8BAgAOAQIADgECAA4BAgAIAQcADwECAA4BAQAfAQEADwEBAA8BAQAPAQEADwECAA4BAQBvAQEA/wD/AP8A/wD/AP8AmA==","shades/shades":"BAAAAAAWFhb/an+Z/yoyQP8A/wD/AP8A/wD/AP8AiAEMABQBDABVAQECAQMCAQICAQMCAQEABQEMAAUBAQIBAwIBAgIBAwIBAQBXAwMAAgMDAAcBAQIBAwIBAgIBAwIBAQAHAwMAAgMDAGgDAwACAwMA/wAXAQwABAEMAAQBDAAUAQwANQEBAgEDAgECAgEDAgEBAAYBAQIBAwIBAgIBAwIBAQAGAQECAQMCAQICAQMCAQEABQEMAAUBAQIBAwIBAgIBAwIBAQA3AwMAAgMDAAgDAwACAwMACAMDAAIDAwAHAQECAQMCAQICAQMCAQEABwMDAAIDAwBoAwMAAgMDAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ARwEHAGkBBwANAgEDAgEBAAgBBwAJAQcACQEHAAkBBwAZAQcADQIBAwIBAQAMAwMADQIBAwIBAQAMAgEDAgEBAAwCAQMCAQEADAIBAwIBAQAIAQcADQIBAwIBAQAMAwMAHQMDAA0DAwANAwMADQMDAA0CAQMCAQEADAMDAG0DAwD/AP8A/wD/AP8A/wCY","shoes/boots":"BQAAAABQUFD/cXFx/wYGBv+MjIz/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AJUBAQIBAwEAGAMBAgEBAQBhAwECAQQBAwEAGAMBBAECAQMBAFwDAQIBAQEDAQABAwIAGgMCAAEDAQEBAgEDAQBYAwEEAQIBAwEADAMBAgEBAQMCAQECAQMBAAwDAQIBBAEDAQBZAwIADQMBBAECAQMCAgEEAQMBAA0DAgAQAwEACAMBAC8DAQAGAwEAGQMCAAIDAgAZAwEEAQIBAwICAQQBAwEACAMBBAECAQMCAgEEAQMBAAgDAQQBAgEDAgIBBAEDAQAIAwEEAQIBAwICAQQBAwEACAMBBAECAQMCAgEEAQMBADkDAQAEAwEACgMBAAQDAQAKAwEABAMBAAoDAQAEAwEACgMBAAQDAQD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wCaAQECAQMBABgDAQIBAQEAYQMBAgEEAQMBABgDAQQBAgEDAQBcAwECAQEBAwEAAQMCABoDAgABAwEBAQIBAwEAWAMBBAECAQMBAAwDAQIBAQEDAgEBAgEDAQAMAwECAQQBAwEAWQMCAA0DAQQBAgEDAgIBBAEDAQANAwIAagMCAAIDAgD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AHgMCAA4DAgAOAwIADgMCAA4DAgAOAwIABwMBAQEABQMCAB0BAgIBAwEADAECAgEDAQAMAQICAQMBAAwBAgIBAwEADAECAgEDAQAMAQICAQMBAAUDAQEBAgEDAQADAQICAQMBAAgDAQEBAgEDAQAKAwEBAQIBAAMDAQIBBAEDAQAMAwECAQQBAwEADAMBAgEEAQMBAAwDAQIBBAEDAQAMAwECAQQBAwEADAMBAgEEAQMBAAUDAQIBBAEDAQADAwECAQQBAwEACAMBAgEEAQMBAAoDAQIBBAEDAQADAwIADgMCAA4DAgAOAwIADgMCAA4DAgAHAwIABQMCAAoDAgAMAwIA2Q==","shoes/sneakers":"BAAAAAAODg7/c3Nz/4yMjP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wAVAQECAQMBAQEAGAEBAwECAQEBAFwBAQACAQEAAQECABoBAgBdAQEDAQIBAQEAIAEBAgEDAQEBAFkBAgANAQEDAQIBAQICAQMBAQEADQECABABAQAIAQEALwEBAAYBAQAZAQIAAgECABkBAQMBAgEBAgIBAwEBAQAIAQEDAQIBAQICAQMBAQEACAEBAwECAQECAgEDAQEBAAgBAQMBAgEBAgIBAwEBAQAIAQEDAQIBAQICAQMBAQEAOQEBAAQBAQAKAQEABAEBAAoBAQAEAQEACgEBAAQBAQAKAQEABAEBAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AGgEBAgEDAQEBABgBAQMBAgEBAQBhAQIAGgECAF0BAQMBAgEBAQAgAQECAQMBAQEAWQECAA0BAQMBAgEBAgIBAwEBAQANAQIAagECAAIBAgD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AHgECAA4BAgAOAQIADgECAA4BAgAOAQIADgECAB8CAQEBAA4CAQEBAA4CAQEBAA4CAQEBAA4CAQEBAA4CAQEBAAUBAQACAQEAIwEBAgEDAQEBAAwBAQIBAwEBAQAMAQECAQMBAQEADAEBAgEDAQEBAAwBAQIBAwEBAQAMAQECAQMBAQEABQEBAgEDAQEBAAMBAQIBAwEBAQAIAQECAQMBAQEACgEBAgEDAQEBAAMBAgAOAQIADgECAA4BAgAOAQIADgECAAcBAgAFAQIACgECAAwBAgDZ","top/long_sleeved_shirt":"BQAAAAA1NTX/jY2N/21tbf9jY2P/AP8A/wD/AP8A/wD/AP8A/wCLAQECAQAGAgEBAQAWAQECAQAGAgEBAQBVAQECAQMBBAYDAQIBAQEABQEBAgEABgIBAQEABQEBAgEDAQQGAwECAQEBAFQBAQIBAwgCAQEBAAQBAQIBAwEEBgMBAgEBAQAEAQECAQMIAgEBAQBUAQECAQMBBAEDBAAIAQECAQMIAgEBAQAIAwQEAQMBAgEBAQBWAQECAQQBAwIEAQAHAQECAQMCBAEDBAQBAwICAQEBAAcEAQMCBAECAQEBAFgBAQIBAwQCAQAJAQECAQQBAwIEAQIBAQEACQIBAwQCAQEBAAcBAQIBAAYCAQEBAAYBAQIBAAYCAQEBAAYBAQIBAAYCAQEBAAYBAQAIAQEABgEBAgEABgIBAQEABwEIAAgBAQIBAwQCAQEBAAgBCAAGAQECAQMBBAYDAQIBAQEABAEBAgEDAQQGAwECAQEBAAQBAQIBAAgCAQEBAAQBAQIBAAgCAQEBAAQBAQIBAwEEBgMBAgEBAQAWAQgAFgEBAgEDCAIBAQEABAEBAgEDCAIBAQEABAEBAgEACAIBAQEABAEBAgEACAIBAQEABAEBAgEDCAIBAQEANAEBAgEDAQQBAwQADAMEBAEDAQIBAQEAKAMEADoBAQIBBAEDAgQBAAwEAQMCBAECAQEBACoEAQMCBAEAOgEBAgEDBAIBAAoCAQMEAgEBAQApAgEDBAIBADkBAQABAQQADAEEAAEBAQAqAQQA/wD/AP8A/wD/AP8A/wD/AP8A/wATAQECAQQGAgEBAQAWAQECAQQGAgEBAQAGAQECAQQGAgEBAQAGAQECAQQGAgEBAQAGAQECAQQGAgEBAQAGAQECAQQGAgEBAQAGAQECAQQGAgEBAQAFAQECAQMIAgEBAQAFAQECAQQGAgEBAQAFAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMIAgEBAQAEAQECAQMBBAEDBAQBAwECAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwEEAQMEBAEDAQIBAQEABAEBAgEDAQQBAwQEAQMBAgEBAQAEAQECAQMBBAEDBAQBAwECAQEBAAQBAQIBAwEEAQMEBAEDAQIBAQEABAEBAgEDAQQBAwQEAQMBAgEBAQAEAQECAQMBBAEDBAQBAwECAQEBAAYBAQIBBAEDAgQBAAcBAQIBAwIEAQMEBAEDAgIBAQEABwQBAwIEAQIBAQEACQMEBAECAQEBAAgBAQIBBAEDBAAJAQECAQQBAwIEAQIBAQEACAEBAgEEAQMCBAECAQEBAAgBAQIBBAEDAgQBAgEBAQAIAQECAQMEAAoBAQIBBAEDAgQBAgEBAQAKAwQCAQEBAAkDBQIBAQEACAEBAgEDBQAJAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQcACQEBAgEDBAIBAQEACQEHAAkBBwAIAQcACQEIAAgBCAAIAQgAGAEIAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ACQMBAG8DAQANAQEDAgECAA0DAQAPAwEADwMBAA8DAQAfAwEADQEBAwIBAwAKAQEDAgECAAsBAQMCAgEBAQALAQEDAgIBAQEACwEBAwICAQEBAAsBAQMCAgEBAQALAQEAAQMBAA0BAQMCAgEBAQALAQEDAgECAwEACQECAwIBAQIBAQEACgEBAwICAQEBAAsBAQMCAgEBAQALAQEDBAALAQEDAgIBAQEACwEBAwICAQEBAAsBAQMCAgEBAQAMAwIBAQIBAQEACQEBAAQCAQEBAAkBAQMFAAoBAQMFAAoBAQMFAAoBAQMFAAoBAQMFAAoBAQMFAA4DAQIBAQEACQEBAAQCAQEBAAkBAQMFAAoBAQMFAAoBAQMEAQEACgEBAwUACgEBAwUACgEBAwUADQMCAgEBAQAJAQEDAQACAwECAQEBAAkBAQMEAQEACgEBAwQBAQAKAQEDBAIBAQEACQEBAwQBAQAKAQEDBAEBAAoBAQMEAQEADAMDAgEBAQAZAQEDBAIBAQEACQEBAwIAAgIBAQEACQEBAwIAAgIBAQEACQEBAwIAAgIBAQEACQEBAwIAAgIBAQEACQEBAwIAAgIBAQEA/wD/AP8ABw==","top/tshirt":"BQAAAAA0NDT/jo6O/25ubv9jY2P/AP8A/wD/AP8A/wD/AP8A/wCLAQECAQAGAgEBAQAWAQECAQAGAgEBAQBVAQECAQMBBAYDAQIBAQEABQEBAgEABgIBAQEABQEBAgEDAQQGAwECAQEBAFQBAQIBAwYACAEBAgEDAQQGAwECAQEBAAgDBgIBAQEAVgMBBAEDBAAIAQECAQMIAgEBAQAIAwQEAQMBAFgBAQIBBAEDAgQBAAoDAQQBAwQEAQMBAAoEAQMCBAECAQEBAFgBAQIBAwQCAQAJAQECAQQBAwIEAQIBAQEACQIBAwQCAQEBAAcBAQIBAAYCAQEBAAYBAQIBAAYCAQEBAAYBAQIBAAYCAQEBAAYBAQAIAQEABgEBAgEABgIBAQEABwEIAAgBAQIBAwQCAQEBAAgBCAAGAQEAAQMBBAYDAQIBAQEABAEBAgEDAQQGAwEAAQEBAAQBAQIBAAgCAQEBAAQBAQAKAQEABAEBAgEDAQQGAwECAQEBABYBCAAWAQECAQMIAAEBAQAEAQEAAQMIAgEBAQAEAQEACgEBAAQBAQIBAAkBAQAEAQEAAQMIAAEBAQA0AQEAAQMBBAEDBAAMAwQEAQMBAAEBAQAoAwQAOgEBAgEEAQMCBAEADAQBAwIEAQIBAQEAKgQBAwIEAQA6AQECAQMEAgEACgIBAwQCAQEBACkCAQMEAgEAOQEBAAEBBAAMAQQAAQEBACoBBAD/AP8A/wD/AP8A/wD/AP8A/wD/ABMBAQIBBAYCAQEBABYBAQIBBAYCAQEBAAYBAQIBBAYCAQEBAAYBAQIBBAYCAQEBAAYBAQIBBAYCAQEBAAYBAQIBBAYCAQEBAAYBAQIBBAYCAQEBAAUBAQIBAwgCAQEBAAUBAQIBBAYCAQEBAAUBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAQBAQIBAwgCAQEBAAYDAQQBAwQACAEBAgEDCAIBAQEACAMEBAEDAQAHAgEDAQQBAwQAAQMBAgEABgIBAwEEAQMEAAEDAQIBAAUBAQIBAwEEAQMEAAEDAQIBAQEABAEBAgEDAQQBAwQAAQMBAgEBAQAFAgEDAQQBAwQAAQMBAgEABwEBAgEEAQMCBAEACgMBBAEDBAQBAwEACgQBAwIEAQIBAQEACQMEBAECAQEBAAgBAQIBBAEDBAAJAQECAQQBAwIEAQIBAQEACAEBAgEEAQMCBAECAQEBAAgBAQIBBAEDAgQBAgEBAQAIAQECAQMEAAoBAQIBBAEDAgQBAgEBAQAKAwQCAQEBAAkDBQIBAQEACAEBAgEDBQAJAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQcACQEBAgEDBAIBAQEACQEHAAkBBwAIAQcACQEIAAgBCAAIAQgAGAEIAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ACQMBAG8DAQANAQEDAgECAA0DAQAPAwEADwMBAA8DAQAfAwEADQEBAwIBAwAKAQEDAgECAAsBAQMCAgEBAQALAQEDAgIBAQEACwEBAwICAQEBAAsBAQMCAgEBAQALAQEAAQMBAA0BAQMCAgEBAQAMAwIBAgMBAAkBAQAEAgEBAQAKAQEDAgIBAQEACwEBAwICAQEBAAsBAQMEAAsBAQMCAgEBAQALAQEDAgIBAQEACwEBAwICAQEBAA4BAQIBAQEACQEBAAQCAQEBAAkBAQMFAAoBAQMFAAoBAQMFAAoBAQMFAAoBAQMFAAoBAQMFAA4DAQIBAQEACQEBAAQCAQEBAAkBAQMFAAoBAQMFAAoBAQMEAQEACgEBAwUACgEBAwUACgEBAwUADQMCAgEBAQAJAQEDAQACAwECAQEBAAkBAQMEAQEACgEBAwQBAQAKAQEDBAIBAQEACQEBAwQBAQAKAQEDBAEBAAoBAQMEAQEADAMDAgEBAQAZAQEDBAIBAQEACQEBAwIAAgIBAQEACQEBAwIAAgIBAQEACQEBAwIAAgIBAQEACQEBAwIAAgIBAQEACQEBAwIAAgIBAQEA/wD/AP8ABw==","top/turtleneck":"BAAAAAB9fX3/NTU1/2FhYf8A/wD/AP8A/wD/AP8A/wD/ACwBAQBfAQEABgECABYBAgAGAQEAVgIBAQMCAQECAgEBAwIBAAYBAQAGAQEABgIBAQMCAQECAgEBAwIBAFQCAQEBAgEBAgMCAQICAgEBAgEAAwIBAQMCAQECAgEBAwIBAAMCAQEBAgIBAgMCAQICAQEBAgEAVAIBAQECAQMBAQQAAwEBAgEAAwIBAQECAQECAwIBAgIBAQECAQADAgEBAQACAgEBBAMBAgEBAQIBAFQCAQEBAgEDAQEEAAcCAQECAgEDAQEEAwECAQECAgEAAwIBAAIDAQEEAwECAQEBAFcCAgMEAgEABgIBAQICAQMBAQQDAQIBAQICAQAGAgEDBAICAAECAQAGAQEABgEBAAgBAQAGAQEACAEBAAYBAQAHAgEACAIBAAcBAQAGAQEAFQIBAAICAgMEAgIAAgIBABMCAQEDAgEBAgIBAQMCAQAEAgEBAwIBAQICAQEDAgEABAIBAQEACAEBAgEABAIBAQEACAEBAgEABAIBAQMCAQECAgEBAwIBADQCAQEBAgEBAgMCAQICAQEBAgEABAIBAQECAQECAwIBAgIBAQECAQAEAgEACgIBAAQCAQEBAAgBAQIBAAQCAQEBAgEBAgMCAQICAQEBAgEANAIBAQECAQMBAQQADAEEAwECAQEBAgEAKAEEADkBAQABAgEDBAAMAwQCAQABAQEAKQMEADsCAQMEAgEACgIBAwQCAQAqAgEDBAIBAP8A/wD/AP8A/wD/AP8A/wD/AP8AEwIBAwYCAQAYAgEDBgIBAAgCAQMGAgEACAIBAwYCAQAIAgEDBgIBAAgCAQMGAgEACAIBAwYCAQAHAgEDAQEGAwECAQAHAgEDBgIBAAcCAQMBAQYDAQIBAAYCAQMBAQYDAQIBAAYCAQMBAQYDAQIBAAYCAQMBAQYDAQIBAAYCAQMBAQYDAQIBAAYCAQMBAQYDAQIBAAUCAQEBAwEBBgMBAQECAQAFAgEDAQEGAwECAQAFAgEBAQMBAQYDAQEBAgEABAIBAQEDAQEGAwEBAQIBAAQCAQEBAwEBBgMBAQECAQAEAgEBAQMBAQYDAQEBAgEABAIBAQEDAQEGAwEBAQIBAAQCAQEBAwEBBgMBAQECAQAEAgEBAQIBAQYCAQEBAgEABAIBAQEDAQEGAwEBAQIBAAQCAQEBAgEBBgIBAQECAQAEAgEBAQMBAQYDAQEBAgEABAIBAQEDAQEGAwEBAQIBAAQCAQEBAwEBBgMBAQECAQAEAgEBCgIBAAQCAQEBAwEBBgMBAQECAQAEAgEBAQIBAQYCAQEBAgEABAIBAQECAQEGAgEBAQIBAAQCAQEBAgEBBgIBAQECAQAEAgEBAQIBAQYCAQAIAgEBBgIBAQECAQAEAgEBAQIBAQYCAQEBAgEABAIBAQECAQEGAgEBAQIBAAYCAQEGAgEABgIBAAECBwACAgEAAwIBAQICAQEGAgEBAgIBAAMCAQACAgcAAQIBAAQCAQABAgEBBgAJAgEBBgIBAAECAQAEAgEAAQIBAwIBAgMCAAICAQAEAgEAAQIBAQYAAgIBAAYCAQEGABYCAQECAggBAgIBABUCCAAIAggACAIIAAgCCAAIAggAFQIBAAICAQAGAgEAAgIBABwCAQAIAgEADwIBAAYCAQAIAgEABgIBAAgCAQAGAgEA/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AJwIBAG8CAQAPAwICAQANAgEAXwMCAgEADQEDAgIACwMCAgEADQMCAA4DAgAOAwIAHgMCAA4BAwICAAsBAwMBAgEACwECAwECAgALAQMCAgALAQMCAgALAQMCAgALAwICAQANAQMCAgALAQMDAQIBAAoCAQECAwEBAQIBAAsBAgIBAwECAQAKAwEBAQIBAQEDAQALAwEBAQIBAwECAgAKAwEBAQIBAQEDAQALAwEBAQIBAQECAgAKAwEBAQIBAQEDAQAKAgEBAwMBAQECAQAKAgEBAgMBAQECAQAJAgIBAgMBAgIACgMBAQECAQMBAgIACgMBAQECAQMBAQIACgMBAQECAQMBAgIACgMBAQECAQMBAgIACgMBAQECAQMBAgIACQIBAQICAQMBAQECAQAKAgEAAgIBAQECAQAJAgEBAQMBAgEDAQEBAAoDAQECAgEDAQEBAAoDAQECAgIBAQAKAwEBAgIBAwEBAQAKAwEBAgIBAwEBAQAKAwEBAgIBAwEBAQAMAgEBAwIBAA0CAQEBAgEACQIBAQEDAQICAQEACgMBAQMCAQEBAAoDAQEDAAECAgAJAwEBAwIBAQEACgMBAQMCAQEBAAoDAQEDAgEBAQAMAgIBAgIBABkCBwAJAwEBAgMCAgIACQMBAQIDAgABAgEACQMBAQIDAgICAAkDAQECAwICAgAJAwEBAgMCAgIADwIBACkDAwANAwMADQMDAA0DAwANAwMA/wD/AP8ACw==","under/bust":"BAAAAAA6Ojr/cXFx/4KCgv8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AEAEBAgEDBAIBAQEAGAEBAgEDBAIBAQEAWQECAwIBAgAJAQECAQMEAgEBAQAJAQIDAgECAFwBAgAMAQIDAgECAAwBAgBuAQIAnAMCAgIDAgEBAAgBAQMCAgIDAgApAQEDAgICAwIBAQA6AQEDAgEBAAwBAQMCAQEALAEBAwIBAQA9AQIADgECAC4BAgD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wCXAQECAQMEAgEBAQAYAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAJAQIDAgECAAkBAQIBAwQCAQEBAAkBAgMCAQIACgEGAAoBBgAKAQYACgEGAAoBBgAMAQIADAECAwIBAgAMAQIAbgECAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AAwBAQIBAwECAQEBAB0DAgAOAwIADgMCAA4DAgAOAwIACwEBAgEDAgIBAQEACwEBAwIBAQALAQECAQMCAgEBAQALAgEDAgIBAQEACwIBAwICAQEBAAsCAQMCAgEBAQALAgEDAgIBAQEACwIBAwICAQEBAAwBAQMCAQEADAECAA0BAQMCAQEADQECAA4BAgAOAQIADgECAA4BAgAPAQIAHQECAP8A2A==","under/flat":"BAAAAAA6Ojr/cXFx/4KCgv8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8AEAEBAgEDBAIBAQEAGAEBAgEDBAIBAQEAWQECAwIBAgAJAQECAQMEAgEBAQAJAQIDAgECAFwBAgAMAQIDAgECAAwBAgBuAQIAnAMCAgIDAgEBAAgBAQMCAgIDAgApAQEDAgICAwIBAQA6AQEDAgEBAAwBAQMCAQEALAEBAwIBAQA9AQIADgECAC4BAgD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wCXAQECAQMEAgEBAQAYAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAIAQECAQMEAgEBAQAJAQIDAgECAAkBAQIBAwQCAQEBAAkBAgMCAQIACgEGAAoBBgAKAQYACgEGAAoBBgAMAQIADAECAwIBAgAMAQIAbgECAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AAwBAQIBAwECAQEBAB0DAgAOAwIADgMCAA4DAgAOAwIACwEBAgEDAgIBAQEACwEBAwIBAQALAQECAQMCAgEBAQALAgEDAgIBAQEACwIBAwICAQEBAAsCAQMCAgEBAQALAgEDAgIBAQEACwIBAwICAQEBAAwBAQMCAQEADAECAA0BAQMCAQEADQECAA4BAgAOAQIADgECAA4BAgAPAQIAHQECAP8A2A==","utop/bust":"BQAAAABGRkb/jIyM/3t7e/81LCf/AP8A/wD/AP8A/wD/AP8A/wCMAQEABgEBABgBAQAGAQEAWAEBAgIAAgICAQEACAEBAAYBAQAIAQECAgACAgIBAQBYAQEDAQIEAwEACQEBAgIAAgICAQEACQMBAgQDAQEBAFgBAQMCAQIDAQAKAQEDAQIEAwEBAQAKAwEBAgMCAQEAWQECAAIBAQAKAQEDAgECAwIBAQAKAQEAAgECAGoBAgACAQIAGQEBAAYBAQAIAQEABgEBAAgBAQAGAQEAGAEBAAYBAQA4AQECAgACAgIBAQAIAQECAgACAgIBAQAoAQECAgACAgIBAQA4AQEDAgICAwIBAQAIAQEDAgICAwIBAQAoAQEDAgICAwIBAQA4AQEDAgECAwEADAMBAQIDAgEBACoDAQECAwEAOwECAAIBAQAMAQEAAgECACsBAQACAQEAugEBAP8A/wD/AP8A/wD/AP8A/wD/ANkEAQAEBAEAGgQBAAQEAQAKBAEABAQBAAoEAQAEBAEACgQBAAQEAQAaBAEABAQBAAkBAQAGAQEACQQBAAQEAQAJAQEABgEBAAgBAQAGAQEACAEBAAYBAQAIAQEABgEBAAgBAQAGAQEACAEBAAYBAQAIAQEABQEBAAkBAQAGAQEADgECAAgBAQAGAQEACAEBAAYBAQAIAQEABgEBAAgBAQAGAQEACAEBAAYBAQAIAQEDBgAJAQEABQECAAkDBgEBAAgBAQMGAQEACAEBAwYBAQAIAQEDBgEBAAgBAQMGAQEACAEBAwYBAQAIAQEDAQIEAwEACQEBAwYBAQAJAwECBAMBAQEACAEBAwECBAMBAQEACAEBAwECBAMBAQEACAEBAwECBAMBAQEACAEBAwECBAMBAQEACAEBAwECBAMBAQEACQEBAwQBAQAJAQEDAQIEAwEBAQAKAwQACwEBAwQBAQAKAQEDBAEBAAoBAQMEAQEACgEBAwQBAQAKAQEDBAEBABoBAQMEAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ADwEBAG8BAQAfAQEADwEBAA8BAQAPAQEAHwEBAG8BAQC6AQIADgEBAgEADgEBAgEADgEBAgEADwIBAA4BAQIBABIBAQAOAwEBAQALAwIADgECAA4BAgACAQEACwECAA4BAgAOAQIAEQMBAQEADgECAAoDAQICAA4BAQAPAQEADwEBAA8BAQADAQEACwEBABEBAwAaAQMAAQEBAAwBAQACAQEADAEBAAEBAQABAQEACwEBAAIBAQAMAQEADwEBAAIBAQBuAQEAAQEBAP8A/wD/AJc=","utop/flat":"BQAAAABGRkb/jIyM/3t7e/81LCf/AP8A/wD/AP8A/wD/AP8A/wCMAQEABgEBABgBAQAGAQEAWAEBAgIAAgICAQEACAEBAAYBAQAIAQECAgACAgIBAQBYAQEDAQIEAwEACQEBAgIAAgICAQEACQMBAgQDAQEBAFgBAQMCAQIDAQAKAQEDAQIEAwEBAQAKAwEBAgMCAQEAWQECAAIBAQAKAQEDAgECAwIBAQAKAQEAAgECAGoBAgACAQIAGQEBAAYBAQAIAQEABgEBAAgBAQAGAQEAGAEBAAYBAQA4AQECAgACAgIBAQAIAQECAgACAgIBAQAoAQECAgACAgIBAQA4AQEDAgICAwIBAQAIAQEDAgICAwIBAQAoAQEDAgICAwIBAQA4AQEDAgECAwEADAMBAQIDAgEBACoDAQECAwEAOwECAAIBAQAMAQEAAgECACsBAQACAQEAugEBAP8A/wD/AP8A/wD/AP8A/wD/ANkEAQAEBAEAGgQBAAQEAQAKBAEABAQBAAoEAQAEBAEACgQBAAQEAQAaBAEABAQBAAkBAQAGAQEACQQBAAQEAQAJAQEABgEBAAgBAQAGAQEACAEBAAYBAQAIAQEABgEBAAgBAQAGAQEACAEBAAYBAQAIAQEABQEBAAkBAQAGAQEADgECAAgBAQAGAQEACAEBAAYBAQAIAQEABgEBAAgBAQAGAQEACAEBAAYBAQAIAQEDBgAJAQEABQECAAkDBgEBAAgBAQMGAQEACAEBAwYBAQAIAQEDBgEBAAgBAQMGAQEACAEBAwYBAQAIAQEDAQIEAwEACQEBAwYBAQAJAwECBAMBAQEACAEBAwECBAMBAQEACAEBAwECBAMBAQEACAEBAwECBAMBAQEACAEBAwECBAMBAQEACAEBAwECBAMBAQEACQEBAwQBAQAJAQEDAQIEAwEBAQAKAwQACwEBAwQBAQAKAQEDBAEBAAoBAQMEAQEACgEBAwQBAQAKAQEDBAEBABoBAQMEAP8A/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8ADwEBAG8BAQAfAQEADwEBAA8BAQAPAQEAHwEBAG8BAQC6AQIADgEBAgEADgEBAgEADgEBAgEADwIBAA4BAQIBABIBAQAOAwEBAQALAwIADgECAA4BAgACAQEACwECAA4BAgAOAQIAEQMBAQEADgECAAoDAQICAA4BAQAPAQEADwEBAA8BAQADAQEACwEBABEBAwAaAQMAAQEBAAwBAQACAQEADAEBAAEBAQABAQEACwEBAAIBAQAMAQEADwEBAAIBAQBuAQEAAQEBAP8A/wD/AJc="}};
  // Mach's fifteen looks as Pixel Agents wardrobe profiles: one part per slot and one
  // swatch per colour. The renderer fits a swatch to each part's own shading.
  // [body, eyes, hair, hair colour, skin, clothes, extras]
  const wardrobeLooks=[
    ["flat","plain","long_bangs","#5a3419","Tan",{full:"business_suit",shoes:"boots"},{full:"#4a69ad"}],
    ["bust","lashes","long_bangs","#d6c09b",null,{top:"long_sleeved_shirt",pants:"jeans",shoes:"sneakers"},{top:"#d2d2d2",pants:"#4f7eb7"}],
    ["bust","lashes","mop","#7bad91","Pale",{top:"tshirt",pants:"shorts",shoes:"boots",earrings:"earrings"},{top:"#f0d49a",pants:"#7a6248"}],
    ["flat","plain","side_swept","#5a3f29",null,{top:"tshirt",jacket:"open_shirt",pants:"jeans",shoes:"sneakers",beard:"full_beard"},{top:"#f1ead9",jacket:"#3c9c8f",pants:"#5d5668"}],
    ["bust","lashes","shoulder_length","#b04e26",null,{top:"turtleneck",pants:"jeans",shoes:"boots"},{top:"#43a068",pants:"#46465c"}],
    ["bust","plain","high_ponytail","#d3c9a2",null,{top:"long_sleeved_shirt",jacket:"blazer",pants:"jeans",shoes:"boots"},{top:"#f1ead9",jacket:"#c65d80",pants:"#46465c"}],
    ["bust","lashes","long_waves","#ddcfad",null,{top:"long_sleeved_shirt",pants:"jeans",shoes:"sneakers",earrings:"earrings"},{top:"#3b82c9",pants:"#7f93b8"}],
    ["flat","plain","short","#342218",null,{top:"long_sleeved_shirt",pants:"jeans",shoes:"sneakers"},{top:"#2f86ae",pants:"#364872"}],
    ["flat","plain","spiky","#4a2c1d",null,{top:"tshirt",jacket:"open_shirt",pants:"jeans",shoes:"boots",beard:"full_beard"},{top:"#f1ead9",jacket:"#d64b3e",pants:"#5d5668"}],
    ["bust","lashes","shoulder_length","#5d4d40","Dark",{top:"long_sleeved_shirt",jacket:"blazer",pants:"jeans",shoes:"sneakers",earrings:"earrings"},{top:"#f0bd4a",jacket:"#6d59b8",pants:"#46465c"}],
    ["bust","lashes","low_ponytail","#271f18",null,{top:"long_sleeved_shirt",pants:"jeans",shoes:"boots"},{top:"#e37d50",pants:"#7a6d8a"}],
    ["flat","plain","parted","#262221",null,{top:"tshirt",jacket:"open_shirt",pants:"jeans",shoes:"boots",beard:"stubble"},{top:"#f1ead9",jacket:"#c03f52",pants:"#525e8f"}],
    ["flat","plain","bowl_cut","#573d27",null,{top:"tshirt",jacket:"vest",pants:"jeans",shoes:"boots"},{top:"#f1ead9",jacket:"#6a9a4c",pants:"#4c4658"}],
    ["bust","lashes","long_bangs","#b5512d",null,{top:"tshirt",jacket:"blazer",pants:"jeans",shoes:"sneakers",hairshades:"hairshades"},{top:"#f1ead9",jacket:"#4569b4",pants:"#7f93b8"}],
    ["flat","plain","slicked_back","#5e1e1a","Pale",{top:"long_sleeved_shirt",pants:"jeans",shoes:"boots",shades:"shades"},{top:"#2ea3a3",pants:"#43425a"}]
  ];
  // The studio's hair and coat swatches, in the order of `palettes`.
  const hairSwatch=["#463144","#302940","#703d31","#362e42","#994650","#244459","#5d393e","#4f3546"];
  const coatSwatch=["#ec7054","#60bda2","#6386df","#ffbe55","#8b72d5","#ed8569","#51b7ce","#eb91ad"];
  function wardrobeProfile({type,hair,coat},renderer) {
    const [body,eyes,cut,tone,skin,worn,ink]=wardrobeLooks[type];
    const {colorArt}=PixelAgents["core/src/characters/slots"];
    const p={v:35,id:"mach-"+type,name:"",body,eyeShape:eyes,under:"basic",...(body==="bust"?{utop:"basic"}:{}),hair:cut,...worn,colors:{}};
    if(skin)p.colors.skin={h:0,s:0,b:0,c:0,palette:skin};
    const shown={hair:Number.isInteger(hair)?hairSwatch[hair]:tone,...ink};
    // The coat colour goes on what shows most: the jacket, then the suit, then the top.
    if(Number.isInteger(coat))shown[worn.jacket?"jacket":worn.full?"full":"top"]=coatSwatch[coat];
    for(const [key,hex] of Object.entries(shown))p.colors[key]=renderer.swatchValue(colorArt(p,key),hex,key);
    // The wavy cut is drawn with strong stripes. Less contrast makes it hair again.
    if(cut==="long_waves"){p.colors.hair.c=Math.max(-100,p.colors.hair.c-(Number.isInteger(hair)?74:58));p.colors.hair.b-=12;}
    if(worn.shoes)p.colors.shoes={h:0,s:0,b:0,c:0,palette:worn.shoes==="boots"?"Black":"White"};
    return p;
  }
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const M={
    view:"room", lightMode:"auto", weather:"clear", paused:false,
    zoom:1, camera:{}, frame:0, nextWalk:120, replay:null, film:0, last:"", preview:null,
    trip:null, outing:0, strolled:-900, variant:Math.floor(Math.random()*5), ceoOpen:false,
    dispose:null, sections:new Set(), turn:0, turnAt:0, crowd:null, leaving:[], post:null, lounge:null
  };
  try { if(localStorage.getItem("mach.visual")==="flow") M.view="flow"; } catch {}
  // The mood of the room and the focused layout are the person's own choice. They are kept for
  // the next visit, on this computer only.
  const moodKey="mach.office.mood.v1";
  try {
    const kept=JSON.parse(localStorage.getItem(moodKey) || "{}") || {};
    if(["auto","day","night"].includes(kept.light))M.lightMode=kept.light;
    if(["clear","rain"].includes(kept.weather))M.weather=kept.weather;
    M.wantFocus=kept.focus===true;
  } catch {}
  // Whose card lies open stays through a reload as well, in this tab only.
  const cardKey="mach.office.card.v1";
  try {
    const kept=JSON.parse(sessionStorage.getItem(cardKey) || "null");
    if(kept && [kept.who,kept.task,kept.scope].every(v=>typeof v==="string"))M.reopen=kept;
  } catch {}
  function keepCard() {
    const open=M.stack && M.local && !M.local.route?{who:M.stack,task:M.local.key,scope:stableKey(M.last)}:null;
    try{if(open)sessionStorage.setItem(cardKey,JSON.stringify(open));else sessionStorage.removeItem(cardKey);}catch{}
  }
  function keepMood() {
    try{localStorage.setItem(moodKey,JSON.stringify({light:M.lightMode,weather:M.weather,focus:!!M.wantFocus}));}catch{}
  }
  const stopped=()=>M.paused || reduced.matches;
  const clip=(s,n)=>{ const t=Array.from(String(s || "").replace(/\s+/g," ").trim()); return t.length>n?t.slice(0,n-1).join("")+"…":t.join(""); };
  function seed(s) {
    let n=7; for(const x of String(s)) n=(31*n+x.codePointAt(0))>>>0;
    return n;
  }
  const idOK=id=>typeof id==="string" && /^[a-z0-9][a-z0-9._-]{0,79}$/.test(id);
  const canDesk=c=>c && c.source!=="desk" && idOK(c.id);
  const answered=(A,c)=>c._list==="answered" || c._list==="mine" && (A.isAnswered(c) || c.pendingDelivery);
  const waiting=(A,c)=>c._list==="mine" && !answered(A,c) && canDesk(c) && A.S.data.byKey.get(c.key)===c;
  const group=(A,c)=>answered(A,c)?"answered":A.stageOf(c);
  // The words are the same on every page. They live in words.js.
  // What came of the answer this task was waiting for, unless its worker has written since.
  const came=(A,c)=>c.outcome?.kind==="answer" && !c.outcome.older && (answered(A,c) || c._list!=="done" && ["needs-decision","blocked"].includes(c.lane?.state) &&
    Array.isArray(c.lane.open) && !c.lane.open.length)?c.outcome:null;
  const wordKey=(A,c)=>{
    const s=status(A,c),lane=c.lane?.state,r=s!=="unannounced" && came(A,c);
    if(r)return window.MachWords.RESULT[r.state];
    return s==="wait"?lane==="paused"?"paused":"confirm":s==="bad"?lane==="failed"?"failed":"blocked":s;
  };
  const label=(A,c)=>window.MachWords.word(wordKey(A,c),c._action);
  const why=(A,c)=>window.MachWords.why(wordKey(A,c));
  function status(A,c) {
    if(waiting(A,c)) return "ask";
    if(answered(A,c)) return c.pendingDelivery || c.answers?.some(a=>a.state==="unannounced")?"unannounced":"answered";
    if(c._list==="done") return "done";
    if(c.source==="desk") return "queued";
    // No progress yet, nothing new for hours, and progress that could not be read are three things.
    // Only the first two say something about the task.
    const lost=A.S.data.degraded.includes("lanes");
    if(!c.lane) return lost?"unread":"queued";
    const st=c.lane.state;
    if(st==="dispatched") return c.lane.label==="进度读取失败"?"unread":"handed";
    // What it had stopped for has its answer and nothing else is open: the next line is the worker's.
    if(["needs-decision","blocked"].includes(st) && Array.isArray(c.lane.open) && !c.lane.open.length)
      return {done:"delivered",none:"delivered",failed:"bad"}[came(A,c)?.state] || "settled";
    // A lane can refer to a decision tracked on another card. Do not turn
    // that label into a second call or assume which question it represents.
    if(["paused","working","needs-decision"].includes(st) && [c.label,c.lane.label].some(v=>/等你定.*已登记/.test(v || "")))return "registered";
    if(st==="working") {
      const ago=Date.now()-A.laneAt(c);
      // When Mach itself cannot be reached the page says so, once. It is no sign that a worker went quiet.
      return lost || !Number(c.lane.at) || !(ago>=0) ? "unread" : ago<7200000 ? "run" : "stale";
    }
    if(st==="failed" || st==="blocked") return "bad";
    return st==="paused" || st==="needs-decision"?"wait":st==="done"?"delivered":"unread";
  }
  const availableFlows=()=> (Array.isArray(window.MachDesk?.flows)?window.MachDesk.flows:[])
    .filter(f=>f && idOK(f.fromTask) && idOK(f.toTask) && idOK(f.fromDept) && idOK(f.toDept)
      && ["review","sent","received"].includes(f.kind) && f.evidence && f.what && f.says);
  const receipt=f=>({review:"对方是否查看，记录未注明",sent:"对方是否接收，记录未注明",received:"对方已接收，不代表批准"})[f.kind];
  const moment=s=>{const m=/^\d{4}-(\d\d)-(\d\d) (\d\d:\d\d)$/.exec(s || "");return m?{day:Number(m[1])+" 月 "+Number(m[2])+" 日",time:m[3]}:null;};
  // One handover in plain words: who gave what to whom, when, and what came back.
  function story(A,f) {
    const from=A.deptOf(f.fromDept).name,to=A.deptOf(f.toDept).name,made=moment(f.made),got=moment(f.got);
    const start=(made?made.day+" "+made.time+"，":"")+from+"完成“"+f.what+"”";
    if(f.kind==="received")return start+(f.via?"，经 "+f.via+" 转交"+to:"，交付"+to)+"。"+
      (got?(got.day===made?.day?"":got.day+" ")+got.time+" ":"")+to+"回复："+(f.reply || "已收到")+"。";
    return f.kind==="sent"?start+"，发送至"+to+"。":start+"，复核对象为"+to+"的文稿。";
  }
  const flowCard=(f,side)=>({id:f[side+"Task"],key:"task:"+f[side+"Task"],_dept:f[side+"Dept"],title:f[side+"Task"]});
  function desk(A,c,section) {
    const href=A.hrefFor(c.key);
    const question=waiting(A,c)?{task:c.id,href,text:A.question(c),since:c.holdSetAt,kind:c._action}:undefined;
    // Scope the task's material against the same snapshot and question as
    // the normal reader. This is evaluated after the desk load settles.
    const reviewContext=ctx=>{
      const current=A.S.data?.byKey.get(c.key);
      const match=current && current.id===c.id && current._list===c._list && current.decisionKey===c.decisionKey && (c.decisionKey || A.question(c)===A.question(current));
      return {question:match && waiting(A,current)?question:null,review:match?A.reviewFor(current,ctx):null};
    };
    const event=section==="flow" && M.replay ? availableFlows()[M.replay.index] : null;
    if(!canDesk(c) || !window.MachDesk?.open?.({task:c.id,href,section:section==="sum"?"":section,question,reviewContext,event,dept:c._dept})) A.go(href);
  }
  const keyAttrs=(A,c,entry)=>({href:A.hrefFor(c.key),"data-key":c.key,"data-entry":"scene","data-viz":entry+c.key,"aria-current":A.S.route.key===c.key?"true":null});
  const replyHref=href=>href+(href.includes("?")?"&":"?")+"reply=1";
  function replyLink(A,c,label,cls,entry) {
    const attrs=keyAttrs(A,c,entry);
    return A.h("a",{...attrs,class:cls,href:replyHref(attrs.href)},label);
  }
  function button(A,key,title,fn,...kids) {
    return A.h("button",{type:"button","data-viz":key,title,"aria-label":title,on:{click:fn}},...kids);
  }
  function deskButton(A,c,section,entry,title,icon) {
    if(!canDesk(c)) return null;
    const b=button(A,entry+section+c.key,title+" · "+A.displayTitle(c),()=>desk(A,c,section),A.icon(icon,"sm"),title);
    b.dataset.task=c.id; return b;
  }
  // What waits for an answer and what was answered a moment ago, in one row. A card that is on show keeps
  // its place when its answer goes out, so nothing around it moves. Answered ones leave after some
  // minutes, but not while one of them is being read or the pointer is among them.
  function dueNow(A,tasks) {
    if(!document.querySelector("#view > .mx"))M.due=null;
    const key=A.S.route.key, busy=!!document.querySelector("#view :is(.mx-shelf,.mx-column):hover");
    const fresh=at=>Date.now()-at<300000, shownBefore=M.due || [];
    const list=tasks.filter(c=>waiting(A,c)).map(c=>({c,ask:true}));
    const given=A.given?.() || [];
    for(const c of tasks)if(answered(A,c)) {
      const at=Date.parse(c.answers?.at(-1)?.at || "");
      if(Number.isFinite(at) && (fresh(at) || shownBefore.includes(c.key) && (busy || key===c.key)))list.push({c});
    }
    if(!A.q && (!A.stage || A.stage==="me"))for(const g of given) {
      if(list.some(x=>x.c.key===g.key || g.asked?.includes(x.c.key)) || A.S.data.byKey.has(g.key) || A.S.wd && g.card._dept!==A.S.wd)continue;
      if(g.keep || fresh(g.at) || shownBefore.includes(g.key) && (busy || key===g.key))list.push({c:g.card,given:g});
    }
    const row=list.filter(x=>shownBefore.includes(x.c.key)).sort((a,b)=>shownBefore.indexOf(a.c.key)-shownBefore.indexOf(b.c.key));
    for(const x of list.filter(x=>!shownBefore.includes(x.c.key)).sort((a,b)=>A.byNeed(a.c,b.c))) {
      const at=row.findIndex(y=>A.byNeed(x.c,y.c)<0);
      row.splice(at<0?row.length:at,0,x);
    }
    M.due=row.map(x=>x.c.key);
    return row;
  }
  // One real task may have several live decisions. Keep all their keys in the
  // queue and project just one seat, using the selected question if present.
  function project(A) {
    const key=A.S.route.key;
    const scope=JSON.stringify([A.S.wd,A.stage,A.q]);
    if(M.last!==scope) { M.preview=null; M.local=null; M.replay=null; M.camera={}; M.stack=null; M.ceoOpen=false; M.last=scope; }
    if(M.local && M.local.route!==key) { M.stack=null; M.local=null; M.ceoOpen=false; }
    if(M.reopen) {
      const {who,task,scope:then}=M.reopen;
      M.reopen=null;
      if(!key && then===stableKey(scope)) { M.stack=who; M.local={key:task,route:key,section:"stack"}; M.preview=task; }
    }
    if(M.replay && M.replay.key!==key) M.replay=null;
    const stages=[...A.STAGES.map(s=>s.id),"answered"];
    const order=["me","blocked","running","waiting","delivered","queued","answered","done"];
    const groups=order.filter(id=>stages.includes(id)).map(id=>({
      id, name:id==="me"?"待答复":id==="answered"?"已答复":A.STAGES.find(x=>x.id===id).label,
      rows:A.list.filter(c=>group(A,c)===id).sort((a,b)=> (A.laneAt(b)||0)-(A.laneAt(a)||0))
    })).filter(g=>g.rows.length);
    // Legacy s=me includes answered; keep it addressable but never co-count.
    const shown=groups.filter(g=>!A.stage || g.id===A.stage || (g.id==="answered" && A.stage==="me"));
    const tasks=shown.flatMap(g=>g.rows);
    const selected=tasks.find(c=>c.key===key) || (key?.startsWith("task:")? tasks.find(c=>c===A.cardForTask(key.slice(5))):null);
    const local=M.local && tasks.find(c=>c.key===M.local.key);
    const focus=local || selected || tasks.find(c=>c.key===M.preview) || tasks[0];
    M.preview=focus?.key;
    const flows=availableFlows();
    const flow=flows[M.replay?.index] || null;
    // The order of the page: what blocks somebody first, then what has waited longest.
    const due=dueNow(A,tasks),asks=due.filter(d=>d.ask).map(d=>d.c);
    // A default host category for unassigned work is not ownership. What waits for an answer
    // there still needs somebody who asks it, so the CEO's desk holds it, and says so.
    const portfolio=tasks.filter(c=>c._dept==="ceo" && canDesk(c) && (ownedByCeo(A,c) || waiting(A,c) || answered(A,c)));
    const chief=portfolio.length && !flow?{person:true,chief:true,kind:"chief",slot:"ceo",index:office.units.indexOf("ceo"),n:84,
      cards:portfolio,staffId:"ceo",nick:chiefNick,...summary(A,portfolio,focus)}:null;
    if(chief){chief.active=chief.state==="run";if(!["ask","answered","unannounced"].includes(chief.state))chief.state="directory";}
    // The question or task that is being read beside the room just now, if any. A question that was
    // answered ends when the answer is taken up; its task stays the one that is being read.
    const gone=!selected && due.find(d=>d.given && d.given.key===key)?.given;
    const open=selected || gone && tasks.find(c=>c.id===gone.task) || null;
    const read=open && !(A.S.detailFolded && matchMedia("(min-width:1181px)").matches)?open:null;
    // Only a filter can hide what is being read. Something that is settled is not hidden, it is done.
    const live=key?.startsWith("task:")?A.cardForTask(key.slice(5)):A.S.data.byKey.get(key);
    const outside=!!(live && !open && (A.S.wd || A.stage || A.q) && !A.S.given.has(key));
    const model={groups,shown,tasks,focus,due,asks,portfolio,chief,flow,flows,outside,read};
    if(flow) {
      model.seats=["from","to"].map((side,i)=>{
        const c=flowCard(flow,side);
        return {c,n:seed(c.id),person:i===0 || flow.kind==="received",files:i===0,archive:true,state:"history",role:i?"复核对象":"复核来源"};
      });
    } else Object.assign(model,staffing(A,model,office,true));
    return model;
  }
  function portrait(A,c,person) {
    if(!person) return A.icon(canDesk(c)?"i-file":"i-inbox");
    const canvas=A.h("canvas",{width:30,height:31,class:"mx-face","aria-hidden":"true"});
    painter(canvas).face(15,8,seed(c.id),10,"happy");
    return canvas;
  }
  function timeFor(A,c) {
    const at=came(A,c)?.at || waiting(A,c)?came(A,c)?.at || c.holdSetAt || c.lane?.at:answered(A,c) && c.answers?.at(-1)?.at || c.lane?.at || c.updatedAt || c.since || c.submission?.at;
    // Only a bare day has no hour. A time in seconds has ten digits as well and must keep its minutes.
    return at?A.timeEl(at,/^\d{4}-\d{2}-\d{2}$/.test(String(at))):null;
  }
  // The last line of its progress, word for word. Of a question that has its answer it says so.
  const lastLine=(A,c)=>{const r=came(A,c);if(r)return (r.state==="doing"?"处理情况：":"处理结果：")+r.text;const t=progressText(c.lane?.text);return t && window.MachWords.before(wordKey(A,c),c.lane.state)+t;};
  function detailLine(A,c) {
    if(status(A,c)==="registered")return lineInfo(A,c).related?"曾登记一项待定事项，对应问题见清单。":"曾登记一项待定事项，记录未注明对应的问题，可在详情中查看原文。";
    if(waiting(A,c)) return sayLine(A,c);
    if(answered(A,c)) return came(A,c)?lastLine(A,c):mailStep(c)+" · "+sayLine(A,c);
    return lastLine(A,c) || !c.lane?.text && progressText(c.reason || window.MachWords.served(c.submission?.label)) || (c.lane?"进度原文见任务详情。":"");
  }


  // A seat is a view of a worker or an explicitly labelled proxy. Task,
  // question and actor are three different keys. Task text, model, engine,
  // parentage and the number of cards are never evidence of identity.
  const seatCache="mach.office.seats.v2";
  function stableKey(s) {
    let h=2166136261;
    for(const ch of s)h=Math.imul(h^ch.codePointAt(0),16777619)>>>0;
    return "p"+h.toString(36)+"x"+seed(s).toString(36);
  }
  const taskTag=c=>stableKey("local/"+c._dept+"/"+c.id+"/"+(c.since || ""));
  const bucketName=n=>String.fromCharCode(64+n);
  const staffName=(A,s)=>s.chief?"CEO 统筹":s.kind==="proxy"?A.deptOf(s.dept).name+"合并显示 · 执行人未注明":s.caption || A.deptOf(s.c._dept).name;
  const ownedByCeo=(A,c)=>c.department==="ceo" || c.key.startsWith("lane:") && A.S.data.progress.some(p=>p.id===c.id && p.department==="ceo");
  // One person may hold several cards. What shows is the one that matters most to the reader:
  // their own turn first, then an answer on its way, then work.
  const weight=["ask","unannounced","answered","run","handed","settled","bad","stale","unread","registered","wait","delivered"];
  function summary(A,cards,focus) {
    const rank=c=>{const i=weight.indexOf(status(A,c));return i<0?99:i;};
    const c=cards.slice().sort((a,b)=>rank(a)-rank(b))[0];
    return {c:cards.includes(focus)?focus:c,state:status(A,c),selected:cards.includes(focus),asks:cards.filter(x=>waiting(A,x))};
  }

  // Office nicknames. A nickname belongs to a figure in the room, never to the record: it stays
  // in this browser and only the office shows it. Details and requests keep the department and
  // the executor as recorded.
  const nameCache="mach.office.names.v1", chiefNick="掌柜";
  // The snack counter: the n-th regular comes in the n-th look. Look 7 is the CEO's.
  const regulars=["糍粑","奶盖","青团","酥饼","桃酥","麻薯","布丁",null,"花卷","芋圆","汤圆","年糕","团子","可颂","米花"];
  // The travellers: whoever first turns up at a fold-out desk, each with a set look.
  // Hair and coat are the swatches of the arranging panel; null keeps the look's own hair.
  const travellers=[["风铃",1,5,6],["纸鸢",5,4,3],["松果",12,2,5],["贝壳",6,null,7],["邮票",11,1,1],["信鸽",14,5,2],
    ["萤火",2,4,3],["云雀",10,2,6],["海盐",13,null,1],["雨燕",8,1,4],["船票",4,0,0],["灯塔",0,null,0]]
    .map(([name,cut,hair,coat])=>({name,cut,look:{...(hair===null?{}:{hair}),coat}}));
  const traveller=s=>travellers.find(t=>t.name===s.nick);
  function heldNames() {
    if(M.nameMemory)return M.nameMemory;
    const held=new Map(),known=new Set();
    try {
      for(const [name,id] of JSON.parse(localStorage.getItem(nameCache)) || []) {
        if(!name || !regulars.includes(name) && !travellers.some(t=>t.name===name))continue;
        if(!/^p[a-z0-9]{1,15}$/.test(id) || held.has(name) || known.has(id))continue;
        held.set(name,id);known.add(id);
      }
    } catch {}
    return M.nameMemory=held;
  }
  // One name, one figure, kept through moves, filters, arrivals and reloads. When
  // every name is out, the figure unseen for longest passes its name on.
  function callByName(order,commit,whole) {
    const before=heldNames(),held=new Map(before),mine=new Map([...held].map(([name,id])=>[id,name]));
    const here=order.filter(s=>!s.listOnly),present=new Set(here.map(s=>s.staffId));
    for(const s of here) {
      if(!mine.has(s.staffId)) {
        const pool=s.temporary?travellers.map(t=>t.name):regulars;
        const turn=pool.map((_,i)=>pool[(s.n+i)%pool.length]).filter(Boolean);
        const name=turn.find(v=>!held.has(v)) || [...held.keys()].reverse().find(v=>turn.includes(v) && !present.has(held.get(v)));
        if(!name)continue;
        mine.delete(held.get(name));
        held.set(name,s.staffId);mine.set(s.staffId,name);
      }
      s.nick=mine.get(s.staffId);
    }
    if(!commit)return;
    const recent=new Map(here.filter(s=>s.nick).map(s=>[s.nick,s.staffId]));
    for(const [name,id] of held)if(!recent.has(name))recent.set(name,id);
    M.nameMemory=recent;
    if(!whole)return;
    const text=JSON.stringify([...recent]);
    try{if(localStorage.getItem(nameCache)!==text)localStorage.setItem(nameCache,text);}catch{}
  }
  // Who does the work, in the record's own words. Missing is not "unassigned".
  function executor(c) {
    const lane=c.lane || {}, said=v=>typeof v==="string" && !!v.trim();
    const nobody=/^\s*(?:unassigned|none)\s*$/i, blank=/^\s*(?:unknown|anonymous|null|undefined)\s*$/i;
    const ids=[lane.agentId,lane.workerId,c.agentId,c.workerId].filter(said), names=[lane.agentName,lane.workerName,c.agentName].filter(said);
    const real=v=>!nobody.test(v) && !blank.test(v);
    const known=[...new Set(ids.filter(real))], name=names.find(real);
    if(known.length>1)return "记录中有 "+known.length+" 个编号，无法确认";
    if(name)return clip(name,16);
    if(known.length)return "未登记姓名（"+clip(known[0],18)+"）";
    return [...ids,...names].some(v=>nobody.test(v))?"已写明未指派":"记录未注明";
  }
  // The department, the executor and the program that runs the work, for the card behind a portrait.
  function facts(A,s) {
    const list=s.cards || [], open=list.filter(c=>c._list!=="done"), rows=open.length?open:list, tally=new Map();
    for(const c of rows){const v=executor(c);tally.set(v,(tally.get(v) || 0)+1);}
    return {dept:[...new Set(s.chief?["ceo"]:rows.map(c=>c._dept))].map(d=>A.deptOf(d).name).join("、"),
      who:tally.size===1?[...tally.keys()][0]:[...tally].map(([v,n])=>v+" "+n+" 件").join("；"),
      engine:[...new Set(rows.map(c=>c.lane?.engine || laneOf(A,c)?.engine).filter(v=>typeof v==="string" && v))].join("、")};
  }
  // A question and the progress of the same task are two cards. The lane may hang on either.
  const laneOf=(A,c)=>c.lane || (A.S.data.byId?.get(c.id) || []).find(x=>x.lane)?.lane || null;
  const matchesSeat=(s,c)=>s?.cards?.includes(c) || s?.c===c;
  const currentSeat=(m,c)=>m.seats.find(s=>s.person && matchesSeat(s,c));
  function rowSeat(A,m,c) {
    if(m.chief && m.portfolio.includes(c) && !["queued","delivered","done"].includes(status(A,c)))return m.chief;
    return currentSeat(m,c);
  }
  const canSit=(s,u)=>s.chief?u==="ceo":s.dept===u || u==="flex";
  function remembered() {
    try {
      const v=JSON.parse(localStorage.getItem(seatCache));
      if(v && Array.isArray(v)) return new Map(v.filter(p=>Array.isArray(p) && /^p[a-z0-9]{1,15}$/.test(p[0]) && Number.isInteger(p[1]) && p[1]>=0 && p[1]<6000));
    } catch {}
    return new Map();
  }
  function identity(A,c,lane,plan) {
    const dept=c._dept, unit=A.deptOf(dept).name;
    const key=taskTag(c);
    const parts=[lane.agentId,lane.workerId,c.agentId,c.workerId].filter(v=>typeof v==="string" && /^[\w.-]{1,96}$/.test(v) && !/^(?:unknown|anonymous|unassigned|none|null|undefined)$/i.test(v));
    if(parts.length && new Set(parts).size===1) {
      const staffId=stableKey("agent/"+parts[0]);
      const name=lane.agentName || lane.workerName || c.agentName;
      const caption=typeof name==="string" && /^[\p{L}0-9 ·-]{1,16}$/u.test(name)?name:"执行人 "+staffId.slice(-4).toUpperCase();
      return {staffId,dept,caption,kind:"agent"};
    }
    const group=plan.links?.[key];
    if(group) return {staffId:stableKey("local/"+dept+"/"+group),dept,kind:"local",caption:unit+" · 本机 "+bucketName(group)};
    return regular(A,dept);
  }
  // The department's own regular. It stands in for whoever is not named in the record.
  const regular=(A,dept)=>({staffId:stableKey("proxy/"+dept),dept,kind:"proxy",caption:A.deptOf(dept).name+" · 执行人未注明"});
  // One worker lane is one real session, so it can be one person without guessing who that is.
  const helper=(A,c)=>({staffId:stableKey("lane/"+taskTag(c)),dept:c._dept,kind:"lane",caption:A.deptOf(c._dept).name+" · 执行人未注明"});
  const LIVE=["dispatched","working","paused","needs-decision","blocked","failed"];
  // Which task went to the regular and which one got a person of its own. Kept, so that nobody
  // turns into somebody else when a colleague finishes.
  const hostCache="mach.office.hosts.v1";
  function heldHosts() {
    if(M.hosts)return M.hosts;
    try {
      const v=JSON.parse(localStorage.getItem(hostCache));
      if(Array.isArray(v))return M.hosts=new Map(v.filter(p=>Array.isArray(p) && /^p[a-z0-9]{1,15}$/.test(p[0]) && ["r","o"].includes(p[1])));
    } catch {}
    return M.hosts=new Map();
  }
  // Who holds which work. Everything that waits for an answer is held by somebody in the room:
  // a worker's question by that worker, a question without a worker by the department's regular.
  // When the seats run out, the regular carries what is left over.
  function staffing(A,m,plan,commit=false) {
    const d=A.S.data, roster=new Map(), owners=new Map(), work=new Map(), linkable=[], rest=[];
    const live=c=>!!c.lane && LIVE.includes(c.lane.state);
    for(const c of [...d.progress,...d.mine,...d.answered]) {
      if(!canDesk(c) || c._dept==="ceo")continue;
      if(status(A,c)==="delivered"){rest.push(c);continue;}
      if(!waiting(A,c) && !answered(A,c) && !live(c))continue;
      if(!work.has(c.id))work.set(c.id,[]);
      work.get(c.id).push(c);
    }
    const hosts=heldHosts(), next=new Map(), later=[];
    const join=(info,job)=>{
      let s=roster.get(info.staffId);
      if(!s) {
        s={...info,n:seed(info.staffId),person:true,c:job.c,all:[],cards:[],keys:new Set(),active:false,due:false};
        roster.set(s.staffId,s);
      }
      s.all.push(job.c);s.due=s.due || job.due;owners.set(job.id,s);
      return s;
    };
    for(const [id,cards] of work) {
      const c=cards.find(live) || cards[0], job={id,c,live:live(c),due:cards.some(x=>waiting(A,x)),dept:c._dept,tag:taskTag(c)};
      const info=job.live?identity(A,c,c.lane,plan):regular(A,c._dept);
      if(job.live && info.kind!=="agent")linkable.push(c);
      if(info.kind==="proxy")later.push(job);else join(info,job);
    }
    later.sort((a,b)=>Number(hosts.has(b.tag))-Number(hosts.has(a.tag)) || Number(b.due)-Number(a.due) || a.id.localeCompare(b.id));
    for(const dept of new Set(later.map(j=>j.dept))) {
      const mine=later.filter(j=>j.dept===dept), held=mine.filter(j=>!j.live || hosts.get(j.tag)==="r");
      if(!held.length){const first=mine.find(j=>!hosts.has(j.tag));if(first)held.push(first);}
      for(const j of held){j.held=true;join(regular(A,dept),j);if(j.live)next.set(j.tag,"r");}
    }
    const seatsFor=plan.units.filter(u=>u!=="ceo").length+2, extra=[];
    for(const j of later)if(!j.held) {
      if(roster.size<seatsFor){join(helper(A,j.c),j);next.set(j.tag,"o");}else extra.push(j);
    }
    for(const j of extra) {
      const near=[...roster.values()].filter(s=>s.dept===j.dept && s.kind!=="agent").sort((a,b)=>a.all.length-b.all.length)[0];
      join(near || regular(A,j.dept),j);
    }
    // Delivered work waits for somebody to close it. Whoever did it is free and sits in the lounge.
    const free=[];
    for(const c of rest.sort((a,b)=>(A.laneAt(b)||0)-(A.laneAt(a)||0))) {
      if(free.length>=2 || owners.has(c.id))continue;
      const info=hosts.get(taskTag(c))==="r"?regular(A,c._dept):helper(A,c);
      if(roster.has(info.staffId) || free.some(s=>s.staffId===info.staffId))continue;
      const s={...info,n:seed(info.staffId),person:true,c,all:[c],cards:[],keys:new Set(),active:false,due:false,rest:true};
      free.push(s);owners.set(c.id,s);
      if(hosts.has(taskTag(c)))next.set(taskTag(c),hosts.get(taskTag(c)));
    }
    if(commit && A.complete && !A.S.fetchErr) {
      M.hosts=next;
      const text=JSON.stringify([...next].slice(0,200));
      try{if(localStorage.getItem(hostCache)!==text)localStorage.setItem(hostCache,text);}catch{}
    }
    const memory=M.seatMemory || (M.seatMemory=remembered());
    // If there are more people than chairs, whoever waits for an answer gets one first.
    const used=new Set(), order=[...roster.values()].sort((a,b)=>Number(b.due)-Number(a.due) || a.staffId.localeCompare(b.staffId));
    const pinned=s=>plan.pinned[s.staffId]??(s.all.length===1?plan.pinned[profileKey(s.c)]:undefined);
    function take(s,i,borrow=false) {
      if(s.slot!=null || !Number.isInteger(i) || i<0 || used.has(i))return;
      if(i<6 && (plan.units[i]==="ceo" || (!borrow && !canSit(s,plan.units[i]))))return;
      s.slot=i; s.index=i; s.loan=borrow && !canSit(s,plan.units[i]);
      s.temporary=i>=6; s.listOnly=i>=8; used.add(i);
      s.legacy=s.all.length===1?profileKey(s.c):null;
      s.look=plan.people[s.staffId] || plan.people[s.legacy] || (s.loan || s.temporary?null:plan.styles[s.index]) || {};
    }
    for(const s of order)take(s,pinned(s));
    for(const s of order) {
      const i=memory.get(s.staffId);
      if(i<6 && plan.units[i]===s.dept)take(s,i);
    }
    for(const s of order)take(s,plan.units.findIndex((u,j)=>u===s.dept && !used.has(j)));
    for(const s of order)if(memory.get(s.staffId)<6)take(s,memory.get(s.staffId));
    for(const s of order)take(s,plan.units.findIndex((u,j)=>u==="flex" && !used.has(j)));
    // Home and flex assignments win before empty desks are lent out.
    // Borrowing never changes the layout, its presets or the CEO reservation.
    for(const s of order)if(memory.get(s.staffId)<6)take(s,memory.get(s.staffId),true);
    for(const s of order)take(s,plan.units.findIndex((u,i)=>u!=="ceo" && !used.has(i)),true);
    for(const s of order) {
      const i=memory.get(s.staffId);
      if(i===6 || i===7)take(s,i);
    }
    for(const s of order)for(let i=6;s.slot==null;i++)take(s,i);
    // The two armchairs are nobody's desk and never lent out. Whoever sits in one keeps it while resting,
    // so the next one to finish does not send the first across the room.
    const chairs=new Map(), sat=i=>[...chairs.values()].includes(i);
    for(const s of free){const i=M.lounge?.get(s.staffId);if(i!==undefined && !sat(i))chairs.set(s.staffId,i);}
    for(const s of free)if(!chairs.has(s.staffId))chairs.set(s.staffId,sat(0)?1:0);
    for(const s of free){const i=chairs.get(s.staffId);Object.assign(s,{slot:"sofa-"+i,index:20+i,look:plan.people[s.staffId] || {},temporary:false,listOnly:false});}
    if(commit && A.complete && !A.S.fetchErr)M.lounge=chairs;
    const everyone=[...order,...free];
    callByName(everyone,commit,!!A.complete && !A.S.fetchErr);
    const worn=new Set([plan.people.ceo?.cut??plan.styles[3]?.cut??7]);
    for(const s of everyone)if(Number.isInteger(s.look.cut))worn.add(s.look.cut);
    // A saved look always wins. Then the regulars take their own, then the travellers,
    // so an arrival never changes how someone already here looks.
    const own=s=>traveller(s)?.cut??(s.nick?regulars.indexOf(s.nick):s.n%15);
    const rank=new Map(everyone.map(s=>[s,traveller(s)?2:!s.nick?3:worn.has(own(s))?1:0]));
    for(const s of [...everyone].sort((a,b)=>rank.get(a)-rank.get(b))){
      let id=own(s);
      if(!Number.isInteger(s.look.cut))for(let i=0;i<15 && worn.has(id);i++)id=(id+1)%15;
      s.styleIndex=s.look.cut??id;worn.add(s.styleIndex);
      if(traveller(s) && !Object.keys(s.look).length)s.look={...traveller(s).look};
    }
    if(commit) {
      M.byTask=owners;
      if(A.complete && !A.S.fetchErr) {
        const next=new Map();
        for(const s of order)next.set(s.staffId,s.slot);
        for(const [key,i] of memory)if(!next.has(key) && next.size<256)next.set(key,i);
        const serialized=JSON.stringify([...next]);
        if(serialized!==JSON.stringify([...memory])) {
          M.seatMemory=next;
          try{localStorage.setItem(seatCache,serialized);}catch{}
        }
      }
    }
    const seats=[], papers=new Map();
    for(const c of m.tasks) {
      const state=status(A,c), ctx=A.S.ctx.get(c.id)?.data;
      const files=canDesk(c) && !!(c.reportAvailable || c.report || ctx?.task===c.id && (ctx.reportAvailable || ctx.artifacts?.length));
      const s=canDesk(c) && c._dept!=="ceo" && !["queued","done"].includes(state) && owners.get(c.id);
      if(!s) {
        const id=canDesk(c)?c.id:c.key;
        if(!papers.has(id) || c===m.focus)papers.set(id,{c,person:false,state,files,selected:c===m.focus});
        continue;
      }
      if(!s.cards.length)seats.push(s);
      s.cards.push(c);s.keys.add(c.id);s.files=s.files || files;
    }
    for(const s of seats) {
      Object.assign(s,summary(A,s.cards,m.focus));
      s.active=s.state==="run";
    }
    return {seats:seats.concat([...papers.values()]),linkable,staff:order};
  }
  const seatNote=s=>s.listOnly?" · 座位已满，仅列于清单":s.temporary?" · 临时座位":s.loan?" · 借用"+unitNames[office.units[s.index]]+"区":"";
  function personTitle(A,s) {
    return staffName(A,s)+" · "+s.keys.size+" 件"+seatNote(s);
  }
  function bindSelection(A,m,root) {
    const s=currentSeat(m,m.focus);
    if(!s)return;
    if(s.cards.length>1) {
      for(const el of root.querySelectorAll(".iso-task[data-key]"))
        if(s.cards.some(c=>c.key===el.dataset.key))el.classList.add("mx-associated");
    }
    const meta=root.querySelector(".mx-dock .mx-meta");
    if(!meta)return;
    const title=personTitle(A,s);
    const detail=A.h("span",{class:"mx-agent-note",title},s.caption);
    const unit=A.deptOf(m.focus._dept).name;
    if(s.kind==="agent")detail.prepend(unit+" · ");
    const end=meta.querySelector(".mx-time");
    meta.replaceChildren(A.h("b",{},label(A,m.focus)),detail);
    if(s.cards.length>1) {
      const jump=A.h("select",{"aria-label":"切换这组工作","data-viz":"actor-work",on:{change:e=>{
        const card=s.cards.find(x=>x.key===e.target.value);
        if(card)peek(A,card);
      }}},s.cards.map((c,i)=>A.h("option",{value:c.key},(i+1)+"/"+s.cards.length+" · "+lineInfo(A,c).now+" · "+A.displayTitle(c))));
      jump.value=m.focus.key;meta.append(jump);
    } else if(end)meta.append(end);
  }


  // Visual copy only. Never rewrite the card, key, search index, official
  // question, desk evidence or composer target. Use a single clause from the
  // actual card; never borrow an answer or a task-wide summary for a decision.
  function cleanPreview(input) {
    return String(input || "")
      .replace(/(?:\bblocked[-_]by|\bdepends[-_]on|\btracked[-_]by|\btask(?:[-_]?id)?|\brequest[-_]?id|\bdecision[-_]?key)\s*[:=：]\s*[\w.:/-]+(?:\s*[,，]\s*[\w.-]+)*/gi," ")
      .replace(/https?:\/\/[^\s。；！？、，（）]+/gi,"…")
      .replace(/(?:^|[\s(（【\x60，。；：:])(?:~?\/(?=\S)|\.{1,2}\/|(?:homes\/[^/\s]+\/)?(?:data|state|tmp|reports?|logs?|artifacts?)\/|[A-Za-z]:\\)[^\s()（）【】「」，。；、！？\x60,;]*/g,m=>/^[~./\w]/.test(m)?"…":m[0]+"…")
      .replace(/(?:^|[^\w.-])(?:(?:[\w.-]+\/){2,}[\w.-]+|[\w.-]+\/[\w.-]+\.(?:md|jsonl?|csv|xlsx?|html?|sh|log|png|jpg|pdf|txt|py)\b)/gi,m=>/^[\w.-]/.test(m)?"…":m[0]+"…")
      .replace(/(?:sha[- ]?(?:1|256|512)|md5|commit|指纹|哈希)\s*[:=：]?\s*[a-f0-9]{7,}\b/gi,"…")
      .replace(/\b(?=[a-f\d]*\d)(?=[a-f\d]*[a-f])[a-f\d]{9,}\b|\b[a-f\d]{32,}\b|\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/gi,"…")
      .replace(/[\w.-]+\.(?:md|jsonl?|csv|xlsx?|html?|sh|log|png|jpg|pdf|txt|py)\b/gi,"…")
      .replace(/[\x60*]/g,"")
      .replace(/[(（【][…\s，,；;]*[)）】]/g," ")
      .replace(/(?:…\s*){2,}/g,"…")
      .replace(/\s+/g," ").replace(/\s+([。？！、，；])/g,"$1")
      .replace(/^[\s，。；：·、,;:|]+|[\s，；：·、,;:|]+$/g,"").trim();
  }
  function topic(raw) {
    const text=cleanPreview(raw).replace(/(?:[\s·|，、(（]+…[)）\s]*)+$/,"").trim();
    return /[\p{L}\d]/u.test(text) ? text : "查看任务原文";
  }
  function decisionCopy(A,c) {
    // Written with marks, the question is known word for word. Nothing has to be picked out of it.
    const marked=window.MachAsk?.parse(A.question(c));
    if(marked)return {title:A.displayTitle(c),excerpt:marked.title,secondary:null};
    const text=String(c.reason || "").replace(/\r/g,"\n").replace(/https?:\/\/[^\s。；！？、，（）]+/gi,"…");
    // “待定：” in front of a clause says outright what is open.
    const opens=/^(?:待定|需决定|待审批|需补充|需要你回答)\s*[:：]\s*/,named=new Set();
    const clauses=text.split(/(?<=[。；;！？!?])|\n/).map(s=>{
      const line=cleanPreview(s).replace(/^(?:盘点出\s*)?[\d一二三四五六七八九十]*\s*个?(?:本人)?待决(?:问题|事项)?[：:]\s*/,"");
      const said=line.replace(opens,"").replace(/^问题\s*[:：]\s*/,"").replace(/[；;。]$/,"").trim();
      if(opens.test(line))named.add(said);
      return said;
    }).filter(s=>s.length>2 && /[\p{L}]/u.test(s) && !/^(?:见|详见|参考|依据|参见|附件|文件位置|复核依据|证据|路径|备份|交付物|报告已写|最终稿已落|已写入|已生成|已归档|已交付|已校验|校验值|SHA[- ]?\d+)/i.test(s));
    const question=s=>/[？?]$/.test(s) || /是否|能否|可否|还是|要不要|需不需要|选哪|如何处理|怎么处理|哪一种/.test(s);
    const action=s=>/请(?:你|您|先|在|确认|提供|补充|授权|选择|决定|批准|审批|验收|核实|核对|审阅|回复|判断|指明|指定|给出|允许|放行|评审)|需要你|等你|待(?:放行|审批|确认|决定)|需(?:确认|授权|批准|补充|决定)/.test(s);
    const readable=s=>!s.includes("…");
    const primary=clauses.find(s=>readable(s) && /[？?]$/.test(s)) ||
      clauses.find(s=>readable(s) && named.has(s)) ||
      clauses.find(s=>readable(s) && question(s)) ||
      clauses.find(s=>readable(s) && action(s)) ||
      clauses.find(s=>question(s) || action(s));
    // If no explicit ask survives, the title is the subject, not a made-up question.
    const title=A.displayTitle(c);
    // A long clause that asks in its first half and explains in brackets or after a colon: the first half is the question.
    const head=primary && primary.length>60 ? primary.split(/[（(：:]/)[0].trim() : "";
    return { title, excerpt:head.length>=8 && question(head) ? head : primary || title, secondary:clauses.find(s=>s!==primary && readable(s) && question(s)) };
  }
  function progressText(input) {
    const marked=window.MachAsk?.parse(input);
    if(marked)return clip(marked.title,86);
    const clauses=String(input || "").split(/[。\n；]/).map(s=>cleanPreview(s)
      .replace(/^\d{2,4}\s+(?:已收[，, ]*)?/,"").trim())
      .filter(s=>s.length>=4 && !/(?:https?:|blocked[-_]by|[{}]|\.json|\.js\b|sha[- ]?256|\/tmp\/|handled|[a-z]{5,} [a-z]{5,})/i.test(s)
        && (s.match(/[\u3400-\u9fff]/g)||[]).length>=4 && !/^[.·…]/.test(s));
    const hit=clauses.find(s=>/结论|结果|发现|正在|完成|通过|待验|已交付|复核|已暂停|已核对|已更新|需要|未通过/.test(s)) || clauses[0];
    return hit?clip(hit,86):"";
  }
  function focusCaption(A,c) {
    if(!waiting(A,c)) return label(A,c)+" · "+A.displayTitle(c);
    const {title,excerpt}=decisionCopy(A,c);
    return [label(A,c),clip(excerpt,55),excerpt!==title?title:""].filter(Boolean).join(" · ");
  }


  // Tiny original pixel set. All positions use the same low-resolution world grid
  // as the HTML hit targets. Nothing from a task is evaluated or drawn as HTML.
  const palettes = [
    // hair, highlight, coat, cuff, skin, shade
    ["#463144","#935356","#ec7054","#ac4341","#ffdbb1","#e49a74"],
    ["#302940","#67517e","#60bda2","#266d77","#e8a87a","#bb705c"],
    ["#703d31","#cd7141","#6386df","#414899","#ffe3bb","#ecac7a"],
    ["#362e42","#514666","#ffbe55","#c4743b","#aa6049","#7d403d"],
    ["#994650","#ef846b","#8b72d5","#654eac","#ffcb96","#e4886a"],
    ["#244459","#3c8190","#ed8569","#b14653","#ffdeb4","#e69b78"],
    ["#5d393e","#ad6764","#51b7ce","#2e759e","#cc8565","#995644"],
    ["#4f3546","#7b5164","#eb91ad","#b34c71","#ffe5ca","#eea57c"]
  ];
  function painter(surface) {
    const c = surface.getContext("2d"), ink = "#312b45", white = "#fff7dc";
    const r = (x,y,w,h,color) => {
      c.fillStyle = color; c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
    };
    function pill(x,y,w,h,a,cut=2) {
      r(x+cut,y,w-cut*2,h,a); r(x,y+cut,w,h-cut*2,a);
      if (cut>1) r(x+1,y+1,w-2,h-2,a);
    }
    function ray(x,y,x2,y2,a,w=1) {
      const n = Math.max(Math.abs(x2-x),Math.abs(y2-y),1);
      for (let i=0;i<=n;i++) r(x+(x2-x)*i/n,y+(y2-y)*i/n,w,w,a);
    }
    function plane(x,y,w,h,shift,a) {
      for (let i=0;i<h;i++) r(x+Math.round(shift*i/h),y+i,w,1,a);
    }
    function stamp(x,y,pattern,colors) {
      pattern.forEach((row,j)=>{ for (let i=0;i<row.length;i++) if (colors[row[i]]) r(x+i,y+j,1,1,colors[row[i]]); });
    }
    function plant(x,y,scale=1) {
      // Discrete silhouettes keep the leaves on the pixel grid. The small
      // pots share a sill with the windows and the coffee counter.
      c.save();c.translate(x,y);
      const dark="#1c4144", leaf="#398369", sun="#a7d962";
      const colors={k:"#382938",d:dark,g:leaf,l:"#70b959",h:sun,
        s:"#744343",c:"#ce704e",b:"#f69b5b",w:"#ffe4ad",p:"#f17661"};
      if(scale<.7){
        pill(-5,-2,11,3,"#38233966",1);
        stamp(-5,-15,[
          "...dll.....","...dhgg.dl.","....dlddhld",".dd..ddggd.","dhgdd.dgd..",
          ".dllgdd..dd","...dddgdhlg","..dllggggd.","..dddgddd..",
          ".ksssssssk.",".kwwwwbbbk.","..sbbcccs..","..swbcccs..","..sbbbccs..","...sssss..."
        ],colors);
        if(x%2)stamp(-3,-16,[".p.","pwp",".p."],colors);
      }else{
        const tall=scale>.8;
        pill(-8,-3,18,5,"#4e283b4f",2);
        stamp(-7,-11,[
          "..kkkkkkkkkk..",".kssssssssssk.","kswwwwwwbbbbsk","kbbbbbbbccccsk",
          ".ksccccccccsk.",".kwbbbccccssk.",".kwbbbccccssk.",".kwbbbccccssk.",
          "..kbbbccccsk..","..kcccccsssk..","...kkkkkkkk..."
        ],colors);
        for(const [u,v,flip] of [[-6,tall?-23:-19,1],[3,tall?-25:-21,-1],[9,-17,-1],[-9,-16,1],[0,-18,1]]){
          ray(0,-10,u,v,dark);
          c.save();c.translate(u,v);c.scale(flip,1);
          stamp(-3,-3,[".ddddd.","dhhlggd","dhlglgd","dlgdhld","dggldgd",".dgggdd","..dddd."],colors);
          c.restore();
        }
        if(tall)stamp(-1,-14,[".dlhld..","dglgggd.",".ddgdld.","..dd.dg.",".....dd."],colors);
        if(x===19 || x===92)stamp(-5,-23,[".pp.", "pbwp","pwbp",".pp."],colors);
      }
      c.restore();
    }
    function bookcase(x,y,w) {
      plane(x+1,y+27,w,11,-4,"#2b1e3f42");
      r(x+3,y+2,w,34,"#40283e55");r(x,y,w,35,"#472f42"); r(x+1,y+1,w-2,33,"#925441");
      r(x+1,y+1,1,33,"#cf8152");r(x+2,y+2,w-4,30,"#393346");
      const spines=["#70aeb4","#d96b52","#f1b960","#6f8abb","#b88abe","#7bb691","#d56b64","#ccb179"];
      for (let j=0;j<2;j++) {
        const b=y+15+j*16;
        r(x,b,w,3,"#b97554"); r(x,b,w,1,"#ffc585");
        r(x+1,b+3,w-2,1,"#3b293c");
        for (let i=3;i<w-5;i+=5) {
          const n=i+x+j*6,h=7+(n*5)%4;
          if(i===3 && (x+j)%3===0){
            for(let k=0;k<3;k++){
              r(x+i+k%2,b-3-k*3,8,3,spines[(k+x)%8]);
              r(x+i+2,b-2-k*3,5,1,white);
            }
            i+=5;continue;
          }
          r(x+i,b-h,4,h,spines[n%8]);r(x+i,b-h,1,h,"#ffefd44f");
          r(x+i,b-h+2,3,1,n%3?white:"#4a354a"); r(x+i+3,b-h,1,h,"#392f4970");
          if(n%2===0)r(x+i,b-2,3,1,"#ffcb91");
        }
      }
      r(x-1,y-2,w+2,3,"#ebaa72"); r(x-1,y-2,w+2,1,"#ffdd9d");
    }
    function face(x,y,n,t,mood) {
      const [hair,shine,coat,cuff,skin,shade]=palettes[n%8];
      c.save(); c.translate(Math.round(x),Math.round(y));
      const type=(n>>>4)%6;
      if (type===0 || type===4) {
        for(const i of (type===0?[-11,5]:[-12])) {
          pill(i,-5,9,10,ink,3); pill(i+1,-4,7,7,hair); r(i+2,-3,4,2,shine);
        }
      }
      pill(-12,0,24,21,ink,4); pill(-11,1,22,19,hair,3);
      pill(-8,5,19,16,ink,3); pill(-7,6,17,14,shade,3); pill(-6,6,16,13,skin,3);
      pill(-10,10,5,6,shade); r(-9,11,3,3,skin);
      pill(-9,2,19,6,hair); r(-8,4,4,7,hair); r(-5,5,4,4,hair); r(-1,5,3,2,hair);
      r(6,5,4,type===2?6:3,hair); r(-8,2,10,1,shine); r(-9,3,5,2,shine); r(-2,2,3,2,shine);
      if (type===1) {
        // Beanie and pompom
        pill(-11,-2,22,8,cuff); pill(-10,-3,18,7,coat); r(-12,3,24,3,cuff); r(-11,3,22,2,white); pill(-6,-6,6,5,white);
      } else if(type===2) {
        ray(-9,7,-9,3,coat,2); ray(-8,3,-5,0,coat,2); r(-5,0,11,2,coat);
        pill(-12,8,6,9,ink); r(-11,9,4,6,coat); r(-10,10,2,3,white);
      } else if (type===3) {
        ray(-3,1,-5,-4,hair,2); r(-8,-4,4,2,shine); r(3,2,5,2,coat);
      } else if(type===4) {
        stamp(-11,2,[".aa..aa.","abbbbbba","abbwwbba",".aawwaa."],{a:cuff,b:coat,w:white});
      } else {
        r(-9,6,4,1,"#ffd867"); r(-8,8,3,1,"#ff9d92");
      }
      const shut=mood==="doze" || t%43<2;
      const look=mood==="read"?1:0;
      for(const i of [-3,5]) {
        if(shut) r(i,13,3,1,ink);
        else { r(i+look,10,2,4,ink); r(i+look,10,1,1,white); }
        r(i-1,15,4,1,"#f87c6d");
        if(type===5) {
          ray(i-2,9,i+3,9,ink); ray(i-2,14,i+3,14,ink); r(i-2,10,1,4,ink); r(i+3,10,1,4,ink);
        }
      }
      if(type===5) r(0,11,4,1,ink);
      r(1,16,3,mood==="panic"?2:1,"#983f4d");
      if(mood==="happy") {r(1,16,3,2,"#983f4d");r(2,17,1,1,"#ff9076");}
      c.restore();
    }
    function letter(x,y) {
      r(x,y,14,10,ink); r(x+1,y+1,12,8,white); ray(x+1,y+1,x+7,y+6,"#cd7549"); ray(x+7,y+6,x+12,y+1,"#cd7549"); r(x+5,y+4,4,3,"#df4e55");
    }
    function cat(x,y,t,pet,a={}) {
      const fur="#f6a14e",edge="#814446",shine="#ffca72";
      const wave=Math.round(Math.sin(t/7)*2),foot=a.walk?Math.round(Math.sin(t*.6)*2):0;
      pill(x-13,y-2,25,4,"#32264269",2);
      c.save(); c.translate(x,y-(pet?Math.round(Math.abs(Math.sin(t*.42))*3):0));
      if(a.left)c.scale(-1,1);
      const tail=a.nap?-3:-12-wave;
      if(!a.nap){
        ray(-7,-4,-14,-7,edge,3);ray(-14,-7,-14,tail,edge,3);
        ray(-7,-4,-13,-7,fur,2);ray(-13,-7,-13,tail,fur,2);
        r(-13,tail,2,2,white);r(-13,-8,2,1,edge);
      }
      pill(-11,-11,19,10,edge,3); pill(-10,-10,16,8,fur,2);
      r(-7,-10,2,4,"#c66932");r(-3,-10,2,3,"#c66932");r(-6,-5,12,3,white);
      r(-9,-9,2,4,shine);
      if(a.nap){
        pill(-13,-6,18,6,edge,2);pill(-12,-6,17,5,fur,2);
        r(-7,-6,2,3,"#c66932");r(-3,-6,2,3,"#c66932");r(0,-5,4,3,white);
      }else{
        r(-8+foot,-3,4,3,edge);r(-8+foot,-3,3,2,white);
        r(1+foot,-4,4,4,edge);r(1+foot,-4,3,3,white);
        r(6-foot,-4,4+(a.paw||0),4,edge);r(6-foot,-4,3+(a.paw||0),3,white);
      }
      const close=pet || a.nap || t%69<3;
      const up=a.nap?3:foot>0?-1:0;
      stamp(-1,-17+up,["x.........x","xx.......xx","xfxxxxxxxfX","xpfhffehfpx","xfeefffeeex","xffhffwfffx",
        close?"xfxxxwwwxfx":"xffxwwwfxfx","xfwwwwwwwfx","xwwwwpwwwwx",".xwwwwwwwx.","..xxxxxxx.."],
        {x:ink,X:ink,f:fur,w:white,p:"#d26963",e:"#cc672e",h:shine});
      if(a.nap && !pet)stamp(-4,-21-Math.floor(t/9)%3,["www","..w",".w.","www"],{w:"#fff6c8"});
      if(pet)stamp(0,-26,[".pp.pp.","phppppp","ppppppp",".ppppp.","..ppp..","...p..."],{p:"#ff6175",h:white});
      c.restore();
    }
    return {c,r,pill,ray,plane,stamp,plant,bookcase,face,letter,cat};
  }


  // Ground coordinates stay fixed across resizes and snapshot changes.
  // Furniture has a footprint, a cast shadow and a raised surface. The door
  // and the band y=105..124 remain clear for traffic in both directions.
  const W=384,H=238, ink="#33293a", cream="#fff1cf", umbra="#38213940";
  const workstations=[
    {x:82,y:210,dir:"east"}, {x:193,y:93,dir:"north"},
    {x:190,y:160,dir:"west"}, {x:39,y:88,dir:"north"},
    {x:190,y:210,dir:"west"}, {x:82,y:160,dir:"east"}
  ];
  const receiving={x:245,y:93,dir:"north"};
  function shadow(p,x,y,w,d,alpha=umbra) {
    p.plane(x,y,w,d,-Math.ceil(d*.28),alpha);
    p.pill(x-2,y+d-4,w,5,"#39203825");
  }
  function mug(p,x,y,t) {
    const {r,pill}=p,at=lightOf(p.room,x,y);
    pill(x-4,y-8,8,9,PAINT.ink,1);r(x+3,y-6,3,5,PAINT.ink);r(x+4,y-5,1,3,lit(at,"#f4ead2"));
    r(x-3,y-7,6,7,lit(at,"#f4ead2"));r(x+1,y-7,2,7,lit(at,"#d3bd9c"));r(x-2,y-7,4,1,lit(at,"#794240"));
    for(let i=0;i<2;i++){
      const a=(t+13*i)%28;
      r(x-2+i*3+Math.round(Math.cos(a*.32)),y-9-Math.floor(a*.35),1,2,a>18?"#fffbe340":"#fffbe380");
    }
  }
  function folder(p,x,y) {
    const {r,pill}=p;
    pill(x-9,y-6,18,14,"#6f4542",1);r(x-8,y-7,7,3,"#bf703c");
    r(x-7,y-5,14,10,cream); r(x-5,y-4,9,1,"#8e7b81");
    r(x-9,y-2,17,9,"#df813c"); r(x-9,y-2,16,7,"#ffbb49");r(x-8,y-2,15,1,"#ffe286");r(x-6,y,7,2,cream);
  }
  function environment(now=new Date(),mode=M.lightMode){
    const hour=now.getHours()+now.getMinutes()/60;
    const v=mode==="day"?12:mode==="night"?22:hour;
    const night=["#171c48","#373f7e","#9b6a99","#292c54",1];
    const day=["#66bfdc","#a5e4ef","#fff1d0","#84acc4",0];
    const stops=[[0,...night],[5,...night],[6.55,"#6789ba","#efabb4","#ffdf9b","#907999",.42],
      [8.25,...day],[16,...day],[18.35,"#886ea6","#f98c77","#ffcc80","#755675",.48],[20,...night],[24,...night]];
    const i=stops.findIndex(([time])=>time>v),a=stops[i-1],b=stops[i];
    const u=ease((v-a[0])/(b[0]-a[0])),lit=a[5]+(b[5]-a[5])*u;
    const [sky,mid,haze,buildings]=[1,2,3,4].map(j=>shade(a[j],b[j],u));
    return {wet:M.weather==="rain"?1:0,hour,v,minute:now.getMinutes(),sky,mid,haze,buildings,lit,
      text:[now.getHours(),now.getMinutes()].map(n=>String(n).padStart(2,"0")).join(":")};
  }
  function daylight(L) {
    const n=L.lit, dawn=4*n*(1-n), wet=L.wet||0;
    // This cache has the same lifetime as one local-time backdrop.
    const colors=new Map();
    const tone=(day,night,edge)=>{
      const key=day+night+(edge||"");
      if(!colors.has(key)){
        const value=shade(day,night,n);
        colors.set(key,edge?shade(value,edge,dawn*.82):value);
      }
      return colors.get(key);
    };
    // The paint hardly changes after dark. What changes is the light on it.
    const hue=Object.fromEntries(Object.entries(PAINT).map(([k,v])=>[k,shade(v,shade(v,"#20264a",.26),n)]));
    // Lamps are on after dark, and at half strength on a rainy day.
    return {n,dawn,tone,hue,sky:L,wet,lamps:Math.max(n,wet*.46),edge:tone(PAINT.ink,"#15172b"),
      watt:tone("#ffd090","#fff4be"),bevel:hue.woodHi,line:hue.woodDk,leaf:hue.leafLo};
  }
  // A stepped ellipse, with one pass per scanline (also for translucent colours).
  function oval(p,x,y,w,h,color) {
    for(let i=0;i<h;i++){
      const dx=Math.round(w*.5*(1-Math.sqrt(1-((2*i+1)/h-1)**2)));
      p.r(x+dx,y+i,w-2*dx,1,color);
    }
  }
  // Light falls off smoothly. On plain floors a dither only reads as dirt.
  function radiance(p,x,y,w,h,color,level,wide=false) {
    if(level<.02)return;
    const a=Math.max(1,Math.round(w)),b=Math.max(1,Math.round(h)),power=Math.round(level*20)/20;
    const key=[a,b,color,power,wide].join();
    if(!glows.has(key)){
      if(glows.size>180)glows.clear();
      const img=p.c.canvas.cloneNode(false);img.width=2*a+1;img.height=2*b+1;
      const g=img.getContext("2d");g.fillStyle=color;
      const hex=g.fillStyle,rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
      const data=g.createImageData(img.width,img.height);
      for(let j=0;j<img.height;j++)for(let i=0;i<img.width;i++){
        const d=Math.hypot((i-a)/(a+.5),(j-b)/(b+.5));
        if(d<1)data.data.set([...rgb,Math.min(255,Math.round(power*(wide?(1-d*d)**1.7:.74*(1-d)**1.35)*255))],(j*img.width+i)*4);
      }
      g.putImageData(data,0,0);glows.set(key,img);
    }
    p.c.drawImage(glows.get(key),Math.round(x)-a,Math.round(y)-b);
  }
  function clipArt(p,x,y,w,h,fn) {
    p.c.save();p.c.beginPath();p.c.rect(x,y,w,h);p.c.clip();fn();p.c.restore();
  }
  const bays=[[10,92],[121,60],[202,60]];

  function skyline(p,x,w) {
    const {r,ray}=p,{n,sky,wet}=p.room;
    // Rain washes every colour outside towards one cool grey.
    const mist=shade("#8fa3b2","#232b4a",n),tone=(a,b,e)=>{const v=p.room.tone(a,b,e);return wet?shade(v,mist,.6):v;};
    const west=sky.v>12;
    // Morning mist is cooler than the reflected copper light of evening.
    const horizon=(am,pm)=>west?pm:am;
    const high=tone("#3295c5","#10154e",horizon("#6f9bda","#5c4eaa")),mid=tone("#84deed","#4d56b9",horizon("#efbed5","#ff7652")),
      far=tone("#ffecbe","#be708e",horizon("#ffe9a3","#ffbe54")),back=tone("#88b9c5","#574d86",horizon("#9886ac","#ad4868")),
      stone=tone("#528f9e","#272e5c",horizon("#656899","#453569")),pearl=tone("#fff4d0","#ffda86");
    for(let y=3;y<40;y++){
      const f=Math.floor((y-3)/3)*3;
      r(x,y,w,1,f<14?shade(high,mid,f/15):shade(mid,far,Math.min(1,(f-14)/13)));
    }
    // The sea, island ridge and buildings line up through all three bays.
    for(let j=x;j<x+w;j++){
      const y=Math.round(20+2*Math.sin(j/17)+2*Math.cos(j/6)+Math.sin(j/2));
      r(j,y,1,31-y,tone("#a1d6cf","#796194",horizon("#a4aec6","#c94e57")));
    }
    for(const [u,y,z] of [[17,11,1],[65,16,0],[134,9,1],[213,14,0],[246,17,1]]){
      const cloud=tone("#fff8df","#504c8f",horizon("#fff6d2","#ffc062")),lip=tone("#ffeed2","#8275ae",horizon("#ffc7ab","#ff9654"));
      for(const [a,b,d,h] of [[0,1,24,2],[4,-1,14,4],[7,-3,6,5],[16,0,5,3],[23,2,5,1]]){
        r(u+a,y+b+z,d,h,cloud);
      }
      r(u+2,y+2+z,18,1,lip);r(u-5,y+2+z,4,1,cloud);
    }
    if(wet)for(let j=x-6;j<x+w;j+=11){
      // A low, unbroken ceiling of cloud, darker on its underside.
      const y=6+Math.round(2*Math.sin(j*.7)+2*Math.sin(j*.23)),lid=shade("#75879a","#1d2342",n),edgeOf=shade("#aebcc6","#39426a",n);
      r(j,3,13,y,lid);r(j+2,3+y,9,2,lid);r(j+3,2+y,6,1,edgeOf);
    }
    // The sun moves from the east bay to the west one and can disappear
    // behind the solid wall. Reflections, clouds and the bridge stay fixed.
    const moon=n>.64;
    const u=moon?231:232-Math.round(185*ease(clamp((sky.v-10.75)/6.85)));
    const v=moon?11:10+Math.round(7*n+2*Math.min(1,Math.abs(sky.v-13)/5));
    if(!wet&&u>x-15&&u<x+w+15){
      radiance(p,u,v,17,14,moon?"#84abff":horizon("#ffefb4","#ff9446"),moon ? .39 : .5+n*.44);
      oval(p,u-5,v-5,10,10,moon?"#fff6dc":horizon("#fffbd7","#fff4b1"));
      if(moon)oval(p,u-2,v-6,9,9,shade(high,mid,.43));
    }
    if(n>.32&&!wet)for(let i=0;i<12;i++){
      const a=x+3+(13*i+x*2)%(w-6),b=5+((17*i+x)%12);
      if((moon||n>.55)&&Math.abs(a-u)>7)r(a,b,1,1,i%2?"#fff5d4":"#abaedb");
    }
    for(let a=5;a<266;a+=5){
      const y=16+Math.floor((1+Math.cos(a/20))*2)+(a*17%6);
      r(a,y,5,30-y,back);r(a+1,y-1,3,2,back);
      r(a,y,1,30-y,shade(back,far,.32));
    }
    for(const [u,y,b] of [[24,21,14],[40,23,10],[54,16,8],[75,22,12],[88,20,9],[115,19,13],[130,23,7],[143,21,9],[155,13,8],[164,20,13],[197,23,12],[219,21,11],[239,24,15],[256,20,9]]){
      const shadow=shade(stone,back,.29);
      r(u,y,b,34-y,stone);r(u+1,y-1,b-3,1,shadow);r(u,y,3,32-y,shadow);
      if(y<20){r(u+4,y-5,1,5,stone);r(u+4,y-5,1,1,tone("#ff8677","#ff7e62"));}
      r(u,y,b-1,1,shade(stone,pearl,.27));
      for(let j=2;j<b-1;j+=3)for(let v=y+2;v<31;v+=3){
        const on=(u+v*7+j*13)%11<5;
        if(wet&&on){r(u+j,v,2,1,shade("#f3dba0","#ffc668",n));continue;}
        r(u+j,v,2,1,on?tone("#c2f0dc","#ffc668"):tone("#6ab2bb","#455481"));
      }
    }
    // A white cable-stayed bridge; the distant railway runs in front.
    for(const [u,h] of [[70,16],[108,13],[212,12]]){
      const strut=tone("#fff7de","#ffb285","#ffdf9d");
      for(let j=3;j<19;j+=5)for(const d of [-1,1])ray(u,33-h,u+d*j,32,strut);
      r(u,30-h,2,h+5,strut);r(u,30-h,2,2,"#de6d61");
    }
    r(x,33,w,7,tone("#60bfc6","#295883",horizon("#86bcd5","#b25077")));
    for(let j=0;j<28;j++){
      const u=x+(j*37)%(w-1),y=34+(j*7+x)%5;
      r(u,y,1+j%6,1,j%4?tone("#a0dfcf","#3576a5",horizon("#bedae0","#fa9062")):tone("#fff1c0","#ffb275"));
    }
    for(let j=4;j<266;j+=20){r(j,32,3,5,stone);r(j-2,32,7,2,stone);}
    r(x,31,w,2,tone("#456d7b","#23274d"));r(x,31,w,1,tone("#f8e4b9","#bf8189"));
  }
  function glazing(p,x,w) {
    const {r,plane}=p,{hue,tone,edge,n}=p.room;
    r(x-3,1,w+6,43,edge);
    clipArt(p,x,3,w,37,()=>{
      skyline(p,x,w);
      // A little air between the room and the city keeps the view behind the people.
      r(x,3,w,37,tone("#dcebf0","#1c2350")+(n>.5?"42":"5c"));
      for(const [offset,d] of [[14,3],[w-18,5]])plane(x+offset,3,d,37,-14,"#ffffff24");
    });
    r(x,3,w,2,"#1b233038");
    const dx=Math.floor((w-4)/3);
    for(const a of [x+2+dx,x+2+dx*2]){r(a,3,2,37,hue.wallDk);r(a+2,3,1,37,"#ffffff22");}
    r(x-2,2,1,38,hue.wallHi);r(x+w+1,2,1,38,hue.wallHi);r(x-2,2,w+4,1,hue.wallHi);
    // One plain sill in the wood of the desks.
    r(x-4,39,w+8,5,edge);r(x-3,39,w+6,3,hue.wood);r(x-3,39,w+6,1,hue.woodHi);
  }
  function timepiece(p) {
    const {r,ray}=p,{hue,sky,edge}=p.room,x=191,y=18;
    oval(p,x-8,y-8,17,17,edge);oval(p,x-7,y-7,15,15,hue.wood);oval(p,x-6,y-6,13,13,hue.paper);
    for(let h=0;h<12;h+=3){const a=Math.PI*h/6;r(x+Math.sin(a)*5,y-Math.cos(a)*5,1,1,hue.woodLo);}
    for(const [v,d] of [[sky.minute/60,4],[sky.hour/12,3]]){
      const a=v*Math.PI*2;
      ray(x,y,Math.round(x+Math.sin(a)*d),Math.round(y-Math.cos(a)*d),edge);
    }
    r(x,y,1,1,hue.brick);
  }

  // A plant is a few round clumps of leaves with the light on one side.
  function greenery(p,x,y,size=1) {
    const {r,c,pill}=p,{edge,n}=p.room;
    const hue=y>41?p.room.hue:Object.fromEntries(Object.entries(p.room.hue).map(([k,v])=>[k,shade(v,"#161c3c",n*.5)]));
    c.save();c.translate(x,y);
    const box=[4,5,7][size],height=[6,8,11][size];
    oval(p,-box-2,-2,box*2+5,4,"#1d162b4a");
    const clumps=[[[-2,-9,3],[3,-10,3],[0,-13,3]],[[-6,-12,4],[6,-13,4],[0,-14,4],[-3,-19,4],[4,-20,4]],[[-9,-17,5],[9,-18,5],[0,-19,6],[-7,-25,5],[6,-26,6],[-1,-32,5]]][size];
    if(size)for(const [u,v] of clumps)p.ray(0,-height,u,v+2,hue.woodDk);
    const tips=clumps.map(([u,v,q],i)=>[u+(u<0?-q-1:u>0?q+1:0),v-(u?1:q+1)+i%2,u<0?-1:1]);
    for(const [u,v,q] of clumps)oval(p,u-q-1,v-q-1,2*q+3,2*q+2,edge);
    if(size)for(const [u,v,d] of tips){r(u-2,v-2,5,4,edge);r(u-1+d,v-3,2,1,edge);}
    for(const [u,v,q] of clumps){
      oval(p,u-q,v-q,2*q+1,2*q,hue.leafLo);oval(p,u-q,v-q,2*q,2*q-2,hue.leaf);
      oval(p,u-q+1,v-q+1,q+1,q-1,hue.leafHi);
      r(u+1,v+1,2,1,hue.leafLo);
    }
    if(size)for(const [u,v] of tips)r(u-1,v-1,3,2,hue.leaf),r(u-1,v-1,1,1,hue.leafHi);
    pill(-box,-height,box*2+1,height,edge,1);pill(1-box,1-height,box*2-1,height-2,hue.pot,1);
    r(box-3,2-height,2,height-4,hue.potLo);r(1-box,1-height,box*2-1,2,hue.woodHi);
    c.restore();
  }
  function decoration(p,plan) {
    const {r,pill,plane}=p,{edge}=p.room;
    ornaments.forEach(([x,y],i)=>{
      if(i===1){const host=geo(plan)[5];x=host.x+42;y=host.y-9;}
      const kind=plan.decor[i];
      if(kind===1)greenery(p,x,y,[1,1,0,0,0,2][i]);
      if(kind===2){
        r(x-5,y-1,11,2,edge);r(x,y-13,2,12,"#74394b");
        radiance(p,x,y-9,18,17,"#ffb34b",.12+p.room.n*.46);
        pill(x-6,y-18,14,9,edge,3);pill(x-5,y-17,12,7,"#ef8a4a",3);r(x-4,y-12,10,2,"#fff2b0");
        plane(x-4,y-9,10,8,-2,"#fff18e46");
      }
      if(kind===3)for(let j=0;j<3;j++){
        r(x-6+j,y-j*4-4,13,5,edge);
        r(x-5+j,y-j*4-3,11,3,["#9cd3be","#f99875","#fed171"][j]);r(x-4+j,y-j*4-2,7,1,cream);
      }
      if(kind===4)mug(p,x,y,10);
    });
  }

  function parquet(p) {
    const {r,pill}=p,{hue}=p.room;
    r(0,0,W,H,hue.wallDk);
    clipArt(p,5,40,271,194,()=>{
      // Wide boards, one plain colour. The seams are there to be found, not seen.
      r(5,40,271,194,hue.floor);
      for(let i=0;i<17;i++){
        const y=40+i*12,at=(i*43)%72;
        for(let x=at-72,j=0;x<276;x+=72,j++)if((i*5+j*3)%7<2)r(x,y,72,11,hue.board);
        r(5,y+11,271,1,hue.seam);
        for(let x=at;x<276;x+=72)r(x,y,1,11,hue.seam);
      }
      r(5,44,271,4,"#1d162b30");r(5,48,271,3,"#1d162b18");
      // One rug holds the four desks together. It is the colour of the lounge floor.
      pill(56,128,161,98,"#1d162b38",3);
      pill(56,126,161,98,hue.slateDk,3);pill(57,127,159,96,hue.slate,3);
      r(61,130,151,1,hue.slateHi);r(61,219,151,1,hue.slateHi);r(60,131,1,88,hue.slateHi);r(212,131,1,88,hue.slateHi);
      pill(9,50,66,45,hue.slateDk,3);pill(10,51,64,43,hue.slate,3);
    });
  }
  function structure(p) {
    const {r}=p,{hue,tone,edge}=p.room;
    r(4,0,375,40,hue.wall);r(4,0,375,1,hue.wallHi);
    r(4,37,375,3,hue.wallLo);r(4,40,375,4,edge);r(4,40,375,2,hue.wallDk);
    for(const [x,w] of bays)glazing(p,x,w);
    timepiece(p);
    // Every inner wall is the same wall, seen from above and closed with a dark line.
    for(const [x,y,w,h] of [[108,0,8,105],[269,0,8,92],[269,149,8,86],[0,0,6,238],[378,0,6,238]]){
      r(x,y,w,h,edge);r(x+1,y,w-2,h-1,hue.wallLo);r(x+1,y,1,h-1,hue.wallHi);
      if(x===108||x===269){r(x+1,y+h-9,w-2,8,hue.wallDk);r(x+1,y+h-10,w-2,1,hue.wallHi);}
    }
    // The low glass of the private office.
    for(const [x,w] of [[5,48],[94,18]]){
      r(x,90,w,15,edge);r(x+1,91,w-2,10,shade(hue.glass,hue.slate,.35));
      r(x+1,91,w-2,1,tone("#e4f4f4","#8fb0c5"));
      for(let i=x+9;i<x+w-4;i+=15)p.plane(i,92,3,8,-4,"#ffffff38");
      r(x,101,w,3,hue.wood);r(x,101,w,1,hue.woodHi);r(x,104,w,1,edge);
    }
    for(const x of [50,93]){r(x,87,5,18,edge);r(x+1,88,3,16,hue.woodLo);r(x+1,88,3,2,hue.woodHi);}
    // Thresholds: a strip of the same wood where one floor meets the other.
    r(270,92,7,57,hue.woodLo);r(270,92,1,57,hue.woodDk);r(276,92,1,57,hue.woodDk);
    r(0,232,W,6,edge);r(1,233,W-2,4,hue.wallLo);r(1,233,W-2,1,hue.wallHi);
    // The way in: a gap in the front wall with a doormat inside it.
    r(237,231,19,7,edge);r(239,231,15,7,hue.woodLo);r(239,231,15,1,hue.woodHi);r(239,235,15,1,hue.woodDk);
    p.pill(236,222,21,9,edge,1);r(237,223,19,7,shade(hue.brick,hue.wallDk,.25));
    for(let x=239;x<255;x+=3)r(x,224,1,5,shade(hue.brickHi,hue.wallDk,.2));
  }

  function writingTable(p,x,y,w,d,h,kind) {
    const {r,pill}=p,{hue,edge}=p.room,top=y-h,back=top-d;
    pill(x+1,y-3,w+3,6,"#1d162b40",2);
    for(const a of [x+2,x+w-7]){r(a,top,5,h+1,edge);r(a+1,top,3,h,hue.woodDk);}
    // The support is below the near lip, so a hand touching the keys stays in front
    // and the furniture keeps the same footprint as the plan.
    r(x+5,top,w-10,5,edge);r(x+6,top+2,w-12,2,hue.woodDk);
    pill(x-1,back-1,w+2,d+5,edge,1);
    r(x,back,w,d+3,hue.woodLo);r(x,back,w,d,hue.wood);
    r(x,back,w,1,hue.woodHi);r(x,top,w,1,hue.woodHi);
    if(d>18){r(x+1,back+Math.round(d*.55),w-2,1,shade(hue.wood,hue.woodLo,.28));}
    if(kind==="left"||kind==="right"){const u=kind==="right"?x+5:x+w-13;r(u,top+2,8,1,hue.woodDk);}
  }
  // A small banker's lamp. By day it is a quiet green shape. It is switched on
  // after dark and in the rain, and then it lights the desk under it.
  function readingLamp(p,x,y) {
    const {tone}=p.room,on=p.room.lamps>.3;
    oval(p,x-5,y-2,11,4,"#2a183a5c");
    if(on){radiance(p,x,y-3,19,11,"#ffc46b",.75*p.room.lamps);radiance(p,x,y-5,9,5,"#fff0b8",.7*p.room.lamps);}
    p.stamp(x-5,y-13,["..XXXXXXX..",".XmmggggdX.","XmgggggggdX","XgggggggddX","XXXXXXXXXXX",on?".LLLLLLLLL.":"....XbX....","....XbX....","....XbX....","....XbX....","...XbbbX...","..XhbbbbX..","..XXXXXXX.."],
      {X:p.room.edge,m:on?"#9fe0b0":tone("#6fae8d","#4a8478"),g:on?"#3f9f7f":tone("#377f70","#2b5f62"),d:on?"#2d7a6b":tone("#2a665f","#234b55"),L:"#fff3bd",b:tone("#d59a58","#b87a50"),h:tone("#f5cb88","#d99a62")});
  }
  function library(p,x,y,w,variant) {
    const {r,pill}=p,{hue,edge}=p.room;
    const books=["#7d93a1","#c08f6d","#8fa08a","#d3bd9c","#93737c"].map(v=>shade(v,hue.woodDk,.12));
    pill(x+1,y+31,w+2,6,"#1d162b40",2);
    r(x,y-2,w,38,edge);r(x+1,y+3,w-2,32,hue.woodLo);
    r(x+1,y-1,w-2,4,hue.wood);r(x+1,y-1,w-2,1,hue.woodHi);
    for(let j=0;j<2;j++){
      const b=y+17+j*15;
      r(x+3,b-12,w-6,12,hue.woodDk);r(x+1,b,w-2,1,hue.wood);
      if((variant===0&&j===1)||(variant===2&&j===0)){
        r(x+3,b-11,w-6,11,hue.wood);r(x+3,b-11,w-6,1,hue.woodHi);r(x+Math.floor(w/2)-2,b-6,4,1,hue.woodDk);continue;
      }
      // Books stand in two groups with air between them.
      for(let a=x+4,i=0;a<x+w-6;i++){
        const wide=2+(i+variant)%2,tall=8+(i*3+j+variant)%3;
        if((i+j+variant)%6===4){a+=5;continue;}
        r(a,b-tall,wide,tall,books[(i+j*2+variant)%5]);a+=wide;
      }
    }
  }

  function quietFloor(p) {
    const {r,pill}=p,{hue,n}=p.room;
    r(276,40,104,195,hue.slate);
    for(let y=60;y<233;y+=20)r(277,y,102,1,hue.slateLo);
    for(let x=294;x<378;x+=20)r(x,40,1,193,hue.slateLo);
    r(277,44,102,4,"#1d162b30");r(277,48,102,3,"#1d162b18");
    // The cat's rug: dark and plain, so the cat is the thing on it.
    pill(287,171,85,60,"#1d162b38",6);
    pill(287,169,85,60,hue.ink,6);pill(288,170,83,58,hue.slateDk,6);
    pill(291,173,77,52,hue.oatLo,5);pill(292,174,75,50,hue.slateDk,5);
    radiance(p,337,204,49,41,"#ffae69",n*.1);
  }
  function coastalPrint(p) {
    const {r}=p,{hue,tone,edge}=p.room;
    r(277,0,101,40,hue.wall);r(277,0,101,1,hue.wallHi);r(277,37,101,3,hue.wallLo);r(277,40,101,4,edge);r(277,40,101,2,hue.wallDk);
    const paper=tone("#fff1c9","#ffcf94"),blue=tone("#26556a","#292853");
    r(300,6,55,29,edge);r(301,7,53,27,hue.wood);r(301,7,53,1,hue.woodHi);r(303,9,49,23,paper);
    const bands=[["#7f93b8","#3d315d"],["#b392b8","#633b6b"],["#e79a86","#9d4669"],["#f7bd84","#f77857"],["#ffdc98","#ffc475"]];
    bands.forEach((q,j)=>r(305,11+2*j+(j>2?j-2:0),45,3,tone(...q)));
    oval(p,330,13,8,8,"#ffe9b0");r(305,22,45,8,tone("#4d8791","#594774"));r(305,22,45,1,"#ffd08e");
    r(329,25,11,1,"#ffd99a");r(332,27,6,1,"#ffd99a");
    // The lighthouse, whose lamp is lit from the room clock after dark.
    r(311,16,3,8,blue);r(310,16,5,2,blue);r(311,15,3,1,blue);r(312,14,1,1,blue);r(312,17,1,1,"#fffade");r(313,19,1,4,paper);
    for(let i=0;i<17;i++)r(305+i,21+Math.floor((i+2)/3),1,9-Math.floor((i+2)/3),blue);
    for(let i=0;i<13;i++)r(337+i,22-Math.floor(i*.42),1,2+Math.floor(i*.42),blue);
    r(344,25,1,3,paper);r(343,26,2,2,paper);r(341,28,6,1,blue);
  }
  function lounge(p) {
    const {r,pill,c}=p,{n,hue,edge}=p.room;
    quietFloor(p);
    coastalPrint(p);
    // A sofa and two reading chairs in one plain cloth.
    pill(292,64,74,9,"#1d162b48",3);
    pill(290,40,76,31,edge,4);pill(291,41,74,28,hue.oatLo,3);
    for(const x of [298,328]){
      pill(x,41,30,17,hue.oat,2);r(x+2,41,26,1,hue.oatHi);
      pill(x,56,30,10,hue.oat,2);r(x+2,56,26,1,hue.oatHi);r(x+1,63,28,2,hue.oatLo);
    }
    r(328,43,1,22,hue.oatLo);r(299,55,58,1,hue.oatDk);
    for(const x of [291,357]){pill(x,48,8,20,hue.oat,2);r(x+2,48,4,1,hue.oatHi);r(x===291?x+7:x,50,1,17,hue.oatDk);}
    for(const [x,a,b] of [[302,"#d9a14e","#b57c3b"],[345,"#5f9189","#467068"]]){
      pill(x,46,11,10,shade(b,hue.ink,.2),2);pill(x+1,46,9,9,shade(a,hue.ink,n*.2),2);
    }
    for(const sign of [1,-1]){
      c.save();c.translate(sign===1?280:378,0);c.scale(sign,1);
      pill(1,91,23,7,"#1d162b48",3);
      pill(0,60,22,37,edge,3);pill(1,61,20,34,hue.oatLo,2);
      pill(8,67,13,24,hue.oat,2);r(9,90,11,1,hue.oatDk);
      pill(1,60,7,35,hue.oat,2);r(2,60,4,1,hue.oatHi);r(7,63,1,29,hue.oatDk);
      pill(1,61,20,6,hue.oat,2);r(3,61,16,1,hue.oatHi);r(3,67,17,1,hue.oatDk);
      c.restore();
    }
    writingTable(p,311,100,36,15,8,"tea");
    pill(315,81,11,8,edge,1);r(316,82,9,6,shade(hue.slateDk,hue.slate,.4));r(316,82,1,6,hue.paper);
  }

  function furniture(p,plan) {
    const floor=geo(plan);
    // The open office always has the same centre island. Extra stations
    // fold out between the windows without displacing lounge furniture.
    for(const x of [141,245]){
      if(plan.replay && x===receiving.x || plan.extras?.some(s=>s.x===x)){
        writingTable(p,x-21,91,42,30,8,"north");
      } else {
        library(p,x-16,45,32,x===141?0:1);
      }
    }
    for(const s of floor){
      if(s.dir==="north"){
        const radius=s.index===3?27:23;
        writingTable(p,s.x-radius,s.y-2,radius*2,30,8,"north");
      }else {
        const east=s.dir==="east";
        writingTable(p,east?s.x+DESK.x:s.x-DESK.x-DESK.w,s.y+DESK.front,DESK.w,DESK.deep,DESK.h,east?"left":"right");
      }
    }
    pantry(p);
    lowShelves(p);
    library(p,231,181,26,2);
  }
  // The left wall: a low case for files, a basket, and the fish tank.
  function lowShelves(p) {
    const {hue,edge,wet}=p.room,{r}=p;
    library(p,7,121,27,2);
    // A basket with rolled drawings. When it rains, umbrellas stand in it.
    const x=14,y=176;
    oval(p,x-2,y-2,17,5,"#1d162b48");
    const poles=wet?[[3,12,"#c9665c","#9a4748"],[8,14,"#5f8fb4","#426a8c"]]:[[3,13,hue.paper,hue.oat],[8,10,hue.oatHi,hue.oat]];
    for(const [u,h,a,b] of poles){
      r(x+u-1,y-h-1,5,h-3,edge);r(x+u,y-h,3,h-4,a);r(x+u+2,y-h,1,h-4,b);
      if(wet){r(x+u+1,y-h-4,1,4,edge);r(x+u+1,y-h-5,3,1,edge);r(x+u+3,y-h-4,1,1,edge);}
    }
    p.stamp(x,y-9,["XXXXXXXXXXXXXX","XhhhhhhhhhhhhX","XwwwwwwwwwwwwX",".XwwwwwwwwwwX.",".XddddddddddX.",".XwwwwwwwwwwX.",".XwwwwwwwwwwX.","..XXXXXXXXXX.."],
      {X:edge,h:hue.woodHi,w:hue.wood,d:hue.woodLo});
    if(wet)for(const [u,w] of [[-4,7],[9,8]])r(x+u,y,w,1,"#bfe0ea66");
  }
  function pantry(p) {
    const {r,stamp}=p,{tone,hue,edge,n}=p.room;
    p.pill(361,146,18,7,"#1d162b48",2);
    r(360,112,18,39,edge);r(361,113,17,37,hue.woodLo);
    r(361,113,17,17,hue.wood);r(361,113,17,1,hue.woodHi);r(361,130,17,1,hue.woodDk);
    r(362,133,14,15,hue.wood);r(362,133,14,1,hue.woodHi);r(367,138,4,1,hue.woodDk);
    stamp(362,99,[
      "..xxxxxxx......","..xfggggx......","..xgggggx......",".xxxxxxxxxxxx..",
      "xffffffffffssx.","xfmmmmmmmmmssx.","xsmlmmhmmmmssx.","xsssssssssssx..",
      "xsssdxxxxxxssx.","xssxdmddx..msx.","xssx.d.....msx.","xssx.......msx.",
      "xssx.......msx.","xssx.......msx.","xssx.......msx.","xssddddddddssx.",
      "xsssssssssssss.",".xxxxxxxxxxxx.."
    ],{x:edge,s:tone("#8b9aa6","#5a6a85"),m:tone("#46566a","#2f3c58"),h:"#eeb75c",l:"#7bc5b4",g:tone("#7f97a3","#4f627e"),f:tone("#c5d0d3","#8b9ab2"),d:edge});
    stamp(366,110,["xxxxxxx.","xwwwwwxx","xwwwwx.x","xwwwwxx.",".xxxx..."],{x:edge,w:hue.paper});
    radiance(p,369,111,13,10,"#ffb465",.02+.2*n);
  }

  function floorPlan(p,L,plan=office) {
    p.room=daylight(L);
    p.c.canvas.room=p.room;
    parquet(p);
    structure(p);
    clipArt(p,277,0,101,232,()=>lounge(p));
    furniture(p,plan);
    greenery(p,92,68,2);
    for(const s of geo(plan))belongings(p,s);
    decoration(p,plan);
    sunlight(p);
    deskLamps(p,plan);
    sofaLamps(p);
  }
  function fore(p,t){aquarium(p,t);}

  function equipment(p,s,t) {
    const {r,c,pill}=p,{tone,hue,n:night,edge}=p.room;
    const north=s.dir==="north",on=!!(s.person||s.archive);
    const live=on&&(s.active||s.archive),ask=!live&&s.state==="ask",mail=!live&&["answered","unannounced","handed","settled"].includes(s.state);
    const shell=tone("#5a6678","#3b4560"),shellHi=tone("#8595a6","#5d6b8a"),foot=tone("#8a97a3","#56627e"),
      glass=live?"#1d3f57":ask?"#6b4c2c":mail?"#1f5a55":on?"#33475b":tone("#2c3848","#222b44"),
      inks=["#7ff0d0","#ffd98a","#9ccdf5","#f4f1e4"],beam=ask?"#ffb65d":"#67d6fa";
    const at=lightOf(p.room,s.x,s.y,.1);
    c.save();c.translate(s.x,s.y);if(s.dir==="west")c.scale(-1,1);
    if(north) {
      if(on)radiance(p,0,-28,24,20,beam,night*.5);
      oval(p,-7,-34,15,5,edge);oval(p,-6,-34,13,3,foot);r(-2,-37,5,4,edge);r(-1,-37,3,4,shell);
      pill(-15,-53,30,18,edge,2);pill(-14,-52,28,16,shell,1);r(-13,-52,26,1,shellHi);r(-12,-50,24,12,glass);
      if(live){
        // Lines of work, large enough to be seen moving from across the page.
        const row=s.active?Math.floor(t/18)+s.n:s.n,typed=s.active?1+Math.floor(t/3)%12:8;
        for(let i=0;i<3;i++){
          const q=row+i,w=i===2?typed:7+(q*5)%10,u=(q*3)%4;
          r(-10+u,-48+i*3,3,2,inks[(q+1)%4]);r(-6+u,-48+i*3,Math.min(w,15-u),2,inks[q%3===1?3:q%3]);
        }
      }else if(ask){
        p.stamp(-6,-49,[".mmmmmmmmmm.","mmmmmmmmmmmm","mmbbmbbmbbmm","mmbbmbbmbbmm","mmmmmmmmmmmm",".mmmmmmmmmm.","..mm........","..m........."],{m:"#ffd98a",b:"#6b4c2c"});
      }else if(mail)p.stamp(-6,-48,["llllllllllll","llwwwwwwwwll","lwlwwwwwwlwl","lwwlwwwwlwwl","lwwwllllwwwl","lwwwwwwwwwwl","llllllllllll"],{w:"#eafff6",l:"#58b59c"});
      else if(on){r(-8,-46,16,2,shell);r(-6,-42,12,2,shell);}
      p.plane(-3,-50,4,12,-6,"#ffffff14");
      keyboard(p,-12,-21,24,8,false,null,at);
      if(s.files)miniFolder(p,-17,-24,at);
    } else {
      if(on)radiance(p,22,-14,17,14,beam,night*.5);
      keyboard(p,9,-12,7,12,true,s.active&&(t+s.n)%6<3?Math.floor((t+s.n)/6):null,at);
      // The screen is turned a little towards the room, so its face can be read from
      // here as well as from the chair. Columns step down as they come nearer.
      oval(p,20,-9,14,5,"#1d162b40");oval(p,21,-11,12,5,edge);oval(p,22,-11,10,3,foot);r(25,-16,4,7,edge);r(26,-16,2,6,shell);
      const flash=live&&s.active?Math.floor(t/14)+s.n:s.n;
      for(let i=0;i<13;i++){
        const y=-31+Math.floor(i*.42),inside=i>1&&i<11;
        r(20+i,y,1,17,edge);if(!i||i===12)continue;
        r(20+i,y+1,1,15,i===11?shellHi:shell);
        if(!inside)continue;
        r(20+i,y+2,1,12,glass);
        if(live)for(let k=0;k<3;k++){const w=5+((flash+k)*7)%5;if(i-2<w&&i!==4)r(20+i,y+4+k*3,1,2,inks[(flash+k+(i<4?1:0))%4]);}
        else if(ask&&i>2&&i<10)r(20+i,y+4,1,7,i%3===1?"#6b4c2c":"#ffd98a");
        else if(mail&&i>2&&i<10){r(20+i,y+4,1,7,"#eafff6");r(20+i,y+5+Math.min(i-3,9-i),1,1,"#3d9a83");}
        else if(on&&i<9)r(20+i,y+7,1,2,shell);
      }
      if(s.files)miniFolder(p,41,-1,at);
    }
    c.restore();
  }


  // The recorded handoff is played as a message between two screens. Both people
  // stay seated. What the record proves is on the page, not in this drawing.
  const WIRE={compose:17,send:36,leave:44,land:76,open:101,read:121,done:155};
  const glows=new Map();
  function sunlight(p) {
    const {c,r}=p,{n,sky,dawn,wet}=p.room;
    const sunset=dawn*(sky.v>12?1:0)*(1-wet*.7),day=(1-n)*(1-wet);
    const slant=clamp((sky.v-13)*.155,-.62,.72);
    const hexOf=q=>"#"+q.map(v=>Math.round(v*255).toString(16).padStart(2,"0")).join("");
    // The wash covers walls and furniture. Only the view through the glass keeps its own light.
    c.save();c.beginPath();c.rect(0,0,W,H);for(const [x,w] of bays)c.rect(x,3,w,36);c.clip("evenodd");
    c.globalCompositeOperation="multiply";
    const dry=shade("#fbf6f1","#eec3b6",sunset);
    r(0,0,W,H,shade(wet?shade(dry,hexOf(RAIN),.9):dry,hexOf(NIGHT),n));
    if(day>.03){
      // Dodging lifts wood and cloth and leaves every dark outline dark.
      c.globalCompositeOperation="color-dodge";
      c.fillStyle=shade("#4a4638","#5c3c2c",sunset);
      for(const [x,w,depth] of [[10,92,42],[121,60,66],[202,60,66]]){
        const span=Math.floor((w-4)/3);
        for(let j=0;j<depth;j++){
          const left=Math.round(j*slant),level=j<depth*.5?.66:j<depth*.8?.44:.22;
          if(j%30>27)continue;
          c.globalAlpha=day*level;
          for(let k=0;k<3;k++){
            const a=Math.max(6,x+4+k*span+left),b=Math.min(268,x+k*span+span+left);
            if(b>a)c.fillRect(a,44+j,b-a,1);
          }
        }
      }
      c.globalAlpha=1;
    }
    const lamps=lampPower(p.room);
    if(lamps>.05){
      // One dark sheet collects the pools, so where two meet they add up once.
      const sheet=c.canvas.cloneNode(false),q=painter(sheet);
      sheet.width=W;sheet.height=H;q.r(0,0,W,H,"#000000");
      q.c.globalCompositeOperation="lighten";
      for(const [x,y,a,b,k] of pools)radiance(q,x,y,a,b,"#a3840c",k,true);
      q.c.globalCompositeOperation="source-over";
      if(n)for(const [x,w] of bays)radiance(q,x+w/2,46,w*.5,20,"#2b3560",n*.5);
      c.globalCompositeOperation="color-dodge";c.globalAlpha=lamps;
      c.drawImage(sheet,0,0);c.globalAlpha=1;
    }
    if(wet){
      // Grey daylight stays close to the glass and shines a little on the floor.
      c.globalCompositeOperation="screen";
      for(const [x,w] of bays)radiance(p,x+w/2,50,w*.62,34,"#8fb0c4",(1-n)*.42);
    }
    c.globalCompositeOperation="source-over";
    c.restore();
  }
  // The centre of the recorded message at one tick of the replay. While it is
  // written, and once it is open, it leaves room for the lines beside it.
  const wireTop=49, wireArc=17;
  function wireAt(t) {
    const x=workstations[1].x,f=ease(ramp(t,WIRE.leave,WIRE.land));
    const aside=t<WIRE.send?1:t<WIRE.leave?1-ramp(t,WIRE.send,WIRE.send+4):ramp(t,WIRE.open-3,WIRE.open);
    return [Math.round(x+(receiving.x-x)*f-5*aside),Math.round(wireTop-Math.sin(Math.PI*f)*wireArc)];
  }
  // The handoff as a message. Written on the left screen, over the gap to the
  // right one, opened there. Both screens carry a frame while they are in use:
  // amber sends, mint receives.
  function wire(p,from,to,t) {
    const {r}=p,amber="#ffc65c",mint="#7df0cf",[x,y]=wireAt(t);
    const rim=(s,color,level)=>{
      const u=s.x-15,v=s.y-53;
      p.c.save();p.c.globalAlpha=level;
      r(u+2,v,26,1,color);r(u+2,v+18,26,1,color);r(u,v+2,1,15,color);r(u+29,v+2,1,15,color);
      for(const [a,b] of [[1,1],[28,1],[1,17],[28,17]])r(u+a,v+b,1,1,color);
      p.c.restore();
    };
    // Lines appear one by one beside the envelope.
    const page=(s,lines,color)=>{
      const u=s.x-12,v=s.y-50;
      r(u,v,24,12,"#17304a");
      for(let i=0;i<lines;i++)r(u+14,v+2+i*3,[8,6,7][i],1,i?"#9fd4ea":color);
    };
    if(t<WIRE.land+10)page(from,t<WIRE.send?1+Math.floor(ramp(t,3,WIRE.send-8)*2):0,amber);
    if(to&&t>=WIRE.leave)page(to,t>=WIRE.open?1+Math.floor(ramp(t,WIRE.open+4,WIRE.read)*2):0,mint);
    rim(from,amber,t<WIRE.land?1:.35);
    if(to&&t>=WIRE.leave)rim(to,mint,t<WIRE.land?.4:t<WIRE.open&&Math.floor(t/4)%2?.6:1);
    if(to&&t>=WIRE.leave&&t<WIRE.land+6){
      // The way it takes is dotted in, so sender and receiver are one glance.
      for(let i=1;i<16;i++){
        const f=i/16,u=Math.round(from.x+(to.x-from.x)*f),v=Math.round(wireTop-Math.sin(Math.PI*f)*wireArc);
        const gone=u<x-7;
        if(!gone&&u<=x+7)continue;
        r(u-1,v-1,gone?4:3,gone?4:3,"#2b2740");r(u,v,gone?2:1,gone?2:1,gone?(t<WIRE.land?amber:"#c99a55"):"#fff4d8");
      }
    }
    if(t>=WIRE.land&&t<WIRE.land+10){
      const j=Math.floor((t-WIRE.land)/3);
      for(const [a,b] of [[-1,-1],[1,-1],[-1,1],[1,1]])r(x+a*(8+j),y+b*(6+j),1,1,mint);
    }
    if(t>=WIRE.open)
      // Opened: the letter stands out of its envelope.
      p.stamp(x-5,y-5,["..iiiiii..",".iwwwwwwi.",".iwrrrwwi.","iiwwwwwwii","iwiwrrwiwi","iwwiiiiwwi","iwwwwwwwwi","iiiiiiiiii"],{i:"#472a36",w:cream,r:"#da8660"});
    else packet(p,x-5,y-4);
    // A red dot on the receiving screen until the message is opened.
    if(to&&t>=WIRE.land&&t<WIRE.open&&Math.floor(t/3)%2)p.stamp(to.x+10,to.y-55,[".aa.","aaaa","aaaa",".aa."],{a:"#ff6b5a"});
  }
  // The side desks. Everything a person uses sits on one line through the
  // seat: chair, elbows, keys and the foot of the screen. The desk is centred
  // on that line as well, and low enough for short arms.
  const DESK={x:8,w:42,front:10,deep:23,h:7};
  // Lamps are painted after the light, so a bulb is brighter than its pool.
  // Each one stands inside the edge of its own desk, upright, by the wall side.
  function deskLamps(p,plan) {
    for(const s of geo(plan)){
      if(s.index===3)readingLamp(p,s.x+21,s.y-19);
      if(s.index===0||s.index===2)readingLamp(p,s.x+(s.dir==="east"?43:-43),s.y-8);
    }
  }
  // A few belongings per desk. They stay clear of the computer, the folder and the hands.
  function belongings(p,s) {
    const {c,r,pill}=p,{hue,edge}=p.room;
    c.save();c.translate(s.x,s.y);if(s.dir==="west")c.scale(-1,1);
    const book=(x,y,a)=>{pill(x,y,9,7,edge,1);r(x+1,y+1,7,5,a);r(x+1,y+1,1,5,hue.paper);};
    if(s.dir==="north"){
      if(s.index===3)book(-25,-22,shade(hue.slateDk,hue.slate,.4));
      else{r(16,-30,5,6,edge);r(17,-29,3,4,hue.paper);r(17,-29,3,1,hue.woodDk);r(21,-28,1,2,edge);}
    }else if(s.index===0||s.index===2){
      // The lamp has the corner behind it.
      if(!s.files)book(35,-4,shade(hue.brick,hue.wood,.25));
    }else if(s.index===5)pill(36,-3,7,5,edge,1),r(37,-2,5,3,hue.paper);
    else{
      r(38,-16,6,7,edge);r(39,-15,4,5,hue.slate);r(39,-19,1,4,hue.brick);r(41,-20,1,5,hue.oatHi);
    }
    c.restore();
  }
  // Keys are a pale tray with a hint of rows, found by the hands on them.
  function keyboard(p,x,y,w,h,upright,press,at) {
    const {r,pill}=p,tray=lit(at,shade(PAINT.oat,PAINT.wood,.25)),key=lit(at,shade(PAINT.oatLo,PAINT.wood,.3));
    pill(x,y,w,h,lit(at,PAINT.woodDk),1);r(x+1,y+1,w-2,h-2,tray);
    if(upright)for(let j=y+2;j<y+h-2;j+=3)r(x+2,j,w-4,2,key);
    else for(let j=y+2;j<y+h-2;j+=3)r(x+2,j,w-4,2,key);
    if(press!=null&&upright)r(x+2+(press%2),y+2+3*(press%3),1,1,"#7fe6cf");
  }
  // Rain is behind the glass and on it. It is drawn inside the same clip as the
  // train, so frames, curtains and plants stay dry. It runs on the room clock:
  // pausing the room, or asking for less motion, holds every drop where it is.
  function rainfall(p,t) {
    const {r}=p,{n}=p.room,far=shade("#c9dae6","#7f93c8",n),near=shade("#eef7fb","#b5c6ee",n);
    for(let j=0;j<46;j++){
      const speed=3+j%2,y=(j*29+t*speed)%46-6,x=6+(j*53+Math.floor(j/7)*11)%262-Math.floor(y/5);
      r(x,y,1,3,far+"8c");r(x-1,y+3,1,2,far+"8c");
    }
    for(let j=0;j<20;j++){
      const y=(j*41+t*6)%58-10,x=9+(j*97)%262-Math.floor(y/5);
      r(x,y,1,4,near+"b0");r(x-1,y+4,1,3,near+"b0");
    }
    // Rings on the water.
    for(let j=0;j<9;j++){
      const phase=(t+j*7)%21,x=12+(j*61)%250;
      if(phase<9)r(x-Math.floor(phase/3),35+j%3,1+2*Math.floor(phase/3),1,near+(phase<5?"90":"50"));
    }
    // Beads on the pane. A few let go, run down in short pulls and stop again.
    for(let j=0;j<34;j++){
      const x=8+(j*71)%258,y=7+(j*17)%23;
      r(x,y,1,1+j%2,near+"c8");if(j%3===0)r(x+1,y+1,1,1,far+"70");
    }
    for(let j=0;j<7;j++){
      const u=(t+j*37)%118,x=14+(j*39)%248,y=6+Math.floor(u/16)*4+Math.min(4,u%16);
      if(u<100){r(x,y-5,1,5,far+"66");r(x,y,1,2,near+"e6");}
    }
  }
  // The office cat. A big round head, a small plain body, four short legs. Every
  // pose is one drawing. Markings are three stripes on the brow and two on the
  // back, so the face stays the first thing you read.
  const catHead=[
    "..X........X..",".XoX......XoX.",".XpoXXXXXXopX.",".XooogoogoooX.","XoooogoogooooX","XooooooooooooX",
    "XooooowwoooooX","XoooowwwwooooX","XobwwwppwwwboX",".XwwwwwwwwwwX.","..XXwwwwwwXX.."];
  const catEyes={open:["we....we","ee....ee","ee....ee"],shut:["........","........","ee....ee"],glad:["........","ee....ee"]};
  const catBody={
    sit:["..XooowwoooX..",".XoooowwooooX.",".XogoowwoogoX.",".XowwXwwXwwoX.","..XXXXXXXXXX.."],
    // Coming and going, two steps each. The passing pose is shared.
    south:[["..XooowwoooX..","..XooowwoooX..","..XowwXXwwoX..","...XX....XX..."],["..XooowwoooX..","..XowwXwoooX..","..XowwX.XwwX..","...XX....XX..."],["..XooowwoooX..","..XoooowXwwoX.","..XwwX.XwwoX..","...XX...XX...."]],
    // Going away: the back of the head, then a small rump under it.
    north:["..X........X..",".XoX......XoX.",".XooXXXXXXooX.",".XooogoogoooX.","XoooogoogooooX","XooooooooooooX","XoooooggoooooX",".XooooooooooX.","..XXXXXXXXXX..","..XoooggoooX..",".XoooooooooooX",".XooooooooooX."],
    northFeet:[[".XwwXXXXXXwwX.","..XX......XX.."],[".XwwXXXXXXXX..","..XX.........."],["..XXXXXXXXwwX.","..........XX.."]]
  };
  const catTail={
    up:[[".XX..","XwwX.","XooX.",".XooX",".XggX",".XooX",".XooX"],["..XX.",".XwwX",".XooX",".XooX",".XggX",".XooX",".XooX"]],
    curl:[["..XX.",".XwwX",".XooX","XogX.","ooX..","XX..."],[".XX..","XwwX.","XoooX",".XgoX","oooX.","XXX.."]]
  };
  // Seen from the side, walking right. A real profile: one eye, one cheek, the nose
  // at the very front, the far ear behind the near one. The head is its own drawing,
  // so it can nod with the steps while the back stays level.
  const catSide=[
    "...XXXXX...........","..XoogoogXXX.......","..XogoogooooX......","..XooooooooowX.....","..XoooooooowwX.....","..XwwooooooowX....."];
  const catFace=[
    "..X....X....",".XoX..XoX...",".XpoXXXooX..","XooogoogooX.","XoogoogoooX.","XoooooooooX.",
    "XoooooooooX.","XoooooooowpX","XoooobbwwwwX",".XooowwwwwX.","..XXXXXXXX.."];
  const catEye={open:["we","ee","ee"],shut:["..","..","ee"]};
  const catLegs=[
    ["..XooXXXXXXooX.....","..XwwX....XwwX.....","...XX......XX......"],
    [".XooXooXXXooXoX....",".XwXXwwX.XwwXXwX...","..X..XX...XX..X...."],
    ["..XooXXXXXooX......","..XXwwX...XXwwX....","....XX......XX....."]];
  const catNap=["......XXXXXXX.....","....XXoogooggXX...","...XoogooggooooX..",".X.XogoXooooogooX.","XoXXXXXoXoooogooX.","XpoooopoXooooooooX","XooooooooXooowwooX","XoeeooeeoXwwwwwooX","XwwwppwwwXXXXXXwoX",".XwwwwwwXwwoooooX.","..XXXXXXXXXXXXXX.."];
  // The people run on the Pixel Agents runtime at the top of this file: its
  // characters, its walk and visit logic, its path finder, its sprites and its
  // depth sort. This part is Mach's side: who sits where, what they are doing,
  // where the floor is free, and what else has to be sorted with them.
  const {TILE_SIZE}=PixelAgents["core/src/layout/constants"];
  const {TileType,Direction}=PixelAgents["core/src/layout/types"];
  const {isWalkable}=PixelAgents["core/src/layout/tileMap"];
  const {CharacterState}=PixelAgents["webview-ui/src/office/types"];
  const {handAt,createCharacter,updateCharacter,updateVisit,currentVisit}=PixelAgents["webview-ui/src/office/engine/characters"];
  const {tickBlink}=PixelAgents["webview-ui/src/office/engine/blink"];
  const {setCharacterTemplates}=PixelAgents["webview-ui/src/office/sprites/spriteData"];
  const {officeSpritesOf,blinkSprites}=PixelAgents["webview-ui/src/characters/officeSprites"];
  const {renderScene}=PixelAgents["webview-ui/src/office/engine/renderer"];
  PixelAgents["webview-ui/src/office/toolUtils"].setProviderCapabilities({readingTools:["Read"],subagentToolNames:[]});
  const toward={south:Direction.DOWN,west:Direction.LEFT,east:Direction.RIGHT,north:Direction.UP};
  const reverse={[Direction.DOWN]:Direction.UP,[Direction.UP]:Direction.DOWN,[Direction.LEFT]:Direction.RIGHT,[Direction.RIGHT]:Direction.LEFT};
  // The room draws every 70 ms. Upstream moves its characters on every display
  // frame, so one room tick is played as seven of its small steps.
  const TICK=.07, BEATS=7;

  // Who wears what. Every look in use is one entry of the upstream template list.
  let dresser=null;
  const wardrobeRack=new Map(), cast=new Map();
  function unpackSheet(text) {
    const raw=atob(text),n=raw.charCodeAt(0),out=new Uint8ClampedArray(128*96*4);
    let at=1+n*4;
    for(let i=0;i<out.length;){
      const colour=1+raw.charCodeAt(at)*4,px=[0,1,2,3].map(k=>raw.charCodeAt(colour+k));
      for(let run=raw.charCodeAt(at+1);run>0;run--,i+=4)out.set(px,i);
      at+=2;
    }
    return out;
  }
  function tailor() {
    if(dresser)return dresser;
    const {CharacterRenderer}=PixelAgents["core/src/characters/renderer"];
    const {decodeWardrobe}=PixelAgents["core/src/characters/wardrobe"];
    const {EYE_FOLDERS}=PixelAgents["core/src/characters/slots"];
    const sheets=new Map(Object.entries(pixelWardrobe.art).map(([k,v])=>[k,{width:128,height:96,data:unpackSheet(v)}]));
    return dresser=new CharacterRenderer(decodeWardrobe({parts:pixelWardrobe.parts,palettes:pixelWardrobe.palettes},sheets,EYE_FOLDERS));
  }
  function lookOf(s) {
    const id=s.chief?"ceo":s.c?profileKey(s.c):null;
    const z=s.look || (id && office.people[id]) || office.styles[s.index] || {};
    return {type:z.cut??s.styleIndex??(s.chief?7:s.n%15),z};
  }
  function paletteOf(s) {
    const {type,z}=lookOf(s),key=type+"/"+z.hair+"/"+z.coat;
    if(!wardrobeRack.has(key)){
      wardrobeRack.set(key,wardrobeProfile({type,hair:z.hair,coat:z.coat},tailor()));
      dressAll();
    }
    return [...wardrobeRack.keys()].indexOf(key);
  }

  // A seat is a tile. Seated figures hang six pixels below their tile, so the
  // tile lies that much above the floor line of a chair seen from the side.
  const seatPoint=s=>s.dir==="north"?[s.x|1,s.y+2|1]:[s.x+(s.dir==="east"?1:-1),s.y-5];
  const tileAt=([x,y])=>({col:Math.floor(x/TILE_SIZE),row:Math.floor(y/TILE_SIZE)});
  const seatTile=([x,y],dir)=>{const {col,row}=tileAt([x,y]);return {seatCol:col,seatRow:row,facingDir:toward[dir]};};
  const softSeats={west:[[291,91],"east"],east:[[367,91],"west"]};
  // Where somebody sits who has delivered and is waiting for it to be closed.
  const armchairs=[{x:290,y:96,dir:"east"},{x:368,y:96,dir:"west"}];
  const castKey=s=>s.chief?"ceo":s.staffId;
  let castCount=0;
  function memberOf(s,key=castKey(s)) {
    const sign=[s.x,s.y,s.dir].join();
    let m=cast.get(key);
    if(!m || m.sign!==sign){
      const seats=new Map([["desk",seatTile(seatPoint(s),s.dir)]]);
      for(const [side,[at,dir]] of Object.entries(softSeats))seats.set(side,seatTile(at,dir));
      const ch=createCharacter(m?m.ch.id:++castCount,0,"desk",seats.get("desk"));
      // In a replay the hands start with the message. In the room everybody is somewhere else in the round.
      ch.handClock=key.startsWith("film/")?0:s.n%97*1.37;
      m={key,sign,ch,seats,queue:[],tiles:null,blocked:null,clock:null,trip:null,turn:0,via:ch.dir,patience:80,pause:0,rerouted:0};
      cast.set(key,m);
    }
    m.ch.palette=paletteOf(s);
    return m;
  }
  // The way in and out is the doormat in the bottom wall.
  const door={mat:[246,226],out:[246,H+20]};
  // People come and go for a reason, and one can see it: new work walks in through the door,
  // delivered work walks over to the lounge, finished work puts its folder on the shelf and
  // leaves. Filters, reloads and long absences just set the scene, nobody parades then.
  function comeAndGo(crew,scope) {
    const now=Date.now(),before=M.crowd,here=new Map();
    const stations=crew.filter(s=>!s.rest),people=crew.filter(s=>s.person);
    for(const s of people)here.set(castKey(s),{s:{x:s.x,y:s.y,dir:s.dir,index:s.index,chief:s.chief,rest:s.rest,n:s.n,look:s.look,styleIndex:s.styleIndex,staffId:s.staffId,nick:s.nick,temporary:s.temporary},ids:(s.cards || []).map(c=>c.id)});
    M.crowd={scope,at:now,here};
    if(!before || before.scope!==scope || now-before.at>90000 || stopped()){
      if(before && before.scope!==scope || stopped())M.leaving=[];
      for(const key of [...cast.keys()])if(!key.startsWith("film/") && !here.has(key))cast.delete(key);
      return;
    }
    let late=0;
    for(const s of people){
      const key=castKey(s),was=before.here.get(key),old=cast.get(key),sign=[s.x,s.y,s.dir].join();
      M.leaving=M.leaving.filter(x=>x.key!==key);
      if(was && (!old || old.sign===sign))continue;
      if(was){
        // Moves to another chair: gets up here, walks, sits down there.
        const {x,y,tileCol,tileRow,dir}=old.ch;
        cast.delete(key);
        const m=memberOf(s),{ch}=m;
        Object.assign(ch,{x,y,tileCol,tileRow,dir,state:CharacterState.IDLE});
        Object.assign(m,walkways(stations,s,was.s));m.clock=null;
        if(s.rest)m.carry="paper";
        m.queue=[{stops:[{col:tileCol,row:tileRow,dir,lingerSec:.5}]},{seat:"desk"}];
      }else{
        const m=memberOf(s),{ch}=m,at=tileAt(door.out);
        Object.assign(ch,{tileCol:at.col,tileRow:at.row,x:(at.col+.5)*TILE_SIZE,y:(at.row+.5)*TILE_SIZE,dir:Direction.UP,state:CharacterState.IDLE});
        Object.assign(m,walkways(stations,s));m.clock=null;
        m.queue=[{stops:[{col:at.col,row:at.row,dir:Direction.UP,lingerSec:.2+late}]},{stops:[stopAt(door.mat,"north",.5)]},{seat:"desk"}];
        late+=1.6;
      }
    }
    for(const [key,{s,ids}] of before.here){
      if(here.has(key))continue;
      const m=cast.get(key);
      if(!m)continue;
      const done=ids.some(id=>M.done?.has(id));
      Object.assign(m,walkways(stations,s,s));m.clock=null;m.trip=null;m.carry="paper";
      const {ch}=m,from=ch.state===CharacterState.TYPE?riseFrom(s,m,.5):{col:ch.tileCol,row:ch.tileRow,dir:ch.dir,lingerSec:.2};
      m.queue=[{stops:[from,...(done?[stopAt([245,225],"north",1.1,{onArrive:()=>{m.carry=null;}})]:[]),stopAt(door.mat,"south",.5),stopAt(door.out,"south",.1)]}];
      M.leaving.push({key,s:{...s,person:true},m,done});
    }
    // Two or three at the door are a scene, more are a traffic jam.
    for(const x of M.leaving.splice(3))cast.delete(x.key);
  }
  // Where feet may go: open floor first, then everything that stands on it.
  function walkways(stations,own,also=null) {
    const theirs=a=>a!==own && !(also && a.x===also.x && a.y===also.y);
    const cols=Math.ceil(W/TILE_SIZE),rows=Math.ceil((H+24)/TILE_SIZE);
    const tiles=Array.from({length:rows},()=>new Array(cols).fill(TileType.WALL)),blocked=new Set();
    const each=([l,t,r,b],put)=>{
      for(let row=Math.max(0,Math.floor(t/TILE_SIZE));row<rows&&row*TILE_SIZE<b;row++)
        for(let col=Math.max(0,Math.floor(l/TILE_SIZE));col<cols&&col*TILE_SIZE<r;col++)put(col,row);
    };
    const open=(...a)=>each(a,(c,r)=>{tiles[r][c]=TileType.FLOOR_1;}),shut=(...a)=>each(a,(c,r)=>{tiles[r][c]=TileType.WALL;});
    const taken=(...a)=>each(a,(c,r)=>blocked.add(c+","+r));
    open(44,110,262,227);open(120,88,262,112);
    open(262,113,286,132);open(284,106,353,227);
    // The two reading chairs are entered from the gap beside the table.
    open(290,90,310,93);open(305,90,310,108);open(349,90,368,93);open(349,90,354,108);
    open(240,224,252,H+24);
    if(own.index===3){open(14,90,86,96);open(62,94,84,112);}
    // Nobody passes right in front of the armchair by the door.
    shut(284,104,304,113);
    shut(224,178,264,222);shut(297,182,325,203);shut(327,205,366,227);
    for(const a of stations){
      if(a.dir==="north"){
        const half=a.index===3?33:35;
        shut(a.x-half,0,a.x+half,a.y+1);
        if(theirs(a)){taken(a.x-half,a.y,a.x+half,a.y+17);taken(a.x-15,a.y,a.x+15,a.y+25);}
      }else{
        const e=a.dir==="east";
        shut(e?a.x+3:a.x-56,a.y-22,e?a.x+56:a.x-2,a.y+14);
        // The plant on the first desk is painted with the room: nobody walks behind it.
        if(a.index===5)shut(a.x+28,a.y-38,a.x+57,a.y-20);
        // A lane past somebody's chair keeps clear of their lap.
        if(theirs(a))taken(e?a.x-15:a.x-8,a.y-15,e?a.x+8:a.x+15,a.y+17);
        // The back of one's own chair is not a way out.
        else taken(e?a.x-15:a.x+2,a.y-16,e?a.x-1:a.x+15,a.y+3);
      }
    }
    return {tiles,blocked};
  }
  // Places worth getting up for. Facing them says what they are for.
  const haunts=[
    {at:[351,129],dir:"east",stay:4.2,carry:"mug"},   // the coffee machine
    {at:[245,91],dir:"north",stay:3.6,carry:"paper"},   // books by the right window
    {at:[317,223],dir:"east",stay:4.8},   // the cat
    {at:[141,91],dir:"north",stay:3.4,carry:"paper"},   // books by the middle window
    {at:[47,221],dir:"west",stay:4.4},    // the fish
    {at:[245,225],dir:"north",stay:3.2,carry:"paper"}   // the low book case
  ];
  const stopAt=(at,dir,stay,more)=>({...tileAt(at),dir:toward[dir],lingerSec:stay,...more});
  function outing(m,s,stations,n,late=0) {
    Object.assign(m,walkways(stations,s));
    const free=haunts.filter(o=>canStand(m,o.at)),stops=[riseFrom(s,m,.35+late)];
    for(let i=0;i<Math.min(2,free.length);i++)stops.push(visitTo(m,free[(n+i*2)%free.length]));
    m.queue=[{stops},{seat:"desk"}];
  }
  // A break in the lounge. Two people who are in the picture anyway, one table.
  function teaBreak(guests,stations) {
    const table={sat:new Set(),need:guests.length};
    guests.forEach(([m,s],i)=>{
      const place=i?"east":"west",[at,dir]=softSeats[place];
      Object.assign(m,walkways(stations,s));
      m.queue=[{stops:[riseFrom(s,m,i?1.6:.35)]},{seat:place,table,rest:i?12.5:9,read:!i},{stops:[stopAt(at,dir,.35)]},{seat:"desk"}];
    });
  }
  // Called back to work in the middle of it: finish the step, then go home.
  function recall(m) {
    if(!m.queue.length)return;
    const {ch}=m;
    ch.errands=[];
    m.queue=[{stops:[{col:ch.path[0]?.col??ch.tileCol,row:ch.path[0]?.row??ch.tileRow,dir:ch.dir,lingerSec:.1}]},{seat:"desk"}];
  }
  // One small step for one person, through the upstream state machine.
  function act(m,dt,busy,reading) {
    const {ch,queue,seats,tiles,blocked}=m,step=queue[0];
    tickBlink(ch,dt,ch.isActive&&ch.state===CharacterState.TYPE);
    const go=()=>updateCharacter(ch,dt,[],seats,tiles,blocked);
    if(!step){
      ch.isActive=busy||reading;ch.waitingAwaitingInput=!ch.isActive;ch.currentTool=reading?"Read":null;
      return go();
    }
    if(step.stops){
      if(!step.visit){
        step.visit={stops:step.stops.map(o=>({...o})),then:"seat",arrived:false,lingerLeft:0};
        ch.errands=[{visit:step.visit}];
      }
      if(updateVisit(ch,currentVisit(ch),dt,tiles,blocked)!=="visiting"){ch.errands=[];queue.shift();}
      return;
    }
    if(!step.sat){
      ch.seatId=step.seat;ch.isActive=true;ch.currentTool=null;go();
      if(ch.state===CharacterState.TYPE){step.sat=true;step.table?.sat.add(m.key);}
      return;
    }
    ch.isActive=!!step.read;ch.waitingAwaitingInput=!step.read;ch.currentTool=step.read?"Read":null;go();
    if(!step.table || step.table.sat.size>=step.table.need)step.rest-=dt;
    if(!(step.rest>0))queue.shift();
  }
  function play(m,ticks,busy,reading) {
    const {ch}=m;
    for(let i=0;i<ticks;i++){
      if(m.turn>0){m.turn--;continue;}
      const before=ch.dir;
      for(let j=0;j<BEATS;j++){
        act(m,TICK/BEATS,busy,reading);
        if(ch.dir===reverse[before]){
          // Half a turn passes through a quarter, on the spot.
          m.turn=2;
          m.via=before===Direction.UP||before===Direction.DOWN?(ch.x<W/2?Direction.RIGHT:Direction.LEFT):Direction.DOWN;
          break;
        }
      }
    }
  }
  function poseOf(m) {
    const {ch}=m,seated=ch.state===CharacterState.TYPE,home=seated&&ch.seatId==="desk";
    if(home)m.carry=null;
    const figure=m.turn>0||m.held?{...ch,dir:m.turn>0?m.via:ch.dir,state:CharacterState.IDLE,errands:null}:home&&m.look!=null?{...ch,dir:m.look}:ch;
    // The clickable box hangs on the floor line under the figure.
    return {x:Math.round(ch.x),y:Math.round(ch.y)+(seated?5:0),slide:home?0:1,stand:seated?0:1,moving:ch.state===CharacterState.WALK,figure,carry:m.carry};
  }
  // What someone does while waiting, on the clock of the room. Paging through papers is
  // upstream's own reading pose. Someone with an open question does not nap.
  function pastime(s,m,t) {
    const {ch}=m,clock=t+s.n%77;
    if(m.turn>0 || ch.state!==CharacterState.TYPE || ch.isActive)return null;
    // The armchair is for whoever has delivered. A nap there is earned.
    if(s.rest)return !m.queue.length&&clock%260<90?"nap":null;
    if(ch.seatId!=="desk")return clock%75<20?"nap":null;
    if(m.queue.length || !["ask","wait","registered"].includes(s.state) || clock%130>=58)return null;
    const turn=(Math.floor(clock/130)+s.n+M.variant)%4;
    return turn===1&&!s.balloon?"nap":turn===3?"duck":null;
  }
  function pastimeProp(p,s,a,t) {
    const {figure}=a,clock=t+s.n%77,{c}=p;
    c.save();
    if(a.pastime==="nap"){
      // Behind the head, unless that is the edge of the picture.
      const right=figure.dir===Direction.LEFT&&figure.x<W-24;
      const up=figure.dir===Direction.UP;
      c.translate(Math.round(figure.x)-(up?3:0),Math.round(figure.y)+(up?-3:4));if(right)c.scale(-1,1);
      snooze(p,right?"west":"east",clock);
    }else{
      // On the desk, between the keyboard and the screen.
      const west=s.dir==="west";
      if(s.dir==="north")c.translate(s.x+5,s.y-15);
      else{c.translate(s.x+(west?-14:14),s.y+6);if(west)c.scale(-1,1);}
      idleProp(p,3,clock);
    }
    c.restore();
  }
  // The handoff: two people at two screens. Film time can jump, so the reel is
  // played again from the start whenever it goes back.
  let reel=null;
  function chairPiece(p,s,a) {
    const ceo=s.index===3,[x,y]=seatPoint(s),light=lightOf(p.room,x,y,.04);
    const turned=a.figure&&a.stand===0&&!a.slide?a.figure.dir:toward[s.dir];
    const north=turned===Direction.UP,south=turned===Direction.DOWN,upright=north||south;
    const [f,h,m,b]=ceo?[PAINT.brick,PAINT.brickHi,PAINT.brickLo,PAINT.woodDk]:["#c9a876","#e6cc9f","#a8855a",PAINT.woodLo];
    const k={X:PAINT.ink,f,h,m,b,w:"#77818d",W:"#a3adb5"};
    const key=[north?"n":south?"s":"e",ceo,light].join();
    if(!chairPieces.has(key)){
      if(chairPieces.size>160)chairPieces.clear();
      const rows=north?[
        "..XXXXXXXXXX..",".XhhhhhhhhhhX.","XhfffffffffffX","XffffffffffffX","XffffffffffffX","XmffffffffffmX",".XmmmmmmmmmmX.","..XXXXXXXXXX..",
        ".....XWwX.....","...XXXWwXXX...","..XWwXXXXWwX..","..XX......XX.."]:south?[
        "..XXXXXXXXXX..",".XhhhhhhhhhhX.","XhffffffffffhX","XffffffffffffX","XffffffffffffX","XffffffffffffX","XffffffffffffX","XmffffffffffmX",
        "XmffffffffffmX","XmmmmmmmmmmmmX","XhhhhhhhhhhhhX","XffffffffffffX",".XXXXXXXXXXXX.","...XXXWwXXX...","..XWwXXXXWwX..","..XX......XX.."]:[
        ".XXXX..........","XhhffX.........","XhfffX.........","XffffX.........","XffffX.........","XfffmX.........","XfffmXXXXXXXX..","XfffhhhhhhhhhX.",
        "XmfffffffffffX.","XmmmmmmmmmmmmX.",".XXXXXXXXXXXX..","......XWwX.....","......XWwX.....","...XXXXWwXXX...","..XWwXXXXXWwX..","..XX.......XX.."];
      chairPieces.set(key,rows.map(row=>[...row].map(q=>lit(light,k[q])||"")));
    }
    const west=turned===Direction.LEFT;
    return {uid:"chair-"+s.index,sprite:chairPieces.get(key),x:upright?x-7:west?x-5:x-10,y:north?y-3:south?y-7:y-10,
      zY:y+TILE_SIZE/2+(north?1:0),mirrored:west};
  }
  // The low glass of the private office stands nearer than the person behind it.
  function glassPane(p,base) {
    p.c.save();p.c.globalAlpha=.42;p.c.drawImage(base,0,91,53,10,0,91,53,10);p.c.restore();
  }
  // The stage. One set of paints for both halves of the room, and light on top of it.
  // Walls are dark, floors are plain, all wood is one wood. Bright, clear colour is
  // left to the people, so they are what the eye finds first.
  const PAINT={
    ink:"#241f30", wall:"#3f5268", wallLo:"#334456", wallDk:"#26323f", wallHi:"#566c84",
    floor:"#b08058", board:"#aa7a53", seam:"#9c6e4a",
    wood:"#bb8757", woodHi:"#d8a673", woodLo:"#8f5f42", woodDk:"#694336",
    slate:"#6c8796", slateLo:"#637d8c", slateDk:"#46596b", slateHi:"#86a0ac",
    oat:"#d3bd9c", oatHi:"#ead9bb", oatLo:"#b0977b", oatDk:"#8a725e",
    brick:"#b26a55", brickHi:"#d08d72", brickLo:"#8d4f44",
    leaf:"#4c8a5e", leafHi:"#7db56c", leafLo:"#2f6350", pot:"#c98a62", potLo:"#a0664a",
    glass:"#9cc3cd", paper:"#f4ead2"
  };
  // The two lamps over the sofa. Like the desk lamps they go on after the light, so a
  // bulb is brighter than the pool under it.
  function sofaLamps(p) {
    const {r,pill}=p,{edge,lamps}=p.room,on=lamps>.3;
    for(const x of [288,367]){
      if(on){radiance(p,x,27,24,26,"#ffb457",.5*lamps);radiance(p,x,23,10,9,"#ffe9a8",.7*lamps);}
      r(x,1,1,14,edge);pill(x-5,14,11,8,edge,3);pill(x-4,15,9,6,on?"#e0b978":"#b0977b",3);r(x-3,15,5,1,on?"#ffe3ac":"#d3bd9c");
      r(x-5,20,11,2,edge);oval(p,x-3,21,7,4,on?"#ffe49a":"#cdbf9f");r(x-2,21,5,2,on?"#fffce1":"#e6dcc2");
    }
  }
  // Light over the furnished room. By day it is nearly white, with the window panes laid
  // flat on the floor below them and nowhere else. After dark one cool wash covers
  // everything and the lamps lift what they fall on back to its own colour.
  const NIGHT=[.43,.49,.72], RAIN=[.72,.79,.9];
  const pools=[
    // Ceiling lamps: the corridor, the work island, its two aisles.
    [58,122,84,44,.76],[150,122,104,46,.76],[232,124,74,50,.76],
    [136,158,106,54,.93],[136,206,106,48,.93],[28,170,42,66,.66],[246,190,38,56,.66],
    // The two rooms by the windows, the pantry and the cat's rug.
    [42,74,56,44,.82],[193,78,58,46,.92],[246,76,42,42,.92],[141,76,40,42,.92],[329,66,64,56,.82],[336,122,54,44,.66],[329,200,56,44,.72]];
  // In the rain the lamps only help the daylight.
  function lampPower({n,lamps}) {return n+(lamps-n)*.5;}
  // How much lamp light reaches a point of the floor, from 0 to 1.
  function lampAt(x,y) {
    let sum=0;
    for(const [u,v,a,b,k] of pools){const d=Math.hypot((x-u)/a,(y-v)/b);if(d<1)sum=Math.max(sum,k*(1-d*d)**1.7);}
    return Math.min(1,sum*1.12);
  }
  // What a figure or a loose object looks like where it stands: the same wash and the
  // same lamps as the floor under it. People keep a little more light than the room.
  const lightings=[null], lightIndex=new Map();
  function lightOf(room,x,y,lift=.3) {
    const {n,wet}=room,lamps=lampPower(room);
    if(n<.05&&!wet)return 0;
    const step=v=>Math.round(v*12)/12,k=step(lampAt(x,y)*lamps),night=step(n);
    const key=[night,wet?1:0,k,lift].join();
    if(!lightIndex.has(key)){
      const wash=[0,1,2].map(i=>(1+((wet?RAIN[i]:1)-1)*(1-night))*(1+(NIGHT[i]-1)*night));
      const lamp=[1.03,.94,.76],v=wash.map((q,i)=>q+(lamp[i]-q)*k*.86);
      lightIndex.set(key,lightings.push(v.map(q=>q+(1-q)*lift))-1);
    }
    return lightIndex.get(key);
  }
  const litInks=new Map();
  function lit(index,ink) {
    if(!index||!ink)return ink;
    const key=index+ink;
    if(!litInks.has(key)){
      if(litInks.size>6000)litInks.clear();
      const k=lightings[index];
      litInks.set(key,"#"+[1,3,5].map((at,i)=>Math.min(255,Math.round(parseInt(ink.slice(at,at+2),16)*k[i])).toString(16).padStart(2,"0")).join("")+ink.slice(7));
    }
    return litInks.get(key);
  }
  // Mach's own chair, handed to the upstream scene as a piece of furniture. As upstream
  // has it, a chair stands behind the person on it, and in front of one who turns their
  // back to us. It turns with them, and it stands in the light of its own spot.
  const chairPieces=new Map();
  // Everyone's sprites, open-eyed, blinking, and as they look in a given light. The
  // light is an upstream "repeat": a variant of the same person in other colours.
  function dressAll() {
    const renderer=tailor(),worn=[...wardrobeRack.values()];
    const relit=(set,index)=>Object.fromEntries(Object.entries(set).map(([side,frames])=>[side,frames.map(f=>f.map(row=>row.map(ink=>lit(index,ink))))]));
    setCharacterTemplates(worn.map(q=>officeSpritesOf(renderer.sheet(q))),(i,light,blink)=>{
      const shut=blink?blinkSprites(renderer,worn[i],worn[i]):null;
      if(!light)return shut;
      return blink&&!shut?null:relit(shut||officeSpritesOf(renderer.sheet(worn[i])),light);
    });
  }
  // Getting up starts from wherever the chair was turned to.
  function riseFrom(s,m,stay=.35) {
    if(m.look!=null)m.ch.dir=m.look;
    return {...tileAt(seatPoint(s)),dir:m.ch.dir,lingerSec:stay};
  }
  const canStand=(m,at)=>{const {col,row}=tileAt(at);return isWalkable(col,row,m.tiles,m.blocked);};
  const visitTo=(m,o)=>stopAt(o.at,o.dir,o.stay,{onArrive:()=>{if(o.carry)m.carry=o.carry;}});
  // A conversation holds both of them until it is over. If one never comes, the other
  // does not wait forever.
  function converse(need,...there) {
    const chat={at:new Set(there),need,spent:0,wait:0,who:[]};
    chat.stop=(m,at,dir)=>{
      chat.who.push(m.key);
      return stopAt(at,dir,.6,{onArrive:()=>chat.at.add(m.key),holdWhile:()=>chat.spent<chat.need&&chat.wait<190});
    };
    return chat;
  }
  // Two people who are both waiting meet by the coffee machine, a cup each.
  function coffee([[m,s],[q,o]],stations) {
    const chat=converse(72),cup={at:[351,129],dir:"east",stay:2.4,carry:"mug"};
    Object.assign(m,walkways(stations,s));Object.assign(q,walkways(stations,o));
    m.queue=[{stops:[riseFrom(s,m),visitTo(m,cup),chat.stop(m,[317,147],"east")]},{seat:"desk"}];
    q.queue=[{stops:[riseFrom(o,q,3.4),visitTo(q,cup),chat.stop(q,[339,147],"west")]},{seat:"desk"}];
    return chat;
  }
  // Someone at work gets up for a reason: a book, a folder, or a word with a colleague,
  // who turns the chair round to them. Then straight back to the desk.
  function errand(m,s,stations,n,hosts,late) {
    Object.assign(m,walkways(stations,s));
    // Beside the chair at a window desk, behind it at the island: never in the corridor.
    const spots=h=>h.dir==="north"?[{at:[h.x+19,h.y+21],dir:"west",gaze:Direction.RIGHT},{at:[h.x-19,h.y+21],dir:"east",gaze:Direction.LEFT}]:
      h.dir==="east"?[{at:[h.x-21,h.y-17],dir:"east",gaze:Direction.LEFT}]:[{at:[h.x+21,h.y-17],dir:"west",gaze:Direction.RIGHT}];
    const near=hosts.flatMap(h=>spots(h).filter(o=>canStand(m,o.at)).slice(0,1).map(o=>({h,...o})));
    const shelves=haunts.filter(o=>o.carry==="paper"&&canStand(m,o.at));
    const talk=near.length&&(n%3<2||!shelves.length)?near[n%near.length]:null;
    if(!talk&&!shelves.length)return null;
    let chat=null;
    const stops=[riseFrom(s,m,.35+late)];
    if(talk){
      chat=converse(58,"host");chat.host=talk.h;chat.gaze=talk.gaze;
      stops.push(chat.stop(m,talk.at,talk.dir));
    }else stops.push(visitTo(m,{...shelves[n%shelves.length],stay:2.6}));
    m.queue=[{stops},{seat:"desk"}];
    return {chat};
  }
  // A chair turns by quarters, never through its own back.
  const quarters=[Direction.UP,Direction.RIGHT,Direction.DOWN,Direction.LEFT];
  function lookTo(m,goal,ticks) {
    const {ch}=m;
    if(ch.state!==CharacterState.TYPE||ch.seatId!=="desk"||m.queue.length){m.look=null;m.met=true;return;}
    if(m.look==null){m.look=m.met?ch.dir:goal;m.met=true;m.swivel=0;}
    m.swivel+=ticks;
    while(m.look!==goal&&m.swivel>=2){
      const i=quarters.indexOf(m.look),d=(quarters.indexOf(goal)-i+4)%4;
      m.look=quarters[(i+(d===3||d===2&&ch.x>W/2?3:1))%4];
      m.swivel-=2;
    }
    if(m.look===goal)m.swivel=0;
  }
  // Several people walk at once. Whoever set out later gives way: stops until the other
  // has passed, or steps round them. Nobody waits longer than five seconds.
  const tooClose=(a,b)=>Math.abs(a.x-b.x)<14&&Math.abs(a.y-b.y)<18, touching=(a,b)=>Math.abs(a.x-b.x)<13&&Math.abs(a.y-b.y)<16;
  const spotOf=({col,row})=>({x:(col+.5)*TILE_SIZE,y:(row+.5)*TILE_SIZE});
  const isWalking=m=>m.ch.state===CharacterState.WALK&&m.ch.path.length>0;
  // Where somebody will be in so many ticks. A step takes about one tick.
  const ahead=(m,k)=>isWalking(m)&&!m.held?spotOf(m.ch.path[Math.min(k,m.ch.path.length-1)]):m.ch;
  function giveWay(m,rank,others) {
    const {ch}=m;
    if(m.rerouted>0)m.rerouted--;
    if(!isWalking(m)||m.turn>0){m.pause=0;return false;}
    if(m.pause>0){m.pause--;return true;}
    const hold=()=>{if(m.patience<=0)return false;m.patience-=4;m.pause=3;return true;};
    const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),mind=[];
    for(const [q,order] of others){
      if(q===m)continue;
      const passing=isWalking(q)&&!q.held;
      if(touching(ch,q.ch)){
        // Right behind somebody who is walking on: let a gap open first.
        const now=gap(ch,q.ch);
        if(passing&&gap(ahead(m,3),q.ch)<now&&gap(ch,ahead(q,3))>now&&hold())return true;
      }else if(!passing||order<rank)mind.push({q,passing});
    }
    const meets=({q})=>{for(let k=0;k<30;k++)if(touching(ahead(m,k),ahead(q,k)))return true;return false;};
    const met=mind.filter(meets);
    if(!met.length)return false;
    const course=o=>Array.from({length:o.passing?48:1},(_,k)=>ahead(o.q,k));
    const safe=!mind.some(o=>o.passing&&course(o).some(at=>touching(ch,at))),goal=spotOf(ch.path.at(-1));
    if(safe&&(met.every(o=>o.passing)||met.some(o=>!o.passing&&tooClose(goal,o.q.ch)))&&hold())return true;
    if(m.rerouted>0)return safe&&hold();
    m.rerouted=8;
    return !stepRound(m,mind.flatMap(course))&&safe&&hold();
  }
  // The rest of the way again, with the floor somebody else needs made expensive.
  function stepRound(m,theirs) {
    const {ch,tiles,blocked}=m,[from]=ch.path,goal=ch.path.at(-1),wide=tiles[0].length;
    const id=(c,r)=>r*wide+c,cost=new Map([[id(from.col,from.row),0]]),back=new Map(),rings=[[from]];
    for(let d=0;d<rings.length&&d<900;d++)for(const at of rings[d]||[]){
      const here=id(at.col,at.row);
      if(cost.get(here)!==d)continue;
      if(at.col===goal.col&&at.row===goal.row){
        const way=[];
        for(let step=at;step;step=back.get(id(step.col,step.row)))way.unshift({col:step.col,row:step.row});
        ch.path=way;return d<way.length;
      }
      for(const [c,r] of [[0,-1],[0,1],[-1,0],[1,0]]){
        const next={col:at.col+c,row:at.row+r},key=id(next.col,next.row);
        if(!(next.col===goal.col&&next.row===goal.row)&&!isWalkable(next.col,next.row,tiles,blocked))continue;
        const spot=spotOf(next),far=d+1+(theirs.some(o=>tooClose(spot,o))?7:0);
        if(far>=(cost.get(key)??Infinity))continue;
        cost.set(key,far);back.set(key,at);(rings[far]??=[]).push(next);
      }
    }
    return false;
  }
  // Who gets up next. One trip is one small scene with one or two people in it. Whoever is at
  // work stays at the desk: on their feet are only those with nothing to do just now, so one
  // look at the room tells who is busy.
  function nextScene(t,present,stations,who,ready) {
    const quiet=s=>!s.actor.matches(":hover,:focus")&&!who(s).queue.length;
    const idle=present.filter(s=>!s.chief&&ready(s)&&quiet(s));
    if(!idle.length)return null;
    const n=M.outing++,trip={at:t,who:new Map(),chats:[]};
    const go=s=>{const m=who(s);trip.who.set(m.key,!!s.active);m.patience=80;m.pause=m.rerouted=0;m.held=false;return [m,s];};
    const pick=idle[n%idle.length],mate=idle[(n+1)%idle.length],chief=present.find(s=>s.chief);
    const sofa=!present.some(s=>s.rest)&&chief&&chief.state==="directory"&&chief.index===3&&quiet(chief);
    if(n%4===1&&sofa&&!pick.rest)teaBreak([pick,chief].map(go),stations);
    else if(n%4===2&&mate!==pick)trip.chats.push(coffee([pick,mate].map(go),stations));
    else if(n%4===3){
      // A word with a colleague, who turns the chair round and then goes on.
      const m=who(pick),hosts=stations.filter(h=>h!==pick&&h.person&&!h.chief&&present.includes(h)&&!who(h).queue.length&&h.state!=="ask");
      const plan=errand(m,pick,stations,n,hosts,0);
      if(plan){go(pick);if(plan.chat)trip.chats.push(plan.chat);}else outing(...go(pick),stations,n);
    }else outing(...go(pick),stations,n);
    return trip;
  }
  // What someone brings back: a cup from the machine, a few sheets from the shelf.
  function carried(p,a) {
    const {dir}=a.figure,x=Math.round(a.figure.x),y=Math.round(a.figure.y),at=lightOf(p.room,x,y);
    if(dir===Direction.UP)return;
    const u=dir===Direction.DOWN?x+3:dir===Direction.RIGHT?x+3:x-7,v=y-12;
    if(a.carry==="mug")p.stamp(u,v,["XXXXX","XwwwX","XwwwX",".XXX."],{X:PAINT.ink,w:lit(at,"#fff4dc")});
    else p.stamp(u-1,v-1,["XXXXXX","XwwwwX","XwllwX","XwwwwX","XwllwX","XXXXXX"],{X:PAINT.ink,w:lit(at,"#fff4dc"),l:lit(at,"#8fa3ad")});
  }
  // A sip without leaving the desk: the cup comes up, stays a moment and goes down again.
  function sipping(p,a) {
    const {dir}=a.figure,k=a.sip,up=k>6&&k<22,side=dir===Direction.LEFT?-1:1;
    const x=Math.round(a.figure.x)+(side>0?3:-8),y=Math.round(a.figure.y)-(up?14:9),at=lightOf(p.room,x,y);
    p.stamp(x,y,["XXXXX","XwwwX","XwwwX",".XXX."],{X:PAINT.ink,w:lit(at,"#fff4dc")});
  }
  // Your answer on its way: in from the side the page answers on, over to whoever asked.
  const POST=36;
  function delivery(p,crew,states,t) {
    const q=M.post,i=crew.findIndex(s=>s.person&&castKey(s)===q.to),k=(t-q.at)/POST;
    if(i<0||k<0||k>1.3){M.post=null;return;}
    const a=states[i],to=[a.x,a.y-22],from=[W+4,116];
    const at=f=>{const e=ease(clamp(f));return [Math.round(from[0]+(to[0]-from[0])*e),Math.round(from[1]+(to[1]-from[1])*e-Math.sin(Math.PI*e)*24)];};
    if(k<1){
      for(let j=1;j<7;j++){const [x,y]=at(k-j*.045);if(x<W-3)p.r(x,y,j<4?2:1,j<4?2:1,j<4?"#ffe6a3":"#c99a55");}
      const [x,y]=at(k);packet(p,x-5,y-4);
      return;
    }
    if(!q.landed){q.landed=true;M.cheer={key:q.to,until:t+46};crew[i].cheer=t+46;}
    const j=Math.round((k-1)*26);
    for(const [u,v] of [[-1,-1],[1,-1],[-1,1],[1,1],[0,-1],[-1,0],[1,0]])p.r(to[0]+u*(5+j),to[1]+v*(4+j),1,1,j%2?"#7df0cf":"#fff4d8");
  }
  function speechDots(p,a) {
    const x=clamp(Math.round(a.figure.x)+4,2,W-16),y=Math.round(a.figure.y)-(a.stand?41:35),k=Math.floor(a.says/4)%4;
    p.stamp(x,y,[".XXXXXXXXXXX.","XwwwwwwwwwwwX","XwwwwwwwwwwwX","XwwwwwwwwwwwX","XwwwwwwwwwwwX","XwwwwwwwwwwwX",".XXwwXXXXXXX.","..XwX........","..XX........."],{X:PAINT.ink,w:"#fbf6e9"});
    for(let i=0;i<Math.min(3,k+1);i++)p.r(x+3+i*3,y+3,2,2,PAINT.slateDk);
  }
  function aquarium(p,t){
    const {c,r,stamp,plane}=p,{tone,edge}=p.room,at=lightOf(p.room,21,220,0);
    const hue=Object.fromEntries(["wood","woodHi","woodLo","woodDk","wallHi"].map(k=>[k,lit(at,PAINT[k])]));
    p.pill(7,226,31,6,"#1d162b48",2);
    r(6,210,29,20,edge);r(7,211,27,18,hue.woodLo);r(7,211,27,2,hue.wood);
    for(const x of [8,21]){r(x,215,12,12,hue.wood);r(x,215,12,1,hue.woodHi);r(x+(x===8?8:2),220,2,1,hue.woodDk);}
    r(6,183,29,29,edge);r(7,184,27,2,hue.wallHi);r(7,186,27,24,tone("#4d8d99","#2d6680"));
    r(7,186,27,6,tone("#64a5ab","#3b7a90"));r(7,186,27,1,"#c9f0ea");r(7,207,27,3,tone("#dcc394","#b99a78"));
    for(let j=0;j<3;j++) {
      const dx=Math.round(Math.sin(t/12+j)*1.1),x=[10,13,30][j],y=198+((x*13)%6);
      r(x,y,1,208-y,"#4c8f79");r(x+dx,y-2,1,5,"#69b287");r(x+1,y+2,1,3,"#4c8f79");
    }
    for(let j=0;j<2;j++){const a=(Math.floor(t/3)+j*9)%20;if(a<16)r(27+j%2,204-a,1,1,"#d4fff1c4");}
    for(const j of [0,1]){
      c.save();
      const u=t/(j?20:33)+j*2.8;
      c.translate(20+Math.round(Math.sin(u)*7),j?202:195+Math.round(Math.sin(t/11)));
      if(Math.cos(u)<0)c.scale(-1,1);
      stamp(-5,-2,j?["..b.pp...","..bbbbeb.","..b.pp..."]:["....p.....","b.bbbbb...","bbbbbbebo.","b.bbbbbb..","....p....."],
        {o:"#e8754a",b:j?"#cdeae6":"#ff9f4a",p:j?"#7fb8cc":"#d96a3c",e:edge});c.restore();
    }
    plane(17,187,3,20,-7,"#ffffff24");
  }
  function marmalade(p,x,y,t,pet,a) {
    const {c,stamp}=p;
    const light=lightOf(p.room,x,y),k=Object.fromEntries(Object.entries({X:"#3a2230",o:"#f0a052",g:"#cf6f3c",w:"#fff5dd",p:"#ec8c86",e:"#2b1a2a",b:"#f9b795"}).map(([a,v])=>[a,lit(light,v)]));
    const nap=a.nap&&!pet,view=pet?"sit":nap?"nap":a.view||"sit",step=a.walk?[1,0,2,0][Math.floor(t/2)%4]:0;
    const hop=pet?Math.round(Math.abs(Math.sin(t*.42))*2):0,swish=Math.floor(t/9)%4===1?1:0;
    const eyes=pet?"glad":t%97<4||t%97>8&&t%97<11?"shut":"open",lift=a.walk&&!step?-1:0;
    oval(p,x-9,y-2,18,4,"#15162d5e");
    c.save();c.translate(x,y-hop);if(a.left&&view==="side")c.scale(-1,1);
    if(view==="nap"){
      // Curled into a bun. It breathes by one row.
      const puff=t%44<22?0:1;
      stamp(-9,-10,catNap.slice(0,5-puff),k);stamp(-9,-5-puff,catNap.slice(5-puff),k);
      if(t%120<92)stamp(-4,-20-Math.floor(t/10)%3,["www","..w",".w.","www"],k);
    }else if(view==="side"){
      const reach=a.paw||0,nod=a.walk&&step?1:0;
      stamp(-9,-14,catTail.up[swish],k);
      stamp(-9,-2,catLegs[step],k);
      stamp(-9,-8,catSide,k);
      // It looks down at the yarn it is tapping and nods a little as it walks.
      const low=reach||nod?1:0;
      stamp(-2,-15+low,catFace,k);
      stamp(5,-10+low,catEye[eyes]||catEye.open,k);
      if(reach){p.r(3,-4,3+reach,4,k.X);p.r(3,-3,1+reach,2,k.o);p.r(3+reach,-3,3,2,k.w);p.r(6+reach,-3,1,2,k.X);}
    }else if(view==="north"){
      stamp(-7,-1,catBody.northFeet[step],k);
      stamp(-7,-13,catBody.north,k);
      stamp(3,-10,catTail.up[swish],k);p.r(4,-3,3,1,k.X);
    }else{
      const body=view==="south"?catBody.south[step]:catBody.sit,top=1-body.length;
      if(view==="south")stamp(4,top-8+lift,catTail.up[swish],k);else stamp(5,-7,catTail.curl[swish],k);
      stamp(-7,top,body,k);
      stamp(-7,top-10+lift,catHead,k);
      stamp(-4,top-5+lift,catEyes[eyes],k);
    }
    c.restore();
    if(pet)stamp(x-4,y-26-hop,[".pp..pp.","phpppppp","phpppppp",".pppppp.","..pppp..","...pp..."],{p:"#ef7469",h:"#ffd9b0"});
  }


  const names=["长发","披肩发","蓬松卷发","侧刘海","斜刘海","丸子头","波浪长发","短发","短须","金耳环","长辫","中分","短碎发","头戴墨镜","墨镜"];
  const shade=(a,b,f)=>"#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-f)+parseInt(b.slice(i,i+2),16)*f).toString(16).padStart(2,"0")).join("");
  // An avatar is the person in the room, head and shoulders.
  function drawBust(p,seat) { human(p,{...seat,selected:false},{x:11,y:31,dir:"south",stand:1},10); }


  function idleProp(p,action,clock){
    const step=clock%130;
    if(action===2) {
      p.stamp(1,-12,[".dd.dd.","dwvdwwd","dwbdwbd","dwvdwvd","dwwdwwd",".ccdcc."],
        {d:"#4b4057",w:"#ffefcb",c:"#429fa1",b:"#a87053",v:"#f3d49c"});
      const turn=step%28;
      if(turn>=12 && turn<20) {
        const offset=2-Math.floor((turn-12)/2);
        p.r(4+offset,-13,1,5,"#fffbde");p.r(4+offset,-12,1,1,"#dea474");
      }
    } else if(action===3){
      // A tiny wind-up duck. A raised bill, a bob, a single flap, then rest.
      const hop=step%25,up=hop<12?Math.round(Math.sin(Math.PI*hop/12)*2):0;
      p.stamp(3,-13-up,["...kkk..","..kwyyk.","k.kypyrk","kyyyyyk.",up?"kwwyyk..":"kwhyyk..",".kkkk..."],
        {k:"#6e3c3b",w:"#ffefa2",y:"#ffc54c",r:"#f98038",h:"#ffa348",p:"#35243f"});
    }
  }
  function snooze(p,dir,clock) {
    const x=dir==="west"?10:-14,y=-27-Math.floor(clock/9)%4;
    // Restore the screen orientation even on a left-facing seat.
    p.c.save();if(dir==="west")p.c.scale(-1,1);
    p.stamp(x,y,["wwwww","...w.","..w..",".w...","wwwww"],{w:"#fff7d9"});
    if(clock%36>15)p.stamp(x+(dir==="west"?4:-3),y-5,["www",".w.","www"],{w:"#fff7d9ca"});
    p.c.restore();
  }


  const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
  const ramp=(t,a,b)=>clamp((t-a)/(b-a));
  const ease=v=>v*v*(3-2*v);
  const swing=(t,start,duration)=>Math.sin(Math.PI*ramp(t,start,start+duration));
  const side=d=>d==="east" || d==="west";
  function chair(p,s,slide,front) {
    if(front)return;
    const {sprite,x,y,mirrored}=chairPiece(p,s,{});
    sprite.forEach((row,j)=>row.forEach((ink,i)=>{if(ink)p.r(x+(mirrored?row.length-1-i:i),y+j,1,1,ink);}));
  }
  // Each contact lasts six world pixels. While that shoe supports the
  // body its screen-space displacement exactly cancels the stride.
  function steps(p,k,phase,walking){
    const leg=(f,near)=>{
      const lift=walking && f>6;
      const dx=walking?(f<=6?3-f:f-9):near?-1:1;
      const dy=lift && f<11?-1:0;
      const foot=dx-2,hip=near?-2:0;
      const l=Math.round((hip+foot)*.5);
      const pant=near?k.t:k.n;
      p.r(hip-1,-7,5,3,k.n);p.r(hip,-7,3,3,pant);
      p.r(l-1,-5,5,3,k.n);p.r(l,-5,3,3,pant);
      p.r(foot,-4+dy,4,3,k.n);p.r(foot+1,-4+dy,2,2,pant);
      p.r(foot,-2+dy,4,2,k.Z);p.r(foot+1,-2+dy,3,1,k.u);
    };
    leg((phase+6)%12,false);leg(phase,true);
  }
  function packet(p,x,y){
    p.stamp(x,y,["iiiiiiiiii","iwwwwwwwwi","irwwwwwwri","iwrwwwwrwi","iwwraarwwi","iwwwaawwwi","iwwwwwwwwi","iiiiiiiiii"],{i:"#472a36",a:"#c9483c",w:cream,r:"#da8660"});
  }
  // One figure by itself: the styling studio, the arranging board, a close-up.
  function human(p,s,a,t) {
    const [x,y]=a.stand?[a.x,a.y]:seatPoint(s);
    const ch={...createCharacter(0,paletteOf(s),null,null),x,y,dir:toward[a.dir],state:a.stand?CharacterState.IDLE:CharacterState.TYPE,
      isActive:!!s.active,frame:a.stand?0:handAt(t/10,0,false),blinkShut:t%77<2?1:0,repeat:p.room?lightOf(p.room,x,y):0};
    renderScene(p.c,[],[ch],0,0,1,{selectedAgentId:s.selected?ch.id:null,hoveredAgentId:null});
  }


  const film=[
    [0,"核对材料"],[17,"撰写消息"],[36,"发送消息"],[58,"消息传送"],
    [85,"对方屏幕亮起"],[101,"打开消息"],[121,"逐项核对"],[155,"保存记录"],[178,"继续原有工作"]
  ];
  const duration=film.at(-1)[0];
  function sitting(s) { return {x:s.x,y:s.y,dir:s.dir,slide:0,stand:0,moving:false}; }
  function relay(pair,u) {
    const sign=pair.map(s=>[s.x,s.y,paletteOf(s)].join()).join("/");
    if(!reel || reel.sign!==sign || reel.u>u){
      for(const s of pair)cast.delete("film/"+s.role);
      reel={sign,u:-1};
    }
    for(;reel.u<u;reel.u++)for(const s of pair){
      const m=memberOf(s,"film/"+s.role),f=reel.u+1,out=s.role==="from";
      const typing=out?f<WIRE.send-2||f>=WIRE.done:f<WIRE.land-10||f>=WIRE.read+6;
      const reading=out?f>=WIRE.read&&f<WIRE.done:f>=WIRE.open&&f<WIRE.read+6;
      play(m,1,typing,reading);
      // The sender turns to watch it fly. The other one looks up as it lands.
      const aside=out?f>=WIRE.leave&&f<WIRE.open:f>=WIRE.land-10&&f<WIRE.open;
      m.ch.dir=aside?(out?Direction.RIGHT:Direction.LEFT):Direction.UP;
    }
    return new Map(pair.map(s=>[s,poseOf(memberOf(s,"film/"+s.role))]));
  }
  function poses(crew,flow) {
    const still=s=>({x:s.x,y:s.y,slide:0,stand:0,moving:false});
    const t=M.frame,spare=flow?null:crew[6];
    if(flow?.kind==="received"){
      const seen=relay(crew.filter(s=>s.role&&s.person),M.film);
      return crew.map(s=>seen.get(s)||still(s));
    }
    const present=crew.filter(s=>s.person&&s!==spare),stations=crew.filter(s=>s!==spare&&!s.rest);
    const keyOf=s=>flow?"film/"+s.role:undefined,who=s=>memberOf(s,keyOf(s));
    // Free are those who have delivered or whose work is on hold. Of those who wait for an answer
    // one may stretch their legs now and then, as long as somebody else keeps asking.
    const free=s=>!s.temporary && !s.called && (s.rest || ["wait","registered"].includes(s.state));
    const asking=present.filter(s=>s.state==="ask"),stroll=s=>s.state==="ask" && !s.temporary && !s.called && !s.chief && asking.length>1;
    const ready=s=>free(s) || stroll(s) && !s.lead && t-M.strolled>1500, stays=s=>free(s) || stroll(s);
    if(M.trip){
      const {who:list,chats}=M.trip,guests=present.filter(s=>list.has(who(s).key));
      // Called back as soon as the work of anyone in the scene changes.
      if(guests.length<list.size || !guests.every(s=>s.chief?s.state==="directory":stays(s)))guests.forEach(s=>recall(who(s)));
      if(guests.every(s=>!who(s).queue.length)){
        M.trip=null;M.nextWalk=t+170+Math.floor(Math.random()*190);
      }else{
        const now=t-M.trip.at,step=clamp(now-(M.trip.seen??now),0,60);
        M.trip.seen=now;
        for(const chat of chats)if(chat.at.size>1)chat.spent+=step;else if(chat.at.size&&!chat.host)chat.wait+=step;
      }
    }
    if(!M.trip && !flow && t>=M.nextWalk && !stopped() && M.zoom===1) {
      M.trip=nextScene(t,present,stations,who,ready);
      if(!M.trip)M.nextWalk=t+60;
      // Somebody who waits for an answer walks about once in a couple of minutes, not all the time.
      else if(present.some(s=>stroll(s) && M.trip.who.has(who(s).key)))M.strolled=t;
    }
    const talks=(M.trip?.chats||[]).filter(c=>c.at.size>1&&c.spent<c.need);
    const order=M.trip?[...M.trip.who.keys()]:[],afoot=[...present.map(who),...(flow?[]:M.leaving.map(x=>x.m))].filter(m=>m.ch.state!==CharacterState.TYPE).map(m=>[m,order.indexOf(m.key)]).sort((a,b)=>a[1]-b[1]);
    for(const [m,rank] of afoot)m.held=!flow&&m.clock!==null&&giveWay(m,rank,afoot);
    if(!flow)for(const x of M.leaving){
      const {m}=x;
      if(m.clock===null)m.clock=t;
      if(!m.held)play(m,clamp(t-m.clock,0,60),false,false);
      m.clock=t;
      x.gone=!m.queue.length;
    }
    for(const x of M.leaving)if(x.gone)cast.delete(x.key);
    M.leaving=M.leaving.filter(x=>!x.gone);
    return crew.map(s=>{
      if(!s.person || s===spare)return still(s);
      const m=who(s),trip=M.trip?.who.has(m.key)?M.trip:null,now=trip?t-trip.at:t;
      // A held visitor stops the clock of the trip, never the room's.
      if(m.clock===null || m.trip!==trip){m.trip=trip;m.clock=now;}
      const shift=(t+s.n*61)%460,ticks=clamp(now-m.clock,0,60);
      // An answer that has arrived is read first, and so is a task that was just handed out.
      // Whoever waits does not pretend to work.
      const mail=!flow&&["answered","unannounced","handed","settled"].includes(s.state);
      const reading=!trip&&!m.queue.length&&(mail||shift>(s.active?380:330)&&s.state!=="ask");
      if(!m.held)play(m,ticks,!!s.active,reading);
      m.clock=now;
      const spell=flow||mail?null:pastime(s,m,t),chat=talks.find(c=>c.host===s||c.who.includes(m.key));
      // Whoever waits for an answer looks out of the picture, at the person who has it,
      // and now and then back at the screen. Nobody else does: a face turned to you is a question.
      const outward=!flow&&!spell&&(s.state==="ask"&&(s.called||s.lead||(t+s.n*53)%260<215)||s.cheer>t);
      lookTo(m,chat?.host===s?chat.gaze:outward?Direction.DOWN:toward[s.dir],ticks);
      const pose={...poseOf(m),pastime:spell};
      // At work with both hands, and once in a while with a cup.
      if(s.active&&!trip&&!m.queue.length&&!reading&&s.dir!=="north"&&(t+s.n*37)%520<30){pose.sip=(t+s.n*37)%520;pose.figure={...pose.figure,frame:0};}
      if(chat&&Math.floor(chat.spent/17)%2===(chat.host===s||chat.who[1]===m.key?1:0))pose.says=chat.spent;
      return spell==="nap"?{...pose,figure:{...pose.figure,blinkShut:1}}:pose;
    });
  }
  function apparatus(p,s,t) {
    if(p.room)return equipment(p,s,t);
    const {c,r,pill,ray}=p, {x,y,dir,n}=s;
    const north=dir==="north";
    c.save(); c.translate(x,y);if(dir==="west")c.scale(-1,1);
    if(north) {
      c.save();c.translate(0,6);
      pill(-10,-36,21,5,umbra);r(-7,-36,14,3,ink);r(-3,-41,6,7,"#6e738e");
      pill(-15,-59,30,21,ink);r(-14,-58,28,18,"#85919d");r(-13,-57,26,16,"#243149");
      if(s.active || s.archive){
        r(-13,-57,26,2,"#84aaad");r(-12,-54,4,12,"#3e5668");
        const cursor=s.active?(Math.floor(t/4)+n)%16:9;
        for(let j=0;j<3;j++)r(-6,-53+j*3,5+((n+j*13+(s.active?Math.floor(t/64):0))%10),1,j%2?"#7bdfbc":"#9ab7ef");
        r(-6,-44,Math.min(12,1+cursor),1,cream);
        if(cursor<13)r(-5+cursor,-45,1,2,"#83f7df");
        for(let i=0;i<3;i++)r(-11,-53+i*3,2,1,i===cursor%3?"#ffdc81":"#6e8797");
      } else if(s.state==="ask"){
        r(-5,-53,11,8,"#ffcc71");r(-3,-45,2,2,"#ffcc71");
        for(const dx of [-3,0,3])r(dx,-50,1,2,ink);
      } else if(s.person)r(-8,-49,16,1,"#596883");
      r(9,-40,2,1,s.active?"#6dfacd":"#39415e");
      c.restore();
      // A continuous keybed stays above the desk edge. Shoulders and
      // wrists occlude the near row while leaving the outer keys visible.
      pill(-12,-16,24,6,ink,1);r(-11,-15,22,4,"#8694a5");
      for(let i=0;i<7;i++)for(let j=0;j<2;j++)r(-10+i*3,-15+j*2,2,1,cream);
      if(s.active && (n+t)%9<4)r((n+t)%9<2?-10:8,-15,2,1,"#64e0dc");
      
      pill(14,-16,4,6,ink);r(15,-15,2,3,"#d2c7be");
      if(s.files)miniFolder(p,-15,-26);
    } else {
      // One orthographic side elevation. In local coordinates the user,
      // keys and monitor support are all centred along y=-13. Mirror the
      // whole assembly for the facing desk, including the lit glass edge.
      const live=s.person && (s.active || s.archive);
      const dim=s.person || s.archive;
      const k={X:"#2b273b",D:"#4d5064",b:"#758293",s:"#a5b4bd",l:"#d2deda",
        w:"#fff5dc",g:live?"#8bf6df":dim?"#73acb9":"#48637b",
        v:live?"#479acd":dim?"#426183":"#2c374e",p:live?"#60e6b3":"#8798a2"};
      pill(14,-12,16,5,"#37233955");
      p.stamp(15,-28,[
        ".XXXXXX.......",
        "XwllllsXX.....",
        "XwlllsbslXX...",
        "XwsllsbssslXX.",
        "XvsllsbsssssX.",
        "XgsllsbsssssX.",
        "XgsllsbsssssX.",
        "XgsllsbsssssX.",
        "XvsllsbsssssX.",
        "XgsllsbsssssX.",
        "XgsllsbssbbbX.",
        "XgsllsbssbbbX.",
        "XvsllsbssbbbX.",
        "XgsllsbbsbbX..",
        "XplsssbXXX....",
        ".XXXXXXbX.....",
        "...XslbbX.....",
        "..XXXXXXXXX...",
        ".XwlllllllsX..",
        ".XssssssDsbX..",
        "..XXXXXXXXX..."
      ],k);
      // Mouse beyond the far short edge. The near row is reachable with
      // bent arms and remains visible below both hands.
      p.stamp(9,-25,[".XXX.","XslbX","XllsX",".XXX."],k);
      p.stamp(8,-20,[
        ".XXXX.","XslwlX","XbsssX","XslwlX","XbsssX","XslwlX",
        "XbsssX","XslwlX","XbsssX","XslwlX","XbsssX",".XXXX."
      ],k);
      // Grille, label and a tiny personal sticker on the visible casing.
      for(let i=0;i<3;i++)r(23,-23+i*2,3,1,"#5c6b85");
      r(18,-26,1,10,"#ecf5e6");
      if(s.person) {
        const tone=["#f59062","#339f97","#efaf3d","#a479b9"][n%4];
        r(19,-19,3,3,tone);r(20,-20,1,5,tone);r(20,-18,1,1,"#fff1cb");
      }
      if(live && t%14<5)r(16,-22+Math.floor(t/3)%6,1,2,cream);
      if(s.active && (t+n)%14<6)r(10,-19+((t+n)%3)*2,2,1,"#75ece0");
      if(s.files)miniFolder(p,36,s.index===5?-13:-17);
    }
    c.restore();
  }
  function miniFolder(p,x,y,at) {
    const {r}=p;
    r(x-6,y-4,12,9,PAINT.ink);r(x-5,y-5,5,2,lit(at,"#a85b32"));r(x-5,y-3,10,6,lit(at,"#fff1cf"));
    r(x-5,y,10,4,lit(at,"#f0ac48"));r(x-3,y+1,6,1,lit(at,"#ffdc9c"));
  }
  function actorLayer(p,s,pose,t) { if(s.person)human(p,s,pose,t); }
  function ambience(p,base,t){
    const {r,c,stamp}=p,{n,tone,wet}=p.room;
    const train=Math.floor(((t+153)%690)*.82)-75;
    const flight=Math.floor(((t+77)%905)*.48)-85;
    c.save();c.beginPath();
    for(const [x,w] of bays){
      const dx=Math.floor((w-4)/3);
      for(let j=0;j<3;j++){
        let left=x+5+j*dx,right=x+2+(j+1)*dx;
        if(!j)left=x+9;
        if(j===2)right=x+w-9;
        const planter=x===10&&j===0 || x===202&&j===2;
        const plant=x===10&&j===2;
        c.rect(left,6,right-left,planter?14:plant?17:25);
        if(!plant&&!planter)c.rect(left,34,right-left,x===10?1:4);
      }
    }
    c.clip();
    if(train<311){
      const enamel=tone("#ffefc8","#7778a9");
      const glass=tone("#5c8da6","#ffc784");
      for(const offset of [0,17,34]){
        const u=train-offset;
        r(u,28,16,3,enamel);
        for(let i=1;i<16;i+=3)r(u+i,29,2,1,glass);
        r(u,30,16,1,tone("#ca6252","#e97460"));
      }
      r(train+15,29,2,1,"#fff3b7");
    }
    if(n<.6 && !wet && flight<298){
      // Short wingbeats alternate with long glides.
      for(const [j,dy] of [[0,0],[12,-3],[19,1]]){
        const lift=Math.floor((t+3*j)%38/5);
        const u=flight-j,v=12+dy+Math.round(2*Math.sin((t+j*4)/38));
        const wings=lift===0?["dd...dd","..d.d..","...d..."]:lift===1?["ddd.ddd","...d..."]:lift===2?["...d...",".dd.dd."]:["dd...dd","..ddd.."];
        stamp(u,v,wings,{d:"#355978d6"});
      }
    }
    if(n>.35 && !wet){
      for(const x of [23,49,134,216,252]){
        const phase=(t+7*x)%204;
        if(phase<24)r(x,8,1,1,"#fffce8");
        if(phase>9&&phase<14){
          r(x-1,8,3,1,"#ffecb98e");r(x,7,1,3,"#ffecb98e");
        }
      }
    }
    for(const [x,w] of bays)for(let j=0;j<8;j++){
      const phase=(t+41*j+x)%84;
      if(phase<38){
        const u=x+(23*j+Math.floor(phase/12))%w;
        r(u,34+j%4,1+Math.floor(phase/11),1,phase<26?"#fff1b9ba":"#fff8e148");
      }
    }
    if(wet)rainfall(p,t);
    c.restore();
    // Motes where sunlight or a pool of lamplight catches the floor.
    for(let j=0;j<10;j++){
      const phase=(t+37*j)%160;
      const x=33+(j*67)%217+Math.round(Math.sin((t+j*11)/36)*3);
      const y=58+(j*33)%135-Math.floor(phase/7);
      if(phase>23&&phase<128&&n<.74&&!wet)r(x,y,1,1,phase>52&&phase<90?"#fff6cea3":"#fff6ce44");
    }
    for(let j=0;j<2;j++){
      const u=(t+23*j)%53;
      r(365+j*3+Math.sin(u/6),99-Math.floor(u/5),1,2,u<23?"#ecf9eca4":"#ecf9ec45");
    }
    if(t%104<62)r(371,105,1,1,"#ffc673");
    if(n>.35){
      // A small light alternating on the lighthouse in the framed print.
      const b=t%156;
      if(b<35){
        r(311,17,3,1,"#ffe398");r(312,16,1,3,"#fff3c0");
        radiance(p,312,17,7,5,"#ffcb56",Math.min(.44,b*.04,(35-b)*.04));
      }
    }
  }
  // The cat has its own small patch of rug. Bunting the yarn, walking
  // back and curling up never create tasks, events or people in the room.
  function loungeCat(p,t,pet,quiet=false){
    const u=quiet?0:(t+12*M.variant)%515;
    // It walks along the rug, then across it. Home is the lower right corner.
    const home=[344,225],turn=[344,204],yarn=[330,204];
    const legs=[[183,home,turn,"north"],[199,turn,yarn,"side",true],[211,yarn],[265,yarn,turn,"side",false],[276,turn,home,"south"],[293,home]];
    let [x,y]=home,view="sit",left=false,walk=false;
    for(const [at,from,to,face,flip] of legs){
      if(u<at)break;
      const f=to?ramp(u,at,at+(face==="side"?11:16)):0;
      [x,y]=to?[Math.round(from[0]+(to[0]-from[0])*f),Math.round(from[1]+(to[1]-from[1])*f)]:from;
      walk=!!to&&f<1;
      if(to){view=face;left=!!flip;}
      else if(from===home)view="sit";
      else{view="side";left=true;}
    }
    if(u>=177&&u<183)view="north";
    const tap=swing(u,217,13)+swing(u,236,9)*.7,roll=swing(u,224,51);
    const ax=309-Math.round(6*roll),ay=193-Math.round(7*roll);
    p.pill(ax-4,ay+3,11,3,"#292f4d7e",1);
    p.ray(ax+2,ay+2,317,198,"#e79665");p.r(317,198,5,1,"#e79665");
    p.pill(ax-4,ay-4,9,9,"#76364d");p.pill(ax-3,ay-3,7,7,"#e3635a");
    p.ray(ax-2,ay+2,ax+2,ay-1,"#962f52");p.r(ax-2,ay-2,3,2,"#ffc381");
    marmalade(p,x,y,t,pet,{view,left,walk,paw:view==="side"&&!walk?Math.round(tap*3):0,nap:u>322 && u<483});
    return [x-14,y-18,27,19];
  }
  function drawFloor(p,base,crew,flow,t,catAt,catPose) {
    p.room=base.room;
    p.c.drawImage(base,0,0);
    ambience(p,base,t);
    const states=poses(crew,flow),archive=flow && flow.kind==="received",clerk=crew[6];
    mug(p,340,87,t);
    const chairs=[],people=[],extras=[],look={selectedAgentId:null,hoveredAgentId:null};
    for(const [i,s] of crew.entries()){
      if(!flow && s===clerk) continue;
      const a=states[i],[u,v]=seatPoint(s);
      // An armchair is furniture of the lounge: no desk, no screen, no office chair.
      if(!s.rest){
        extras.push({zY:s.dir==="north"?s.y-2:s.y-10,draw:()=>apparatus(p,s,t)});
        // Everything that stands on the floor touches it.
        oval(p,u-8,v+4,17,6,"#1d162b3c");
        chairs.push(chairPiece(p,s,a));
      }
      if(!s.person)continue;
      const figure={...a.figure,repeat:lightOf(p.room,a.figure.x,a.figure.y)};
      people.push(figure);
      if(s.selected)look.selectedAgentId=figure.id;
      else if(s.actor?.matches(":hover,:focus-visible"))look.hoveredAgentId=figure.id;
      if(a.pastime)extras.push({zY:a.pastime==="nap"?H:s.dir==="north"?s.y-1.5:s.y-9,draw:()=>pastimeProp(p,s,a,t)});
      if(a.stand)extras.push({zY:figure.y-2,draw:()=>oval(p,Math.round(figure.x)-7,Math.round(figure.y)-3,14,5,"#1d162b52")});
      if(a.carry&&a.stand)extras.push({zY:figure.y+1.9,draw:()=>carried(p,a)});
      if(a.sip!=null)extras.push({zY:figure.y+2.5,draw:()=>sipping(p,a)});
      if(a.says!=null)extras.push({zY:H+1,draw:()=>speechDots(p,a)});
    }
    // Whoever is on the way out is still there until the door.
    if(!flow)for(const {m} of M.leaving){
      const a=poseOf(m),figure={...a.figure,repeat:lightOf(p.room,a.figure.x,Math.min(a.figure.y,H-10))};
      people.push(figure);
      if(a.stand)extras.push({zY:figure.y-2,draw:()=>oval(p,Math.round(figure.x)-7,Math.round(figure.y)-3,14,5,"#1d162b52")});
      if(a.carry&&a.stand)extras.push({zY:figure.y+1.9,draw:()=>carried(p,a)});
    }
    if(!flow&&M.post)extras.push({zY:H+2,draw:()=>delivery(p,crew,states,t)});
    extras.push({zY:98,draw:()=>sofaLip(p)},{zY:103,draw:()=>glassPane(p,base)},
      {zY:222,draw:()=>catPose(...loungeCat(p,t,t>=catAt && t-catAt<29,!!flow))});
    renderScene(p.c,chairs,people,0,0,1,look,[],extras);
    if(flow)wire(p,crew[1],archive?clerk:null,archive?M.film:0);
    fore(p,t);
    return states;
  }
  function sofaLip(p){
    const {edge}=p.room;
    for(const x of [280,371]){
      const light=lightOf(p.room,x+3,86,0);
      p.pill(x,83,7,14,edge,2);p.pill(x+1,84,5,12,lit(light,PAINT.oatLo),1);p.r(x+1,84,5,7,lit(light,PAINT.oat));p.r(x+2,84,3,1,lit(light,PAINT.oatHi));
    }
  }

  // One short line somebody can say. A question written with marks brings its own; otherwise one
  // clause of the record, word for word. A log line in another language is not something to say.
  const asked=(A,c)=>window.MachAsk?.parse(A.question(c)) || null;
  function sayLine(A,c) {
    const q=asked(A,c);
    if(q)return q.title;
    const {title,excerpt}=decisionCopy(A,c),han=(excerpt.match(/[\u3400-\u9fff]/g) || []).length;
    return han>=6 && han>=excerpt.length*.55?excerpt:title;
  }
  const mailStep=c=>{
    const a=c.answers?.at(-1);
    if(!a || a.state==="unannounced" || c.pendingDelivery)return "答复未送达";
    return window.MachWords.landed(a.stand?.step || a.state);
  };
  // Who it is and what they are on, in words anybody would use. Department and executor are on
  // the card behind the portrait.
  function heading(A,s) {
    const who=s.nick || staffName(A,s),n=s.asks?.length || 0;
    if(n>1)return who+" · "+n+" 件待答复";
    if(n)return who+" · "+label(A,s.asks[0]);
    if(s.rest)return who+" · 已交付，休息中";
    if(["answered","unannounced"].includes(s.state))return who+" · "+mailStep(s.cards.find(c=>answered(A,c)));
    return who+" · "+(s.cards.length>1?"负责 "+s.cards.length+" 件":label(A,s.cards[0]));
  }
  function handful(A,s) {
    const asks=s.asks || [],rest=s.cards.filter(c=>!asks.includes(c) && c._list!=="done"),lines=[];
    for(const c of asks.slice(0,3))lines.push(clip(sayLine(A,c),56));
    if(asks.length>3)lines.push("另有 "+(asks.length-3)+" 件");
    if(asks.length && s.chief && asks.some(c=>!ownedByCeo(A,c)))lines.push("尚未分配部门，暂列于此");
    if(asks.length)return rest.length?[...lines,"另负责 "+rest.length+" 件"]:lines;
    if(rest.length===1) {
      const c=rest[0],more=lastLine(A,c);
      return [A.displayTitle(c),more && more!==A.displayTitle(c)?more:null].filter(Boolean);
    }
    for(const c of rest.slice(0,4))lines.push(clip(A.displayTitle(c),24)+" · "+label(A,c));
    if(rest.length>4)lines.push("另有 "+(rest.length-4)+" 件");
    return lines;
  }
  function renderRoom(A,m,stage) {
    const {h}=A, {flow,focus,asks,seats,portfolio}=m;
    const board=h("div",{class:"mx-room"}), canvas=M.surface || (M.surface=h("canvas",{width:W,height:H,"aria-hidden":"true"}));
    const viewport=h("div",{class:"mx-camera"+(M.zoom>1?" is-zoomed":""),"aria-label":"办公室，可放大并拖动查看"},board);
    board.style.width=(100*M.zoom)+"%";
    const layer=h("div",{class:"mx-labels"}), art=document.createElement("canvas");
    art.width=W;art.height=H;
    const p=painter(canvas);
    const visible=flow?[]:seats.filter(s=>s.person && !s.listOnly);
    // In the order of the seats. An answer changes the order of the tasks, and nobody trades places for that.
    const bySeat=(a,b)=>a.index-b.index;
    const extras=visible.filter(s=>s.temporary).sort(bySeat).map(s=>({...s,x:s.index===6?141:245,y:93,dir:"north",unit:s.dept}));
    const resting=visible.filter(s=>s.rest).sort(bySeat).map(s=>({...s,...armchairs[s.index-20],unit:s.dept}));
    const plan=flow?{...initial(),replay:true}:extras.length?{...office,extras}:office;
    setFloor(plan);
    const backdrop=painter(art);
    function updateLight(){
      const light=environment();
      floorPlan(backdrop,light,plan);
      art.dataset.dusk=String(light.lit);
      canvas.dataset.time=light.text;
      canvas.dataset.light=M.lightMode;
      const mood=stage.parentElement?.querySelector('[data-viz="mood"] .mx-slot');
      if(mood)mood.textContent=moodText(light.text);
    }
    updateLight();
    board.append(canvas,layer);
    const world=h("div",{class:"mx-world mx-office"},viewport);
    // A single, transient caption. Its coordinates are local to the visible
    // camera, including during a zoom or a walk. It never takes pointer input.
    const hint=h("div",{class:"mx-whisper","aria-hidden":"true",hidden:true});
    world.append(hint);
    let hinted=null;
    function positionHint(){
      if(!hinted || !world.isConnected)return;
      const board=world.getBoundingClientRect(),anchor=hinted.getBoundingClientRect();
      if(anchor.right<board.left || anchor.bottom<board.top || anchor.left>board.right || anchor.top>board.bottom){
        hint.hidden=true;return;
      }
      hint.hidden=false;
      const x=anchor.left-board.left+anchor.width/2;
      const upper=anchor.top-board.top-hint.offsetHeight-8;
      hint.style.left=Math.round(clamp(x-hint.offsetWidth/2,6,board.width-hint.offsetWidth-6))+"px";
      hint.style.top=Math.round(upper>=5?upper:Math.min(anchor.bottom-board.top+9,board.height-hint.offsetHeight-5))+"px";
    }
    function caption(el,title,copy){
      const open=()=>{
        if(!world.isConnected)return;
        hinted=el;
        hint.replaceChildren(h("b",{},title),...[copy].flat().filter(Boolean).map(line=>h("span",{},line)));
        positionHint();
      };
      const close=()=>{if(hinted===el){hinted=null;hint.hidden=true;}};
      el.removeAttribute("title");
      el.addEventListener("pointerenter",e=>{if(e.pointerType!=="touch")open();});
      el.addEventListener("focus",()=>{if(el.matches(":focus-visible"))open();});
      for(const name of ["pointerleave","pointerdown","blur"])el.addEventListener(name,close);
      el.addEventListener("keydown",e=>{if(e.key==="Escape" && hinted===el){e.preventDefault();e.stopPropagation();close();}});
    }
    stage.append(world);
    let catAt=-100,width=0,letterHit,readout,filmBar=null;
    const at=(el,x,y,w,d)=>{
      el.style.left=x/W*100+"%"; el.style.top=y/H*100+"%";
      if(w) el.style.width=w/W*100+"%";
      if(d) el.style.height=d/H*100+"%";
      return el;
    };
    const ctrl=(key,label,fn,cls)=>h("button",{type:"button",class:"mx-hit "+cls,"data-viz":key,title:label,"aria-label":label,on:fn?{click:fn}:null});
    const lookup=(c,cls,name,key)=>{
      const control=ctrl(key+c.key,name,()=>flow?desk(A,c,"flow"):peek(A,c,"sum"),cls);
      control.dataset.task=c.id;
      if(!flow)control.setAttribute("aria-pressed",String(c===focus));
      return control;
    };
    const crew=[...workstations,receiving].map((s,i)=>({...s,n:i+104}));
    if(flow) {
      Object.assign(crew[1],seats[0],{role:"from"});
      Object.assign(crew[6],seats[1],{role:"to"});
    } else {
      for(const a of visible)if(!a.temporary && !a.rest)Object.assign(crew[a.index],a);
      crew.push(...extras,...resting);
      const top=crew[plan.units.indexOf("ceo")];
      if(top && m.chief)Object.assign(top,m.chief);
      for(const s of crew.filter(s=>s.person)) {
        s.called=!!m.read && s.cards.includes(m.read);
        // The white outline is on whoever is being read. With nothing open it goes with the speaker.
        s.selected=m.read?s.called:!!M.stack && memberKey(s)===M.stack;
        s.cheer=M.cheer?.key===castKey(s)?M.cheer.until:0;
        if(!s.nick)continue;
        s.tag=h("span",{class:"mx-nameplate"+(traveller(s)?" mx-visitor":""),"aria-hidden":"true"},s.nick);
        layer.append(s.tag);
      }
      // A reading that came in with gaps would send half the office home and back again.
      if(!A.complete || A.S.fetchErr)M.crowd=null;
      else {
        M.done=new Set(A.S.data.done.map(c=>c.id));
        comeAndGo(crew.filter((s,i)=>i!==6),JSON.stringify([M.last,office.units,office.offset]));
      }
      for(const x of M.leaving) {
        x.tag=h("span",{class:"mx-nameplate mx-bye","aria-hidden":"true"},(x.s.nick || "")+(x.done?" · 已完成":""));
        layer.append(x.tag);
      }
      // Your answer has just been sent: the room shows it arrive at whoever asked.
      const sent=A.S.sent;
      if(sent && M.posted!==sent.requestId) {
        M.posted=sent.requestId;
        const to=crew.find(s=>s.person && s.cards.some(c=>c.key===sent.key || c.id===sent.task));
        if(to && !stopped() && Date.now()-sent.at<9000)M.post={to:castKey(to),at:M.frame};
      }
    }
    for(const s of crew) {
      if(!s.c) continue;
      const c=s.c, north=s.dir==="north", east=s.dir==="east";
      if(flow) {
        const dept=A.deptOf(c._dept).name;
        const monitor=ctrl("monitor-"+c.key,"本次交接的记录 · "+dept,()=>peek(A,c,"flow"),"mx-monitor");
        layer.append(north?at(monitor,s.x-16,s.y-53,32,22):at(monitor,s.x+(east?20:-33),s.y-28,13,20));
        if(s.files) {
          const file=ctrl("folder-"+c.key,"本次交接的文件 · "+dept,()=>peek(A,c,"flow"),"mx-folder");
          layer.append(north?at(file,s.x-21,s.y-32,12,12):at(file,s.x+(east?34:-46),s.y-7,12,10));
        }
        if(s.person) {
          s.actor=lookup(c,"mx-actor","回放工位 · "+dept,"actor-");
          layer.append(s.actor);
        }
        const sign=at(lookup(c,"mx-seat-tag",dept,"plate-"),s.x,north?35:212);
        sign.append(dept); layer.append(sign);
        continue;
      }
      if(!s.rest) {
        const about=A.displayTitle(c),token=memberKey(s);
        const monitor=ctrl("monitor-"+c.key,"查看任务来源 · "+about,()=>peek(A,c,"src",token),"mx-monitor");
        layer.append(north?at(monitor,s.x-16,s.y-53,32,22):at(monitor,s.x+(east?20:-33),s.y-28,13,20));
        caption(monitor,about,"查看任务来源");
        if(s.files) {
          const file=ctrl("folder-"+c.key,"查看交付文件 · "+about,()=>peek(A,c,"file",token),"mx-folder");
          layer.append(north?at(file,s.x-21,s.y-32,12,12):at(file,s.x+(east?34:-46),s.y-7,12,10));
          caption(file,about,"查看交付文件");
        }
      }
      // Whoever asks is one click from the question. Everybody else shows what they are on.
      const mine=s.asks || [],next=mine.length?mine[(mine.indexOf(m.read)+1)%mine.length]:null;
      const title=heading(A,s),lines=handful(A,s);
      let actor;
      if(next && next!==m.read) {
        actor=h("a",{...keyAttrs(A,next,"actor-"),class:"mx-hit mx-actor","aria-label":title+" · "+lines.join(" · ")+" · 打开问题"});
      } else {
        actor=ctrl("actor-"+castKey(s),title+" · "+lines.join(" · ")+" · 查看负责的任务",()=>showStack(A,m,s),"mx-actor");
        actor.setAttribute("aria-pressed",String(M.stack===memberKey(s)));
      }
      if(s.chief)actor.classList.add("mx-chief");
      actor.dataset.task=c.id;actor.dataset.kind=s.kind;actor.dataset.count=String(s.cards.length);
      s.actor=actor;layer.append(actor);
      caption(actor,title,lines);
    }
    // Everything that waits for an answer gets said. One at a time in full, the others keep a short
    // note up, so the room stays calm and nobody is overlooked.
    const voices=[];
    if(!flow) {
      for(const q of asks) {
        const s=crew.find(s=>s.person && s.asks?.includes(q));
        if(!s)continue;
        const el=h("a",{...keyAttrs(A,q,"actor-ask-"),class:"mx-talk"});
        el.dataset.intent=q._action || "ask";
        el.setAttribute("aria-label",label(A,q)+" · "+sayLine(A,q)+" · 打开问题");
        voices.push({q,s,el});layer.append(el);
        caption(el,label(A,q)+" · "+A.displayTitle(q),sayLine(A,q));
      }
      for(const s of crew.filter(s=>s.person && ["answered","unannounced"].includes(s.state))) {
        const el=h("span",{class:"mx-talk small note"+(s.state==="unannounced"?" bad":""),"aria-hidden":"true"},mailStep(s.cards.find(c=>answered(A,c))));
        s.balloon=el;layer.append(el);
      }
    }
    const speaking=()=>voices.find(v=>v.q===m.read) || voices[M.turn%voices.length];
    function speak() {
      if(!voices.length)return;
      const lead=speaking(),many=voices.length>1;
      for(const v of voices) {
        const mine=voices.filter(x=>x.s===v.s),on=v===lead,quiet=!on && (v.s===lead.s || mine[0]!==v);
        v.el.hidden=quiet;
        if(quiet)continue;
        v.s.balloon=v.el;v.s.lead=on;
        if(!m.read && !M.stack)v.s.selected=on;
        v.el.className="mx-talk "+(on?"lead":"small")+(v.q===m.read?" chosen":"");
        if(on)v.el.replaceChildren(h("small",{},label(A,v.q)+(many?" "+(voices.indexOf(v)+1)+"/"+voices.length:"")),h("span",{},sayLine(A,v.q)));
        else if(mine.length>1)v.el.replaceChildren(h("span",{},mine.length+" 件待答复"));
        else v.el.replaceChildren(h("span",{class:"mx-long"},label(A,v.q)),h("span",{class:"mx-short"},window.MachWords.short(v.q._action)));
        v.s.size=null;v.s.anchor=null;
      }
    }
    speak();
    if(flow && flow.kind==="received") {
      letterHit=ctrl("courier","打开交接文件",()=>flow.file?openHandover(A,flow):desk(A,crew[1].c,"flow"),"mx-paper mx-letter");
      layer.append(letterHit);
      // The buttons on both sides stay under the pointer while the wording between them changes.
      const longest=film.map(x=>x[1]).reduce((a,b)=>b.length>a.length?b:a);
      readout=slot(A,"",film.length+"/"+film.length+" · "+longest);
      readout.classList.add("mx-readout");
      const step=delta=>{
        const closest=film.findLastIndex(([at])=>at<=M.film);
        M.film=film[clamp(closest+delta,0,film.length-1)][0];
        M.stepping=true;draw();
      };
      const controls=h("div",{class:"mx-film-controls",role:"group","aria-label":"交接分步回放"},
        button(A,"film-prev","上一步",()=>step(-1),A.icon("i-chev-l","sm"),"上一步"),
        readout,button(A,"film-next","下一步",()=>step(1),"下一步",A.icon("i-chev-r","sm")));
      if(!reduced.matches) controls.append(button(A,"film-play","从头播放",()=>{M.stepping=false;M.film=0;if(M.paused){M.paused=false;A.rerender();} else draw();},"从头播放"));
      // Shown in the strip under the room, where the portraits are otherwise: the room itself never moves.
      filmBar=controls;
    }
    const cat=ctrl("pet","与办公室的猫互动",()=>{catAt=flow?M.film:M.frame; draw();},"mx-cat");
    layer.append(at(cat,333,214,24,16));
    function layout() {
      const w=viewport.clientWidth;
      if(!w || w===width) return;
      width=w;
      if(M.zoom===1) {draw();return;}
      const selected=crew.find(s=>s.selected);
      if(M.zoom>1 && M.camera.key!==focus?.key) M.camera={key:focus?.key,x:(selected?.x || 307)/W,y:((selected?.y || 160)-25)/H};
      viewport.scrollLeft=board.offsetWidth*(M.camera.x ?? .5)-w/2;
      viewport.scrollTop=board.offsetHeight*(M.camera.y ?? .5)-viewport.clientHeight/2;
      draw();
    }
    viewport.addEventListener("scroll",()=>{
      if(hinted)positionHint();
      if(M.zoom>1 && board.isConnected && width) M.camera={key:focus?.key,x:(viewport.scrollLeft+viewport.clientWidth/2)/board.offsetWidth,y:(viewport.scrollTop+viewport.clientHeight/2)/board.offsetHeight};
    });
    let drag;
    viewport.addEventListener("pointerdown",e=>{
      if(e.pointerType==="touch" || e.button || M.zoom===1 || e.target.closest("button,a")) return;
      drag={x:e.clientX+viewport.scrollLeft,y:e.clientY+viewport.scrollTop}; viewport.setPointerCapture(e.pointerId);
    });
    viewport.addEventListener("pointermove",e=>{if(drag){viewport.scrollLeft=drag.x-e.clientX;viewport.scrollTop=drag.y-e.clientY;}});
    viewport.addEventListener("lostpointercapture",()=>{drag=null;});
    // Where a bubble hangs: near the head it belongs to, never over a face, and over a screen only if
    // there is no better place. Sizes are read once, when the wording changes.
    function speech(states) {
      if(!width || flow)return;
      const scale=W/(width*M.zoom),taken=[],pending=[];
      for(const [i,s] of crew.entries()) {
        if(!s.actor)continue;
        const a=states[i];
        taken.push([a.x,a.y-14,11,14,5]);
        if(s.tag)taken.push([a.x,a.y+3+scale*8,scale*20,scale*9,4]);
        if(s.balloon && !s.balloon.hidden)pending.push([s,a]);
        if(s.rest)continue;
        const north=s.dir==="north",sign=s.dir==="east"?1:-1;
        taken.push(north?[s.x,s.y-42,15,9,.5]:[s.x+sign*27,s.y-18,6,9,.7]);
      }
      for(const [s,a] of pending.sort((u,v)=>Number(!!v[0].lead)-Number(!!u[0].lead))) {
        // A whole sentence comes in two shapes, wide or narrow. The one that covers less is taken.
        if(!s.size || s.size.width!==width) {
          const el=s.balloon,shape=limit=>{el.style.maxWidth=limit;return {limit,w:el.offsetWidth,h:el.offsetHeight};};
          s.size=[shape("")];
          if(s.lead && s.size[0].w>140)s.size.push(shape(Math.round(s.size[0].w*.68)+"px"));
          s.size.width=width;
        }
        const top=a.y-(a.stand?31:27);
        let best;
        for(const [k,size] of s.size.entries()) {
          const w=size.w*scale/2,h=size.h*scale/2,far=Math.max(0,w-9),near=w+13;
          const spots=[[0,-h-5],[far*.6,-h-5],[-far*.6,-h-5],[far,-h-5],[-far,-h-5],[near,6-h*.4],[-near,6-h*.4],
            [near,-h*.7],[-near,-h*.7],[far*.6,-h-15],[-far*.6,-h-15],[near,14],[-near,14]];
          for(const [j,[u,v]] of spots.entries()) {
            const i=k*20+j,x=clamp(a.x+u,w+2,W-w-2),y=clamp(top+v,h+2,H-h-2);
            let cost=j*2+k*9+Math.abs(x-a.x-u)*.4+Math.abs(y-top-v)*2-(s.anchor===i?26:0);
            for(const [px,py,b,d,weight] of taken) {
              const across=Math.min(w+b-Math.abs(px-x),2*Math.min(w,b)),down=Math.min(h+d-Math.abs(py-y),2*Math.min(h,d));
              if(across>0 && down>0)cost+=across*down*weight;
            }
            if(!best || best.cost>cost)best={x,y,w,h,cost,i,size};
          }
        }
        s.anchor=best.i;
        const {x,y,w,h,size}=best,below=top>=y+h-2,el=s.balloon,to=below?"down":a.x<x?"left":"right";
        if(el.style.maxWidth!==size.limit)el.style.maxWidth=size.limit;
        if(el.dataset.tail!==to)el.dataset.tail=to;
        el.style.setProperty("--tail",Math.round(clamp((to==="down"?a.x-x+w:top+8-y+h)/scale,11,(to==="down"?size.w:size.h)-11))+"px");
        at(el,x,y);
        taken.push([x,y,w+1,h+2,6]);
      }
    }
    function draw() {
      const t=flow?M.film:M.frame;
      const states=drawFloor(p,art,crew,flow,t,catAt,(x,y,w,d)=>at(cat,x,y,w,d));
      const k=W/(width*M.zoom || W);
      for(const [i,s] of crew.entries()) if(s.actor) {
        const a=states[i];
        at(s.actor,a.x-11,a.y-28,22,29);
        if(s.tag && flow)at(s.tag,a.x,a.y<105 && a.x<115?a.y-70:a.y+5);
        else if(s.tag){const half=s.nick.length*7*k;at(s.tag,clamp(a.x,half,W-half),Math.min(a.y+3,H-2-15*k));}
      }
      if(!flow) {
        for(const el of layer.querySelectorAll(".mx-bye"))if(!M.leaving.some(x=>x.tag===el))el.remove();
        for(const x of M.leaving)if(x.tag)at(x.tag,clamp(x.m.ch.x,24*k,W-24*k),Math.min(x.m.ch.y+3,H-2-15*k));
        // The next question gets its turn. Under the pointer, or while one is being read, it stays.
        if(voices.length>1 && !m.read && !hinted && t-M.turnAt>=130){M.turn=(M.turn+1)%voices.length;M.turnAt=t;speak();}
      }
      speech(states);
      if(hinted)positionHint();
      if(letterHit) {
        const u=M.film, letter=wireAt(u);
        at(letterHit,letter[0]-9,letter[1]-7,18,15);
        const index=film.findLastIndex(([x])=>u>=x);
        const text=(index+1)+"/"+film.length+" · "+film[index][1];
        if(readout.textContent!==text)readout.textContent=text;
      }
    }
    return {layout,draw,crew,filmBar,holding:()=>hinted && (hinted.matches(".mx-actor,.mx-talk")),syncTime(){updateLight();draw();}};
  }


  // Three stations, with separate semantics for a proposed next step and a
  // documented handoff. A moving marker is a reading aid, never a live event.
  const stepName=s=>({"网页提交":"提交","你来定":"你的决定"})[s] || s;
  function diagram(A,m,stage) {
    const {h,icon}=A, {flow:f,focus:c}=m;
    const world=h("div",{class:"mx-world mx-flow"});
    stage.append(world);
    const line=(style,part)=>h("div",{class:"mx-track "+style+" "+part,"aria-hidden":"true"},h("i",{}),h("b",{}));
    const node=(cls,tag,mark,title,sub,attrs)=>{
      const box=h(attrs?.href?"a":attrs?"button":"div",{class:"mx-stop "+cls,...attrs},
        h("small",{},tag),h("span",{class:"mx-badge"},mark),
        h("strong",{},title),h("span",{class:"mx-sub"},sub));
      if(attrs && !attrs.href) box.type="button";
      return box;
    };
    const path=h("div",{class:"mx-path"}), caption=h("div",{class:"mx-path-title"});
    const stepBar=h("div",{class:"mx-stepbar"});
    if(f) {
      const from=flowCard(f,"from"), to=flowCard(f,"to");
      const endpoint=(c,tag,ic)=>node("end",tag,icon(ic),A.deptOf(c._dept).name,c.id,{"data-viz":"route-"+c.key,on:{click:()=>desk(A,c,"flow")}});
      caption.append(icon("i-branch"),"交接回放 · "+receipt(f));
      const review=f.kind==="review", received=f.kind==="received";
      path.append(endpoint(from,"来源","i-quality"),line("solid","first"),
        node("current",review?"留在来源组":"交接记录",icon(review?"i-edit":"i-send"),review?"复核意见":received?"对方已接收":"已发出",review?"无送达记录":received?"查看转达依据":"未确认接收",{"data-viz":"flow-proof",on:{click:()=>desk(A,from,"flow")}}),
        line(review?"off":received?"received":"sent","last"),endpoint(to,review?"复核对象":"目标","i-product"));
      stepBar.append(h("span",{},review?"虚线仅标明复核对象":received?"仅回放有接收记录的本次交接":"仅演示发出，接收待核实"));
    } else {
      const steps=(Array.isArray(c.steps)?c.steps:[]).filter(x=>x?.step);
      const idx=steps.findIndex(s=>s.state==="current" || s.state==="fail");
      const past=steps.filter((s,i)=>s.state==="done" && (idx<0 || i<idx));
      const prior=past.at(-1);
      const next=idx>=0 && steps[idx+1] && !["done","current","fail"].includes(steps[idx+1].state) ? steps[idx+1] : null;
      const parent=canDesk(c) && c._parent && c._parent!==c.id ? A.cardForTask(c._parent) : null;
      const me=waiting(A,c), answeredAlready=answered(A,c), done=c._list==="done", who=A.deptOf(c._dept).name;
      const origin=parent ? A.displayTitle(parent) : prior?stepName(prior.step):c.source==="desk"?"网页提交":who;
      const note=parent?A.deptOf(parent._dept).name:prior?"来自进度记录":c.source==="desk"?"提交记录":"任务归属";
      const actor=rowSeat(A,m,c);
      const where=actor?.kind==="proxy"?who+" · 执行人未注明":actor?.chief?"CEO 统筹":actor?actor.caption:me?A.requestedBy(c):c.lane?.engine || who;
      let target=done?"已结束":next?stepName(next.step):"尚未记录";
      let desc=done?"查看结果":next?"计划环节，尚未发生":"等待后续记录";
      const stage=status(A,c);
      const check=({bad:"受阻原因",wait:"等待事项",registered:"登记内容",stale:"最后进度",unread:"任务记录",delivered:"交付内容"})[stage];
      if(check){target=check;desc="查看详情";}
      if(me) {target=c._action==="supply"?"补充信息":c._action==="approve"?"审批":"决定"; desc="查看问题原文"; }
      if(answeredAlready) {target=status(A,c)==="unannounced"?"答复未送达":"答复进度"; desc="查看详情"; }
      const targetAttrs=me?{...keyAttrs(A,c,"next-"),href:replyHref(A.hrefFor(c.key))}:answeredAlready || done || check?keyAttrs(A,c,"next-"):null;
      const tag=done?"归档":me?"待我处理":check||answeredAlready?"查看":next?"下一步计划":"下一步";
      m.journey=[[parent?"上级任务":prior?"上一步":note,origin],["当前",label(A,c)],[tag,target]];
      caption.append(icon("i-branch"),h("strong",{},A.displayTitle(c)));
      path.append(
        node("end",parent?"上级任务":prior?"上一步":"来源",icon(parent?"i-parent":prior?"i-done":"i-inbox"),origin,note,parent?keyAttrs(A,parent,"parent-"):null),
        line("solid","first"),
        node("current mx-"+status(A,c),"当前",actor?faceTile(A,actor):portrait(A,c,false),label(A,c),where,{"data-viz":"current-"+c.key,on:{click:()=>peek(A,c)}}),
        line(done || !next && !me && !answeredAlready?"off":"plan","last"),
        node("end",tag,icon(me?"i-reply":done?"i-archive":check?"i-file":"i-clock"),target,desc,targetAttrs)
      );
      if(steps.length) {
        stepBar.append(h("span",{class:"mx-kicker"},"进度记录"));
        for(const s of steps) {
          const cls=["done","current","fail"].includes(s.state)?s.state:"todo";
          const st={done:"已完成",current:"当前",fail:"失败",todo:"未开始"}[cls];
          stepBar.append(h("span",{class:"mx-step "+cls,title:[st,cleanPreview(window.MachWords.served(s.text))].filter(Boolean).join(" · ")},
            cls==="done"?icon("i-check","sm"):h("i",{"aria-hidden":"true"}),h("span",{class:"sr"},st),stepName(s.step)));
        }
      } else stepBar.append(h("span",{},"未提供分步记录"));
    }
    world.append(caption,path,stepBar);
  }
  // What is being replayed and how far it is proven. In the office it follows the room: a line above
  // the room would push the whole picture down on entering and pull it up again on leaving.
  function ribbon(A,f) {
    return A.h("p",{class:"mx-ribbon"},A.icon("i-clock","sm"),"依据记录补录的交接，动画仅作演示",A.h("b",{},receipt(f)));
  }
  const openHandover=(A,f)=>A.openFile(f.fromTask,f.file,f.what);
  function historyDock(A,m) {
    const {h}=A, f=m.flow;
    const select=h("select",{"aria-label":"选择交接","data-viz":"event",on:{change:e=>replay(A,Number(e.target.value))}},
      m.flows.map((v,i)=>{const t=moment(v.made);return h("option",{value:i},(t?t.day+" "+t.time+" · ":"")+v.what);}));
    select.value=String(M.replay.index);
    const file=f.file?button(A,"flow-file","打开“"+f.what+"”",()=>openHandover(A,f),A.icon("i-file","sm"),"打开交接文件"):null;
    if(file)file.className="primary";
    return h("div",{class:"mx-dock mx-archive"},
      h("div",{class:"mx-history-title"},h("b",{},"历史交接"),select,
        button(A,"again","重播",()=>replay(A,M.replay.index),A.icon("i-refresh","sm"),"重播")),
      h("strong",{},f.says),h("p",{},story(A,f)),
      h("div",{class:"mx-actions"},file,["from","to"].map(side=>{
        const c=flowCard(f,side);
        return deskButton(A,c,"flow","history-",A.deptOf(c._dept).name+"的工位",side==="from"?"i-quality":"i-product");
      })),
      M.view==="room"?ribbon(A,f):null);
  }
  // Entering and leaving keep the zoom, the camera and both scroll positions, so the room stays put.
  function replay(A,index) {
    const content=document.getElementById("content"),view=document.getElementById("view");
    const top=()=>view.querySelector(".mx-camera")?.getBoundingClientRect().top;
    const strip=view.querySelector(".mx-theatre.wide .iso-legend");
    if(strip && !M.replay)M.strip={height:strip.offsetHeight,width:innerWidth};
    const y=content.scrollTop,list=view.querySelector(".mx-progress")?.scrollTop || 0,before=top();
    M.replay=index===null?null:{index,key:A.S.route.key};
    M.film=0; M.stepping=false; M.ceoOpen=false; A.rerender();
    if(y>0 && content.scrollHeight-content.clientHeight<y) view.style.minHeight=(y+content.clientHeight)+"px";
    content.scrollTop=y;
    const panel=view.querySelector(".mx-progress");
    if(panel)panel.scrollTop=list;
    // On a scrolled page the room is pinned only as far as the column beside it reaches.
    const off=top()-before;
    if(Math.abs(off)>=1)content.scrollTop+=off;
  }
  const localEvidence=c=>M.local?.key===c?.key && (M.local?.section==="file" || M.local?.section==="src");
  function trace(A,c) {
    const section=M.local.section, file=section==="file";
    const title=file?"文件":"来源";
    const copy=A.h("span",{class:"mx-trace-text","aria-live":"polite"},"正在读取任务记录…");
    const key=M.local;
    const link=button(A,"trace-"+section+c.key,"从工位查看"+title+" · "+A.displayTitle(c),()=>desk(A,c,section),
      A.icon(file?"i-archive":"i-link","sm"),copy,A.h("b",{},"查看"+title),A.icon("i-chev-r","sm"));
    link.className="mx-trace";
    const paint=record=>{
      if(M.local!==key || !link.isConnected || !A.S.data?.byKey.has(c.key))return;
      const text=window.MachDesk?.materialHint?.(c.id,record?.data,section) || "暂时无法读取任务记录";
      copy.textContent=text;link.title=text+" · 查看"+title;
    };
    // Only after an explicit click. Share the host's in-flight context read.
    // Do not move focus, replace the editor, or change the visual selection.
    queueMicrotask(()=>{
      if(!link.isConnected || M.local!==key)return;
      A.getContext(c.id).then(paint,()=>paint(null));
    });
    return link;
  }
  function dock(A,m) {
    const { h,icon }=A,c=m.focus;
    const ask=waiting(A,c),line=detailLine(A,c);
    const state=status(A,c), tt=timeFor(A,c);
    const more=ask && decisionCopy(A,c).secondary;
    const focus=h("div",{class:"mx-dock mx-"+state,"data-intent":ask?c._action || null:null},
      h("div",{class:"mx-meta"},
        h("b",{},label(A,c)),h("span",{title:c._basis || ""},A.deptOf(c._dept).name),
        h("span",{},ask?A.requestedBy(c):[c.lane?.engine,c.lane?.model].filter(Boolean).join(" · ")),
        tt?h("span",{class:"mx-time"},ask?"提出于 ":["queued","handed"].includes(state)?"登记于 ":"更新 ",tt):null),
      h("a",{...keyAttrs(A,c,"headline-"),class:"mx-headline",title:A.displayTitle(c)},A.displayTitle(c)),
      line && line!==A.displayTitle(c)?h("p",{class:"mx-excerpt",title:line},clip(line,154)):null);
    const asks=m.tasks.filter(x=>x.id===c.id && waiting(A,x));
    if(asks.length>1) {
      const pick=h("select",{"aria-label":"同任务的待答复问题","data-viz":"ask-picker",on:{change:e=>A.go(A.hrefFor(e.target.value))}},
        asks.map((x,i)=>h("option",{value:x.key},(i+1)+"/"+asks.length+" · "+clip(decisionCopy(A,x).excerpt,70))));
      pick.value=c.key; focus.append(pick);
    }
    const actions=h("div",{class:"mx-actions"},
      ask?replyLink(A,c,[icon("i-reply","sm"),c._action==="supply"?"补充":"答复"],"primary","answer-"):
        h("a",{...keyAttrs(A,c,"inspect-"),class:"primary"},icon("i-file","sm"),"任务详情"),
      ask && more?h("a",{...keyAttrs(A,c,"original-"),title:"在任务详情核对问题原文"},"查看完整问题"):null,
      deskButton(A,c,"sum","dock-","工位","i-team"),
      deskButton(A,c,"res","dock-","调研","i-quality"),
      deskButton(A,c,"src","dock-","来源","i-link"),
      deskButton(A,c,"file","dock-","文件","i-archive"));
    const idx=m.flows.findIndex(f=>f.fromTask===c.id || f.toTask===c.id);
    if(idx>=0) actions.append(button(A,"past-"+c.key,"本任务的交接回放",()=>replay(A,idx),icon("i-branch","sm"),"交接记录"));
    if(localEvidence(c)) {
      const chosen=actions.querySelector(M.local.section==="file"?"[data-viz^=dock-file]":"[data-viz^=dock-src]");
      if(chosen)chosen.classList.add("mx-picked");
      focus.append(trace(A,c));
    } else if(M.local?.key===c.key && !m.review && M.view==="room" && canDesk(c)) {
      const record=lastLine(A,c);
      if(record && record!==line){
        const entry=button(A,"entry-"+c.key,"在工位核对进度记录",()=>desk(A,c,"log"),
          icon("i-timeline","sm"),h("span",{class:"mx-trace-text"},record),
          c.lane?.at?A.timeEl(c.lane.at):null,icon("i-chev-r","sm"));
        entry.className="mx-trace record";
        focus.append(entry);
      }
    }
    const cue=focus.querySelector(".mx-trace");
    if(cue)focus.append(h("div",{class:"mx-foot"},actions,cue));
    else focus.append(actions);
    return focus;
  }


  // Preserve the complete cleaned title. CSS wraps at phrase boundaries
  // and expands the row if a new title needs more than two lines.
  function shortTitle(A,c) {
    return A.displayTitle(c).replace(/\s*·\s*/g," · ").trim();
  }
  // What a click on the row gives, never a state: the state stands beside it.
  function nextAction(A,c,s) {
    if(s==="ask") return c._action==="supply"?"补充":"答复";
    if(s==="run") {
      const latest=String(c.lane?.text || "").split(/[。\n，；、]/)
        .map(x=>x.trim()).find(x=>/^(正在|开始|已完成|已暂停|已提交|已交付|已写回|已核对|已复核)[\u3400-\u9fff]{2,6}$/.test(x));
      if(latest)return latest;
      const steps=Array.isArray(c.steps)?c.steps:[];
      const i=steps.findIndex(t=>t?.state==="current"), t=steps[i+1];
      return i>=0 && t?.state==="todo" && t.step && t.step!=="完成" ? "下一步 · "+stepName(t.step) : "查看进度";
    }
    return ({wait:"查看原因",bad:"查看原因",queued:"查看任务",handed:"查看任务",settled:"查看记录",stale:"查看最后进度",unread:"查看任务",registered:"查看记录",
      delivered:"查看结果",answered:"查看答复",unannounced:"查看详情",done:"查看结果"})[s] || "查看";
  }
  const stations=["接单","执行","等待 / 受阻","答复","交付"];
  function lineInfo(A,c) {
    const s=status(A,c);
    const lane=({queued:0,handed:0,run:1,wait:2,bad:2,stale:2,unread:2,ask:3,answered:3,unannounced:3,settled:3,delivered:4,done:4})[s];
    if(s==="registered") {
      const linked=A.S.data.mine.filter(x=>waiting(A,x) && Array.isArray(c.relatedTaskIds) && c.relatedTaskIds.includes(x.id));
      const related=linked.length===1?linked[0]:null;
      return {s,lane:2,now:label(A,c),next:related?"查看对应问题":nextAction(A,c,s),related};
    }
    return {s,lane,now:label(A,c),next:nextAction(A,c,s)};
  }
  function faceTile(A,seat) {
    const canvas=A.h("canvas",{width:22,height:22,class:"mx-face","aria-hidden":"true"});
    drawBust(painter(canvas),seat);
    return canvas;
  }
  function tinyIcon(A,kind) {
    const canvas=A.h("canvas",{width:18,height:18,class:"mx-glyph","aria-hidden":"true"});
    const p=painter(canvas);
    if(kind==="ask") p.letter(1,4);
    else if(kind==="file") folder(p,9,9);
    else if(kind==="media") p.stamp(2,2,[".vvvvvvvvvvvv.","vwwwwwwwwwwwwv","vwbbbbbbbbbbwv","vwbblggbbbbbw v".replace(" ",""),"vwbbbbggbbbbw v".replace(" ",""),"vwbblbbbbbbbw v".replace(" ",""),"vwbbbbbbbbbbwv","vwwwwwwwwwwwwv",".vvvvvvvvvvvv.",".....vvv......","...vvvvvvv...."],{v:"#8a88cb",w:"#c9ceff",b:"#353659",l:"#8dabe3",g:"#8af3b8"});
    else p.stamp(1,2,["..wwwwwwwwww...","..wbbbbbbbbw...","..wbllllllbw...","..wbbbbbbbbw...","..wbllllbbbw...","..wbbbbbbbbw...","vvwwwwwwwwwwvv.","vbbbbbbbbbbbbv.","vbbbvvvvvvbbbv.","vvvvvvvvvvvvvv."],{w:"#b7c2ed",l:"#9599ca",b:"#323459",v:"#8e94c6"});
    return canvas;
  }
  // What waits for an answer lies on the shelf under the room, in the same place all the time. This
  // list is then the other half: what the others have in hand. Together they show every task once.
  function queue(A,m,shelved=false,tray=false) {
    const {h}=A, flow=!m.review && M.view==="flow";
    const apart=shelved || tray;
    const panel=h("section",{class:"iso-panel mx-progress"+(shelved?" mx-theirs":""),"aria-label":shelved?"进行中的任务":"任务清单"});
    const open=m.tasks.filter(c=>c._list!=="done" && !(apart && m.asks.includes(c))), archive=m.tasks.filter(c=>c._list==="done");
    if(apart)A.S.visible.push(...m.asks.map(c=>c.key));
    const d=A.S.wd?A.deptOf(A.S.wd):null;
    const choose=h("select",{"data-viz":"stage","aria-label":"按环节筛选",on:{change:e=>A.go(A.officeHref(A.S.wd,e.target.value))}},
      h("option",{value:""},"全部阶段"),A.STAGES.map(s=>h("option",{value:s.id},s.label+" · "+A.list.filter(c=>A.stageOf(c)===s.id).length)));
    choose.value=A.stage;
    const complete=A.complete;
    // The focused room has no shelf. Its column begins with the same questions, as the same cards.
    const due=tray?dueCards(A,m):[];
    if(tray)panel.append(h("div",{class:"ip-h mx-due"},h("h2",{},m.asks.length?[complete?"":"已读取 ",h("b",{},String(m.asks.length))," 件待答复"]:due.length?"已全部答复":A.S.fetchErr?"上次同步时无待答复事项":complete?"暂无待答复事项":"本次读取不完整")),
      due.length?h("div",{class:"mx-cards mx-column"},due):h("p",{class:"mx-none"},A.S.fetchErr?"当前无法连接，新事项暂不显示":complete?"新问题将显示在此处":"暂时无法确认是否有待答复事项"));
    const head=apart?h("div",{class:"ip-h"},shelved?tinyIcon(A,"media"):null,h("h2",{},"进行中"),
        h("span",{class:"mx-total"},(complete?"":"已读取 ")+(open.length || (complete?"0":"—"))+" 件"),shelved?choose:null):
      h("div",{class:"ip-h"},tinyIcon(A,"media"),h("h2",{},flow?"任务流转":"所有任务"),
        h("span",{class:"mx-total"},complete?"":"已读取：","未完成 "+(open.length || (complete?"0":"—"))),
        h("strong",{},"待答复 "+(m.asks.length || (complete?"0":"—"))),choose);
    panel.append(head);
    if(d){
      const rel=A.depts().filter(x=>x.id===d.parentId || !x.archived && x.parentId===d.id);
      panel.append(h("div",{class:"mx-org"},h("a",{href:A.officeHref(null)},"全部部门"),
        rel.map(x=>h("a",{href:A.officeHref(x.id)},(x.id===d.parentId?"上级 · ":"下级 · ")+x.name))));
    }
    const columns=h("div",{class:"mx-axis","aria-hidden":"true"},h("span",{},"任务"),h("span",{class:"mx-owner"},"归属"),
      h("span",{class:"mx-axis-stages"},stations.map(t=>h("span",{},t))),h("span",{class:"mx-current"},"当前"),h("span",{},"进展 / 下一步"));
    if(open.length || archive.length && A.stage==="done")panel.append(columns);
    function lines(cards,visible) {
      const list=h("ul",{class:"iso-tasks"});
      const seen=new Map();
      for(const c of cards) {
        if(visible) A.S.visible.push(c.key);
        const {s,lane,now,next,related}=lineInfo(A,c),chosen=!m.flow && (apart && !M.stack?c===m.read:c===m.focus);
        const seat=rowSeat(A,m,c);
        const dept=A.deptOf(c._dept).name;
        const title=A.displayTitle(c), short=shortTitle(A,c);
        const n=1+(seen.get(short) || 0);seen.set(short,n);
        const name=short+(n>1?" · "+n:"");
        const badge=button(A,"tile-"+c.key,(seat?"查看人员："+(seat.nick || staffName(A,seat)):"查看")+" · "+title,()=>{if(m.review){if(seat){M.review.filter=memberKey(seat);M.review.reset=true;A.rerender();}else A.go(A.hrefFor(c.key));}else if(seat && !flow)peek(A,c,"sum",memberKey(seat));else if(flow)peek(A,c);else A.go(A.hrefFor(c.key));},
          seat?faceTile(A,seat):tinyIcon(A,s==="ask"?"ask":s==="delivered" || s==="done"?"file":"tray"));
        badge.className="mx-tile";
        if(seat)badge.dataset.kind=seat.kind;badge.setAttribute("aria-pressed",String(chosen));
        const showPhase=now;
        const passed=new Set(flow && Array.isArray(c.steps)?c.steps.filter(x=>x?.state==="done").map(x=>stepName(x.step)):[]);
        const track=h("span",{class:"mx-lane lane-"+lane},stations.map((t,i)=>{
          const known=passed.has(t) && t!==stations[2];
          return h("span",{class:i===lane?"mx-phase":"mx-rail"+(known?" checked":""),"aria-hidden":i===lane?null:"true",
            title:known?t+" · 记录为已完成":null},i===lane?showPhase:known?A.icon("i-check","sm"):null);
        }));
        const select=()=>{ M.preview=c.key;M.local=null;M.ceoOpen=false; };
        const href=A.hrefFor(c.key);
        // The department is on record. Who exactly does the work often is not, and then the card
        // behind the portrait says so instead of this line.
        const result=came(A,c), ownerName=result?result.text:dept;
        const nameLink=h("a",{class:"mx-select",href,title:title+"\n"+now+"："+why(A,c),"data-viz":"item-"+c.key,
          "aria-label":[name,dept,now,next].join(" · "),on:{click:select}},h("span",{class:"mx-name-cell"},h("span",{class:"mx-subject"},name)),
          h("span",{class:"mx-owner"+(result?" mx-came":"")},ownerName),track);
        const route=s==="ask"?replyLink(A,c,[next,A.icon("i-reply","sm")],"mx-next mx-direct","speech-"):
          h("a",{class:"mx-next",href:related?A.hrefFor(related.key):href,"data-viz":"next-row-"+c.key,title:related?A.displayTitle(related):detailLine(A,c) || next},next,A.icon("i-chev-r","sm"));
        if(s==="ask") route.title=decisionCopy(A,c).excerpt;
        const row=h("li",{class:"iso-task mx-"+s+(chosen?" cur":""),"data-key":c.key,"data-seat":seat?String(seat.slot):m.portfolio.includes(c)?"ceo":null,
          "aria-current":A.S.route.key===c.key?"true":null},nameLink,badge,route);
        list.append(row);
      }
      return list;
    }
    if(open.length)panel.append(lines(open,true));
    else if(A.stage!=="done" || !archive.length)panel.append(h("p",{class:"mx-none"},!complete?"本次读取不完整，数量无法确认":A.q?"未找到匹配的未完成任务":apart?"暂无进行中的任务":"当前范围内无未完成任务"));
    // With only a few running tasks there is room for what was finished lately, so it lies open. Folding it
    // away, or opening it, is remembered.
    const spare=key=>key==="archive" && shelved && !flow && m.asks.length>0 && open.length<=4;
    const opened=key=>M.sections.has(M.last+key) || spare(key) && !M.sections.has("-"+M.last+key);
    const fold=(key,text,...kids)=>h("details",{class:"ip-co",open:opened(key),on:{toggle:e=>{
      if(!e.target.isConnected || e.target.open===opened(key)) return;
      M.sections.delete((e.target.open?"-":"")+M.last+key);
      if(e.target.open!==spare(key))M.sections.add((e.target.open?"":"-")+M.last+key);
      if(key==="archive") {
        A.S.visible.length=0;A.S.visible.push(...[...(apart?m.asks:[]),...open,...(e.target.open?archive:[])].map(c=>c.key));
        A.updateReadingPosition();
      }
    }}},h("summary",{"data-viz":key,on:{keydown:e=>{if(e.key==="Enter")e.stopPropagation();}}},text),...kids);
    if(A.stage==="done")panel.append(lines(archive,true));
    else if(archive.length) {
      if((archive.includes(m.focus) && A.S.route.key) || (m.review && M.review.filter && !open.length)) M.sections.add(M.last+"archive");
      panel.append(fold("archive","最近完成 "+archive.length+" 件",lines(archive,opened("archive"))));
    }
    const rel=relations(A,m.tasks);
    if(rel.count)panel.append(fold("relations","任务关系 "+rel.count+" 对",relationView(A,rel)));
    return panel;
  }
  // Every related pair once, known by its two task ids and never by title. The service also lists a parent
  // and its child as related to each other, so the raw records name one such pair up to three times.
  function relations(A,tasks) {
    const data=A.S.data,byTask=new Map(),pairs=new Map();
    for(const c of data.byKey.values())if(canDesk(c)){
      if(!byTask.has(c.id))byTask.set(c.id,[]);
      byTask.get(c.id).push(c);
    }
    const cards=id=>byTask.get(id) || [];
    // Is p recorded above k, and in which words? Nothing is inferred from names, dates or order.
    const above=(p,k)=>{
      const c=cards(k).find(x=>x._parent===p);
      if(!c)return data.kids?.get(p)?.has(k)?{kind:"上级 / 来源",basis:""}:null;
      const registered=c.parentTaskId===p,basis=registered?String(c.parentBasis || ""):"待办记录 Origin";
      return {kind:!basis?"上级 / 来源":basis==="待办记录 Origin"?"来源":"上级",basis};
    };
    const lists=(a,b)=>cards(a).some(c=>Array.isArray(c.relatedTaskIds) && c.relatedTaskIds.includes(b));
    const note=(a,b)=>{
      if(!idOK(a) || !idOK(b) || a===b)return;
      const key=[a,b].sort().join("|");
      if(!pairs.has(key))pairs.set(key,[a,b]);
    };
    for(const c of tasks) if(canDesk(c)) {
      note(c.id,c._parent);
      for(const id of Array.isArray(c.relatedTaskIds)?c.relatedTaskIds:[])note(c.id,id);
    }
    const groups=new Map(),loose=[];
    let folded=0;
    for(const [a,b] of pairs.values()) {
      const up=above(b,a),down=above(a,b),there=lists(a,b),back=lists(b,a);
      const link=there && back?"互相关联":there || back?"单向关联":"";
      if(!!up===!!down) {
        // No parent on record, or each is recorded above the other: side by side, without a hierarchy.
        const flip=!up && back && !there;
        loose.push({a:flip?b:a,b:flip?a:b,kind:up?"互为上级 / 来源":link==="单向关联"?"关联到":link,link:up?link:""});
        continue;
      }
      const [p,k,how]=up?[b,a,up]:[a,b,down];
      if(link)folded++;
      if(!groups.has(p))groups.set(p,{id:p,kids:[]});
      groups.get(p).kids.push({id:k,kind:how.kind,basis:how.basis,link});
    }
    return {count:pairs.size,groups:[...groups.values()],loose,folded};
  }
  function relationView(A,rel) {
    const {h}=A,ids=new Map();
    const title=id=>{const c=A.cardForTask(id);return c?A.displayTitle(c):null;};
    for(const id of [...rel.groups.flatMap(g=>[g.id,...g.kids.map(k=>k.id)]),...rel.loose.flatMap(x=>[x.a,x.b])]) {
      const t=title(id);if(!t)continue;
      if(!ids.has(t))ids.set(t,new Set());
      ids.get(t).add(id);
    }
    // Two tasks may carry the same title. Then the id tells them apart.
    const task=(id,more)=>{
      const c=A.cardForTask(id),t=title(id);
      if(!c)return h("span",{class:"mx-kin-gone",title:more || null},id+"（未载入）");
      return h("a",{href:A.hrefFor(c.key),title:[t,id,more].filter(Boolean).join(" · ")},t,ids.get(t).size>1?h("small",{},id):null);
    };
    const group=g=>{
      // One word for the whole group, or one for each task where the records differ.
      const kinds=new Set(g.kids.map(k=>k.kind)),kind=kinds.size===1?g.kids[0].kind:null;
      const tag=text=>h("span",{class:"mx-kin-tag"},text);
      const key="kin-"+g.id,list=h("ul",{class:"mx-kin-list"},g.kids.map(k=>
        h("li",{},kind?null:tag(k.kind),task(k.id,[k.basis?"依据："+k.basis:"",k.link].filter(Boolean).join(" · ")))));
      const name=title(g.id) || g.id;
      const toggle=h("button",{type:"button",class:"mx-kin-toggle","data-viz":key,on:{click:()=>{
        if(M.sections.has(key))M.sections.delete(key);else M.sections.add(key);
        paint();
      }}},A.icon("i-chev-d","sm"));
      const paint=()=>{
        const open=!M.sections.has(key);
        list.hidden=!open;
        toggle.setAttribute("aria-expanded",String(open));
        toggle.setAttribute("aria-label",(open?"收起":"展开")+"“"+name+"”下的 "+g.kids.length+" 件");
      };
      paint();
      return h("section",{class:"mx-kin","aria-label":[...kinds].join("、")+" · "+name},
        h("div",{class:"mx-kin-head"},toggle,kind?tag(kind):null,task(g.id),h("span",{class:"mx-kin-n"},g.kids.length+" 件")),list);
    };
    return [h("p",{},"此处仅列出任务关系，交接过程见“交接回放”。"+(rel.folded?"上级或来源与下属任务也会互记为“关联”，此处每对仅列一次。":"")),
      rel.groups.map(group),
      rel.loose.length?h("section",{class:"mx-kin mx-kin-loose","aria-label":"单独关联"},
        h("div",{class:"mx-kin-head"},h("b",{},"单独关联"),h("span",{class:"mx-kin-n"},rel.loose.length+" 对")),
        h("ul",{class:"mx-kin-pairs"},rel.loose.map(x=>h("li",{},task(x.a),h("span",{class:"mx-kin-tag"},x.kind+(x.link?" · "+x.link:"")),task(x.b))))):null];
  }


  // A visual selection is local to the projection. It never follows a link,
  // opens the inspector, or replaces the mounted detail/editor, even when
  // the same person is clicked twice or a different task is already open.
  function peek(A,c,section="sum",stack=null) {
    const prior=document.querySelector("#view .mx-stack");
    if(stack && !prior)M.stackHeight=document.querySelector("#view .mx-dock")?.offsetHeight;

    if(stack!==M.stack){M.historyOpen=false;M.workScroll=0;}
    M.stack=stack;
    const content=document.getElementById("content"), view=document.getElementById("view");
    const y=content.scrollTop, x=content.scrollLeft, frame=view.querySelector(".mx-camera");
    const camera=frame && [frame.scrollLeft,frame.scrollTop];
    M.replay=null; M.ceoOpen=section==="ceo";
    M.local={key:c.key,route:A.S.route.key,section}; M.preview=c.key;
    if(M.zoom>1) M.camera.key=c.key;
    A.rerender();
    // Keep the same viewing window even after replacing a longer preview.
    if(y>0 && content.scrollHeight-content.clientHeight<y) view.style.minHeight=(y+content.clientHeight)+"px";
    content.scrollLeft=x; content.scrollTop=y;
    if(M.immersion){
      const rail=view.querySelector(".mx-theatre .mx-progress");
      if(rail)rail.scrollTop=0;
    }
    const next=view.querySelector(".mx-camera");
    if(camera && next) { next.scrollLeft=camera[0]; next.scrollTop=camera[1]; }
  }
  function connectRoom(A,m,root,room) {
    const rows=[...root.querySelectorAll(".iso-task[data-key],.mx-card[data-key]")];
    const crew=room.crew.filter(s=>s.person && s.actor);
    const spot=(el,s)=>{
      const rowsForSeat=rows.filter(r=>s.chief?r.dataset.seat==="ceo":s.cards.some(c=>c.key===r.dataset.key));
      function glow(on) {
        s.actor.classList.toggle("paired",on);
        s.portrait?.classList.toggle("paired",on);
        for(const row of rowsForSeat) row.classList.toggle("paired",on);
      }
      for(const ev of ["pointerenter","focusin"])el.addEventListener(ev,()=>glow(true));
      for(const ev of ["pointerleave","focusout"])el.addEventListener(ev,()=>glow(false));
    };
    const legend=root.querySelector(".iso-legend");
    // The people in the room by nickname. Department and executor are one click away, on the card.
    const strip=A.h("div",{class:"mx-cast",role:"group","aria-label":"办公室人员"});
    for(const s of crew.sort((a,b)=>Number(!!b.chief)-Number(!!a.chief))) {
      const face=button(A,"member-"+castKey(s),heading(A,s)+" · 查看所属部门与执行人",()=>showStack(A,m,s),faceTile(A,s),
        A.h("span",{class:"mx-nick","aria-hidden":"true"},s.nick || clip(staffName(A,s),4)));
      face.setAttribute("aria-pressed",String(M.stack===memberKey(s)));
      face.dataset.kind=s.chief?"chief":s.kind;
      if(traveller(s))face.dataset.visitor="";
      if(s.asks?.length)face.dataset.asks=String(s.asks.length);
      strip.append(face); s.portrait=face;
      spot(s.actor,s);spot(face,s);
    }
    if(crew.length)legend.prepend(strip);
    for(const row of rows) {
      const past=m.due.find(d=>d.given && d.c.key===row.dataset.key)?.given;
      const c=m.tasks.find(c=>past?c.id===past.task:c.key===row.dataset.key);
      if(!c) continue;
      const actor=crew.find(s=>s.chief?m.portfolio.includes(c):matchesSeat(s,c));
      if(actor)spot(row,actor);
    }
  }


  // Undo and redo follow Pixel Agents' editorState.ts, saved layouts are judged by
  // its findPath. Copyright and MIT licence stand at the top of this file. The plan
  // is judged on an 8 px grid, as it always was: no saved arrangement changes.
  const {findPath}=PixelAgents["core/src/layout/tileMap"];
  const UNDO_STACK_MAX_SIZE=50, tileCenter=(col,row)=>({x:(col+.5)*8,y:(row+.5)*8});
  class Edits {
    constructor(){this.undoStack=[];this.redoStack=[];}
    pushUndo(layout){
      this.undoStack.push(layout);
      if(this.undoStack.length>UNDO_STACK_MAX_SIZE)this.undoStack.shift();
    }
    popUndo(){return this.undoStack.pop() || null;}
    pushRedo(layout){
      this.redoStack.push(layout);
      if(this.redoStack.length>UNDO_STACK_MAX_SIZE)this.redoStack.shift();
    }
    popRedo(){return this.redoStack.pop() || null;}
    clearRedo(){this.redoStack=[];}
  }
  const anchors=workstations.map(s=>({...s}));
  const unitNames={ceo:"CEO",quality:"质量",product:"产品",personal:"个人",dataops:"数据",flex:"机动"};
  const unitColors={ceo:"#ffd888",quality:"#b7dbff",product:"#ffbcaa",personal:"#edbbff",dataops:"#9aead6",flex:"#c6d5ff"};
  const units=["personal","product","quality","ceo","quality","dataops"];
  const homeKey="mach.office.v1";
  const decorNames=["留空","盆栽","台灯","资料册","咖啡杯"];
  const ornaments=[[20,119],[124,141],[18,37],[253,37],[369,133],[241,180]];
  const profileKey=c=>c?._dept==="ceo"?"ceo":"p"+seed("look/"+c?.id).toString(36)+seed("seat/"+c?.id).toString(36);
  const initial=()=>({units:[...units],offset:units.map(()=>[0,0]),decor:[1,1,1,1,1,1],people:{},pinned:{},links:{},styles:units.map(()=>null)});
  const geo=plan=>anchors.map((a,i)=>({...a,index:i,x:a.x+plan.offset[i][0],y:a.y+plan.offset[i][1]}));
  const chairRect=s=>s.dir==="north"?[s.x-(s.index===3?27:23),s.y-46,s.index===3?54:46,51]:[s.x-(s.dir==="east"?13:51),s.y-37,64,42];
  // Where the desks are drawn now. Saved layouts keep being judged by the
  // rectangle above, so nobody's arrangement is moved.
  const deskArea=s=>s.dir==="north"?chairRect(s):[s.x-(s.dir==="east"?13:51),s.y-30,64,42];
  const inside=(x,y,[l,t,w,h],pad=0)=>x>=l-pad && x<l+w+pad && y>=t-pad && y<t+h+pad;
  function navigation(floor,seat,goal=[30,14],walking=false) {
    const blocks=new Set();
    const tiles=Array.from({length:28},(_,r)=>Array.from({length:46},(_,c)=>{
      const {x,y}=tileCenter(c,r);
      if(x<44 || x>348 || y<84 || y>219)return 0;
      if(x<117 && y<108 && !(x>=60 && x<=88) && seat.index!==3)return 0;
      if(x>=100 && x<=120 && y<110)return 0;
      if(x>=260 && x<=284 && (y<108 || y>132))return 0;
      if(x>277 && (y<113 || y>143))return 0;
      if(x>=(walking?224:220) && y>148)return 0;
      if(x>118 && y<106 && (x<168 || x>217))return 0;
      // A walk needs space for a standing character. First clear the
      // chair sideways. Validation of saved furniture remains unchanged.
      if(walking && side(seat.dir) && y<seat.y-4 && y>seat.y-34 &&
        (seat.dir==="east"?x>seat.x-18:x<seat.x+18))return 0;
      for(const a of floor) {
        const rect=(walking?deskArea:chairRect)(a);
        // A person needs a shoulder's width beside an occupied chair back.
        if(walking && a!==seat && Math.abs(x-a.x)<(side(a.dir)?27:19) && y>a.y-(side(a.dir)?30:23) &&
          y<(a.dir===seat.dir && side(a.dir)?Math.max(a.y+30,seat.y-6):a.y+(side(a.dir)?30:23)))return 0;
        if(a===seat) {
          if(a.dir==="north"?y>=a.y-4:x>=a.x-5 && a.dir==="west" || x<=a.x+5 && a.dir==="east")continue;
        }
        if(inside(x,y,rect,4))blocks.add(c+","+r);
      }
      return 1;
    }));
    return findPath(Math.floor(seat.x/8),Math.floor(seat.y/8),goal[0],goal[1],tiles,blocks);
  }
  function validOffice(plan,structural=false) {
    if(!plan || !Array.isArray(plan.units) || plan.units.length!==6 || plan.units.filter(u=>u==="ceo").length!==1 || !plan.units.every(u=>typeof u==="string" && Object.hasOwn(unitNames,u)))return false;
    if(!Array.isArray(plan.offset) || plan.offset.length!==6 || !plan.offset.every(p=>Array.isArray(p) && p.length===2 && p.every(a=>Number.isInteger(a) && a%4===0 && Math.abs(a)<=16)))return false;
    if(!Array.isArray(plan.decor) || plan.decor.length!==6 || !plan.decor.every(v=>Number.isInteger(v) && decorNames[v]))return false;
    const style=s=>s===null || s && ["cut","hair","coat"].every(k=>(k!=="cut" && s[k]===undefined) || Number.isInteger(s[k]) && s[k]>=0 && s[k]<(k==="cut"?15:8));
    if(!Array.isArray(plan.styles) || plan.styles.length!==6 || !plan.styles.every(style))return false;
    for(const k of ["people","pinned"]){
      if(!plan[k] || typeof plan[k]!=="object" || Array.isArray(plan[k]))return false;
      if(!Object.entries(plan[k]).every(([id,v])=>/^(ceo|p[a-z0-9]{1,15})$/.test(id) && (k==="people"?style(v):Number.isInteger(v) && v>=0 && v<6)))return false;
    }
    if(plan.links!==undefined && (!plan.links || typeof plan.links!=="object" || Array.isArray(plan.links) ||
      !Object.entries(plan.links).every(([k,v])=>/^p[a-z0-9]{1,15}$/.test(k) && Number.isInteger(v) && v>=1 && v<=12)))return false;
    if(structural)return true;
    if(plan.units[3]!=="ceo")return false;
    const floor=geo(plan);
    for(const [i,s] of floor.entries()){
      const [x,y,w,h]=chairRect(s);
      if(i===3 && (x<7 || x+w>68 || s.y<84 || s.y>88))return false;
      if(i===1 && (x<165 || x+w>221 || s.y<89 || s.y>97))return false;
      if(s.dir!=="north" && (x<54 || x+w>211 || s.y<160 || s.y>214))return false;
      for(const b of floor.slice(i+1)) {
        const [l,t,u,v]=chairRect(b);
        if(x<l+u && l<x+w && y<t+v && t<y+h)return false;
      }
      if(i!==3 && !navigation(floor,s).length)return false;
    }
    return true;
  }
  function readOffice(){
    try {
      const p=JSON.parse(localStorage.getItem(homeKey));
      if(!validOffice(p,true))return initial();
      const i=p.units.indexOf("ceo");
      if(i!==3) {
        for(const field of ["units","styles","offset"])[p[field][3],p[field][i]]=[p[field][i],p[field][3]];
        for(const k in p.pinned)if(p.pinned[k]===3)p.pinned[k]=i;else if(p.pinned[k]===i)p.pinned[k]=3;
      }
      if(!validOffice(p)){
        const wanted=p.offset;p.offset=units.map(()=>[0,0]);
        for(let n=0;n<6;n++)for(let axis=0;axis<2;axis++) {
          const delta=Math.sign(wanted[n][axis])*4;
          for(let j=0;j<Math.abs(wanted[n][axis]);j+=4){
            p.offset[n][axis]+=delta;
            if(!validOffice(p)){p.offset[n][axis]-=delta;break;}
          }
        }
      }
      if(validOffice(p))return {links:{},...p};
    }catch{}
    return initial();
  }
  let office=readOffice();
  function setFloor(plan){
    geo(plan).forEach((s,i)=>Object.assign(workstations[i],s,{unit:plan.units[i],index:i}));
  }
  const reverseDir=d=>({east:"west",west:"east",north:"south",south:"north"})[d];


  const copyPlan=p=>structuredClone(p);
  function startDecorating(A) {
    M.edit={draft:copyPlan(office),history:new Edits(),tab:"room",selected:0,who:null,decor:0,notice:"",reset:false};
    A.rerender();
  }
  function arrange(A,m,root) {
    const {h}=A,e=M.edit,history=e.history;
    let staff;
    const keyOf=s=>s.chief?"ceo":s.staffId;
    const description=s=>s.chief?"CEO 统筹":personTitle(A,s);
    const tag=(i,d=e.draft)=>(i+1)+" 号 · "+unitNames[d.units[i]];
    const same=(s,i)=>canSit(s,e.draft.units[i]);
    const resolve=s=>s.temporary?-1:s.index;
    const here=i=>staff.find(s=>resolve(s)===i);
    function projectDraft(){
      const model=staffing(A,m,e.draft);
      staff=model.staff;
      for(const s of staff) s.keys=new Set(s.all.map(c=>c.id));
      if(m.portfolio.length)staff.unshift({n:84,chief:true,person:true,index:e.draft.units.indexOf("ceo"),c:m.portfolio[0]});
    }
    const box=h("section",{class:"mx-builder","aria-label":"布置办公室",on:{keydown:ev=>{
      if(ev.key==="Escape"){ev.preventDefault();cancel();} ev.stopPropagation();
    }}});
    root.classList.add("arranging");root.append(box);
    const cancel=()=>{ M.edit=null; A.rerender(); };
    const save=()=>{
      if(!validOffice(e.draft))return paint("桌椅重叠或通道受阻，请调整后保存。");
      try{localStorage.setItem(homeKey,JSON.stringify(e.draft));}
      catch{return paint("浏览器未能保存。当前更改仍在草稿中。");}
      office=copyPlan(e.draft);setFloor(office);
      M.edit=null;M.trip=null;M.nextWalk=M.frame+52;if(["units","offset","decor","people","styles","pinned","links"].every(k=>JSON.stringify(office[k])===JSON.stringify(initial()[k]))) {
        M.seatMemory=new Map();
        try{localStorage.removeItem(seatCache);}catch{}
      }
      M.camera={};M.zoom=1;
      A.rerender();
    };
    const change=(fn,note="尚未保存")=>{
      const next=copyPlan(e.draft);
      fn(next);
      if(!validOffice(next))return paint("此处与家具、墙体重叠或阻挡通道，请更换位置。");
      if(JSON.stringify(next)===JSON.stringify(e.draft))return paint("位置及设置未改变");
      history.pushUndo(e.draft);history.clearRedo();e.draft=next;
      e.reset=false;paint(note);
    };
    const back=()=>{
      const prev=history.popUndo();if(!prev)return;
      history.pushRedo(e.draft);e.draft=prev; e.reset=false;paint("已撤销，可重做");
    };
    const forward=()=>{
      const next=history.popRedo();if(!next)return;
      history.pushUndo(e.draft);e.draft=next; e.reset=false;paint("已重做");
    };
    function action(name,key,fn,more={}) {
      return h("button",{type:"button","data-viz":"plan-"+key,on:{click:fn},...more},name);
    }
    const choice=(name,key,items,value,fn)=>{
      const sel=h("select",{"aria-label":name,"data-viz":"plan-"+key,on:{change:ev=>fn(ev.target.value)}},
        items.map(([v,n])=>h("option",{value:String(v)},n)));
      sel.value=String(value);
      return h("label",{},name,sel);
    };
    const move=(i,dx,dy)=>change(d=>{
      d.offset[i][0]+=dx;d.offset[i][1]+=dy;
    });
    const swap=(i,j)=>{
      if(i===j)return;
      if(i===3 || j===3)return paint('CEO 座位保留在独立办公室，可微调桌椅。');
      e.selected=j;
      change(d=>{
        for(const key of ["units","styles"])[d[key][i],d[key][j]]=[d[key][j],d[key][i]];
        for(const id in d.pinned){
          if(d.pinned[id]===i)d.pinned[id]=j;
          else if(d.pinned[id]===j)d.pinned[id]=i;
        }
        for(const s of staff){
          const k=keyOf(s);
          if(!s.temporary && !s.loan && k!=="ceo" && d.pinned[k]==null && (s.index===i || s.index===j))d.pinned[k]=s.index===i?j:i;
        }
      },"已交换工区和座位，可继续移动桌椅");
    };
    function preview(){
      const d=e.draft;
      const art=h("canvas",{width:W,height:H,"aria-label":"工区预览。点选桌椅，或拖到另一个座位"});
      const p=painter(art);
      floorPlan(p,environment(),d);
      const seats=geo(d);
      const scene=h("div",{class:"mx-plan-scene"},art);
      for(const s of seats) {
        const i=s.index, staffAt=here(i);
        Object.assign(s,{person:!!staffAt,n:staffAt?.n??62,chief:staffAt?.chief,c:staffAt?.c,styleIndex:staffAt?.styleIndex,look:staffAt?.chief?d.people.ceo || d.styles[i] || {}:staffAt?.look || {},state:"editor"});
        chair(p,s,0,false);apparatus(p,s,0);
        actorLayer(p,s,sitting(s),30);chair(p,s,0,true);
        const north=s.dir==="north";
        const handle=action((i+1)+" "+unitNames[d.units[i]],"place-"+i,()=>{
          e.selected=i;
          if(e.tab==="look")e.who=staffAt?keyOf(staffAt):"future";
          paint("");
        },{class:"mx-place","aria-label":tag(i)+(staffAt?" · "+description(staffAt):" · 空座位"),"aria-pressed":String(e.selected===i)});
        handle.style.left=(north?s.x:s.dir==="east"?s.x-20:s.x+23)/W*100+"%";
        handle.style.top=(north?13:s.y-12)/H*100+"%";
        handle.style.setProperty("--ink",unitColors[d.units[i]]);
        scene.append(handle);
      }
      fore(p,0);
      const entry=ev=>{
        const b=art.getBoundingClientRect();
        return [(ev.clientX-b.left)/b.width*W,(ev.clientY-b.top)/b.height*H];
      };
      const find=([x,y])=>seats.findIndex(s=>inside(x,y,deskArea(s),2));
      let drag;
      art.addEventListener("pointerdown",ev=>{
        const point=entry(ev),i=find(point);
        if(i<0)return;
        drag={point,i};art.setPointerCapture(ev.pointerId);
      });
      art.addEventListener("pointermove",ev=>{
        if(!drag)return;
        const hover=find(entry(ev));
        scene.querySelectorAll(".mx-place").forEach((b,i)=>b.classList.toggle("drop",i===hover));
      });
      art.addEventListener("pointercancel",()=>{drag=null;});
      art.addEventListener("pointerup",ev=>{
        if(!drag)return;
        const {point,i}=drag;drag=null;
        const end=entry(ev), j=find(end);e.selected=i;
        if(e.tab==="look"){e.who=here(i)?keyOf(here(i)):"future";paint("");return;}
        if(j>=0 && i!==j){swap(i,j);return;}
        const delta=end.map((v,k)=>Math.round((v-point[k])/4)*4);
        if(delta.some(Boolean))move(i,...delta);else paint("");
      });
      return scene;
    }
    function placement(){
      const i=e.selected,d=e.draft;
      const select=choice("当前座位","seat",d.units.map((u,n)=>[n,tag(n)]),i,v=>{e.selected=Number(v);paint("");});
      const swaps=choice("交换至","swap",[["","选择座位…"],...d.units.flatMap((u,n)=>i===n || i===3 || n===3?[]:[[n,tag(n)]])],"",v=>{if(v!=="")swap(i,Number(v));});
      const unit=choice("座位归属","unit",Object.entries(unitNames).filter(([k])=>k!=="ceo" || d.units[i]==="ceo").map(([k,v])=>[k,v]),d.units[i],v=>{
        if(d.units[i]==="ceo")return;
        change(q=>{q.units[i]=v;},"仅调整该座位的归属。优先使用本部门座位和机动座位，其次为空座位或临时座位。");
      });
      unit.querySelector("select").disabled=d.units[i]==="ceo";
      const j=e.decor;
      const moving=h("div",{class:"mx-plan-line"},
        [[-4,0,"←"],[0,-4,"↑"],[0,4,"↓"],[4,0,"→"]].map(([x,y,mark],n)=>action(mark,"nudge-"+n,()=>move(i,x,y),{"aria-label":["向左移动","向上移动","向下移动","向右移动"][n]})),
        action("对齐","align",()=>change(p=>p.offset[i]=[0,0])));
      return [h("h3",{},"桌椅与工区"),select,unit,swaps,moving,
        h("p",{},"同部门可占多个座位，机动座位供各组共用。拖动桌椅可交换位置，CEO 使用独立办公室。"),
        h("h3",{},"装饰"),choice("摆放位置","spot",["西侧矮柜","中岛后排左桌","左窗台","右窗台","咖啡机边","东侧书柜"].map((n,k)=>[k,n]),j,v=>{e.decor=Number(v);paint("");}),
        h("div",{class:"mx-plan-line"},decorNames.map((n,k)=>action(n,"deco-"+k,()=>change(p=>p.decor[j]=k),{"aria-pressed":String(k===d.decor[j])})))];
    }
    function links(){
      const items=m.linkable.map(c=>{
        const key=taskTag(c), unit=A.deptOf(c._dept).name;
        const values=[["0","按部门合并显示"],...Array.from({length:12},(_,j)=>[String(j+1),unit+" · 本机 "+bucketName(j+1)])];
        return choice(A.displayTitle(c),"link-"+key,values,String(e.draft.links[key] || 0),v=>{
          change(q=>{if(v==="0")delete q.links[key];else q.links[key]=Number(v);},"预览已更新。本机分组可在“员工造型”中单独设置。");
        });
      });
      const extra=staff.filter(s=>s.temporary).length;
      return [h("h3",{},"本机分组"),h("p",{},"仅列有执行记录、身份未明的任务。同部门选相同字母合并显示，选不同字母分开显示。仅作本机标记，不确认人数，也不改变派工。"),
        extra?h("p",{},"另有 "+extra+" 组，前两组在原场景设临时座位，全部可在清单查看。"):null,
        items.length?h("div",{class:"mx-links"},items):h("p",{},"暂无可分组的任务。")].filter(Boolean);
    }
    function appearance(){
      const d=e.draft;
      const actor=staff.find(a=>keyOf(a)===e.who);
      const i=actor?resolve(actor):e.selected;
      if(i>=0)e.selected=i;
      const id=actor?keyOf(actor):null;
      const n=actor?.n??(i+73);
      const source=actor?.chief?d.people.ceo || d.styles[i]:actor?actor.look:d.styles[i];
      const look={cut:actor?.styleIndex??(actor?.chief?7:n%15),...source};
      const controls=choice("人物","person",[["future","新员工预设 · 尚未入座"],...staff.map(s=>[keyOf(s),description(s)])],id || "future",v=>{e.who=v;paint("");});
      const view=h("canvas",{class:"mx-fit",width:102,height:52,"aria-label":"正面、侧面、背面造型预览"});
      const p=painter(view);
      for(const [j,dir] of ["south","east","north"].entries())human(p,{n,look,person:true,state:"editor"},{...sitting({x:17+j*34,y:46,dir}),stand:1},31);
      const set=(k,v)=>change(q=>{
        const style={...look,[k]:v};
        if(id)q.people[id]=style;else q.styles[i]=style;
      });
      const tones=(name,k,pos)=>h("div",{class:"mx-plan-line"},h("span",{},name),
        palettes.map((a,j)=>{
          const b=action("","tone-"+k+j,()=>set(k,j),{class:"mx-swatch","aria-pressed":String(look[k]===j),"aria-label":name+" "+(j+1)});
          b.style.setProperty("--swatch",a[pos]);return b;
        }));
      const seatOptions=d.units.flatMap((u,j)=>!actor || same(actor,j)?[[j,tag(j)]]:[]);
      if(actor?.temporary || actor?.loan)seatOptions.unshift([i,actor.listOnly?"仅在任务清单":actor.loan?tag(i)+"（借用）":"临时座位 "+(actor.slot-5)]);
      const seat=choice(actor?"固定座位":"预设座位","pin",seatOptions,i,v=>{
        const to=Number(v);if(to<0 || actor?.loan && to===i)return;e.selected=to;
        if(!actor)return paint("");
        change(q=>{
          const other=here(to);
          if(i>=0 && other && keyOf(other)!==id && same(other,i))q.pinned[keyOf(other)]=i;
          for(const k in q.pinned)if(q.pinned[k]===to)delete q.pinned[k];
          q.pinned[id]=to;
        });
      });
      return [controls,view,seat,
        id && i>=0 && !actor.chief && !actor.loan?action("固定到当前座位","lock",()=>change(q=>{
          for(const k in q.pinned)if(q.pinned[k]===i)delete q.pinned[k];
          q.pinned[id]=i;
        }),{"aria-pressed":String(d.pinned[id]===i)}):null,
        choice("发型","hair",names.map((name,k)=>[k,name]),look.cut,v=>set("cut",Number(v))),
        tones("发色","hair",0),tones("服装","coat",2),
        action("还原造型","clear",()=>change(q=>{if(id){delete q.people[id];if(actor.legacy)delete q.people[actor.legacy];}else q.styles[i]=null;})),
        h("p",{},id?"外形跟随执行人或分组。可固定到同部门座位或机动座位，借用座位和临时座位按需分配。":"预设应用于该座位上沿用默认造型的人员，不会创建人员或任务。")];
    }
    function paint(note){
      const focus=document.activeElement?.dataset?.viz;
      e.notice=note || "";
      projectDraft();
      const body=e.tab==="room"?placement():e.tab==="links"?links():appearance();
      const header=h("div",{class:"mx-plan-line mx-plan-head"},h("strong",{},"布置办公室"),
        action("工区","room",()=>{e.tab="room";paint("");},{"aria-pressed":String(e.tab==="room")}),
        action("本机分组","links",()=>{e.tab="links";paint("");},{"aria-pressed":String(e.tab==="links")}),
        action("员工造型","look",()=>{e.tab="look";if(e.who===null)e.who=here(e.selected)?keyOf(here(e.selected)):"future";paint("");},{"aria-pressed":String(e.tab==="look")}),
        action("撤销","undo",back,{disabled:!history.undoStack.length}),action("重做","redo",forward,{disabled:!history.redoStack.length}),
        action("恢复默认","reset",()=>{e.reset=true;paint("");}),action("取消","cancel",cancel),action("保存到本机","save",save,{class:"mx-plan-save"}));
      const question=e.reset?h("div",{class:"mx-plan-line mx-confirm"},"将恢复默认工区、座位和外形，保存后生效。",
        action("保留现状","no",()=>{e.reset=false;paint("");}),
        action("确认恢复","yes",()=>{e.reset=false;change(d=>Object.assign(d,initial()),"已还原草稿，请保存或撤销");})):null;
      const noteBox=h("div",{class:"mx-plan-message",role:"status"},e.notice || "仅影响本机显示，不改变任务和派工。");
      box.replaceChildren(header,...question?[question]:[],h("div",{class:"mx-plan-main"},h("div",{},preview(),noteBox),h("div",{class:"mx-plan-options"},body)));
      if(focus)box.querySelector('[data-viz="'+CSS.escape(focus)+'"]')?.focus({preventScroll:true});
    }
    paint(e.notice);
  }


  // The portrait and the scene actor share one local work list.
  const memberKey=s=>s.chief?"ceo":s.staffId;
  function showStack(A,m,member) {
    const token=memberKey(member);
    const same=M.stack===token;
    const cards=member.cards;
    const target=cards.includes(m.focus)?m.focus:cards.find(c=>waiting(A,c)) || cards.find(c=>c._list!=="done") || cards[0];
    if(target && !same)peek(A,target,"stack",token);
    else if(m.focus)peek(A,m.focus,"stack",same?null:token);
    else {M.stack=same?null:token;A.rerender();}
  }
  // The card behind a portrait: who it is, which department, who does the work according to the
  // record, and everything they have in hand. It takes the place of the shelf until it is closed.
  function portfolio(A,m,root,left) {
    if(!M.stack)return;
    const {h}=A;
    const s=M.stack==="ceo"?m.chief:m.seats.find(x=>x.person && x.staffId===M.stack);
    const list=s?.cards;
    if(!list?.length){M.stack=null;return;}
    const known=facts(A,s),who=s.nick || staffName(A,s);
    const drawn=known.who==="记录未注明"?"昵称与形象由页面生成。记录未注明执行人。":"昵称与形象由页面生成。";
    const fact=(name,value,title)=>value?h("span",{class:"mx-fact",title:title || null},h("i",{},name),value):null;
    // A yellow name tag, or somebody at another department's desk: say why instead of leaving it a riddle.
    const seat=traveller(s)?["临时座位","加入时固定座位已满，因此增设座位。黄色名牌表示临时座位。"]:
      s.loan?["借用"+A.deptOf(office.units[s.index]).name,"本部门座位已满，暂用空闲座位。"]:[];
    const back=m.asks.length && !M.immersion?"返回待答复 "+m.asks.length+" 件":"收起";
    const header=h("div",{class:"mx-workhead mx-facts"},faceTile(A,s),h("strong",{},who),
      fact("部门",known.dept),fact("执行人",known.who,drawn),fact("程序",known.engine),fact("座位",...seat),
      button(A,"work-close",back,()=>peek(A,m.focus),back,A.icon("i-x","sm")));
    const entries=h("div",{class:"mx-workrows",tabindex:0,"aria-label":who+"负责的任务"});
    const section=h("section",{class:"mx-workbook","aria-label":who},header,entries);
    if(s.chief && s.asks.some(c=>!ownedByCeo(A,c)))entries.append(h("p",{class:"mx-aside"},"部分问题尚未分配部门，暂列于"+who+"名下。"));
    const keys=new Set(list.map(c=>c.key));
    for(const row of root.querySelectorAll(".iso-task[data-key]")){
      row.classList.toggle("mx-associated",keys.has(row.dataset.key));
    }
    const item=c=>{
      const state=lineInfo(A,c), ask=waiting(A,c);
      const title=A.displayTitle(c);
      const pick=button(A,"work-select-"+c.key,"查看 · "+title,()=>{
        const pos=entries.scrollTop;
        M.historyOpen=!!entries.querySelector("details[open]");
        peek(A,c,"stack",M.stack);
        const next=document.querySelector(".mx-workrows");
        if(next)next.scrollTop=pos;
      },h("span",{},title),h("small",{},state.now+(came(A,c)?"："+came(A,c).text:"")));
      pick.setAttribute("aria-pressed",String(m.focus===c));
      return h("div",{class:"mx-workitem mx-"+state.s,"data-work":c.key,"data-intent":ask?c._action || null:null},pick,
        h("a",{...keyAttrs(A,c,"work-open-"),"aria-label":"查看详情 · "+title},"详情"),
        ask?replyLink(A,c,c._action==="supply"?"补充":"答复","mx-work-answer","work-reply-"):null);
    };
    const current=list.filter(c=>c._list!=="done").sort((a,b)=>Number(waiting(A,b))-Number(waiting(A,a)));
    const done=list.filter(c=>c._list==="done");
    if(!list.length)entries.append(h("p",{},"当前范围内无此类任务。"));
    entries.append(...current.map(item));
    if(done.length && current.length)entries.append(h("details",{},h("summary",{},"已完成 · "+done.length),done.map(item)));
    else entries.append(...done.map(item));
    const historyGroup=entries.querySelector("details");
    if(historyGroup){
      historyGroup.open=!!M.historyOpen;
      historyGroup.addEventListener("toggle",()=>{if(historyGroup.isConnected)M.historyOpen=historyGroup.open;});
    }
    entries.addEventListener("scroll",()=>{if(entries.isConnected)M.workScroll=entries.scrollTop;});
    if(M.workScroll)requestAnimationFrame(()=>{if(entries.isConnected)entries.scrollTop=M.workScroll;});
    // The chosen one lies open beside the list, with its material one click away.
    if(list.includes(m.focus)) {
      const open=dock(A,m);
      open.classList.remove("mx-dock");open.classList.add("mx-opened");
      // What the head of the card says already is not said again below it.
      for(const el of open.querySelectorAll(".mx-meta > span:not(.mx-time)"))if([known.dept,known.engine].includes(el.textContent))el.remove();
      section.append(open);
      section.classList.toggle("single",list.length===1);
    }
    const wrap=h("div",{class:"mx-stack"},section);
    left.querySelector(".mx-dock").replaceWith(wrap);
  }
  // The shelf under the room: what waits for the person who reads this, always in the same place, also
  // while one of the questions is being read beside the room.
  const synced=A=>A.syncedAt?A.h("span",{class:"mx-synced"},A.timeEl(A.syncedAt.toISOString()),"更新"):null;
  // One card for one question, on the shelf under the room and in the column of the focused room.
  function taskCard(A,m,c,kind,top,line,more,given) {
    // A question that is gone from the record leads to its task, unless it is the one still open.
    const now=given && m.tasks.find(x=>x.id===given.task), open=A.S.route.key===c.key && !!m.read;
    // Once answered a card keeps its options, with the chosen one marked. So it keeps its height as well.
    const said=!waiting(A,c) && A.S.given.get(c.key),pick=said && window.MachAsk?.chosen(said.text);
    const {h}=A,s=rowSeat(A,m,now || c),q=waiting(A,c) || said?asked(A,c):null,time=given?A.timeEl(new Date(given.at).toISOString()):timeFor(A,c);
    if(time)time.textContent=time.textContent.replace(/^今天 (?=\d)/,"");
    return h("a",{...keyAttrs(A,c,"shelf-"),...(now && !open?{href:A.hrefFor(now.key)}:{}),class:"mx-card is-"+kind+(open?" cur":""),"data-intent":c._action || null,
      title:line+(line===A.displayTitle(c)?"":"\n"+A.displayTitle(c))},
      s?faceTile(A,s):tinyIcon(A,kind==="ask"?"ask":"file"),
      h("span",{class:"mx-card-top"},h("b",{title:why(A,c)},top),h("span",{},s?.nick || A.deptOf(c._dept).name),
        q?.options.length?h("em",{},said?pick?"已选 "+pick.id:"自拟答复":q.options.length+" 选 1"):null,time),
      h("span",{class:"mx-card-line"},line),
      q?.options.length?h("span",{class:"mx-card-opts"},q.options.map(o=>h("span",{class:said?pick?.id===o.id?"mine":"rest":null},h("i",{},o.id),o.label,o.note?h("small",{},o.note):null))):null,
      more?h("span",{class:"mx-card-more"},more):null);
  }
  function dueCards(A,m) {
    return m.due.map(({c,ask,given})=>{
      // Once something came of an answer the card says that, and names the question below it.
      const r=given?given.result:!ask && came(A,c),asked=given?.about || sayLine(A,c),line=r?r.text:asked,title=r?asked:A.displayTitle(c);
      const card=taskCard(A,m,c,ask?"ask":"sent",ask?label(A,c):given?given.word:mailStep(c),line,line===title?null:title,given);
      if(given?.news)card.dataset.news=given.news;
      if(given?.odd)card.classList.add("is-odd");
      if(r?.state==="failed")card.classList.add("is-bad");
      return card;
    });
  }
  function shelf(A,m) {
    const {h}=A,list=m.asks,n=m.due.length;
    const complete=A.complete,cutOff=!!A.S.fetchErr;
    const box=h("section",{class:"mx-dock mx-shelf","aria-label":"待答复事项"});
    const all=A.S.data.mine.filter(c=>waiting(A,c)).length,hidden=all-list.length;
    const elsewhere=hidden>0?h("a",{class:"mx-elsewhere",href:A.officeHref(null,"")},"筛选范围外另有 "+hidden+" 件待答复"):null;
    if(n) {
      const title=list.length?[h("b",{},String(list.length))," 件待答复"]:["已全部答复"];
      box.append(h("div",{class:"mx-shelf-h"},h("h2",{},title),
        h("span",{},cutOff?"当前无法连接，新事项暂不显示":!complete?"本次读取不完整，可能另有事项":list.length>1?"优先答复在前，其余按等待时长排序":list.length?"答复后任务即可继续":"处理结果见下方"),A.remind?.(),elsewhere,synced(A)));
      box.append(h("div",{class:"mx-cards"+(n===1?" roomy solo":n<=3?" roomy":n>6?" mx-tight":"")},dueCards(A,m)));
      return box;
    }
    const out=m.tasks.filter(c=>status(A,c)==="delivered").concat(m.tasks.filter(c=>c._list==="done")).slice(0,3);
    const idle=!m.tasks.length,nobody=!m.chief && !m.seats.some(s=>s.person && !s.rest);
    box.classList.add("quiet");
    box.append(h("div",{class:"mx-shelf-h"},h("h2",{},!complete?"本次读取不完整":cutOff?"上次同步时无待答复事项":"暂无待答复事项"),
      h("span",{},!complete?"暂时无法确认是否有待答复事项":cutOff?"当前无法连接，新事项暂不显示":out.length?(nobody?"暂无执行中的任务":"尚有未完成任务")+"，最近交付见下方":idle?"办公室暂无人员":nobody?"清单中的任务尚未开始":"尚有未完成任务"),elsewhere,synced(A)));
    // With nothing to answer there is time to read: what each of them says about its result.
    if(out.length)box.append(h("div",{class:"mx-cards roomy"},out.map(c=>{
      const card=taskCard(A,m,c,"out",label(A,c),A.displayTitle(c)," ");
      const tell=el=>{const g=A.gist(c);el?.replaceChildren(...(g?[h("i",{},g.by),g.text]:[lastLine(A,c) || ""]));};
      tell(card.querySelector(".mx-card-more"));
      if(canDesk(c) && !A.S.ctx.has(c.id))A.getContext(c.id).then(()=>tell(document.querySelector('.mx-shelf [data-viz="'+CSS.escape("shelf-"+c.key)+'"] .mx-card-more')));
      return card;
    })));
    else if(idle && complete && !cutOff)box.append(h("p",{class:"mx-hire"},"在左上角新建任务后，执行人员进入办公室。"));
    return box;
  }


  // The mounted reader is owned by the host. These two projections change only #view.
  function reviewState(A,content) {
    const key=A.S.route.key;
    const old=document.querySelector("#view > .mx");
    if(!old)M.review=null;
    let resume;
    if(!key) {
      if(M.review && old){
        const saved=M.review.before;
        if(saved && saved.scope===JSON.stringify([A.S.wd,A.stage,A.q])){
          resume=saved;
          M.camera=saved.camera;
          M.zoom=saved.zoom;
          M.stack=saved.stack;
          M.local=saved.local;
          M.preview=saved.local?.key || M.review.key || saved.preview;
          M.historyOpen=saved.historyOpen; M.workScroll=saved.workScroll;
        }
      }
      M.review=null;
      return {resume};
    }
    const prev=old?.querySelector(".mx-progress");
    if(!M.review) {
      M.review={key,show:false,filter:"",offset:0,strip:0,changed:true,
        before:old?{scope:M.last,top:content.scrollTop,panel:prev?.scrollTop || 0,
          camera:{...M.camera},zoom:M.zoom,preview:M.preview,stack:M.stack,local:M.local,
          historyOpen:M.historyOpen,workScroll:M.workScroll}:null};
      M.stack=null; M.local=null;
    }else{
      if(old?.classList.contains("mx-review")){
        M.review.offset=prev.scrollTop;
        M.review.strip=old.querySelector(".mx-persons")?.scrollLeft || 0;
      }
      if(M.review.key!==key){
        M.review.key=key;M.review.show=false;M.review.changed=true;
        M.local=null; M.stack=null;
      }
    }
    const active=!A.S.detailFolded;
    const list=active && !M.review.show;
    if(list && !M.immersion){M.local=null;M.stack=null;M.replay=null;}
    return {list,picture:active && !list};
  }
  function reviewSwitch(A){
    const open=M.review.show;
    const label=open?"返回清单":"查看办公室";
    const b=button(A,"review-switch",label,()=>{
      M.review.show=!open;
      M.stack=null;M.local=null;
      A.rerender();
    },A.icon(open?"i-overview":M.view==="room"?"i-product":"i-branch","sm"),label);
    b.className="mx-review-switch";
    return b;
  }
  function reviewList(A,m,v,content) {
    const {h}=A, state=M.review;
    const people=[m.chief,...m.seats.filter(x=>x.person).sort((a,b)=>a.slot-b.slot)].filter(Boolean);
    const cards=s=>s.chief?m.portfolio:s.cards;
    const choice=people.find(s=>memberKey(s)===state.filter);
    if(!choice)state.filter="";
    const tasks=choice?cards(choice):m.tasks;
    const selected=m.tasks.find(c=>c.key===A.S.route.key) || (A.S.route.key.startsWith("task:")?A.cardForTask(A.S.route.key.slice(5)):null);
    const shown={...m,review:true,tasks,focus:selected,asks:m.asks.filter(x=>tasks.includes(x))};
    const panel=queue(A,shown);
    const root=h("div",{class:"iso mx mx-review","data-mode":"review","data-view":M.view});
    const tools=h("section",{class:"mx-review-tools","aria-label":"审核筛选"});
    const header=panel.querySelector(".ip-h");
    const stage=header.querySelector("select");
    header.querySelector("h2").textContent="任务清单";
    header.insertBefore(departmentPicker(A),stage);
    header.append(reviewSwitch(A));
    tools.append(header);
    const peopleBar=h("div",{class:"mx-persons",role:"group","aria-label":"按人员或部门筛选"});
    const filter=id=>{
      state.filter=state.filter===id?"":id;
      state.reset=true;A.rerender();
    };
    const all=button(A,"review-clear","清除人员筛选",()=>filter(""),"全部");
    all.setAttribute("aria-pressed",String(!choice));peopleBar.append(all);
    for(const s of people){
      const key=memberKey(s),proxy=s.kind==="proxy";
      const brief=s.chief?"CEO":proxy?A.deptOf(s.dept).name+"合并显示":s.caption;
      const b=button(A,"review-person-"+key,staffName(A,s)+" · "+cards(s).length+" 件",
        ()=>filter(key),faceTile(A,s),h("span",{},brief),h("small",{},String(cards(s).length)));
      b.dataset.kind=s.kind;b.setAttribute("aria-pressed",String(choice===s));
      if(cards(s).includes(selected))b.classList.add("is-reader");
      peopleBar.append(b);
    }
    if(people.length)tools.append(peopleBar);
    // Only a filter can hide what is open on the right. An answered question that has ended is not hidden.
    if(selected && !tasks.includes(selected))tools.append(h("p",{class:"mx-remark",role:"status"},"右侧事项不在筛选范围内"));
    root.append(tools,panel);v.append(root);
    return ()=>()=>{
      const target=panel.querySelector(".iso-task.cur");
      peopleBar.scrollLeft=state.strip;
      panel.scrollTop=state.reset?0:state.offset;
      if(target && state.changed){
        const b=target.getBoundingClientRect(),p=panel.getBoundingClientRect();
        if(b.bottom>p.bottom || b.top<p.top+28)panel.scrollTop+=b.top-p.top-Math.round(p.height*.35);
      }
      state.changed=false;state.reset=false;
      content.scrollTop=0;
    };
  }


  // The focused room is a local layout, never a browser full-screen request.
  // The real reader and the same staged reply stay under the host's control.
  function changeRoom(A,enter){
    const host=document.getElementById("content"),prev=host.querySelector(".mx-progress");
    const before=M.immersion;
    M.wantFocus=enter;keepMood();
    if(enter){
      M.immersion={zoom:M.zoom,camera:{...M.camera},scope:M.last,top:host.scrollTop,panel:prev?.scrollTop||0};
      M.zoom=1;M.camera={};
    }else{
      M.immersion=null;
      if(before && before.scope===M.last){M.zoom=before.zoom;M.camera=before.camera;}
    }
    A.rerender();
    const current=host.querySelector(".mx-progress");
    host.scrollTop=enter?0:before?.top||0;
    if(current)current.scrollTop=enter?0:before?.panel||0;
    host.querySelector('[data-viz="immerse"],[data-viz="review-switch"]')?.focus({preventScroll:true});
  }
  function focusButton(A,on){
    const el=button(A,"immerse",on?"退出专注办公室 · Esc":"专注办公室",()=>changeRoom(A,!on),
      on?A.icon("i-chev-l","sm"):A.h("span",{class:"mx-expand","aria-hidden":"true"}),on?"退出专注":"专注办公室");
    el.className="mx-immerse";el.setAttribute("aria-pressed",String(on));return el;
  }
  function setUpTheatre(A,m,root,left,panel,bar){
    const {h}=A;
    const controls=bar.querySelector(".mx-controls");
    controls.querySelector('[data-viz="zoom"]')?.remove();
    const scope=[A.S.wd?A.deptOf(A.S.wd).name:"全部部门",A.stage?A.STAGES.find(x=>x.id===A.stage)?.label:"",A.q?"搜索 · "+A.q:""].filter(Boolean).join(" · ");
    const reading=root.classList.contains("mx-reading");
    // What waits heads the column beside the room, so nothing has to be filtered to find it.
    bar.replaceChildren(...[focusButton(A,true),h("span",{class:"mx-scope",title:scope},scope),bar.querySelector(".mx-replay"),controls].filter(Boolean));
    const sidebar=left.querySelector(".mx-stack,.mx-dock");
    // A shorter rail on tablets leaves enough space for the focused card
    // below the room. Reuse the same DOM and scroll positions on resize.
    const portrait=matchMedia("(min-width:920px) and (max-aspect-ratio:3/2)");
    const dock=()=>{
      if(!sidebar)return;
      const below=portrait.matches&&!reading;
      root.classList.toggle("mx-under",below);
      if(below)left.append(sidebar);else panel.prepend(sidebar);
    };
    dock();
    portrait.addEventListener("change",dock);
    if(reading && !m.flow && !M.stack && !localEvidence(m.focus) && (!M.local || M.local.key===A.S.route.key))sidebar?.remove();
    if(reading && !M.stack)panel.dataset.reading="true";

    const close=e=>{
      if(e.defaultPrevented||!root.isConnected||!root.contains(e.target)&&e.target!==document.body||
        document.documentElement.classList.contains("wd-lock")||document.querySelector("dialog[open]")||
        e.target.closest("textarea,input,select,[contenteditable=true]"))return;
      const search=e.key==="/"||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k");
      // With a question open, Esc closes the question first.
      if(e.key==="Escape"&&(reading || A.S.route.key && !A.S.detailFolded))return;
      if(e.key==="Escape"||search){
        if(!search){e.preventDefault();e.stopPropagation();}
        changeRoom(A,false);
      }
    };
    document.addEventListener("keydown",close,true);
    return ()=>{document.removeEventListener("keydown",close,true);portrait.removeEventListener("change",dock);};
  }


  function departmentPicker(A) {
    const {h}=A;
    const depts=A.activeDepts();
    if(A.S.wd && !depts.some(d=>d.id===A.S.wd))depts.push(A.deptOf(A.S.wd));
    const sel=h("select",{class:"mx-department","aria-label":"按部门筛选","data-viz":"department",on:{change:e=>A.go(A.officeHref(e.target.value || null))}},
      h("option",{value:""},"全部部门"),depts.map(d=>h("option",{value:d.id},unitNames[d.id] || d.name)));
    sel.value=A.S.wd || "";
    return sel;
  }
  // A label that changes keeps the room its longest wording needs, so its neighbours never shift.
  const slot=(A,text,widest)=>A.h("span",{class:"mx-slot","data-fit":widest},text);
  const moodText=time=>(M.weather==="rain"?"雨":"晴")+" · "+({day:"白天",night:"夜间"}[M.lightMode] || time);
  // What is set once and then left alone sits in a small menu. A choice says what it gives, and the
  // one in force is marked, so nobody has to guess whether a word is a state or a switch.
  function menu(A,key,title,face,build) {
    const {h}=A,open=M.menu===key;
    const b=button(A,key,title,()=>{M.menu=M.menu===key?null:key;A.rerender();},face,A.icon("i-chev-d","sm"));
    b.className="mx-menu-b";b.setAttribute("aria-expanded",String(open));
    return h("div",{class:"mx-menu"},b,open?h("div",{class:"mx-pop",role:"group","aria-label":title},build()):null);
  }
  function pick(A,name,key,options,now,set) {
    return A.h("div",{class:"mx-pick",role:"group","aria-label":name},A.h("span",{},name),options.map(([v,text,off])=>{
      const b=button(A,key+"-"+v,name+"："+text,()=>{set(v);A.rerender();},text);
      b.setAttribute("aria-pressed",String(v===now));b.disabled=!!off;
      return b;
    }));
  }
  // The same buttons stand in the same places during a replay. Only their wording or state changes.
  function toolbar(A,m) {
    const { h,icon }=A;
    const tabs=h("div",{class:"mx-toggle",role:"group","aria-label":"可视化模式"});
    for(const [v,name,ic] of [["room","3D 办公室","i-product"],["flow","2D 工作流","i-branch"]]) {
      const tab=button(A,"view-"+v,name,()=>{
        if(M.view===v) return;
        M.view=v; M.ceoOpen=false; A.setView(v);
        try { localStorage.setItem("mach.visual",v); } catch {}
        A.rerender();
      },icon(ic,"sm"),name);
      tab.setAttribute("aria-pressed",String(M.view===v)); tabs.append(tab);
    }
    const bar=h("div",{class:"mx-toolbar"},tabs,departmentPicker(A));
    if(m.picture)bar.prepend(reviewSwitch(A));
    if(!m.picture && m.flows.length) {
      const replayButton=button(A,"replay",m.flow?"返回当前工作":"查看历史交接过程",()=>{
        let index=m.flows.findIndex(f=>f.kind==="received");
        replay(A,m.flow?null:Math.max(0,index));
      },icon(m.flow?"i-chev-l":"i-timeline","sm"),m.flow?"返回当前":"交接回放");
      replayButton.className="mx-replay"; replayButton.setAttribute("aria-pressed",String(!!m.flow));
      bar.append(replayButton);
    }
    if(!m.picture && m.focus && M.view==="room")bar.append(focusButton(A,false));
    const controls=h("div",{class:"mx-controls"});
    if(M.view==="room") {
      controls.append(menu(A,"mood","天气与动画",slot(A,moodText("00:00"),"晴 · 00:00"),()=>[
        pick(A,"天气","weather",[["clear","晴"],["rain","雨"]],M.weather,v=>{M.weather=v;keepMood();}),
        pick(A,"光线","light",[["auto","跟随时间"],["day","白天"],["night","夜间"]],M.lightMode,v=>{M.lightMode=v;keepMood();}),
        pick(A,"人与猫","motion",[["on","播放",reduced.matches],["off",reduced.matches?"暂停（跟随系统）":"暂停"]],stopped()?"off":"on",v=>{M.paused=v==="off";})]));
      if(!m.picture)controls.append(menu(A,"more","布置与缩放",slot(A,"布置","布置"),()=>[
        button(A,"decorate","调整座位与形象，仅影响本机显示",()=>{M.menu=null;M.replay=null;startDecorating(A);},"布置办公室"),
        button(A,"zoom",M.zoom===1?"放大后可拖动查看":"恢复完整显示",()=>{M.menu=null;M.zoom=M.zoom===1?1.55:1;M.camera={};A.rerender();},M.zoom===1?"放大查看":"显示全景")]));
    } else {
      const pause=button(A,"pause",reduced.matches?"系统设置了减弱动效":M.paused?"播放动画":"暂停动画",()=>{
        M.paused=!M.paused; A.rerender();
      },slot(A,M.paused || reduced.matches?"播放动画":"暂停动画","暂停动画"));
      pause.disabled=reduced.matches;
      controls.append(pause);
    }
    bar.append(controls);
    return bar;
  }
  function render(v,A) {
    M.dispose?.();
    // What somebody has scrolled to under the room stays there when the data comes in again.
    const below=".iso-left > :is(.mx-shelf,.mx-archive)", held=document.querySelector("#view "+below);
    const spot=held?.scrollTop?{scope:M.last,kind:held.className,words:held.classList.contains("mx-archive") && held.textContent,top:held.scrollTop}:null;
    if(A.S.officeView)M.view=A.S.officeView;
    const originalTitle=A.displayTitle;
    // Only this visualization gets compact titles. A.question still returns
    // the untouched wording used by the host detail and reply target.
    A={...A,displayTitle:c=>topic(originalTitle(c))};
    const view=document.getElementById("view"), content=document.getElementById("content"), app=document.getElementById("app");
    // The room never makes way for a question. From this width on the question lies over the list
    // beside the room, so nothing in the picture moves when it opens, changes or closes.
    const inRoom=M.view==="room", roomy=matchMedia("(min-width:950px)"), besides=()=>inRoom && !M.edit && roomy.matches;
    app.classList.toggle("room-stays",besides());
    if(!inRoom)M.immersion=null;
    else if(M.wantFocus && !M.immersion && !M.edit)M.immersion={zoom:1,camera:{},scope:null,top:0,panel:0};
    if(inRoom)M.review=null;
    const state=inRoom?{}:reviewState(A,content), {resume}=state;
    const {h,icon}=A,m=project(A);
    const theatre=!!(M.immersion && !M.edit && inRoom && m.focus);
    const reading=theatre && !besides() && !!A.S.route.key && !A.S.detailFolded;
    const picture=!theatre && !!state.picture;
    if(state.list && !theatre)return reviewList(A,m,v,content);
    m.picture=picture;
    if(picture){
      // The visible rows are temporarily replaced by the scene. Preserve
      // the reader's next/previous queue, including a person filter.
      const person=[m.chief,...m.seats].find(s=>s?.person && memberKey(s)===M.review.filter);
      const rows=person?person.chief?m.portfolio:person.cards:m.tasks;
      const all=A.stage==="done" || M.sections.has(M.last+"archive");
      A.S.visible.push(...rows.filter(c=>all||c._list!=="done").map(c=>c.key));
    }
    const fits=()=>theatre?matchMedia(reading?"(min-width:761px)":"(min-width:920px)").matches:inRoom && content.offsetWidth>=925;
    const wide=fits();
    const root=h("div",{class:"iso mx"+(theatre?" mx-theatre":"")+(reading?" mx-reading":"")+(picture?" mx-review-picture":"")+(wide?" wide":"")+(m.flow?" mx-history":""),"data-mode":M.view,"data-motion":stopped()?"off":"on"});
    const left=h("section",{class:"iso-left","aria-label":m.flow?"交接回放":"当前工作可视化"});
    const bar=toolbar(A,m);
    const stage=h("div",{class:"mx-stage"});
    left.append(bar);

    let room;
    // A replay takes the place of the shelf only. The list beside the room stays what it was.
    const aside=inRoom && !theatre && A.stage!=="me" && (!!m.focus || !(A.S.wd || A.stage || A.q)), shelved=aside && !m.flow;
    const panel=picture?h("section",{class:"iso-panel",hidden:true}):queue(A,m,aside,theatre);
    if(!picture && M.view==="flow") bar.insertBefore(panel.querySelector(".ip-h"),bar.querySelector(".mx-controls"));
    if(m.focus || m.flow) {
      if(m.flow && M.view!=="room") left.append(ribbon(A,m.flow));
      if(M.view==="room") {
        left.append(stage);
        room=renderRoom(A,m,stage);
        const legend=h("div",{class:"iso-legend"},room.filmBar,h("span",{class:"sr"},m.flow?"依据记录补录的交接，动画仅作演示":"人物与昵称由页面生成，动作仅作演示，不代表实际人数"),
          m.flow || theatre?synced(A):null);
        const standing=m.flow?0:m.seats.filter(s=>s.person && s.listOnly).length;
        if(standing)legend.append(h("span",{class:"mx-capacity"},"座位已满，另有 "+standing+" 位仅列于清单"));
        // In the focused room this strip and the room share one height: two rows of portraits keep their place.
        if(m.flow && theatre && wide && M.strip?.width===innerWidth)legend.style.minHeight=M.strip.height+"px";
        left.append(legend,m.flow?historyDock(A,m):theatre?h("div",{class:"mx-dock",hidden:true}):shelf(A,m));
      } else {
        const detail=h("section",{class:"mx-journey"});
        diagram(A,m,stage);
        detail.append(stage);
        if(!picture)detail.append(m.flow?historyDock(A,m):dock(A,m));
        if(m.flow || picture)left.append(detail);
        else {
          const journey=h("span",{class:"mx-trip"},m.journey.map(([tag,text],i)=>[
            i?icon("i-chev-r","sm"):null,
            h("span",{class:i===1?"here":"",title:text},h("small",{},tag),h("b",{},text))
          ]));
          const tail=h("details",{class:"mx-route",open:!!A.S.route.key || M.sections.has("steps"),on:{toggle:e=>{
            if(!e.target.isConnected)return;
            if(e.target.open)M.sections.add("steps");else M.sections.delete("steps");
          }}},h("summary",{"data-viz":"steps",on:{keydown:e=>{if(e.key==="Enter")e.stopPropagation();}}},h("span",{class:"mx-origin",title:shortTitle(A,m.focus)},icon("i-branch"),h("b",{},shortTitle(A,m.focus))),journey,icon("i-chev-d","sm")),detail);
          const summary=tail.querySelector("summary");
          summary.insertBefore(h("span",{class:"mx-route-label"},"收起流转"),summary.lastElementChild);
          if(M.local?.key===m.focus.key) {
            const selected=panel.querySelector(".iso-task.cur");
            const note=detailLine(A,m.focus);
            const expand=button(A,"locate-steps","查看所选工作的流转",()=>{
              tail.open=true;M.sections.add("steps");
              summary.focus({preventScroll:true});summary.scrollIntoView({block:"nearest"});
            },h("span",{},note || A.displayTitle(m.focus)),h("b",{},"查看流转"),icon("i-chev-r","sm"));
            expand.className="mx-follow";
            selected?.append(expand);
          }
          const tools=h("div",{class:"mx-about"});
          panel.prepend(tail);
          tools.append(...panel.querySelectorAll(":scope > .ip-co"));
          panel.append(tools);
        }
      }
    } else if(M.view==="room") {
      // Keep the actual room and its settings available. No occupants,
      // live monitors or question links are synthesized for empty results.
      left.append(stage);
      room=renderRoom(A,m,stage);
      if(shelved)left.append(shelf(A,m));
      else left.append(h("div",{class:"mx-vacant"},tinyIcon(A,"tray"),h("span",{},!A.complete || A.S.fetchErr?"本次读取不完整，无法确认工位是否有人。":
        A.q?"未找到，请更换关键词。":"当前范围内无任务。"),
        (A.S.wd||A.stage)?h("a",{href:A.officeHref(null,"")},"查看全部部门"):null));
    }
    root.append(left,panel);
    if(m.focus && !m.flow && !picture && !inRoom) bindSelection(A,m,root);
    if(room && !m.flow && m.focus) {connectRoom(A,m,root,room);portfolio(A,m,root,left);}
    if(inRoom)keepCard();
    if(M.edit && M.view==="room" && !m.flow)arrange(A,m,root);
    const endImmersion=theatre?setUpTheatre(A,m,root,left,panel,bar):null;
    // Remarks lie over the picture. They come and go without moving the room.
    const remark=m.outside?["该事项不在筛选范围内，办公室未显示对应人员",h("a",{href:A.officeHref(null,"")},"查看全部")]:
      inRoom && !A.S.fetchErr && (A.notice || !A.complete)?["本次读取不完整，人员可能显示不全",h("button",{type:"button","data-act":"refresh"},"重新读取")]:null;
    if(remark)bar.append(h("p",{class:"mx-remark",role:"status"},remark));
    if(!inRoom && A.notice)v.append(A.notice);
    v.append(root);
    return ()=>{
      let timer=null, disposed=false, frame=0,clockTimer;
      const refreshClock=()=>{
        clearTimeout(clockTimer);
        if(disposed || document.hidden || !room)return;
        room.syncTime();
        clockTimer=setTimeout(refreshClock,60030-Date.now()%60000);
      };
      const live=()=>!disposed && root.isConnected;
      const layout=()=>{
        if(!live()) return dispose();
        if(app.classList.contains("room-stays")!==besides()){A.rerender();return;}
        if(root.classList.contains("wide")!==fits()) {
          root.classList.toggle("wide",fits());
          A.syncPanels?.();
        }
        // The reader covers exactly the column beside the room.
        if(inRoom && root.classList.contains("wide") && panel.offsetWidth)app.style.setProperty("--read-x",Math.round(panel.getBoundingClientRect().left)+"px");
        room?.layout();
      };
      // Never replace the tree or synchronously resize an observed element
      // inside its ResizeObserver callback. Dock height is not a width input.
      const ro=new ResizeObserver(()=>{
        if(!frame)frame=requestAnimationFrame(()=>{frame=0;layout();});
      });
      const redraw=()=>{if(live()) A.rerender();};
      // A menu closes on the next click elsewhere, or with Esc.
      const shut=e=>{
        if(!M.menu || !live())return;
        if(e.type==="keydown"){if(e.key!=="Escape")return;e.preventDefault();e.stopPropagation();}
        else if(e.target.closest?.(".mx-menu"))return;
        M.menu=null;
        root.querySelector(".mx-pop")?.remove();
        root.querySelector(".mx-menu-b[aria-expanded=true]")?.setAttribute("aria-expanded","false");
      };
      document.addEventListener("pointerdown",shut,true);
      document.addEventListener("keydown",shut,true);
      function dispose() {
        disposed=true;endImmersion?.();clearTimeout(clockTimer);
        document.removeEventListener("pointerdown",shut,true);
        document.removeEventListener("keydown",shut,true);
        document.removeEventListener("visibilitychange",refreshClock);
        window.removeEventListener("pageshow",refreshClock);
        window.removeEventListener("focus",refreshClock);
        ro.disconnect(); cancelAnimationFrame(frame); clearInterval(timer); reduced.removeEventListener("change",redraw);
        if(M.dispose===dispose) M.dispose=null;
      }
      M.dispose=dispose;
      reduced.addEventListener("change",redraw);
      ro.observe(content); if(room)ro.observe(root.querySelector(".mx-camera"));
      if(room){
        document.addEventListener("visibilitychange",refreshClock);
        window.addEventListener("pageshow",refreshClock);
        window.addEventListener("focus",refreshClock);
        refreshClock();
      }
      if(room && !stopped() && !M.edit) {
        timer=setInterval(()=>{
          if(!live()) return dispose();
          if(document.hidden || document.documentElement.classList.contains("wd-lock")) return;
          const bounds=stage.getBoundingClientRect();
          if(bounds.bottom<0 || bounds.top>innerHeight) return;
          if(m.flow && m.flow.kind==="received") {
            if(M.stepping || M.film>=duration) return;
            M.film++;
          } else {
            // Keep a moving target still while it is under the pointer or
            // keyboard focus. Other animations continue on the room clock.
            if(M.trip && room.holding())M.trip.at++;
            M.frame++;
          }
          room.draw();
        },70);
      }
      layout();
      const again=spot && spot.scope===M.last && root.querySelector(below);
      if(again && again.className===spot.kind && (!spot.words || spot.words===again.textContent))again.scrollTop=spot.top;
      if(resume) return ()=>{
        content.scrollTop=resume.top;
        panel.scrollTop=resume.panel;
      };
      if(picture)return ()=>{content.scrollTop=0;};
    };
  }
  function closeup(task,state,files,hasWorker,timers,dept) {
    const canvas=document.createElement("canvas"), backdrop=document.createElement("canvas");
    canvas.width=backdrop.width=130; canvas.height=backdrop.height=84;
    canvas.className="wd-scene mx-closeup"; canvas.setAttribute("aria-hidden","true");
    const p=painter(canvas), b=painter(backdrop);
    p.room=b.room=daylight({lit:0});
    const {hue}=b.room;
    b.r(0,0,130,84,hue.floor);
    for(let y=36;y<84;y+=12){b.r(0,y,130,1,hue.seam);b.r((y*7)%110+8,y-11,1,11,hue.seam);}
    b.r(0,0,130,22,hue.wall);b.r(0,19,130,3,hue.wallLo);b.r(0,22,130,3,ink);b.r(0,25,130,3,"#1d162b30");
    b.pill(24,40,94,37,hue.slateDk,3);b.pill(25,41,92,35,hue.slate,3);
    library(b,7,-6,27,0);greenery(b,114,37,1);
    writingTable(b,51+DESK.x,62+DESK.front,DESK.w,DESK.deep,DESK.h,"left");
    const ceo=dept==="ceo", person=hasWorker && !["off","queued","done","delivered"].includes(state);
    const owner=M.byTask?.get(task);
    const s={x:51,y:62,dir:"east",styleIndex:owner?.styleIndex,n:ceo?84:owner?.n??seed("proxy/"+dept),chief:ceo,c:{id:task,_dept:dept},index:ceo?office.units.indexOf("ceo"):owner?.index,look:owner?.look,state,files,person,active:person && state==="run"};
    let t=M.frame;
    const draw=()=>{
      p.c.drawImage(backdrop,0,0);chair(p,s,0,false);apparatus(p,s,t);
      actorLayer(p,s,sitting(s),t);chair(p,s,0,true);marmalade(p,21,76,t,false,{view:"sit"});
    };
    draw();
    if(!stopped()) timers.push(setInterval(()=>{if(!document.hidden && !stopped() && canvas.isConnected){t++;draw();}},100));
    return canvas;
  }
  window.MachIso=Object.freeze({render,closeup,progressText,stateOf:wordKey,sayLine});
})();

