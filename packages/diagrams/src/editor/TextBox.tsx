import { t } from "@scholarkit/i18n";
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { isHeading, looksOf, placedCell, type Cell } from "../grid";
import { labelsOf } from "../labels";
import {
  hasGrid,
  isPicture,
  isShape,
  type Box,
  type Item,
  type Point,
  type Shape,
} from "../model";
import { paintOf } from "../paint";
import { drawnArrow } from "../scene";
import { textIn } from "../shapes";
import { middle } from "../geometry";
import { cssFont } from "../fonts";
import { loadFormulas } from "../formula";
import { lineHeight } from "../text";
import type { Commands, TextLook } from "./commands";
import { wordsOf } from "./labels";
import { isMod } from "./names";
import { aroundFormula, fromElement, mayHoldTex, toHtml } from "./type";
import type { View } from "./viewport";

/** A browser puts a line's letters where its font asks; we put them the same for each font. */
const LOWER = { sans: 0.009, serif: 0.088, mono: -0.01 };

const escape = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/\r?\n/g, "<br>");

/** The text of an item while someone types in it, at the place where the drawing shows it. */
export function TextBox({
  item,
  cell,
  label,
  shapes,
  view,
  dark,
  first,
  after,
  commands,
  onDone,
}: {
  item: Item;
  /** The cell whose text it is, in a shape with rows and columns. */
  cell: Cell | null;
  /** The label on a picture whose words these are; null for the item's own. */
  label: number | null;
  shapes: ReadonlyMap<string, Shape>;
  view: View;
  dark: boolean;
  /** The key that started the typing: it replaces what was there. */
  first: string | null;
  /** How many formulas the caret starts after. Null selects all of the text. */
  after: number | null;
  commands: Commands;
  /** Typing ended with a key, so the sheet gets the keyboard back. */
  onDone: () => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const inCell = hasGrid(item) && cell ? { shape: item, cell } : null;
  const start = useRef({
    text: wordsOf(item, label ?? cell),
    looks: inCell ? looksOf(inCell.shape, inCell.cell) : null,
    first,
    after,
  });

  // The page's own element is the text while it is typed: React leaves it alone.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.innerHTML = toHtml(start.current.text);
    element.focus({ preventScroll: true });
    const { text, looks, first, after } = start.current;
    const range = document.createRange();
    range.selectNodeContents(element);
    if (after !== null) {
      const formula = element.querySelectorAll("[data-formula]")[after - 1];
      if (formula) range.setStartAfter(formula);
      range.collapse(Boolean(formula));
    }
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    // What is typed in an empty heading looks like one.
    if (!text.length && looks?.bold) typeStyle("bold");
    if (!text.length && looks?.italic) typeStyle("italic");
    if (first !== null) document.execCommand("insertText", false, first);
  }, []);

  const own = isShape(item);
  const { font, size } = item;
  const layout = label !== null && isPicture(item) ? labelsOf(item) : null;
  const spot = layout?.labels.find(({ index }) => index === label);
  const grows = !own || spot !== undefined || (item.kind === "text" && !item.wraps);
  const level = { turn: undefined, around: { x: 0, y: 0 } };
  const { box, align, turn, around } = inCell
    ? placedCell(inCell.shape, inCell.cell)
    : spot
      ? { ...level, box: spot.words, align: spot.align }
      : isShape(item)
        ? { ...textIn(item), around: middle(item) }
        : {
            ...level,
            box: drawnArrow(item, shapes).label,
            align: "center" as const,
          };
  const { ink, line } = paintOf(
    inCell && !isHeading(inCell.shape, inCell.cell) ? "white" : item.color,
    dark,
  );
  // The attributes and methods of a class are lines of one text.
  const isList = item.kind === "class" && cell !== null && cell.row >= 0;
  const style: CSSProperties = {
    ...placeOf(box, view, turn ? { turn, around } : null),
    alignItems: "center",
    justifyContent:
      align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center",
  };
  return (
    <div className="sk-figure-typing" style={style}>
      <div
        ref={field}
        className="sk-figure-field"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        aria-label={
          !own || spot ? t("Label") : item.kind === "picture" ? t("Caption") : t("Text")
        }
        spellCheck={false}
        style={{
          font: cssFont(font, "regular", size),
          lineHeight: `${lineHeight(size)}px`,
          top: `${LOWER[font]}em`,
          color:
            own && item.kind === "text" && item.color !== "white"
              ? line
              : own && item.kind !== "picture"
                ? ink
                : paintOf("white", dark).ink,
          textAlign: align,
          whiteSpace: own && grows && !spot ? "pre" : "pre-wrap",
          width: grows ? "max-content" : "100%",
          maxWidth: spot ? layout!.most : own ? undefined : 200,
        }}
        onInput={(event) => {
          const text = fromElement(event.currentTarget);
          // So a formula between dollar signs shows as soon as the typing is done.
          if (mayHoldTex(text)) loadFormulas().catch(() => {});
          commands.typed(item.id, text);
        }}
        onClick={(event) => {
          const { target, currentTarget } = event;
          const formula =
            target instanceof Element && target.closest<HTMLElement>("[data-formula]");
          if (!formula) return;
          commands.openFormula(item.id, {
            ...aroundFormula(currentTarget, formula),
            tex: formula.dataset.formula ?? "",
            typing: true,
          });
        }}
        onBlur={() => {
          // Another window in front isn't the end of the typing.
          if (document.hasFocus()) commands.doneTyping();
        }}
        onPaste={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const text = event.clipboardData.getData("text/plain");
          document.execCommand("insertHTML", false, escape(text));
        }}
        onCopy={(event) => event.stopPropagation()}
        onCut={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing) return;
          const mod = isMod(event);
          const key = event.key.toLowerCase();
          const ends = mod || (spot && !event.shiftKey);
          if (key === "escape" || (key === "enter" && ends)) {
            event.preventDefault();
            onDone();
          } else if (key === "enter" && inCell && !event.shiftKey && !isList) {
            event.preventDefault();
            if (!commands.step("under")) onDone();
          } else if (key === "enter") {
            event.preventDefault();
            document.execCommand("insertLineBreak");
          } else if (mod && (key === "b" || key === "i")) {
            event.preventDefault();
            typeStyle(key === "b" ? "bold" : "italic");
          } else if (key === "tab") {
            event.preventDefault();
            if (!commands.step(event.shiftKey ? "back" : "next")) onDone();
          }
        }}
      />
    </div>
  );
}

/** Gives what is selected in the text a look or takes it away, or the letters that come next. */
export const typeStyle = (look: TextLook) => {
  document.execCommand("styleWithCSS", false, "false");
  document.execCommand(
    look === "up" ? "superscript" : look === "down" ? "subscript" : look,
  );
};

/** A box of the sheet as a place in the window, turned around a point where its shape is. */
const placeOf = (
  { x, y, width, height }: Box,
  view: View,
  turned: { turn: number; around: Point } | null,
): CSSProperties => {
  const { x: cx, y: cy } = turned?.around ?? { x, y };
  return {
    left: cx * view.k + view.x,
    top: cy * view.k + view.y,
    width,
    height,
    transform: turned
      ? `scale(${view.k}) rotate(${turned.turn}deg) translate(${x - cx}px, ${y - cy}px)`
      : `scale(${view.k})`,
  };
};
