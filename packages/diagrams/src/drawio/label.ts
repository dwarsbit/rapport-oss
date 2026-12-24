import { tidyText, type Run, type Small } from "../model";
import { number, type Style } from "./cells";

export interface Label {
  runs: Run[];
  /** Some of its look is gone: a color, a size, a line under it. */
  plainer: boolean;
  link: boolean;
}

const BLOCKS = new Set(
  "ADDRESS BLOCKQUOTE DIV H1 H2 H3 H4 H5 H6 LI OL P PRE TABLE TR UL".split(" "),
);
const PLAINER = new Set("DEL HR IMG S STRIKE TABLE U".split(" "));

/** A cell's text. HTML is only read for its words: nothing in it is shown, run or loaded. */
export function readLabel(value: string, style: Style, usualBold = false): Label {
  const bits = number(style.get("fontStyle"), usualBold ? 1 : 0);
  const base = { bold: Boolean(bits & 1), italic: Boolean(bits & 2) };
  const label: Label = { runs: [], plainer: bits > 3, link: false };
  if (style.get("html") !== "1") {
    label.runs = trimmed([{ text: value, ...base }]);
    return label;
  }

  const runs: Run[] = [];
  const atStart = () => runs.at(-1)?.text.endsWith("\n") ?? true;
  const newLine = () => {
    if (!atStart()) runs.push({ text: "\n" });
  };
  const walk = (node: Node, look: typeof base & { small?: Small }) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? "").replace(/[ \t\r\n]+/g, " ");
      const shown = (atStart() ? text.trimStart() : text).replaceAll("\u00a0", " ");
      if (shown) runs.push({ text: shown, ...look });
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const { tagName: tag, style: own } = node;
    if (tag === "SCRIPT" || tag === "STYLE") return;
    if (tag === "BR") return void runs.push({ text: "\n" });
    if (
      PLAINER.has(tag) ||
      own.color ||
      own.fontSize ||
      /under|through/.test(own.textDecoration) ||
      (tag === "FONT" && (node.hasAttribute("color") || node.hasAttribute("size")))
    )
      label.plainer = true;
    if (tag === "A") label.link = true;
    const heavy = /^(?:bold|[6-9]00)$/.test(own.fontWeight);
    const small = tag === "SUB" ? "down" : tag === "SUP" ? "up" : look.small;
    const inner = {
      ...(small && { small }),
      bold:
        heavy ||
        /^(?:B|STRONG|H\d|TH)$/.test(tag) ||
        (look.bold && !/^(?:normal|[1-5]00)$/.test(own.fontWeight)),
      italic:
        own.fontStyle === "italic" ||
        /^(?:I|EM)$/.test(tag) ||
        (look.italic && own.fontStyle !== "normal"),
    };
    if (BLOCKS.has(tag)) newLine();
    if (tag === "LI") runs.push({ text: "• ", ...inner });
    node.childNodes.forEach((child) => walk(child, inner));
    if (/^T[DH]$/.test(tag)) runs.push({ text: " " });
    if (BLOCKS.has(tag)) newLine();
  };
  const { body } = new DOMParser().parseFromString(value, "text/html");
  body.childNodes.forEach((child) => walk(child, base));
  label.runs = trimmed(runs);
  return label;
}

/** Without empty lines before and after it. */
function trimmed(runs: readonly Run[]): Run[] {
  const tidy = tidyText(runs);
  for (let first = tidy[0]; first; first = tidy[0]) {
    first.text = first.text.trimStart();
    if (first.text) break;
    tidy.shift();
  }
  for (let last = tidy.at(-1); last; last = tidy.at(-1)) {
    last.text = last.text.trimEnd();
    if (last.text) break;
    tidy.pop();
  }
  return tidy;
}
