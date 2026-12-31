import { studentEmail, studentName, studentNumber } from "./students.js";

/**
 * A list of students as a teacher pastes it: from a spreadsheet (tabs, commas or semicolons
 * between the columns, in any order), or from a mail program (`Noor El Amrani <noor@…>`).
 */

export type ListedStudent = { name: string; email: string; number: string | null };

/** The students in the text, and the lines that aren't one. An address counts once. */
export function readStudents(text: string): {
  students: ListedStudent[];
  unread: string[];
} {
  const students = new Map<string, ListedStudent>();
  const unread: string[] = [];
  const lines = text
    // Addresses copied from a mail program are on one line.
    .replace(/>\s*[,;]\s*/g, ">\n")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  lines.forEach((line, n) => {
    const student = readLine(line);
    if (student) {
      if (!students.has(student.email)) students.set(student.email, student);
    } else if (n > 0 || line.includes("@")) unread.push(line);
    // A first line without an address is the header of the columns.
  });
  return { students: [...students.values()], unread };
}

function readLine(line: string): ListedStudent | null {
  const mail = /^"?([^"<]*?)"?\s*<([^>]+)>$/.exec(line);
  const cells = mail ? [mail[1]!, mail[2]!] : cellsOf(line);
  const at = cells.findIndex((cell) => cell.includes("@"));
  if (at < 0) return null;
  const email = studentEmail.safeParse(cells[at]);
  if (!email.success) return null;
  const rest = cells.filter((cell, n) => n !== at && cell);
  // A student number has digits, a name has none.
  const number = rest.find((cell) => /\d/.test(cell)) ?? null;
  const names = rest.filter((cell) => !/\d/.test(cell));
  const name = studentName.safeParse(
    // "El Amrani, Noor" in two columns still reads as a name.
    names.join(" ") || email.data.slice(0, email.data.indexOf("@")),
  );
  const kept = number === null ? null : studentNumber.safeParse(number);
  if (!name.success || (kept && !kept.success)) return null;
  return { name: name.data, email: email.data, number: kept?.data ?? null };
}

/** The cells of a line: by tabs, else semicolons, else commas outside quotes. */
function cellsOf(line: string): string[] {
  const separator = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
  const cells: string[] = [""];
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === separator && !quoted) cells.push("");
    else cells[cells.length - 1] += char;
  }
  return cells.map((cell) => cell.trim());
}
