/* The row under a table that sums up its columns: a total, an average, a count. */
import { formatNumber, t } from "@scholarkit/i18n";
import {
  fieldName,
  summarize,
  summariesFor,
  type Entry,
  type Field,
  type Summary,
} from "../lib/database";
import type { MenuAt } from "./ContextMenu";

export const summaryLabel = (summary: Summary, field: Field): string => {
  switch (summary) {
    case "filled":
      return t("Filled");
    case "empty":
      return t("Empty");
    case "checked":
      return t("Checked");
    case "sum":
      return t("Sum");
    case "average":
      return t("Average");
    case "median":
      return t("Median");
    case "min":
      return field.kind === "date" ? t("Earliest") : t("Smallest");
    case "max":
      return field.kind === "date" ? t("Latest") : t("Largest");
  }
};

const DAY = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** A summary's value as the row shows it. */
export function summaryText(entries: Entry[], field: Field, summary: Summary): string {
  const value = summarize(entries, field, summary);
  if (value === null) return "–";
  if (typeof value === "string") return DAY.format(new Date(`${value}T00:00:00Z`));
  if (summary === "checked" && entries.length)
    return t("{count} of {total}", {
      count: formatNumber(value),
      total: formatNumber(entries.length),
    });
  const rounded = Math.round(value * 100) / 100;
  // Whole numbers under 10,000, such as years, read better without a separator.
  return Number.isInteger(rounded) && Math.abs(rounded) < 10000
    ? String(rounded)
    : formatNumber(rounded);
}

/** One column's cell of the row: what it sums up, and a menu to change that. */
export function SummaryCell({
  field,
  entries,
  summary,
  onMenu,
  onChange,
}: {
  field: Field;
  entries: Entry[];
  summary: Summary | undefined;
  onMenu: (menu: MenuAt) => void;
  onChange: (summary: Summary | undefined) => void;
}) {
  return (
    <button
      type="button"
      className="db-summary"
      aria-label={t("Sum up {name}", { name: fieldName(field) })}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        onMenu({
          x: box.left,
          y: box.bottom + 4,
          entries: [
            { label: t("None"), onSelect: () => onChange(undefined) },
            "separator",
            ...summariesFor(field.kind).map((one) => ({
              label: summaryLabel(one, field),
              onSelect: () => onChange(one),
            })),
          ],
        });
      }}
    >
      {summary ? (
        <>
          {summary !== "checked" && (
            <span className="text-muted-foreground">
              {summaryLabel(summary, field)}
            </span>
          )}
          <span className="tabular-nums">{summaryText(entries, field, summary)}</span>
        </>
      ) : (
        <span className="db-summary-empty">{t("Sum up")}</span>
      )}
    </button>
  );
}
