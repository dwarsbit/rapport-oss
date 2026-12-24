import { tidyText, type Run } from "../model";

/** Text that is being typed: between our runs and the page's elements. */

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Lines on the page; a last empty line needs something in it to show. */
const linesOf = (text: string) => escape(text).replaceAll("\n", "<br>");

export function toHtml(runs: readonly Run[]): string {
  const html = runs
    .map(({ text, bold, italic }) => {
      let part = linesOf(text);
      if (italic) part = `<i>${part}</i>`;
      return bold ? `<b>${part}</b>` : part;
    })
    .join("");
  return runs.at(-1)?.text.endsWith("\n") ? `${html}<br>` : html;
}

/** What was typed, with only the styles we have. */
export function fromElement(root: Node): Run[] {
  const runs: Run[] = [];
  const walk = (node: Node, bold: boolean, italic: boolean) => {
    if (node.nodeType === 3) {
      // Browsers type a no-break space where one space would not show.
      runs.push({
        text: (node.nodeValue ?? "").replaceAll("\u00a0", " "),
        bold,
        italic,
      });
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as HTMLElement;
    const name = element.tagName;
    if (name === "BR") {
      runs.push({ text: "\n", bold, italic });
      return;
    }
    const { fontWeight, fontStyle } = element.style;
    const own = {
      bold:
        name === "B" || name === "STRONG"
          ? true
          : fontWeight
            ? fontWeight === "bold" || Number(fontWeight) >= 600
            : bold,
      italic:
        name === "I" || name === "EM"
          ? true
          : fontStyle
            ? fontStyle === "italic"
            : italic,
    };
    // Some browsers start a line with an element of its own.
    if ((name === "DIV" || name === "P") && runs.length && !endsLine(runs))
      runs.push({ text: "\n", ...own });
    element.childNodes.forEach((child) => walk(child, own.bold, own.italic));
  };
  root.childNodes.forEach((child) => walk(child, false, false));
  // The last line break only holds the line open.
  const last = runs.at(-1);
  if (last?.text === "\n") runs.pop();
  return tidyText(runs);
}

const endsLine = (runs: readonly Run[]) => runs.at(-1)?.text.endsWith("\n") ?? false;

/** Without spaces and empty lines at the end, which nobody sees. */
export function trimmed(runs: readonly Run[]): Run[] {
  const kept = runs.map((run) => ({ ...run }));
  while (kept.length) {
    const last = kept.at(-1)!;
    last.text = last.text.trimEnd();
    if (last.text) break;
    kept.pop();
  }
  return kept;
}
