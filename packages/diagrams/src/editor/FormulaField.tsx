import { t } from "@scholarkit/i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formulaOf, loadFormulas, placedPath } from "../formula";
import { pathData } from "../geometry";
import { boxOfCell, type Cell } from "../grid";
import { hasGrid, isShape, MOST_TEX, type Box, type Drawing } from "../model";
import { boundsOf, drawnArrow, shapesOf } from "../scene";
import type { Commands } from "./commands";
import type { OpenFormula } from "./store";
import type { Viewport } from "./viewport";

/**
 * What a key writes. `▢` stands for what is selected in the field. Else the part in brackets is
 * written there, and selected so the next thing typed replaces it.
 */
interface Key {
  shows: string;
  writes: string;
  name: () => string;
}
const KEYS: readonly Key[] = [
  { shows: "x^2", writes: "^{[2]}", name: () => t("Power") },
  { shows: "x_1", writes: "_{[1]}", name: () => t("Index") },
  { shows: "\\frac{a}{b}", writes: "\\frac{▢[a]}{b}", name: () => t("Fraction") },
  { shows: "\\sqrt{x}", writes: "\\sqrt{▢[x]}", name: () => t("Square root") },
  { shows: "\\bar{x}", writes: "\\bar{▢[x]}", name: () => t("Mean") },
  { shows: "\\hat{y}", writes: "\\hat{▢[y]}", name: () => t("Estimate") },
  { shows: "\\sum", writes: "\\sum_{[i=1]}^{n} ", name: () => t("Sum") },
  { shows: "\\alpha", writes: "\\alpha ", name: () => "alpha" },
  { shows: "\\beta", writes: "\\beta ", name: () => "beta" },
  { shows: "\\varepsilon", writes: "\\varepsilon ", name: () => "epsilon" },
  { shows: "\\sigma", writes: "\\sigma ", name: () => "sigma" },
  { shows: "\\chi^2", writes: "\\chi^2 ", name: () => t("chi squared") },
  { shows: "\\eta_p^2", writes: "\\eta_p^2 ", name: () => t("partial eta squared") },
  { shows: "\\pm", writes: "\\pm ", name: () => t("Plus or minus") },
];

/** What a key puts in the field in place of `selected`, and which part is selected after it. */
export function keyed(writes: string, selected: string) {
  const [, first, wraps, usual, end] =
    /^([^[▢]*)(▢?)(?:\[(.*?)\])?(.*)$/.exec(writes) ?? [];
  // What doesn't go around the selected part comes after it.
  const start = wraps ? first : selected + first;
  const inside = (wraps && selected) || usual || "";
  const text = `${start}${inside}${end}`;
  const from = start!.length;
  if (!usual) return { text, from: text.length, to: text.length };
  if (!(wraps && selected)) return { text, from, to: from + inside.length };
  // What was selected has its place: on to the other part, if there is one.
  const next = /^\}\{(.*)\}$/.exec(end!);
  const at = from + inside.length + 2;
  return next
    ? { text, from: at, to: at + next[1]!.length }
    : { text, from: text.length, to: text.length };
}

function Shown({ tex }: { tex: string }) {
  const formula = formulaOf(tex);
  if (!formula) return null;
  const size = 15;
  const { width, up, down } = formula;
  return (
    <svg
      aria-hidden
      width={width * size}
      height={(up + down) * size}
      viewBox={`0 ${-up * size} ${width * size} ${(up + down) * size}`}
    >
      <path d={pathData(placedPath(formula, size, { x: 0, y: 0 }))} />
    </svg>
  );
}

/** Between the item and the field, and between the field and the edge of the sheet. */
const [GAP, EDGE] = [16, 8];

/** Where a formula is written, below the shape that shows it. */
export function FormulaField({
  formula: { id, tex },
  cell,
  drawing,
  viewport: { view, size },
  commands,
  onDone,
}: {
  formula: OpenFormula;
  /** The cell it is in, in a shape with rows and columns. */
  cell: Cell | null;
  drawing: Drawing;
  viewport: Viewport;
  commands: Commands;
  onDone: (remove?: boolean) => void;
}) {
  const [loaded, setLoaded] = useState<"no" | "yes" | "failed">("no");
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState({ width: 344, height: 210 });
  useEffect(() => {
    let gone = false;
    loadFormulas().then(
      () => {
        if (gone) return;
        setLoaded("yes");
        // Something may have been typed while it loaded.
        commands.typedFormula(input.current?.value ?? "");
      },
      () => gone || setLoaded("failed"),
    );
    return () => {
      gone = true;
    };
  }, [commands]);
  useEffect(() => {
    const field = input.current!;
    field.focus({ preventScroll: true });
    // On a formula that is there: go on at its end.
    field.setSelectionRange(MOST_TEX, MOST_TEX);
    field.scrollLeft = field.scrollWidth;
  }, []);
  const wrong = loaded === "yes" && tex.trim() !== "" && !formulaOf(tex.trim());
  const note =
    loaded === "failed"
      ? t("Formulas didn’t load. Check your connection and try again.")
      : wrong
        ? t("This isn’t complete, or we don’t know a command in it.")
        : null;
  useLayoutEffect(() => {
    const { offsetWidth: width, offsetHeight: height } = panel.current!;
    if (width !== own.width || height !== own.height) setOwn({ width, height });
  }, [note, loaded, size, own]);

  const item = drawing.items.find((one) => one.id === id);
  if (!item) return null;
  const shapes = shapesOf(drawing);
  const box: Box =
    hasGrid(item) && cell
      ? boxOfCell(item, cell)
      : isShape(item)
        ? boundsOf(item, shapes)
        : drawnArrow(item, shapes).label;
  const middle = (box.x + box.width / 2) * view.k + view.x;
  const [top, bottom] = [
    box.y * view.k + view.y,
    (box.y + box.height) * view.k + view.y,
  ];
  const lowest = size.height - own.height - EDGE;
  const below = bottom + GAP;
  const above = top - GAP - own.height;
  const place = {
    left: Math.max(
      EDGE,
      Math.min(size.width - own.width - EDGE, middle - own.width / 2),
    ),
    top: Math.max(
      EDGE,
      below <= lowest || above < EDGE ? Math.min(below, lowest) : above,
    ),
  };

  const press = ({ writes }: Key) => {
    const field = input.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    const start = field.selectionStart ?? field.value.length;
    const selected = field.value.slice(start, field.selectionEnd ?? start);
    const { text, from, to } = keyed(writes, selected);
    // As typing, so the browser can undo it.
    document.execCommand("insertText", false, text);
    field.setSelectionRange(start + from, start + to);
  };
  return (
    <div
      ref={panel}
      className="sk-figure-formula"
      role="group"
      aria-label={t("Formula")}
      style={place}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault();
          onDone();
        }
      }}
      onKeyUp={(event) => event.stopPropagation()}
    >
      <header>
        <h3>{t("Formula")}</h3>
        <span>{t("LaTeX")}</span>
      </header>
      <input
        ref={input}
        className="sk-figure-tex"
        aria-label={t("Formula in LaTeX")}
        aria-invalid={wrong}
        value={tex}
        maxLength={MOST_TEX}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        onChange={(event) => commands.typedFormula(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onDone();
        }}
      />
      <div role="status">{note && <p data-wrong={wrong || undefined}>{note}</p>}</div>
      <div className="sk-figure-keys">
        {KEYS.map((key) => (
          <button
            key={key.shows}
            type="button"
            aria-label={key.name()}
            title={key.name()}
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => press(key)}
          >
            {loaded === "yes" && <Shown tex={key.shows} />}
          </button>
        ))}
      </div>
      <footer>
        <button type="button" className="sk-figure-remove" onClick={() => onDone(true)}>
          {t("Remove")}
        </button>
        <button
          type="button"
          className="sk-diagram-button sk-diagram-primary"
          onClick={() => onDone()}
        >
          {t("Done")}
        </button>
      </footer>
    </div>
  );
}
