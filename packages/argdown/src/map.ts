/**
 * An argument map as Binder and Cursive keep it: one conclusion with a
 * tree of claims under it, written as a small part of Argdown
 * (https://argdown.org) in a fenced `argdown` block:
 *
 * ```argdown
 * # Why silencing is wrong
 *
 * [Never silence]: We should never silence an opinion. [ch. 2](On%20Liberty.epub#chapter=2)
 *   <+ [May be true]: The silenced opinion may be true.
 *     <- [Public authority]: Every act of public authority assumes as much.
 *   <+ [Possible truth]: Robbing everyone of a possible truth is a wrong. #unstated
 * ```
 *
 * `<+` is a reason for the claim above it, `<-` an objection to it. An
 * objection to an objection is a reply. `#unstated` marks a premise the
 * text doesn't state. A link or a citation at the end of a claim is
 * where its words come from. Lines this reading doesn't understand are
 * kept as written, after the map.
 */

/** How a claim speaks to the claim above it. */
export type Relation = "reason" | "objection";

/** A claim's part in the map, as the map shows it. */
export type Role = "conclusion" | "reason" | "objection" | "reply";

export interface Claim {
  /**
   * The claim's name in the file, such as `Never silence`. Null for a
   * claim made in the app: it is named from its words when written.
   */
  title: string | null;
  /** The claim in your words, on one line. */
  text: string;
  /** How it speaks to the claim above it; the conclusion's is unused. */
  relation: Relation;
  /** A premise the text doesn't state. */
  unstated: boolean;
  /** Where its words come from: a Markdown link or a citation, as written. */
  source: string | null;
  children: Claim[];
}

export interface ArgumentMap {
  /** The map's name; may be empty. */
  title: string;
  /** The conclusion and the claims under it; null in a map without one. */
  root: Claim | null;
  /** Lines this reading doesn't understand, kept as written. */
  rest: string[];
}

/** A claim's place: the indexes of the children that lead to it from the conclusion. */
export type Path = readonly number[];

export const pathKey = (path: Path) => path.join(".");

export const newClaim = (relation: Relation, text = ""): Claim => ({
  title: null,
  text,
  relation,
  unstated: false,
  source: null,
  children: [],
});

/** A map with an empty conclusion: a new block. */
export const newMap = (conclusion = ""): ArgumentMap => ({
  title: "",
  root: newClaim("reason", conclusion),
  rest: [],
});

const STATEMENT = /^([ \t]*)(?:(<\+|<-)[ \t]+)?\[([^\]\n]+)\]:[ \t]?(.*)$/;
const HEADING = /^#[ \t]+(.*)$/;
const UNSTATED = /(^|\s)#(?:unstated|\(unstated\))(?=\s|$)/i;
/** A citation `[@key, p. 4]` or a Markdown link `[p. 4](href)` at the end of a claim. */
const SOURCE = /(?:^|\s+)(\[@[^\]\n]*\]|\[[^\]\n]*\]\([^)\s]*\))\s*$/;

const width = (indent: string) => indent.replace(/\t/g, "  ").length;

/** A claim's words, its source and whether it is unstated, from a statement line. */
function readText(raw: string): Pick<Claim, "text" | "source" | "unstated"> {
  let text = raw;
  const unstated = UNSTATED.test(text);
  if (unstated) text = text.replace(UNSTATED, "$1");
  text = text.trim();
  const found = SOURCE.exec(text);
  const source = found ? found[1] : null;
  if (found) text = text.slice(0, found.index).trim();
  return { text, source, unstated };
}

/** Reads a map from the text of an `argdown` block. */
export function readArgdown(source: string): ArgumentMap {
  const map: ArgumentMap = { title: "", root: null, rest: [] };
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  // The claims a new line can hang under, by their indent.
  const stack: Array<{ indent: number; claim: Claim }> = [];
  // Lines under a line kept as written are kept as written too.
  let skipUnder: number | null = null;
  let started = false;
  for (const line of lines) {
    if (!line.trim()) {
      if (map.rest.length) map.rest.push(line);
      continue;
    }
    const indent = width(/^[ \t]*/.exec(line)?.[0] ?? "");
    if (skipUnder !== null) {
      if (indent > skipUnder) {
        map.rest.push(line);
        continue;
      }
      skipUnder = null;
    }
    const heading = HEADING.exec(line);
    if (heading && !started && !map.title) {
      map.title = heading[1].trim();
      continue;
    }
    const found = STATEMENT.exec(line);
    if (!found) {
      map.rest.push(line);
      skipUnder = indent;
      continue;
    }
    started = true;
    const [, , symbol, title] = found;
    const claim: Claim = {
      title: title.trim(),
      relation: symbol === "<-" ? "objection" : "reason",
      ...readText(found[4]),
      children: [],
    };
    if (!symbol) {
      if (map.root || indent > 0) {
        map.rest.push(line);
        skipUnder = indent;
        continue;
      }
      map.root = claim;
      stack.length = 0;
      stack.push({ indent, claim });
      continue;
    }
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1];
    if (!parent) {
      map.rest.push(line);
      skipUnder = indent;
      continue;
    }
    parent.claim.children.push(claim);
    stack.push({ indent, claim });
  }
  while (map.rest.length && !map.rest[map.rest.length - 1].trim()) map.rest.pop();
  return map;
}

/** A name for a claim from its first words: `Never silence an opinion`. */
function titleFrom(text: string): string {
  const words = text
    .replace(/[[\]#<>:]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join(" ")
    .replace(/[.,;!?'"“”‘’()]+$/u, "");
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}

const AUTO_TITLE = /^Claim(?: \d+)?$/;

/** The text of an `argdown` block for a map. */
export function writeArgdown(map: ArgumentMap): string {
  const out: string[] = [];
  if (map.title.trim()) out.push(`# ${oneLine(map.title)}`, "");
  if (map.root) {
    const claims: Claim[] = [];
    const walk = (claim: Claim) => {
      claims.push(claim);
      claim.children.forEach(walk);
    };
    walk(map.root);
    // Names written by hand stay; new claims are named from their words.
    const used = new Set<string>();
    const named = new Map<Claim, string>();
    for (const claim of claims) {
      const title = claim.title?.replace(/[[\]\n]/g, "").trim();
      if (title && !(AUTO_TITLE.test(title) && claim.text.trim()) && !used.has(title)) {
        used.add(title);
        named.set(claim, title);
      }
    }
    for (const claim of claims) {
      if (named.has(claim)) continue;
      const base = titleFrom(claim.text) || "Claim";
      let title = base;
      for (let n = 2; used.has(title); n++) title = `${base} ${n}`;
      used.add(title);
      named.set(claim, title);
    }
    const write = (claim: Claim, depth: number) => {
      const relation =
        depth === 0 ? "" : claim.relation === "objection" ? "<- " : "<+ ";
      const words = [
        oneLine(claim.text),
        claim.source ? oneLine(claim.source) : "",
        claim.unstated ? "#unstated" : "",
      ].filter(Boolean);
      out.push(
        `${"  ".repeat(depth)}${relation}[${named.get(claim)}]:${words.length ? ` ${words.join(" ")}` : ""}`,
      );
      for (const child of claim.children) write(child, depth + 1);
    };
    write(map.root, 0);
  }
  if (map.rest.length) {
    if (out.length) out.push("");
    out.push(...map.rest);
  }
  return out.join("\n");
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** The claim at a path; null when there is none. */
export function claimAt(map: ArgumentMap, path: Path): Claim | null {
  let claim = map.root;
  for (const index of path) claim = claim?.children[index] ?? null;
  return claim;
}

/** A claim's part in the map: a reason, an objection, or a reply to an objection. */
export function roleAt(map: ArgumentMap, path: Path): Role {
  if (!path.length) return "conclusion";
  const claim = claimAt(map, path);
  if (claim?.relation !== "objection") return "reason";
  const parent = claimAt(map, path.slice(0, -1));
  return parent && path.length > 1 && parent.relation === "objection"
    ? "reply"
    : "objection";
}

/** Every claim with its path, the conclusion first, each before the claims under it. */
export function claimsOf(map: ArgumentMap): Array<{ claim: Claim; path: number[] }> {
  const all: Array<{ claim: Claim; path: number[] }> = [];
  const walk = (claim: Claim, path: number[]) => {
    all.push({ claim, path });
    claim.children.forEach((child, i) => walk(child, [...path, i]));
  };
  if (map.root) walk(map.root, []);
  return all;
}

/* ---------- changes: each gives a new map ---------- */

const copy = (claim: Claim): Claim => ({
  ...claim,
  children: claim.children.map(copy),
});

function edit(map: ArgumentMap, change: (root: Claim) => void): ArgumentMap {
  if (!map.root) return map;
  const root = copy(map.root);
  change(root);
  return { ...map, root };
}

const at = (root: Claim, path: Path) => {
  let claim: Claim | undefined = root;
  for (const index of path) claim = claim?.children[index];
  return claim ?? null;
};

/** Changes a claim's words, source, relation or whether it is unstated. */
export function updateClaim(
  map: ArgumentMap,
  path: Path,
  patch: Partial<Pick<Claim, "text" | "source" | "unstated" | "relation">>,
): ArgumentMap {
  return edit(map, (root) => {
    const claim = at(root, path);
    if (!claim) return;
    Object.assign(claim, patch);
    if (patch.text !== undefined) claim.text = oneLine(patch.text);
  });
}

/** Adds a claim under the one at `parent`, last. Gives the map and the new claim's path. */
export function addClaim(
  map: ArgumentMap,
  parent: Path,
  relation: Relation,
  fields: Partial<Pick<Claim, "text" | "source" | "unstated">> = {},
): { map: ArgumentMap; path: number[] } {
  let path: number[] = [...parent];
  const next = edit(map, (root) => {
    const claim = at(root, parent);
    if (!claim) return;
    claim.children.push({
      ...newClaim(relation, oneLine(fields.text ?? "")),
      ...fields,
    });
    path = [...parent, claim.children.length - 1];
  });
  return { map: next, path };
}

/** Removes a claim with the claims under it. The conclusion stays. */
export function removeClaim(map: ArgumentMap, path: Path): ArgumentMap {
  if (!path.length) return map;
  return edit(map, (root) => {
    at(root, path.slice(0, -1))?.children.splice(path[path.length - 1], 1);
  });
}

/** Whether `inner` is `outer` or a claim under it. */
export const isWithin = (inner: Path, outer: Path) =>
  inner.length >= outer.length && outer.every((index, i) => inner[i] === index);

/**
 * Moves a claim, with the claims under it, to hang under another one, last.
 * Null when it can't: the conclusion, or a claim moved under itself.
 */
export function moveClaim(
  map: ArgumentMap,
  path: Path,
  under: Path,
): { map: ArgumentMap; path: number[] } | null {
  if (!path.length || isWithin(under, path)) return null;
  const parent = path.slice(0, -1);
  if (pathKey(parent) === pathKey(under)) return null;
  let moved: number[] | null = null;
  const next = edit(map, (root) => {
    const from = at(root, parent);
    const claim = from?.children[path[path.length - 1]];
    const to = at(root, under);
    if (!from || !claim || !to) return;
    from.children.splice(path[path.length - 1], 1);
    to.children.push(claim);
    moved = pathOf(root, claim);
  });
  return moved ? { map: next, path: moved } : null;
}

function pathOf(root: Claim, target: Claim): number[] | null {
  if (root === target) return [];
  for (let i = 0; i < root.children.length; i++) {
    const inner = pathOf(root.children[i], target);
    if (inner) return [i, ...inner];
  }
  return null;
}

/* ---------- numbers and standard form ---------- */

/**
 * The number each claim goes by, the same in the map and in standard
 * form: premises before the claim they support, the conclusion of the
 * main argument after its reasons; objections O1, O2…, replies R1, R2….
 */
export function numberClaims(map: ArgumentMap): Map<string, string> {
  const labels = new Map<string, string>();
  if (!map.root) return labels;
  let n = 0;
  let objections = 0;
  let replies = 0;
  const reasonsFirst = (claim: Claim, path: number[]) => {
    claim.children.forEach((child, i) => {
      if (child.relation !== "reason") return;
      const inner = [...path, i];
      reasonsFirst(child, inner);
      labels.set(pathKey(inner), String(++n));
    });
  };
  reasonsFirst(map.root, []);
  labels.set("", String(++n));
  const walk = (claim: Claim, path: number[]) => {
    claim.children.forEach((child, i) => {
      const inner = [...path, i];
      if (child.relation === "objection") {
        const reply = roleAt(map, inner) === "reply";
        labels.set(pathKey(inner), reply ? `R${++replies}` : `O${++objections}`);
        reasonsFirst(child, inner);
      }
      walk(child, inner);
    });
  };
  walk(map.root, []);
  return labels;
}

/** A label as the map and standard form show it: `(3)`, `O1`. */
export const shownLabel = (label: string) =>
  /^\d+$/.test(label) ? `(${label})` : label;

export interface StandardForm {
  /** Each claim with reasons, after the arguments for its premises; the main argument last but objections'. */
  arguments: Array<{ conclusion: number[]; premises: number[][]; main: boolean }>;
  /** Objections and replies, with the claim each speaks against. */
  objections: Array<{ path: number[]; against: number[] }>;
}

/** The map as numbered arguments: premises over a line, the conclusion under it. */
export function standardForm(map: ArgumentMap): StandardForm {
  const form: StandardForm = { arguments: [], objections: [] };
  if (!map.root) return form;
  const argue = (claim: Claim, path: number[]) => {
    const premises: number[][] = [];
    claim.children.forEach((child, i) => {
      if (child.relation !== "reason") return;
      argue(child, [...path, i]);
      premises.push([...path, i]);
    });
    if (premises.length)
      form.arguments.push({ conclusion: path, premises, main: path.length === 0 });
  };
  argue(map.root, []);
  const walk = (claim: Claim, path: number[]) => {
    claim.children.forEach((child, i) => {
      const inner = [...path, i];
      if (child.relation === "objection") {
        form.objections.push({ path: inner, against: path });
        argue(child, inner);
      }
      walk(child, inner);
    });
  };
  walk(map.root, []);
  return form;
}

/** The words standard form puts around the claims, in the document's language. */
export interface FormWords {
  mainArgument: string;
  /** `{label}` is the claim's number, such as `(3)` or `O1`. */
  argumentFor: string;
  objections: string;
  /** `{label}` is the number of the claim an objection speaks against. */
  against: string;
  unstated: string;
}

export const ENGLISH: FormWords = {
  mainArgument: "Main argument",
  argumentFor: "Argument for {label}",
  objections: "Objections and replies",
  against: "Against {label}",
  unstated: "unstated",
};

const fill = (template: string, label: string) => template.replace("{label}", label);

/** One line of standard form: its number, the claim, and whether it is unstated. */
export interface FormLine {
  label: string;
  text: string;
  source: string | null;
  unstated: boolean;
  /** For an objection or reply: the number of what it speaks against. */
  against?: string;
}

/** Standard form as sections of lines, for a view or an export to build on. */
export interface FormSection {
  heading: string;
  premises: FormLine[];
  /** Null for the objections and replies. */
  conclusion: FormLine | null;
}

export function formSections(
  map: ArgumentMap,
  words: FormWords = ENGLISH,
): FormSection[] {
  const labels = numberClaims(map);
  const form = standardForm(map);
  const lineOf = (path: number[], against?: number[]): FormLine => {
    const claim = claimAt(map, path);
    return {
      label: shownLabel(labels.get(pathKey(path)) ?? ""),
      text: claim?.text ?? "",
      source: claim?.source ?? null,
      unstated: claim?.unstated ?? false,
      ...(against ? { against: shownLabel(labels.get(pathKey(against)) ?? "") } : {}),
    };
  };
  const sections: FormSection[] = form.arguments.map((argument) => ({
    heading: argument.main
      ? words.mainArgument
      : fill(
          words.argumentFor,
          shownLabel(labels.get(pathKey(argument.conclusion)) ?? ""),
        ),
    premises: argument.premises.map((path) => lineOf(path)),
    conclusion: lineOf(argument.conclusion),
  }));
  if (!form.arguments.some((argument) => argument.main) && map.root)
    sections.push({
      heading: words.mainArgument,
      premises: [],
      conclusion: lineOf([]),
    });
  if (form.objections.length)
    sections.push({
      heading: words.objections,
      premises: form.objections.map((objection) =>
        lineOf(objection.path, objection.against),
      ),
      conclusion: null,
    });
  return sections;
}

/**
 * Standard form in Markdown, for exports that can't draw the map:
 * Word, PDF and slides. Each line is a paragraph.
 */
export function standardFormMarkdown(
  map: ArgumentMap,
  words: FormWords = ENGLISH,
): string {
  const out: string[] = [];
  if (map.title.trim()) out.push(`**${map.title.trim()}**`);
  for (const section of formSections(map, words)) {
    out.push(`*${section.heading}*`);
    const line = (l: FormLine) =>
      [
        l.against ? `${l.label} ${fill(words.against, l.against)}:` : l.label,
        l.text || "…",
        l.unstated ? `(${words.unstated})` : "",
        l.source ?? "",
      ]
        .filter(Boolean)
        .join(" ");
    out.push(...section.premises.map(line));
    if (section.conclusion) out.push("―――", line(section.conclusion));
  }
  return out.join("\n\n");
}

/** A source as a reader sees it: a link's label, or a citation without its brackets. */
export function sourceLabel(source: string): string {
  const link = /^\[([^\]]*)\]\(/.exec(source);
  if (link) return link[1] || source;
  return source.replace(/^\[|\]$/g, "");
}
