import type { TaskApp, TaskPlace } from "@scholarkit/account-menu";
import { parse, stringify } from "yaml";
import { plainText, readPage, writePage, countWords } from "./page-file";
import { formatProperties, parseProperties, type Property } from "./properties";
import { parentOf } from "./paths";
import { resolveRelative } from "./links";

/**
 * A database: a page whose front matter holds a `database:` block, and
 * the pages in the folder of the same name, its entries.
 *
 * ```markdown
 * ---
 * title: Reading list
 * database:
 *   properties:
 *     - key: status
 *       kind: status
 *       options: [{ name: To read, color: sky }, { name: Read, color: green }]
 *     - key: year
 *       kind: number
 *   views:
 *     - name: Matrix
 *       columns: [year, status]
 *       sort: [{ key: year, descending: true }]
 * ---
 * ```
 *
 * An entry is an ordinary page, `Reading list/Lee and See 2004.md`,
 * whose own front matter holds its values as plain YAML
 * (`status: Read`, `year: 2004`), so it reads well in any Markdown tool.
 * Each entry is its own file, so two people editing two entries never
 * touch the same text.
 */

/** The kinds of a database's properties, in the order the picker shows them. */
export const FIELD_KINDS = [
  "text",
  "number",
  "select",
  "status",
  "tags",
  "date",
  "checkbox",
  "link",
  "citation",
  "page",
  "words",
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/** The colors an option can have. */
export const OPTION_COLORS = [
  "gray",
  "rust",
  "amber",
  "green",
  "sky",
  "violet",
  "red",
] as const;
export type OptionColor = (typeof OPTION_COLORS)[number];

export interface FieldOption {
  name: string;
  color: OptionColor;
}

/** One property every entry of the database has. */
export interface Field {
  /** The key in each entry's front matter, such as `pilot-date`. */
  key: string;
  /** The name shown, when it isn't the key as a label. */
  name?: string;
  kind: FieldKind;
  /** The choices of a select, status or tags property. */
  options?: FieldOption[];
  /** A word count's goal: the key of a number property, such as `target`. */
  target?: string;
  /** Left off published sites: notes for the owner, such as a supervisor's feedback. */
  private?: boolean;
}

export type FilterOp =
  "is" | "is-not" | "contains" | "empty" | "not-empty" | "at-least" | "at-most";

export interface Filter {
  /** A field's key, or `title`. */
  key: string;
  op: FilterOp;
  value?: string;
}

export interface Sort {
  key: string;
  descending?: boolean;
}

/** How a view lays out its entries. */
export const VIEW_TYPES = ["table", "board", "list", "gallery", "calendar"] as const;
export type ViewType = (typeof VIEW_TYPES)[number];

/** A saved way to look at the entries. */
export interface View {
  name: string;
  type: ViewType;
  /** The fields shown, in order; the title always comes first. All fields when left out. */
  columns?: string[];
  filter?: Filter[];
  sort?: Sort[];
  /** A board's columns, or a list's sections: the key of a select, status or tags property. */
  group?: string;
  /** Where a calendar puts each entry: the key of a date property. */
  date?: string;
  /** What the row under a table sums up, by field key: a total, an average, a count. */
  summary?: Record<string, Summary>;
}

/** What the row under a table can show for a column. */
export const SUMMARIES = [
  "filled",
  "empty",
  "checked",
  "sum",
  "average",
  "median",
  "min",
  "max",
] as const;
export type Summary = (typeof SUMMARIES)[number];

export interface DatabaseSettings {
  properties: Field[];
  views: View[];
}

/** The key that stands for an entry's title in filters, sorts and CSV. */
export const TITLE = "title";

/** The words of an entry's page, counted. A property no entry writes. */
const AUTOMATIC: ReadonlySet<FieldKind> = new Set(["words"]);
export const isAutomatic = (kind: FieldKind) => AUTOMATIC.has(kind);

const DATABASE_LINE = /^database:[ \t]*$/m;

/** Whether a page's file is a database. Cheap: it reads only the front matter's lines. */
export function isDatabase(source: string): boolean {
  if (!source.startsWith("---")) return false;
  return DATABASE_LINE.test(readPage(source).properties);
}

/** The folder a database's entries are in: its page's path without `.md`. */
export const entriesFolder = (path: string) => path.replace(/\.md$/i, "");

/** The database a page is an entry of, if its folder belongs to a database page. */
export function databaseOf(
  pages: Readonly<Record<string, string>>,
  path: string,
): string | null {
  const folder = parentOf(path);
  if (!folder) return null;
  const page = `${folder}.md`;
  const source = pages[page];
  return source !== undefined && isDatabase(source) ? page : null;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string =>
  typeof value === "string"
    ? value
    : typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : "";

function readField(raw: unknown): Field | null {
  if (!isObject(raw)) return null;
  const key = text(raw.key).trim();
  if (!key || key === TITLE) return null;
  const kind = (FIELD_KINDS as readonly string[]).includes(text(raw.kind))
    ? (raw.kind as FieldKind)
    : "text";
  const field: Field = { key, kind };
  const name = text(raw.name).trim();
  if (name) field.name = name;
  const target = text(raw.target).trim();
  if (kind === "words" && target) field.target = target;
  if (raw.private === true) field.private = true;
  if (Array.isArray(raw.options)) {
    field.options = raw.options
      .map((option): FieldOption | null => {
        const name = isObject(option) ? text(option.name).trim() : text(option).trim();
        if (!name) return null;
        const color = isObject(option) ? text(option.color) : "";
        return {
          name,
          color: (OPTION_COLORS as readonly string[]).includes(color)
            ? (color as OptionColor)
            : "gray",
        };
      })
      .filter((option): option is FieldOption => option !== null);
  }
  return field;
}

const FILTER_OPS: readonly FilterOp[] = [
  "is",
  "is-not",
  "contains",
  "empty",
  "not-empty",
  "at-least",
  "at-most",
];

function readView(raw: unknown, index: number): View {
  const view: View = { name: "", type: "table" };
  if (!isObject(raw)) return { ...view, name: `View ${index + 1}` };
  view.name = text(raw.name).trim() || `View ${index + 1}`;
  if ((VIEW_TYPES as readonly string[]).includes(text(raw.type)))
    view.type = raw.type as ViewType;
  if (text(raw.group).trim()) view.group = text(raw.group).trim();
  if (text(raw.date).trim()) view.date = text(raw.date).trim();
  if (Array.isArray(raw.columns))
    view.columns = raw.columns.map(text).filter((key) => key && key !== TITLE);
  if (Array.isArray(raw.filter)) {
    view.filter = raw.filter.flatMap((item): Filter[] => {
      if (!isObject(item)) return [];
      const key = text(item.key);
      const op = text(item.op) as FilterOp;
      if (!key || !FILTER_OPS.includes(op)) return [];
      return [
        item.value === undefined ? { key, op } : { key, op, value: text(item.value) },
      ];
    });
  }
  if (isObject(raw.summary)) {
    const summary: Record<string, Summary> = {};
    for (const [key, value] of Object.entries(raw.summary))
      if ((SUMMARIES as readonly string[]).includes(text(value)))
        summary[key] = value as Summary;
    if (Object.keys(summary).length) view.summary = summary;
  }
  if (Array.isArray(raw.sort)) {
    view.sort = raw.sort.flatMap((item): Sort[] => {
      if (!isObject(item) || !text(item.key)) return [];
      return [
        item.descending === true
          ? { key: text(item.key), descending: true }
          : { key: text(item.key) },
      ];
    });
  }
  return view;
}

/** A database with one property, Status, and one table view: what a new database starts as. */
export function newDatabase(viewName = "Table"): DatabaseSettings {
  return {
    properties: [
      {
        key: "status",
        kind: "status",
        options: [
          { name: "Not started", color: "gray" },
          { name: "In progress", color: "amber" },
          { name: "Done", color: "green" },
        ],
      },
    ],
    views: [{ name: viewName, type: "table" }],
  };
}

/** Lines of front matter and the `database:` block among them, as start and end line. */
function databaseBlock(lines: string[]): [number, number] | null {
  const start = lines.findIndex((line) => /^database:[ \t]*$/.test(line));
  if (start < 0) return null;
  let end = start + 1;
  while (
    end < lines.length &&
    (/^[ \t]+\S/.test(lines[end]) || lines[end].trim() === "")
  )
    end++;
  // Blank lines after the block belong to what follows.
  while (end > start + 1 && lines[end - 1].trim() === "") end--;
  return [start, end];
}

/** A database page's settings, from its front matter's other lines; null when it isn't one. */
export function readDatabase(properties: string): DatabaseSettings | null {
  const lines = properties.split(/\r?\n/);
  const block = databaseBlock(lines);
  if (!block) return null;
  let raw: unknown;
  try {
    raw = parse(lines.slice(block[0], block[1]).join("\n"));
  } catch {
    raw = null;
  }
  const settings = isObject(raw) && isObject(raw.database) ? raw.database : {};
  const seen = new Set<string>();
  const fields = (Array.isArray(settings.properties) ? settings.properties : [])
    .map(readField)
    .filter((field): field is Field => {
      if (!field || seen.has(field.key)) return false;
      seen.add(field.key);
      return true;
    });
  const views = (Array.isArray(settings.views) ? settings.views : []).map(readView);
  return {
    properties: fields,
    views: views.length ? views : [{ name: "Table", type: "table" }],
  };
}

/** The settings as YAML under `database:`, as short as they can be written. */
function databaseYaml(settings: DatabaseSettings): string {
  const plain = {
    database: {
      properties: settings.properties.map((field) => ({
        key: field.key,
        ...(field.name ? { name: field.name } : {}),
        kind: field.kind,
        ...(field.options?.length ? { options: field.options } : {}),
        ...(field.target ? { target: field.target } : {}),
        ...(field.private ? { private: true } : {}),
      })),
      views: settings.views.map((view) => ({
        name: view.name,
        ...(view.type !== "table" ? { type: view.type } : {}),
        ...(view.columns ? { columns: view.columns } : {}),
        ...(view.filter?.length ? { filter: view.filter } : {}),
        ...(view.sort?.length ? { sort: view.sort } : {}),
        ...(view.group ? { group: view.group } : {}),
        ...(view.date ? { date: view.date } : {}),
        ...(view.summary && Object.keys(view.summary).length
          ? { summary: view.summary }
          : {}),
      })),
    },
  };
  return stringify(plain, { flowCollectionPadding: true, lineWidth: 0 }).trimEnd();
}

/** The front matter's other lines with the database's settings written in. Other lines stay as they are. */
export function writeDatabase(properties: string, settings: DatabaseSettings): string {
  const lines = properties ? properties.split(/\r?\n/) : [];
  const block = databaseBlock(lines);
  const yaml = databaseYaml(settings).split("\n");
  if (!block) return [...lines, ...yaml].join("\n");
  return [...lines.slice(0, block[0]), ...yaml, ...lines.slice(block[1])].join("\n");
}

/** A value as an entry holds it, read for its field's kind. */
export type CellValue = string | number | boolean | string[] | null;

export interface Entry {
  path: string;
  title: string;
  /** Values by key, as written in the entry's front matter. */
  values: Record<string, CellValue>;
  /** Words in the entry's page. */
  words: number;
  /** The entry's place, from its `order` property. */
  order?: number;
  /** The first picture in the entry's page, as a path in the project or a web address. */
  image?: string;
  /** The start of the entry's text, for a card. */
  excerpt: string;
}

const IMAGE = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/;

/** The first picture a page's body shows, as a path in the project or a web address. */
function firstImage(markdown: string, dir: string): string | undefined {
  const src = IMAGE.exec(markdown)?.[1];
  if (!src) return undefined;
  if (/^(?:https?:|data:image\/)/i.test(src)) return src;
  return resolveRelative(dir, decodeURI(src)) ?? undefined;
}

function valueOf(property: Exclude<Property, { kind: "raw" }>): CellValue {
  switch (property.kind) {
    case "boolean":
      return property.value;
    case "list":
      return property.value;
    case "number":
      return Number(property.value);
    default:
      return property.value === "" ? null : property.value;
  }
}

/** An entry's values, by key, from its front matter. */
export function readValues(properties: string): Record<string, CellValue> {
  const values: Record<string, CellValue> = {};
  for (const property of parseProperties(properties)) {
    if (property.kind !== "raw") values[property.key] = valueOf(property);
  }
  return values;
}

/**
 * An entry's front matter in two: the lines of its database's fields, and the rest, each line
 * with the indented lines under it. `joinEntryProperties` puts them back together.
 */
export function splitEntryProperties(
  properties: string,
  fields: Field[],
): { own: string; rest: string } {
  const keys = new Set(fields.map((field) => field.key));
  const own: string[] = [];
  const rest: string[] = [];
  let into = rest;
  for (const line of properties ? properties.split("\n") : []) {
    if (!/^\s/.test(line) && !line.startsWith("- ")) {
      const key = /^([^:#\s][^:]*):/.exec(line)?.[1]?.trim();
      into = key !== undefined && keys.has(key) ? own : rest;
    }
    into.push(line);
  }
  return { own: own.join("\n"), rest: rest.join("\n") };
}

export const joinEntryProperties = (own: string, rest: string) =>
  [own, rest].filter(Boolean).join("\n");

/** The database's entries: the pages directly in its folder, in the order of their `order`, then by title. */
export function readEntries(
  pages: Readonly<Record<string, string>>,
  path: string,
): Entry[] {
  const folder = entriesFolder(path);
  const entries: Entry[] = [];
  for (const [file, source] of Object.entries(pages)) {
    if (parentOf(file) !== folder) continue;
    const page = readPage(source);
    const values = readValues(page.properties);
    const order = typeof values.order === "number" ? values.order : undefined;
    const plain = plainText(page.markdown);
    entries.push({
      path: file,
      title: page.title || file.slice(folder.length + 1).replace(/\.md$/i, ""),
      values,
      words: countWords(plain),
      order,
      image: firstImage(page.markdown, folder),
      excerpt: plain.replace(/\s+/g, " ").trim().slice(0, 240),
    });
  }
  return entries.sort(
    (a, b) =>
      (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY) ||
      a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }),
  );
}

/** What a cell shows for a field: the title, a counted value, or what the entry writes. */
export function cellOf(entry: Entry, key: string, kind?: FieldKind): CellValue {
  if (key === TITLE) return entry.title;
  if (kind === "words") return entry.words;
  return entry.values[key] ?? null;
}

/** A value as words, for search, filters on text and CSV. */
export function cellText(value: CellValue): string {
  if (value === null) return "";
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

const isEmpty = (value: CellValue) =>
  value === null ||
  value === "" ||
  value === false ||
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === "number" && Number.isNaN(value));

function matches(value: CellValue, filter: Filter): boolean {
  const wanted = (filter.value ?? "").trim().toLowerCase();
  switch (filter.op) {
    case "empty":
      return isEmpty(value);
    case "not-empty":
      return !isEmpty(value);
    case "is":
    case "is-not": {
      const is = Array.isArray(value)
        ? value.some((item) => item.toLowerCase() === wanted)
        : typeof value === "boolean"
          ? String(value) === wanted
          : cellText(value).toLowerCase() === wanted;
      return filter.op === "is" ? is : !is;
    }
    case "contains":
      return cellText(value).toLowerCase().includes(wanted);
    case "at-least":
    case "at-most": {
      if (isEmpty(value)) return false;
      // Numbers compare as numbers, dates as their ISO text.
      const number = Number(wanted);
      const less =
        typeof value === "number" && !Number.isNaN(number)
          ? value < number
          : cellText(value) < wanted;
      const more =
        typeof value === "number" && !Number.isNaN(number)
          ? value > number
          : cellText(value) > wanted;
      return filter.op === "at-least" ? !less : !more;
    }
  }
}

function compare(a: CellValue, b: CellValue, field: Field | undefined): number {
  // Empty values go last, whichever way the sort runs.
  if (isEmpty(a) || isEmpty(b)) return 0;
  if (field?.options?.length && typeof a === "string" && typeof b === "string") {
    // A select or status sorts in the order of its options.
    const names = field.options.map((option) => option.name);
    const ia = names.indexOf(a);
    const ib = names.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
  }
  if (typeof a === "number" && typeof b === "number") return a - b;
  return cellText(a).localeCompare(cellText(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

/**
 * Fill column: the assistant reads entries' pages and proposes a value of a
 * property for each, as one task in the background. The database shows what
 * comes in as suggestions.
 */
export interface FillHost {
  app: TaskApp;
  /** The open project: its tasks belong to the databases shown here. */
  place: TaskPlace;
  /**
   * Starts the task, with one question per entry, the database at `place.path` and `FillData`.
   * Rejects with why it can't, such as an assistant that isn't set up.
   */
  start(path: string, field: Field, ask: string, entries: Entry[]): Promise<void>;
}

/** What a fill keeps with its questions: which property, and the entry each one is about. */
export interface FillData {
  field: Field;
  entries: string[];
}

/** The kinds of property the assistant can fill in from an entry's page. */
export const isFillable = (kind: FieldKind) =>
  !["citation", "page", "words"].includes(kind);

/**
 * A value for a property from the assistant's answer, read for the
 * property's kind; null when the answer doesn't fit it, or says the page
 * doesn't tell.
 */
export function valueFromAnswer(field: Field, answer: string): CellValue {
  const line = (answer.trim().split(/\r?\n/)[0] ?? "")
    .trim()
    .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "")
    .replace(/\.$/, "")
    .trim();
  if (!line || /^unknown$/i.test(line)) return null;
  const option = (name: string) =>
    field.options?.find((one) => one.name.toLowerCase() === name.trim().toLowerCase())
      ?.name;
  switch (field.kind) {
    case "number": {
      const digits = /-?\d[\d,. ]*/.exec(line)?.[0].trim() ?? "";
      // Thousands written with commas or spaces: 1,036 or 12 000.
      const plain = digits.replace(/[, ](?=\d{3}(?:\D|$))/g, "").replace(",", ".");
      const number = Number(plain);
      return digits && Number.isFinite(number) ? number : null;
    }
    case "date":
      return /\d{4}-\d{2}-\d{2}/.exec(line)?.[0] ?? null;
    case "checkbox":
      return /^(?:yes|true)\b/i.test(line)
        ? true
        : /^(?:no|false)\b/i.test(line)
          ? false
          : null;
    case "select":
    case "status":
      return field.options?.length ? (option(line) ?? null) : line;
    case "tags": {
      const tags = line
        .split(/[;,]/)
        .map((tag) => option(tag) ?? tag.trim())
        .filter(Boolean);
      return tags.length ? [...new Set(tags)] : null;
    }
    case "link":
      return /^https?:\/\/\S+$/i.test(line) ? line : null;
    default:
      return line.slice(0, 300);
  }
}

/** The summaries a column of this kind can have under a table. */
export function summariesFor(kind: FieldKind): Summary[] {
  switch (kind) {
    case "number":
    case "words":
      return ["filled", "empty", "sum", "average", "median", "min", "max"];
    case "date":
      return ["filled", "empty", "min", "max"];
    case "checkbox":
      return ["checked"];
    default:
      return ["filled", "empty"];
  }
}

/**
 * A column summed up over the entries a table shows: a count, a number,
 * or for dates the earliest or latest day. Null when there is nothing to
 * sum up, such as the average of no numbers.
 */
export function summarize(
  entries: Entry[],
  field: Field,
  summary: Summary,
): number | string | null {
  const values = entries.map((entry) => cellOf(entry, field.key, field.kind));
  switch (summary) {
    case "filled":
      return values.filter((value) => !isEmpty(value)).length;
    case "empty":
      return values.filter(isEmpty).length;
    case "checked":
      return values.filter((value) => value === true).length;
    default:
      break;
  }
  if (field.kind === "date") {
    const days = values
      .map(dayOf)
      .filter((day): day is string => day !== null)
      .sort();
    if (!days.length || (summary !== "min" && summary !== "max")) return null;
    return summary === "min" ? days[0] : days[days.length - 1];
  }
  const numbers = values
    .map((value) => (typeof value === "number" ? value : Number(cellText(value))))
    .filter((value, at) => !isEmpty(values[at]) && Number.isFinite(value))
    .sort((a, b) => a - b);
  if (!numbers.length) return null;
  const sum = numbers.reduce((total, value) => total + value, 0);
  const middle = Math.floor(numbers.length / 2);
  switch (summary) {
    case "sum":
      return sum;
    case "average":
      return sum / numbers.length;
    case "median":
      return numbers.length % 2
        ? numbers[middle]
        : (numbers[middle - 1] + numbers[middle]) / 2;
    case "min":
      return numbers[0];
    case "max":
      return numbers[numbers.length - 1];
  }
}

/** The entries a view shows, filtered and sorted, with a search over their titles and values. */
export function applyView(
  entries: Entry[],
  view: View,
  fields: Field[],
  search = "",
): Entry[] {
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const kindOf = (key: string) => byKey.get(key)?.kind;
  const query = search.trim().toLowerCase();
  const shown = entries.filter(
    (entry) =>
      (view.filter ?? []).every((filter) =>
        matches(cellOf(entry, filter.key, kindOf(filter.key)), filter),
      ) &&
      (!query ||
        [
          entry.title,
          ...fields.map((field) => cellText(cellOf(entry, field.key, field.kind))),
        ]
          .join("\n")
          .toLowerCase()
          .includes(query)),
  );
  const sorts = view.sort ?? [];
  if (!sorts.length) return shown;
  return [...shown].sort((a, b) => {
    for (const sort of sorts) {
      const va = cellOf(a, sort.key, kindOf(sort.key));
      const vb = cellOf(b, sort.key, kindOf(sort.key));
      const ea = isEmpty(va);
      const eb = isEmpty(vb);
      if (ea !== eb) return ea ? 1 : -1;
      const order = compare(va, vb, byKey.get(sort.key));
      if (order) return sort.descending ? -order : order;
    }
    return 0;
  });
}

/** One column of a board or section of a list: the entries with one option, or with none. */
export interface Group {
  /** The option's name; empty for the entries without one. */
  name: string;
  option?: FieldOption;
  entries: Entry[];
}

/** The property a board or list groups by: the view's, or the first select or status. */
export function groupField(view: View, fields: Field[]): Field | null {
  const groupable = (field: Field) =>
    field.kind === "select" || field.kind === "status" || field.kind === "tags";
  const named = fields.find((field) => field.key === view.group && groupable(field));
  if (named) return named;
  if (view.type !== "board") return null;
  return (
    fields.find((field) => field.kind === "status") ??
    fields.find((field) => field.kind === "select") ??
    null
  );
}

/**
 * Entries by the option they have, in the order of the options, then
 * the names the entries use that aren't options, then the ones without
 * one. An entry with several tags shows in each of their groups.
 */
export function groupEntries(entries: Entry[], field: Field): Group[] {
  const groups = new Map<string, Group>();
  for (const option of field.options ?? [])
    groups.set(option.name, { name: option.name, option, entries: [] });
  const none: Group = { name: "", entries: [] };
  for (const entry of entries) {
    const value = entry.values[field.key];
    const names = (Array.isArray(value) ? value : [cellText(value ?? null)]).filter(
      Boolean,
    );
    if (!names.length) none.entries.push(entry);
    for (const name of names) {
      if (!groups.has(name)) groups.set(name, { name, entries: [] });
      groups.get(name)?.entries.push(entry);
    }
  }
  return [...groups.values(), none];
}

/** The date property a calendar uses: the view's, or the first date property. */
export function dateField(view: View, fields: Field[]): Field | null {
  return (
    fields.find((field) => field.key === view.date && field.kind === "date") ??
    fields.find((field) => field.kind === "date") ??
    null
  );
}

/** A date property's value as `YYYY-MM-DD`, or null when it isn't one. */
export function dayOf(value: CellValue): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(cellText(value));
  return match ? match[1] : null;
}

/** The 42 days a month's calendar shows, Monday first, as `YYYY-MM-DD`. */
export function monthDays(year: number, month: number): string[] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) =>
    new Date(Date.UTC(year, month, 1 - lead + i)).toISOString().slice(0, 10),
  );
}

/** The fields a view shows, in its order: its columns, or every field. */
export function viewFields(view: View, fields: Field[]): Field[] {
  if (!view.columns) return fields;
  const byKey = new Map(fields.map((field) => [field.key, field]));
  return view.columns
    .map((key) => byKey.get(key))
    .filter((field): field is Field => field !== undefined);
}

/** A property's line as the entry writes it for a field's kind, or null to take the line out. */
function propertyFor(field: Field, value: CellValue): Property | null {
  if (isEmpty(value) && field.kind !== "checkbox") return null;
  const key = field.key;
  switch (field.kind) {
    case "checkbox":
      return value === true ? { kind: "boolean", key, value: true } : null;
    case "tags":
      return {
        kind: "list",
        key,
        value: Array.isArray(value)
          ? value
          : cellText(value)
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean),
      };
    case "number": {
      const number = typeof value === "number" ? value : Number(cellText(value));
      return Number.isNaN(number)
        ? { kind: "text", key, value: cellText(value) }
        : { kind: "number", key, value: String(number) };
    }
    case "date":
      return { kind: "date", key, value: cellText(value) };
    case "link":
      return { kind: "link", key, value: cellText(value) };
    default:
      return { kind: "text", key, value: cellText(value) };
  }
}

/** An entry's file with one value set, or taken out when empty. Other lines stay as written. */
export function setEntryValue(source: string, field: Field, value: CellValue): string {
  if (isAutomatic(field.kind)) return source;
  const page = readPage(source);
  return writePage({ ...page, properties: setValue(page.properties, field, value) });
}

/** Front matter with one value set, or taken out when empty. Other lines stay as written. */
export function setValue(front: string, field: Field, value: CellValue): string {
  if (isAutomatic(field.kind)) return front;
  const properties = parseProperties(front);
  const at = properties.findIndex(
    (property) => property.kind !== "raw" && property.key === field.key,
  );
  const next = propertyFor(field, value);
  const changed =
    at < 0
      ? next
        ? [...properties, next]
        : properties
      : properties.flatMap((property, index) =>
          index === at ? (next ? [next] : []) : [property],
        );
  return formatProperties(changed);
}

/** A new entry's file: its title and the values it starts with. */
export function newEntry(
  title: string,
  fields: Field[],
  values: Record<string, CellValue> = {},
  markdown = "",
): string {
  let source = writePage({ title, properties: "", markdown });
  for (const field of fields) {
    if (field.key in values) source = setEntryValue(source, field, values[field.key]);
  }
  return source;
}

/** A field's key made from a name, not yet taken by another field or the title. */
export function freeKey(name: string, fields: Field[]): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "property";
  const taken = new Set([TITLE, "order", ...fields.map((field) => field.key)]);
  for (let n = 1; ; n++) {
    const key = n === 1 ? base : `${base}-${n}`;
    if (!taken.has(key)) return key;
  }
}

/** The name a field shows: its own, or its key as a label. */
export function fieldName(field: Field): string {
  if (field.name) return field.name;
  const words = field.key.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// ---------- CSV ----------

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) || /^\s|\s$/.test(value)
    ? `"${value.replace(/"/g, '""')}"`
    : value;
}

/** A view's entries as CSV: a header row, then one row per entry, the title first. */
export function toCsv(entries: Entry[], fields: Field[], titleName = "Title"): string {
  const header = [titleName, ...fields.map(fieldName)];
  const rows = entries.map((entry) => [
    entry.title,
    ...fields.map((field) => cellText(cellOf(entry, field.key, field.kind))),
  ]);
  return (
    [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n"
  );
}

/** Reads CSV as rows of cells. Quoted cells may hold commas, quotes and line breaks. */
export function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const text = source.replace(/^\uFEFF/, "");
  // A semicolon file, as spreadsheets write it in much of Europe.
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const separator =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0)
      ? ";"
      : ",";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === "") {
      quoted = true;
    } else if (char === separator) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ""));
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)$/;

/** The kind a column's values suggest: numbers, dates, yes or no, a few repeated choices, or text. */
function guessKind(values: string[]): FieldKind {
  const filled = values.map((value) => value.trim()).filter(Boolean);
  if (!filled.length) return "text";
  if (filled.every((value) => NUMBER.test(value))) return "number";
  if (filled.every((value) => DATE.test(value))) return "date";
  if (filled.every((value) => /^(?:true|false|yes|no)$/i.test(value)))
    return "checkbox";
  if (filled.every((value) => /^https?:\/\/\S+$/i.test(value))) return "link";
  const distinct = new Set(filled);
  if (
    distinct.size <= 8 &&
    distinct.size < filled.length &&
    filled.every((v) => v.length <= 40)
  )
    return "select";
  return "text";
}

const COLOR_CYCLE: OptionColor[] = [
  "sky",
  "amber",
  "green",
  "violet",
  "rust",
  "red",
  "gray",
];

/**
 * CSV rows as entries for a database: the column named Title or Name,
 * or else the first, gives each entry's title. Columns that match a
 * field by name fill it; the others become new fields, of the kind
 * their values suggest.
 */
export function fromCsv(
  source: string,
  fields: Field[],
): {
  fields: Field[];
  rows: Array<{ title: string; values: Record<string, CellValue> }>;
} {
  const [header = [], ...rows] = parseCsv(source);
  const names = header.map((name) => name.trim());
  let titleAt = names.findIndex((name) => /^(?:title|name)$/i.test(name));
  if (titleAt < 0) titleAt = 0;
  const all = [...fields];
  const columns = names.map((name, index): Field | null => {
    if (index === titleAt) return null;
    const known = all.find(
      (field) =>
        fieldName(field).toLowerCase() === name.toLowerCase() ||
        field.key === name.toLowerCase(),
    );
    if (known) return known;
    const kind = guessKind(rows.map((row) => row[index] ?? ""));
    const field: Field = { key: freeKey(name, all), kind };
    if (fieldName(field) !== name && name) field.name = name;
    if (kind === "select") {
      const choices = [
        ...new Set(rows.map((row) => (row[index] ?? "").trim()).filter(Boolean)),
      ];
      field.options = choices.map((choice, n) => ({
        name: choice,
        color: COLOR_CYCLE[n % COLOR_CYCLE.length],
      }));
    }
    all.push(field);
    return field;
  });
  return {
    fields: all,
    rows: rows.map((row) => {
      const values: Record<string, CellValue> = {};
      columns.forEach((field, index) => {
        if (!field) return;
        const raw = (row[index] ?? "").trim();
        if (!raw) return;
        values[field.key] =
          field.kind === "number"
            ? Number(raw)
            : field.kind === "checkbox"
              ? /^(?:true|yes)$/i.test(raw)
              : field.kind === "tags"
                ? raw
                    .split(/[;,]/)
                    .map((item) => item.trim())
                    .filter(Boolean)
                : raw;
      });
      return { title: (row[titleAt] ?? "").trim(), values };
    }),
  };
}

// ---------- the block in other pages ----------

/** What a ```database block in a page names: the database's page and the view. */
export interface DatabaseBlock {
  source: string;
  view?: string;
}

/** Reads the text of a ```database block: `source:` and `view:` lines. */
export function readDatabaseBlock(code: string): DatabaseBlock | null {
  let raw: unknown;
  try {
    raw = parse(code);
  } catch {
    return null;
  }
  if (!isObject(raw)) return null;
  const source = text(raw.source).trim();
  if (!source) return null;
  const view = text(raw.view).trim();
  return view ? { source, view } : { source };
}

/** Writes the text of a ```database block. */
export function writeDatabaseBlock(block: DatabaseBlock): string {
  return stringify(block, { lineWidth: 0 }).trimEnd();
}
