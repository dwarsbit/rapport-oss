import { isExtractPath } from "@scholarkit/search/extract";
import { citedKeys, pageReferences, type Reference } from "../references/reference";
import {
  databaseOf,
  isDatabase,
  readDatabase,
  readValues,
  type Field,
} from "./database";
import {
  findLinks,
  linkIndex,
  linkedPage,
  matchPageLink,
  resolveRelative,
} from "./links";
import { readPage } from "./page-file";
import { baseName, pageLabel, parentOf } from "./paths";

/**
 * The map of a project: its pages and the works they cite as dots, and
 * the links between them as lines. Built from the pages alone, so it
 * reads the same in the app, in the browser and on a published site.
 *
 * - A `[[link]]` or a Markdown link to another page is a line.
 * - A database entry's page field (`chapter: 2 Trust in automation`) is
 *   a line too.
 * - A citation `[@lee2004]` is a line to the work it cites. A work cited
 *   on several pages is one dot: works are told apart by their Binder
 *   item, then their DOI, then their citation key.
 * - A database entry whose citation field names a work stands for that
 *   work: the entry and the work are one dot.
 * - When asked, a link or an image to a file that isn't a page, such as
 *   a PDF in `attachments`, is a line to a dot for that file.
 */

export type DotKind = "page" | "work" | "file";
export type LineKind = "link" | "field" | "cites" | "file";

export interface Dot {
  /** A page's or file's path, or `work:` and the work's identity. */
  id: string;
  kind: DotKind;
  label: string;
  /** A page's folder, "" at the top of the project. */
  folder: string;
  /** The database a page is an entry of. */
  database?: string;
  /** A database entry's values, by field key. */
  values?: Record<string, unknown>;
  /** The cited work: a work's own, or the work an entry stands for. */
  reference?: Reference;
}

export interface Line {
  /** The page that links, cites or holds the field. */
  from: string;
  to: string;
  kind: LineKind;
  /** The two link to each other. */
  both?: boolean;
}

export interface Graph {
  dots: Dot[];
  lines: Line[];
}

/** A work's identity: its Binder item, its DOI or its citation key. */
export function workId(ref: Reference): string {
  if (ref.binder?.id && ref.binder.item)
    return `work:binder:${ref.binder.id}/${ref.binder.item}`;
  const doi = ref.doi
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
  if (doi) return `work:doi:${doi}`;
  return `work:key:${ref.key}`;
}

const familyName = (name: string) => name.split(",")[0].trim();

/** A work as the map names it: "Lee and See 2004", "Hoff et al. 2015". */
export function workLabel(ref: Reference): string {
  const people = (ref.author.length ? ref.author : ref.editor).map(familyName);
  const who =
    people.length === 0
      ? ""
      : people.length === 1
        ? people[0]
        : people.length === 2
          ? `${people[0]} and ${people[1]}`
          : `${people[0]} et al.`;
  const label = [who || ref.title.trim(), ref.year.trim()].filter(Boolean).join(" ");
  return label || ref.key;
}

/** The text of a page or citation field: a `[[link]]` or plain words. */
function fieldTarget(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return matchPageLink(text)?.target ?? text.replace(/^@/, "");
}

/** The fields of the database each page is an entry of. */
function entryFields(
  pages: Record<string, string>,
): Map<string, { database: string; fields: Field[] }> {
  const fieldsOf = new Map<string, Field[]>();
  const out = new Map<string, { database: string; fields: Field[] }>();
  for (const path of Object.keys(pages)) {
    const database = databaseOf(pages, path);
    if (!database) continue;
    let fields = fieldsOf.get(database);
    if (!fields) {
      fields = readDatabase(readPage(pages[database]).properties)?.properties ?? [];
      fieldsOf.set(database, fields);
    }
    out.set(path, { database, fields });
  }
  return out;
}

export interface GraphOptions {
  /** Leave out the works cited without a page of their own. */
  pagesOnly?: boolean;
  /** The project's files that aren't pages: links and images to them become lines. */
  files?: readonly string[];
}

/** The map of every page of a project. */
export function projectGraph(
  pages: Record<string, string>,
  options: GraphOptions = {},
): Graph {
  const index = linkIndex(pages);
  const entries = entryFields(pages);
  const read = new Map(
    Object.entries(pages)
      .filter(([path]) => !isExtractPath(path))
      .map(([path, source]) => [path, readPage(source)]),
  );
  const refsOf = new Map<string, Reference[]>();
  const refsByKey = new Map<string, Reference>();
  for (const [path, page] of read) {
    const refs = pageReferences(page.markdown);
    refsOf.set(path, refs);
    for (const ref of refs) if (!refsByKey.has(ref.key)) refsByKey.set(ref.key, ref);
  }

  // Entries that stand for a work, by the work's identity.
  const owner = new Map<string, string>();
  const ownRef = new Map<string, Reference>();
  for (const [path, { fields }] of entries) {
    const values = readValues(read.get(path)!.properties);
    for (const field of fields) {
      if (field.kind !== "citation") continue;
      const key = fieldTarget(values[field.key]);
      if (!key) continue;
      const ref =
        refsOf.get(path)!.find((other) => other.key === key) ?? refsByKey.get(key);
      const id = ref ? workId(ref) : `work:key:${key}`;
      if (!owner.has(id)) {
        owner.set(id, path);
        if (ref) ownRef.set(path, ref);
      }
    }
  }

  const dots = new Map<string, Dot>();
  for (const [path, page] of read) {
    const entry = entries.get(path);
    const dot: Dot = {
      id: path,
      kind: "page",
      label: pageLabel(path, pages[path]),
      folder: parentOf(path),
    };
    if (entry) {
      dot.database = entry.database;
      dot.values = readValues(page.properties);
    }
    const ref = ownRef.get(path);
    if (ref) dot.reference = ref;
    dots.set(path, dot);
  }

  const lines: Line[] = [];
  const seen = new Map<string, Line>();
  const add = (from: string, to: string, kind: LineKind) => {
    if (from === to) return;
    const id = `${from}\n${to}`;
    if (seen.has(id)) return;
    const back = seen.get(`${to}\n${from}`);
    if (back) {
      back.both = true;
      return;
    }
    const line: Line = { from, to, kind };
    seen.set(id, line);
    lines.push(line);
  };

  const files = options.files
    ? new Map(options.files.map((file) => [file.toLowerCase(), file]))
    : null;
  for (const [path, page] of read) {
    for (const link of findLinks(page.markdown, Boolean(files))) {
      const to = linkedPage(link, path, index, pages);
      if (to) {
        add(path, to, "link");
        continue;
      }
      if (!files || link.kind !== "markdown") continue;
      const target = resolveRelative(parentOf(path), link.target);
      const file = target ? files.get(target.toLowerCase()) : undefined;
      if (!file) continue;
      if (!dots.has(file))
        dots.set(file, {
          id: file,
          kind: "file",
          label: baseName(file),
          folder: parentOf(file),
        });
      add(path, file, "file");
    }
    const entry = entries.get(path);
    if (entry) {
      const values = dots.get(path)!.values ?? {};
      for (const field of entry.fields) {
        if (field.kind !== "page") continue;
        const target = fieldTarget(values[field.key]);
        const to = target ? index.resolve(target) : null;
        if (to) add(path, to, "field");
      }
    }
    const refs = refsOf.get(path)!;
    for (const key of citedKeys(page.markdown)) {
      const ref = refs.find((other) => other.key === key) ?? refsByKey.get(key);
      const id = ref ? workId(ref) : `work:key:${key}`;
      const to = owner.get(id);
      if (to) {
        add(path, to, "cites");
        continue;
      }
      if (options.pagesOnly) continue;
      if (!dots.has(id)) {
        dots.set(id, {
          id,
          kind: "work",
          label: ref ? workLabel(ref) : key,
          folder: "",
          ...(ref ? { reference: ref } : {}),
        });
      }
      add(path, id, "cites");
    }
  }

  return { dots: [...dots.values()], lines };
}

/** How a dot near a page is tied to it. */
export type Role = "center" | "links-to" | "linked-from" | "cites" | "further";

export interface Neighbourhood extends Graph {
  roles: Record<string, Role>;
}

/**
 * The dots up to `steps` lines away from one dot, and the lines between
 * them, with each dot's tie to the one in the middle.
 */
export function neighbourhood(graph: Graph, id: string, steps = 1): Neighbourhood {
  const near = new Map<string, Set<string>>();
  const tie = (a: string, b: string) => {
    if (!near.has(a)) near.set(a, new Set());
    near.get(a)!.add(b);
  };
  for (const line of graph.lines) {
    tie(line.from, line.to);
    tie(line.to, line.from);
  }
  const keep = new Set([id]);
  let edge = [id];
  for (let step = 0; step < steps; step++) {
    const next: string[] = [];
    for (const at of edge)
      for (const other of near.get(at) ?? [])
        if (!keep.has(other)) {
          keep.add(other);
          next.push(other);
        }
    edge = next;
  }
  const dots = graph.dots.filter((dot) => keep.has(dot.id));
  const lines = graph.lines.filter((line) => keep.has(line.from) && keep.has(line.to));
  const roles: Record<string, Role> = {};
  for (const dot of dots) roles[dot.id] = dot.id === id ? "center" : "further";
  for (const line of lines) {
    if (line.from === id) roles[line.to] = line.kind === "cites" ? "cites" : "links-to";
    else if (line.to === id && roles[line.from] === "further")
      roles[line.from] = "linked-from";
  }
  return { dots, lines, roles };
}

/** How many lines each dot has. */
export function degrees(graph: Graph): Map<string, number> {
  const count = new Map<string, number>(graph.dots.map((dot) => [dot.id, 0]));
  for (const line of graph.lines) {
    count.set(line.from, (count.get(line.from) ?? 0) + 1);
    count.set(line.to, (count.get(line.to) ?? 0) + 1);
  }
  return count;
}

// ---------- The map of a project ----------

/** What the map of a project shows besides the pages that link. */
export interface Shown {
  /** Works cited without a page of their own. */
  works: boolean;
  /** Files that pages link to or show. */
  files: boolean;
  /** Pages with no line at all. */
  lonely: boolean;
}

/** The part of a graph to draw. */
export function showGraph(graph: Graph, shown: Shown): Graph {
  let dots = graph.dots.filter(
    (dot) =>
      (dot.kind !== "work" || shown.works) && (dot.kind !== "file" || shown.files),
  );
  const ids = new Set(dots.map((dot) => dot.id));
  const lines = graph.lines.filter((line) => ids.has(line.from) && ids.has(line.to));
  if (!shown.lonely) {
    const linked = new Set(lines.flatMap((line) => [line.from, line.to]));
    dots = dots.filter((dot) => linked.has(dot.id));
  }
  return { dots, lines };
}

/** A field the map can color its dots by: a choice field of a database. */
export interface ColorField {
  /** The database's page. */
  database: string;
  /** The database's name. */
  name: string;
  field: Field;
}

const COLORING = new Set(["select", "status", "tags", "checkbox"]);

/** Every choice field of the project's databases, by database. */
export function colorFields(pages: Record<string, string>): ColorField[] {
  const out: ColorField[] = [];
  for (const [path, source] of Object.entries(pages)) {
    if (!isDatabase(source)) continue;
    const settings = readDatabase(readPage(source).properties);
    for (const field of settings?.properties ?? [])
      if (COLORING.has(field.kind))
        out.push({ database: path, name: pageLabel(path, source), field });
  }
  return out.sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      (a.field.name ?? a.field.key).localeCompare(b.field.name ?? b.field.key),
  );
}

/**
 * A dot's value for a color field: the option it holds, the first of
 * its tags, "yes" or "no" for a checkbox. Null when the dot isn't an
 * entry of that database, or holds nothing.
 */
export function colorValue(dot: Dot, color: ColorField): string | null {
  if (dot.database !== color.database) return null;
  const value = dot.values?.[color.field.key];
  if (color.field.kind === "checkbox") return value === true ? "yes" : "no";
  if (Array.isArray(value)) return typeof value[0] === "string" ? value[0] : null;
  return typeof value === "string" && value ? value : null;
}

/** The ready questions the map can point out the answers to. */
export type Question =
  { kind: "unlinked" } | { kind: "cited-once" } | { kind: "unused"; database: string };

/** The lines that come into each dot: links to it, citations of it. */
function incoming(graph: Graph): Map<string, Line[]> {
  const into = new Map<string, Line[]>();
  const push = (id: string, line: Line) => {
    const list = into.get(id);
    if (list) list.push(line);
    else into.set(id, [line]);
  };
  for (const line of graph.lines) {
    push(line.to, line);
    if (line.both) push(line.from, line);
  }
  return into;
}

/**
 * The dots that answer a question, in the order of their names:
 * - `unlinked`: pages nothing links to, entries of a database left out.
 * - `cited-once`: works cited on one page only.
 * - `unused`: entries of a database no page outside it links to or cites,
 *   such as reading notes no chapter uses yet.
 */
export function pointOut(graph: Graph, question: Question): Dot[] {
  const into = incoming(graph);
  const from = (id: string) =>
    (into.get(id) ?? []).map((line) => (line.to === id ? line.from : line.to));
  const dots = graph.dots.filter((dot) => {
    switch (question.kind) {
      case "unlinked":
        return dot.kind === "page" && !dot.database && from(dot.id).length === 0;
      case "cited-once":
        return (
          (dot.kind === "work" || Boolean(dot.reference)) &&
          (into.get(dot.id) ?? []).filter((line) => line.kind === "cites").length === 1
        );
      case "unused": {
        if (dot.database !== question.database) return false;
        const own = dot.folder;
        return from(dot.id).every(
          (other) => other === question.database || parentOf(other) === own,
        );
      }
    }
  });
  return dots.sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" }),
  );
}

/** How a dot is tied to another: the line between them, seen from the first. */
export interface Tie {
  dot: Dot;
  kind: LineKind;
  /** The other dot links to or cites this one; false when this one does. */
  in: boolean;
}

/** The dots a dot has lines to, pages that use it first. */
export function tiesOf(graph: Graph, id: string): Tie[] {
  const byId = new Map(graph.dots.map((dot) => [dot.id, dot]));
  const ties: Tie[] = [];
  for (const line of graph.lines) {
    const other = line.from === id ? line.to : line.to === id ? line.from : null;
    const dot = other ? byId.get(other) : undefined;
    if (dot)
      ties.push({ dot, kind: line.kind, in: line.to === id || Boolean(line.both) });
  }
  return ties.sort(
    (a, b) =>
      Number(b.in) - Number(a.in) ||
      a.dot.label.localeCompare(b.dot.label, undefined, { numeric: true }),
  );
}
