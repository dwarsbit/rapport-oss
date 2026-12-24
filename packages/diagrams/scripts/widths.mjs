// Writes src/widths.json: how wide each character of our fonts is. With it, a diagram's text
// breaks at the same places in every browser, in Node and in a PDF. Run it after a new version
// of a font: pnpm --filter @scholarkit/diagrams widths
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { readFont } from "../src/ttf.ts";

const require = createRequire(import.meta.url);

const STYLES = {
  regular: "400Regular",
  bold: "600SemiBold",
  italic: "400Regular_Italic",
  boldItalic: "600SemiBold_Italic",
};
const FONTS = {
  sans: ["dm-sans", "DMSans", STYLES],
  serif: ["stix-two-text", "STIXTwoText", STYLES],
  mono: ["jetbrains-mono", "JetBrainsMono", STYLES],
  // For what the three above don't have, such as Greek letters and signs.
  more: ["arimo", "Arimo", STYLES],
  signs: ["noto-sans-math", "NotoSansMath", { regular: "400Regular" }],
};

/** Latin, Greek and Cyrillic, and the signs of papers. */
const RANGES = [
  [0x20, 0x52f],
  [0x1e00, 0x1fff],
  [0x2000, 0x23ff],
  [0x25a0, 0x27bf],
  [0x27c0, 0x2aff],
];

const wanted = (code) => RANGES.some(([from, to]) => code >= from && code <= to);

/** Runs of characters that follow each other: { "20": [260, 300, …] }, in thousandths. */
function runsOf(font, skip) {
  const runs = {};
  let run = null;
  let last = -2;
  for (const code of [...font.glyphs.keys()].sort((a, b) => a - b)) {
    if (!wanted(code) || skip?.(code)) continue;
    if (code !== last + 1) run = runs[code.toString(16)] = [];
    run.push(
      Math.round((font.advance(font.glyphs.get(code)) / font.unitsPerEm) * 1000),
    );
    last = code;
  }
  return runs;
}

const widths = {};
const own = {};
for (const [name, [folder, file, styles]] of Object.entries(FONTS)) {
  widths[name] = {};
  for (const [style, weight] of Object.entries(styles)) {
    const path = require.resolve(
      `@expo-google-fonts/${folder}/${weight}/${file}_${weight}.ttf`,
    );
    const font = readFont(new Uint8Array(readFileSync(path)));
    own[name] = font.glyphs;
    // The sign font only writes what no other font of ours can.
    const skip =
      name === "more"
        ? (code) => own.sans.has(code) && own.serif.has(code) && own.mono.has(code)
        : null;
    widths[name][style] = runsOf(font, skip);
  }
}
writeFileSync(
  new URL("../src/widths.json", import.meta.url),
  `${JSON.stringify(widths)}\n`,
);
