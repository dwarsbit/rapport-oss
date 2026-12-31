/** Tables as files a spreadsheet opens: results in Primer and in Courses. */

export type CsvCell = string | number | null;

/** Where a decimal is a comma, Excel splits columns at semicolons. */
export const csvSeparator = (formatNumber: (value: number) => string) =>
  formatNumber(1.5).includes(",") ? ";" : ",";

/**
 * Rows as CSV. Text a spreadsheet would run as a formula starts with an apostrophe: students type
 * their own names.
 */
export function csvOf(rows: CsvCell[][], separator: string): string {
  const cell = (value: CsvCell) => {
    if (value === null) return "";
    if (typeof value === "number") return String(value);
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /["\n\r,;\t]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return rows.map((row) => row.map(cell).join(separator)).join("\r\n") + "\r\n";
}

/** Saves CSV as "<name>.csv". The mark at its start tells Excel that it is UTF-8. */
export function saveCsv(name: string, csv: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, " ").trim()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1_000);
}
