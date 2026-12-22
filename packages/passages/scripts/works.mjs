/**
 * Writes src/works-data.ts from the catalogue of the Perseus Digital Library: which works
 * have Stephanus or Bekker numbers and from where to where, and which are cited by book,
 * chapter and section.
 *
 *     git clone --depth 1 https://github.com/PerseusDL/canonical-greekLit
 *     git clone --depth 1 https://github.com/PerseusDL/canonical-latinLit
 *     pnpm works <the folder with both>
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
if (!root) throw new Error("Give the folder that holds the two Perseus repositories.");

/** What an author goes by where the catalogue's name doesn't say it in its last word. */
const NAMES = {
  "Appianus of Alexandria": ["Appian", "Appianus"],
  "Cassius Dio Cocceianus": ["Cassius Dio", "Dio Cassius"],
  "Dio Chrysostom": ["Dio Chrysostom", "Dio Chrysostomus"],
  "Flavius Josephus": ["Josephus"],
  "Julius Caesar": ["Caesar"],
  "Marcus Aurelius": ["Marcus Aurelius", "Aurelius"],
  "Diogenes Laertius": ["Diogenes Laertius", "Laertius"],
  "P. Vergilius Maro (Virgil)": ["Virgil", "Vergil", "Vergilius", "Virgilio"],
  "Titus Livius (Livy)": ["Livy", "Livius"],
  "Claudius Ptolemaeus": ["Ptolemy", "Ptolemaeus"],
  "Clemens Romanus (Clement of Rome)": ["Clement of Rome"],
  "Clement of Alexandria": ["Clement of Alexandria", "Clemens Alexandrinus"],
  "Pliny, the Elder": ["Pliny", "Plinius"],
  "Pliny, the Younger": ["Pliny", "Plinius"],
  "Seneca the Elder": ["Seneca"],
  "Quintus Tullius Cicero": ["Quintus Tullius Cicero"],
  "Apollonius Rhodius": ["Apollonius", "Rhodius"],
  "Quintus Smyrnaeus": ["Quintus Smyrnaeus", "Smyrnaeus"],
  "Achilles Tatius": ["Achilles Tatius"],
  Homer: ["Homer", "Homerus", "Homère", "Homeros"],
  Ovid: ["Ovid", "Ovidius"],
  Horace: ["Horace", "Horatius"],
  Herodotus: ["Herodotus", "Hérodote"],
  Thucydides: ["Thucydides", "Thukydides"],
  Epictetus: ["Epictetus", "Epiktet"],
  Lucretius: ["Lucretius", "Lukrez"],
};
const nameOf = (author) =>
  NAMES[author] ?? [
    author.includes(",")
      ? author.split(",")[0].trim()
      : / of /.test(author)
        ? author.split(" of ")[0].trim()
        : author,
  ];

/** Plato's and Aristotle's works are listed by hand, in works.ts. */
const SKIP =
  /^(?:Plato|Aristotle|phi\d+|stoa\d+|tlg\d+|Pseudo-|Greek Anthology|Euclid)/;
const NUMBERED = /^(?:book|chapter|section|line|poem|letter|epistle|speech)$/i;

const books = [];
const moralia = [];
for (const lib of ["canonical-greekLit", "canonical-latinLit"]) {
  const data =
    [join(root, lib), join(root, lib.toLowerCase())].find(existsSync) + "/data";
  for (const group of readdirSync(data).sort()) {
    const about = join(data, group, "__cts__.xml");
    if (!existsSync(about)) continue;
    const author = /<ti:groupname[^>]*>([^<]+)/
      .exec(readFileSync(about, "utf8"))?.[1]
      .trim();
    if (!author || SKIP.test(author)) continue;
    for (const work of readdirSync(join(data, group)).sort()) {
      const dir = join(data, group, work);
      if (!existsSync(join(dir, "__cts__.xml"))) continue;
      const titles = [
        ...new Set(
          [
            ...readFileSync(join(dir, "__cts__.xml"), "utf8").matchAll(
              /<ti:(?:title|label)[^>]*>([^<]+)/g,
            ),
          ]
            .map((m) =>
              m[1]
                .replace(/&amp;/g, "&")
                .replace(/\s+/g, " ")
                .replace(/^(?:Plutarch['’]s) /, "")
                .replace(/[.\s]+$/, "")
                .trim(),
            )
            .filter(
              (t) => /^[\x20-\x7e’À-ɏ]+$/.test(t) && t.length > 2 && t.length < 90,
            ),
        ),
      ];
      if (!titles.length) continue;
      let marks = [];
      let levels = null;
      for (const name of readdirSync(dir)) {
        if (!name.endsWith(".xml") || name === "__cts__.xml") continue;
        const xml = readFileSync(join(dir, name), "utf8");
        if (author === "Plutarch") {
          const found = [...xml.matchAll(/<milestone\b[^>]*>/g)]
            .filter(([t]) => /stephanus|stephpage/i.test(t))
            .map(([t]) => /\bn="(\d+[a-f])"/.exec(t)?.[1])
            .filter(Boolean);
          if (found.length > marks.length) marks = found;
        }
        const pattern = [...xml.matchAll(/<cRefPattern[^>]*\bn="([^"]+)"/g)].map(
          (m) => m[1],
        );
        if (
          pattern.length >= 2 &&
          pattern.length <= 3 &&
          pattern.every((p) => NUMBERED.test(p))
        )
          levels ??= pattern.reverse().join("/");
      }
      if (marks.length) moralia.push([titles.slice(0, 3), marks[0], marks.at(-1)]);
      else if (levels && author !== "Plutarch")
        books.push([author, titles.slice(0, 3)]);
    }
  }
}

/** The pages of Plato that end before section e: a work or a book ends or starts on them. */
const ends = new Set();
const greek = [join(root, "canonical-greekLit"), join(root, "canonical-greeklit")].find(
  existsSync,
);
const plato = join(greek, "data", "tlg0059");
for (const work of readdirSync(plato).sort()) {
  if (!work.startsWith("tlg")) continue;
  const name = readdirSync(join(plato, work)).findLast((f) => /perseus-grc/.test(f));
  if (!name) continue;
  const last = new Map();
  for (const [, page, letter] of readFileSync(join(plato, work, name), "utf8").matchAll(
    /<milestone\b[^>]*\bn="(\d+)([a-e])"/g,
  ))
    last.set(page, letter > (last.get(page) ?? "") ? letter : last.get(page));
  // Where the work itself ends, the next work's page starts.
  for (const [page, letter] of [...last].slice(0, -1))
    if (letter !== "e") ends.add(page + letter);
}

const byAuthor = new Map();
for (const [author, titles] of books)
  byAuthor.set(author, [...(byAuthor.get(author) ?? []), titles.join("|")]);

const json = (value) => JSON.stringify(value);
writeFileSync(
  new URL("../src/works-data.ts", import.meta.url),
  `/**
 * Made by scripts/works.mjs from the catalogue of the Perseus Digital Library
 * (https://github.com/PerseusDL/canonical-greekLit and canonical-latinLit), and shared, like
 * it, under CC BY-SA 4.0. Don't change it by hand.
 */

/** Plutarch's Moralia: each essay's titles, with its first and last Stephanus number. */
export const MORALIA: Array<[titles: string, from: string, to: string]> = [
${moralia.map(([t, a, b]) => `  [${json(t.join("|"))}, ${json(a)}, ${json(b)}],`).join("\n")}
];

/** The last section of the pages of Plato that end before e, as 514c: a book ends on them. */
export const PAGE_ENDS =
  "${[...ends].sort((a, b) => parseInt(a) - parseInt(b)).join(" ")}";

/** Works cited by book, chapter and section or line: what each author goes by, and their works' titles. */
export const BY_BOOK: Array<[names: string[], works: string[]]> = [
${[...byAuthor].map(([author, works]) => `  [${json(nameOf(author))}, ${json(works)}],`).join("\n")}
];
`,
);
console.log(
  `${moralia.length} essays, ${books.length} works by ${byAuthor.size} authors`,
);
