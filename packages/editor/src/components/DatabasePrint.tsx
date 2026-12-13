/* A database on paper: the PDF, Word, HTML and course exports draw a view this way. */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { formatNumber, t } from "@scholarkit/i18n";
import {
  applyView,
  cellOf,
  cellText,
  dateField,
  dayOf,
  fieldName,
  groupEntries,
  groupField,
  readDatabase,
  readEntries,
  viewFields,
  type CellValue,
  type Entry,
  type Field,
  type View,
} from "../lib/database";
import { linkIndex } from "../lib/links";
import { summaryLabel, summaryText } from "./DatabaseSummary";
import { readPage } from "../lib/page-file";
import { familyName, pageReferences, type Reference } from "../references/reference";

/** The project's pages, by path: what a database on paper reads its entries from. */
const PrintPages = createContext<Readonly<Record<string, string>> | null>(null);
export const PrintPagesProvider = PrintPages.Provider;

/** A work as a citation names it in a table: "Lee and See, 2004". */
export function shortCitation(ref: Reference): string {
  const names = (ref.author.length ? ref.author : ref.editor).map(familyName);
  const who =
    names.length > 2
      ? `${names[0]} et al.`
      : names.length === 2
        ? `${names[0]} and ${names[1]}`
        : (names[0] ?? ref.title);
  return [who, ref.year].filter(Boolean).join(", ");
}

const DAY = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const MONTH = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dayText = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`));

/** Whole numbers under 10,000, such as years, read better without a separator. */
const plainNumber = (value: number) =>
  Number.isInteger(value) && Math.abs(value) < 10000
    ? String(value)
    : formatNumber(value);

interface Lookups {
  pageTitle: (target: string) => string;
  citation: (key: string) => string;
}

/** A value as words on paper, for its field's kind. */
function valueText(field: Field, value: CellValue, look: Lookups): string {
  if (value === null || value === "") return "";
  switch (field.kind) {
    case "checkbox":
      return value === true ? t("Yes") : "";
    case "date": {
      const day = dayOf(value);
      return day ? dayText(day) : cellText(value);
    }
    case "number":
    case "words":
      return typeof value === "number" ? plainNumber(value) : cellText(value);
    case "page":
      return look.pageTitle(cellText(value));
    case "citation":
      return look.citation(cellText(value).replace(/^@/, ""));
    default:
      return cellText(value);
  }
}

function Rows({
  entries,
  fields,
  look,
  summary,
}: {
  entries: Entry[];
  fields: Field[];
  look: Lookups;
  summary?: View["summary"];
}) {
  return (
    <table className="print-db-table">
      <thead>
        <tr>
          <th>
            <p>{t("Title")}</p>
          </th>
          {fields.map((field) => (
            <th key={field.key}>
              <p>{fieldName(field)}</p>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.path}>
            <td>
              <p>{entry.title || t("Untitled")}</p>
            </td>
            {fields.map((field) => (
              <td key={field.key}>
                <p>{valueText(field, cellOf(entry, field.key, field.kind), look)}</p>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {summary && fields.some((field) => summary[field.key]) && (
        <tfoot>
          <tr>
            <td>
              <p />
            </td>
            {fields.map((field) => {
              const kind = summary[field.key];
              return (
                <td key={field.key}>
                  <p>
                    {kind &&
                      `${summaryLabel(kind, field)} ${summaryText(entries, field, kind)}`}
                  </p>
                </td>
              );
            })}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

/**
 * One view of a database, as paper has it: a table, a
 * table per column of a board or section of a list, and a calendar as
 * a list of dates by month. `view` names it; the first view otherwise.
 */
export function DatabasePrint({
  source,
  view: name,
}: {
  /** The database's page: its path, or its name as a block writes it. */
  source: string;
  view?: string;
}) {
  const pages = useContext(PrintPages);
  const data = useMemo(() => {
    if (!pages) return null;
    const index = linkIndex(pages);
    const path = source in pages ? source : index.resolve(source);
    if (!path || pages[path] === undefined) return null;
    const settings = readDatabase(readPage(pages[path]).properties);
    if (!settings) return null;
    const refs = new Map<string, Reference>();
    for (const source of Object.values(pages))
      for (const ref of pageReferences(readPage(source).markdown))
        if (!refs.has(ref.key)) refs.set(ref.key, ref);
    const look: Lookups = {
      pageTitle: (target) => {
        const to = index.resolve(target);
        return (to && readPage(pages[to]).title.trim()) || target;
      },
      citation: (key) => {
        const ref = refs.get(key);
        return ref ? shortCitation(ref) : key;
      },
    };
    return {
      title: readPage(pages[path]).title.trim() || t("Untitled"),
      settings,
      entries: readEntries(pages, path),
      look,
    };
  }, [pages, source]);
  if (!data) return null;
  const { settings, look } = data;
  const view: View =
    settings.views.find((other) => other.name === name) ?? settings.views[0];
  const fields = settings.properties;
  const shown = applyView(data.entries, view, fields);
  let columns = viewFields(view, fields);
  let body: ReactNode;

  const date = view.type === "calendar" ? dateField(view, fields) : null;
  const group = date ? null : groupField(view, fields);
  if (date) {
    columns = columns.filter((field) => field.key !== date.key);
    const dated = shown
      .map((entry) => ({ entry, day: dayOf(entry.values[date.key] ?? null) }))
      .filter((item): item is { entry: Entry; day: string } => item.day !== null)
      .sort((a, b) => a.day.localeCompare(b.day));
    const months = new Map<string, typeof dated>();
    for (const item of dated) {
      const month = item.day.slice(0, 7);
      months.set(month, [...(months.get(month) ?? []), item]);
    }
    body = [...months].map(([month, items]) => (
      <div key={month}>
        <p className="print-db-group">
          {MONTH.format(new Date(`${month}-01T00:00:00Z`))}
        </p>
        <ul>
          {items.map(({ entry, day }) => (
            <li key={entry.path}>
              {dayText(day)}: {entry.title || t("Untitled")}
            </li>
          ))}
        </ul>
      </div>
    ));
  } else if (group) {
    columns = columns.filter((field) => field.key !== group.key);
    body = groupEntries(shown, group)
      .filter((part) => part.entries.length)
      .map((part) => (
        <div key={part.name || "\u0000"}>
          <p className="print-db-group">
            {part.name || t("No {name}", { name: fieldName(group) })}
          </p>
          <Rows entries={part.entries} fields={columns} look={look} />
        </div>
      ));
  } else {
    body = <Rows entries={shown} fields={columns} look={look} summary={view.summary} />;
  }

  return (
    <div className="print-db">
      <p className="print-db-title">
        {settings.views.length > 1 ? `${data.title}: ${view.name}` : data.title}
      </p>
      {body}
    </div>
  );
}

/** Whether an export is drawing: then a database block prints its view. */
export const usePrintPages = () => useContext(PrintPages);
