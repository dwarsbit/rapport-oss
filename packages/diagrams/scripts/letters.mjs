// Writes src/letters.json: the outlines of Latin letters and quotation marks that MathJax 3's own
// fonts don't have, and letters.ts can't put together from a letter and an accent. They come from
// New Computer Modern, the same design as MathJax's letters. Run it on an unpacked copy, as we
// don't need the package (49 MB) for anything else:
//   npm pack @mathjax/mathjax-newcm-font@4.1.3 && tar xzf mathjax-mathjax-newcm-font-4.1.3.tgz
//   pnpm --filter @scholarkit/diagrams letters <folder>/package
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { runInNewContext } from "node:vm";
import { inParts } from "../src/letters.ts";

const folder = resolve(process.argv[2] ?? "", "cjs/svg");

const VARIANTS = ["normal", "bold", "italic", "bold-italic", "sans-serif", "monospace"];
const between = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
const wanted = [
  ..."¡¿«»‹›‚„ªº§€",
  // Without × and ÷, and without two letters that nobody writes anymore.
  ...between(0xc0, 0x17f).filter((char) => /[^×÷ĸŉ]/.test(char)),
  ..."ȘșȚțẞ",
].filter((char) => !inParts(char));

const fonts = {};
function read(file, own) {
  const exports = {};
  const MathJaxNewcmFont = {
    dynamicSetup: (_, _name, variants) => Object.entries(variants).forEach(add),
  };
  const require = () => ({ MathJaxNewcmFont });
  runInNewContext(readFileSync(resolve(folder, file), "utf8"), { exports, require });
  // A variant's own file has the characters that math needs most.
  if (own)
    add([own, Object.values(exports).find((value) => typeof value === "object")]);
}
const add = ([variant, chars]) => (fonts[variant] = { ...chars, ...fonts[variant] });
for (const variant of VARIANTS) read(`${variant}.js`, variant);
for (const file of readdirSync(resolve(folder, "dynamic")))
  if (file.endsWith(".js")) read(`dynamic/${file}`);

/** All curves here have the places they go through and lean to, as x and y. */
const xsOf = (outline) => (outline.match(/-?\d+/g) ?? []).filter((_, i) => !(i % 2));

const letters = {};
for (const variant of VARIANTS) {
  letters[variant] = {};
  for (const char of wanted) {
    const [height, depth, width, { p } = {}] =
      fonts[variant][char.codePointAt(0)] ?? [];
    // The comma beside these stands over the next letter, unless they have room for it.
    const room = "ďľť".includes(char) ? Math.max(...xsOf(p)) / 1000 : 0;
    if (p) letters[variant][char] = [height, depth, Math.max(width, room), p];
    // MathJax has “ı” itself.
    else if (char !== "ı") throw new Error(`${variant} has no ${char}`);
  }
}
writeFileSync(
  new URL("../src/letters.json", import.meta.url),
  `${JSON.stringify(letters)}\n`,
);
