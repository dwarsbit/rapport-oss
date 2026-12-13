import { binderReference, type BinderWork } from "../references/binders";
import { toBibliographyFence, writeBibliography } from "../references/reference";
import type { CellValue, Field } from "./database";

/** A new entry: its title, its values and the page's text. */
export interface NewEntry {
  title: string;
  values: Record<string, CellValue>;
  markdown?: string;
}

/**
 * One entry per work from a binder: the title, the first citation
 * property set to the work's key, a year where the database keeps one,
 * the first step of its status,
 * and the reference itself in the entry's page, so the key resolves
 * there and in every export. `taken` holds the keys the project
 * already uses; new keys don't repeat them.
 */
export function entriesFromWorks(
  works: BinderWork[],
  fields: Field[],
  taken: Iterable<string>,
): NewEntry[] {
  const keys = new Set(taken);
  const citation = fields.find((field) => field.kind === "citation");
  const status = fields.find(
    (field) => field.kind === "status" && field.options?.length,
  );
  const year = fields.find(
    (field) => field.kind === "number" && field.key.toLowerCase() === "year",
  );
  return works.map((work) => {
    const ref = binderReference(work, keys);
    keys.add(ref.key);
    const values: Record<string, CellValue> = {};
    if (citation) values[citation.key] = ref.key;
    // A paper just added is one still to read: the first step of a status.
    if (status?.options?.[0]) values[status.key] = status.options[0].name;
    const when = Number.parseInt(work.year, 10);
    if (year && Number.isFinite(when)) values[year.key] = when;
    return {
      title: work.title.trim() || ref.key,
      values,
      markdown: `${toBibliographyFence(writeBibliography([ref]))}\n`,
    };
  });
}
