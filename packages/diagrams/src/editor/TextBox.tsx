import { t } from "@scholarkit/i18n";
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { labelsOf } from "../labels";
import { isPicture, isShape, type Item, type Shape } from "../model";
import { paintOf } from "../paint";
import { drawnArrow } from "../scene";
import { textBox, textIn } from "../shapes";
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
  const start = useRef({ text: wordsOf(item, label), first, after });

  // The page's own element is the text while it is typed: React leaves it alone.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.innerHTML = toHtml(start.current.text);
    element.focus({ preventScroll: true });
    const { first, after } = start.current;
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
    if (first !== null) document.execCommand("insertText", false, first);
  }, []);

  const own = isShape(item);
  const { font, size } = item;
  const layout = label !== null && isPicture(item) ? labelsOf(item) : null;
  const spot = layout?.labels.find(({ index }) => index === label);
  const grows = !own || spot !== undefined || (item.kind === "text" && !item.wraps);
  const box = spot
    ? spot.words
    : own
      ? item.kind === "text"
        ? item
        : { ...textBox(item), ...(atTop(item) ? {} : middleOf(item)) }
      : drawnArrow(item, shapes).label;
  const align = spot
    ? spot.align
    : own
      ? item.kind === "brace"
        ? "right"
        : item.align
      : "center";
  const { ink, line } = paintOf(item.color, dark);
  const style: CSSProperties = {
    left: box.x * view.k + view.x,
    top: box.y * view.k + view.y,
    width: box.width,
    height: box.height,
    transform: `scale(${view.k})`,
    alignItems: own && atTop(item) && !spot ? "flex-start" : "center",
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
          } else if (key === "enter") {
            event.preventDefault();
            document.execCommand("insertLineBreak");
          } else if (mod && (key === "b" || key === "i")) {
            event.preventDefault();
            typeStyle(key === "b" ? "bold" : "italic");
          } else if (key === "tab") {
            event.preventDefault();
            onDone();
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

/** Whether its text starts at the top of its room, instead of around the middle. */
const atTop = ({ kind }: Shape) => kind === "frame" || kind === "picture";
/** The room of a shape's text, for lines around its middle. */
const middleOf = (shape: Shape) => {
  const { y, height } = textIn(shape).box;
  const line = lineHeight(shape.size);
  return height ? { y, height } : { y: y - line / 2, height: line };
};
