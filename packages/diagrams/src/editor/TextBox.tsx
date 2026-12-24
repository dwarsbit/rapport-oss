import { t } from "@scholarkit/i18n";
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { isShape, type Item, type Shape } from "../model";
import { paintOf } from "../paint";
import { drawnArrow } from "../scene";
import { textBox, textIn } from "../shapes";
import { cssFont } from "../fonts";
import { lineHeight } from "../text";
import type { Commands } from "./commands";
import { isMod } from "./names";
import { fromElement, toHtml } from "./type";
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
  shapes,
  view,
  dark,
  first,
  commands,
  onDone,
}: {
  item: Item;
  shapes: ReadonlyMap<string, Shape>;
  view: View;
  dark: boolean;
  /** The key that started the typing: it replaces what was there. */
  first: string | null;
  commands: Commands;
  /** Typing ended with a key, so the sheet gets the keyboard back. */
  onDone: () => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const start = useRef({ text: item.text, first });

  // The page's own element is the text while it is typed: React leaves it alone.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.innerHTML = toHtml(start.current.text);
    element.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    const { first } = start.current;
    if (first !== null) document.execCommand("insertText", false, first);
  }, []);

  const own = isShape(item);
  const { font, size } = item;
  const grows = !own || (item.kind === "text" && !item.wraps);
  const box = own
    ? item.kind === "text"
      ? item
      : { ...textBox(item), ...(item.kind === "frame" ? {} : middleOf(item)) }
    : drawnArrow(item, shapes).label;
  const align = own ? (item.kind === "brace" ? "right" : item.align) : "center";
  const { ink, line } = paintOf(item.color, dark);
  const style: CSSProperties = {
    left: box.x * view.k + view.x,
    top: box.y * view.k + view.y,
    width: box.width,
    height: box.height,
    transform: `scale(${view.k})`,
    alignItems: own && item.kind === "frame" ? "flex-start" : "center",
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
        aria-label={own ? t("Text") : t("Label")}
        spellCheck={false}
        style={{
          font: cssFont(font, "regular", size),
          lineHeight: `${lineHeight(size)}px`,
          top: `${LOWER[font]}em`,
          color:
            own && item.kind === "text" && item.color !== "white"
              ? line
              : own
                ? ink
                : paintOf("white", dark).ink,
          textAlign: align,
          whiteSpace: own && grows ? "pre" : "pre-wrap",
          width: grows ? "max-content" : "100%",
          maxWidth: own ? undefined : 200,
        }}
        onInput={(event) => commands.typed(item.id, fromElement(event.currentTarget))}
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
          if (key === "escape" || (key === "enter" && mod)) {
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

/** Makes what is selected in the text bold or italic, or the letters that come next. */
export const typeStyle = (style: "bold" | "italic") => {
  document.execCommand("styleWithCSS", false, "false");
  document.execCommand(style);
};

/** The room of a shape's text, for lines around its middle. */
const middleOf = (shape: Shape) => {
  const { y, height } = textIn(shape).box;
  const line = lineHeight(shape.size);
  return height ? { y, height } : { y: y - line / 2, height: line };
};
