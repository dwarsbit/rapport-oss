import { t } from "@scholarkit/i18n";
import {
  Hand,
  Image,
  LayoutTemplate,
  Maximize,
  Minus,
  MousePointer2,
  Network,
  Plus,
  Redo2,
  Sparkles,
  Undo2,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DrawnKind } from "../model";
import { canTidy, type Commands } from "./commands";
import { HeadIcon, MoreShapesIcon, RelationIcon, RouteIcon, ShapeIcon } from "./icons";
import { MOD, SHIFT, SHIFT_MOD, routeName, shapeName } from "./names";
import type { ArrowStyle, DrawingStore, EditorState, Tool } from "./store";
import type { Viewport } from "./viewport";

/** Keys that pick a tool, for the keyboard and for what the buttons say. */
export const TOOL_KEYS: Partial<Record<Tool, string>> = {
  select: "V",
  hand: "H",
  rounded: "R",
  ellipse: "O",
  diamond: "D",
  arrow: "A",
  text: "T",
  frame: "F",
};

export function IconButton({
  label,
  shortcut,
  on,
  children,
  className = "",
  ...rest
}: {
  label: string;
  shortcut?: string | undefined;
  /** Pressed in, for a button that is a choice. */
  on?: boolean | undefined;
  children: ReactNode;
} & Omit<React.ComponentProps<"button">, "children">) {
  return (
    <button
      type="button"
      className={`sk-figure-tool ${className}`}
      aria-label={label}
      aria-pressed={on}
      aria-keyshortcuts={shortcut && shortcut.length === 1 ? shortcut : undefined}
      title={shortcut ? `${label} (${shortcut})` : label}
      {...rest}
    >
      {children}
    </button>
  );
}

/** The shapes behind "More shapes": all that have no button of their own. */
const groups = (): readonly { title: string; kinds: readonly DrawnKind[] }[] => [
  {
    title: t("Basic"),
    kinds: [
      "rectangle",
      "pill",
      "triangle",
      "parallelogram",
      "trapezoid",
      "hexagon",
      "cylinder",
      "cube",
      "cloud",
      "callout",
      "chevron",
      "blockArrow",
      "brace",
    ],
  },
  {
    title: t("Flow chart"),
    kinds: ["document", "subprocess", "manualInput"],
  },
  { title: t("Tables and lanes"), kinds: ["table", "lanes"] },
  {
    title: t("UML"),
    kinds: [
      "class",
      "note",
      "package",
      "component",
      "actor",
      "lifeline",
      "start",
      "end",
      "bar",
    ],
  },
  { title: t("Database"), kinds: ["entity"] },
];
const IN_BAR: ReadonlySet<Tool> = new Set([
  "select",
  "hand",
  "arrow",
  "label",
  "rounded",
  "ellipse",
  "diamond",
  "text",
  "frame",
]);
const isMore = (tool: Tool): tool is DrawnKind => !IN_BAR.has(tool);

/** A line without arrowheads is an arrow too: here it is a choice of its own. */
const ARROWS: readonly { style: ArrowStyle; line?: boolean }[] = [
  { style: { route: "corners", startHead: "none", endHead: "filled" } },
  { style: { route: "straight", startHead: "none", endHead: "filled" } },
  { style: { route: "curved", startHead: "none", endHead: "filled" } },
  { style: { route: "straight", startHead: "none", endHead: "none" }, line: true },
];

interface Relation {
  name: string;
  /** What UML calls it. */
  term?: string;
  style: ArrowStyle;
}
const relation = (
  startHead: ArrowStyle["startHead"],
  endHead: ArrowStyle["endHead"],
  dashed = false,
): ArrowStyle => ({
  route: "corners",
  startHead,
  endHead,
  ...(dashed ? { lineStyle: "dashed" } : {}),
});
/** Lines that say how two things belong together. */
const relations = (): readonly { title: string; all: readonly Relation[] }[] => [
  {
    title: t("UML"),
    all: [
      {
        name: t("Is a kind of"),
        term: t("Inheritance"),
        style: relation("none", "triangle"),
      },
      {
        name: t("Carries out"),
        term: t("Realization"),
        style: relation("none", "triangle", true),
      },
      {
        name: t("Is made of"),
        term: t("Composition"),
        style: relation("diamond", "none"),
      },
      {
        name: t("Has"),
        term: t("Aggregation"),
        style: relation("diamondOpen", "none"),
      },
      { name: t("Knows"), term: t("Association"), style: relation("none", "open") },
      { name: t("Uses"), term: t("Dependency"), style: relation("none", "open", true) },
    ],
  },
  {
    title: t("Database"),
    all: [
      { name: t("One to one"), style: relation("one", "one") },
      { name: t("One to many"), style: relation("one", "zeroMany") },
      { name: t("Many to many"), style: relation("zeroMany", "zeroMany") },
    ],
  },
];
const sameArrow = (one: ArrowStyle, other: ArrowStyle) =>
  one.route === other.route &&
  one.startHead === other.startHead &&
  one.endHead === other.endHead &&
  (one.lineStyle ?? "solid") === (other.lineStyle ?? "solid");

/** The tools at the left of the sheet. */
export function Tools({
  store,
  state: { tool, arrow, more },
  commands,
  templates,
  onTemplates,
  picking,
  onPicture,
  asks,
  onAsk,
}: {
  store: DrawingStore;
  state: EditorState;
  commands: Commands;
  /** The templates show. */
  templates: boolean;
  onTemplates: () => void;
  /** Where to get a picture from shows. */
  picking: boolean;
  onPicture: () => void;
  /** The bar to ask the assistant from shows. */
  asks: boolean;
  /** Shows or hides that bar; missing without an assistant. */
  onAsk?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState<"shapes" | "arrows" | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const pick = (next: Tool) => {
    commands.doneTyping();
    store.set({ tool: next });
    setOpen(null);
  };
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!bar.current?.contains(event.target as Node)) setOpen(null);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [open]);

  const shape = (kind: DrawnKind, shortcut?: string) => (
    <IconButton
      key={kind}
      label={shapeName(kind)}
      shortcut={shortcut}
      on={tool === kind}
      onClick={(event) => {
        // Without a pointer there is no place to put it: it goes in the middle.
        if (event.detail === 0) {
          setOpen(null);
          commands.add(kind);
        } else {
          if (isMore(kind)) store.set({ more: kind });
          pick(kind);
        }
      }}
    >
      <ShapeIcon kind={kind} />
    </IconButton>
  );
  const plain = arrow.startHead === "none" && arrow.endHead === "none";
  const kinds = relations();
  const related = kinds.some(({ all }) =>
    all.some(({ style }) => sameArrow(style, arrow)),
  );
  const pickArrow = (style: ArrowStyle) => {
    store.set({ arrow: style });
    pick("arrow");
  };
  return (
    <div
      ref={bar}
      className="sk-figure-float sk-figure-tools"
      role="toolbar"
      aria-label={t("Tools")}
      aria-orientation="vertical"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(null);
      }}
    >
      <IconButton
        label={t("Select")}
        shortcut={TOOL_KEYS.select}
        on={tool === "select"}
        onClick={() => pick("select")}
      >
        <MousePointer2 />
      </IconButton>
      <IconButton
        label={t("Move the sheet")}
        shortcut={TOOL_KEYS.hand}
        on={tool === "hand"}
        onClick={() => pick("hand")}
      >
        <Hand />
      </IconButton>
      <hr />
      {(["rounded", "ellipse", "diamond"] as const).map((kind) =>
        shape(kind, TOOL_KEYS[kind]),
      )}
      <div className="sk-figure-more">
        <IconButton
          label={t("More shapes")}
          className="has-more"
          on={isMore(tool)}
          aria-expanded={open === "shapes"}
          onClick={() => setOpen(open === "shapes" ? null : "shapes")}
        >
          {isMore(tool) ? <ShapeIcon kind={more} /> : <MoreShapesIcon />}
        </IconButton>
        {open === "shapes" && (
          <div
            className="sk-figure-float sk-figure-flyout sk-figure-shapes"
            role="group"
            aria-label={t("More shapes")}
          >
            {groups().map(({ title, kinds }) => (
              <div key={title} role="group" aria-label={title}>
                <h4 aria-hidden>{title}</h4>
                <div>{kinds.map((kind) => shape(kind))}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      <hr />
      <div className="sk-figure-more">
        <IconButton
          label={t("Arrow")}
          shortcut={TOOL_KEYS.arrow}
          className="has-more"
          on={tool === "arrow"}
          aria-expanded={open === "arrows"}
          onClick={() => {
            const again = tool === "arrow" && open !== "arrows";
            pick("arrow");
            // The first press takes the tool; its kinds are one more press away.
            if (again) setOpen("arrows");
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen("arrows");
          }}
        >
          {plain && arrow.route === "straight" ? (
            <HeadIcon head="none" />
          ) : related ? (
            <HeadIcon
              head={arrow.endHead === "none" ? arrow.startHead : arrow.endHead}
              start={arrow.endHead === "none"}
            />
          ) : (
            <RouteIcon route={arrow.route} />
          )}
        </IconButton>
        {open === "arrows" && (
          <div
            className="sk-figure-float sk-figure-flyout sk-figure-arrows"
            role="group"
            aria-label={t("Arrow")}
          >
            <div>
              {ARROWS.map(({ style, line }) => (
                <IconButton
                  key={`${style.route} ${style.endHead}`}
                  label={line ? t("Line") : routeName(style.route)}
                  on={
                    !related && arrow.route === style.route && plain === Boolean(line)
                  }
                  onClick={() => pickArrow(style)}
                >
                  {line ? <HeadIcon head="none" /> : <RouteIcon route={style.route} />}
                </IconButton>
              ))}
            </div>
            {kinds.map(({ title, all }) => (
              <div key={title} role="group" aria-label={title}>
                <h4 aria-hidden>{title}</h4>
                {all.map(({ name, term, style }) => (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={sameArrow(style, arrow)}
                    onClick={() => pickArrow(style)}
                  >
                    <RelationIcon
                      start={style.startHead}
                      end={style.endHead}
                      dashed={style.lineStyle === "dashed"}
                    />
                    {name}
                    {term && <small>{term}</small>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      {shape("text", TOOL_KEYS.text)}
      {shape("frame", TOOL_KEYS.frame)}
      <IconButton
        label={t("Picture")}
        shortcut="I"
        aria-expanded={picking || undefined}
        className="sk-figure-photo"
        onClick={() => {
          setOpen(null);
          onPicture();
        }}
      >
        <Image />
      </IconButton>
      <hr />
      <IconButton
        label={t("Templates")}
        aria-expanded={templates}
        className="sk-figure-browse"
        onClick={() => {
          setOpen(null);
          onTemplates();
        }}
      >
        <LayoutTemplate />
      </IconButton>
      {onAsk && (
        <IconButton
          label={t("Ask the assistant")}
          shortcut={`${MOD}J`}
          on={asks}
          onClick={() => {
            setOpen(null);
            onAsk();
          }}
        >
          <Sparkles />
        </IconButton>
      )}
    </div>
  );
}

/** Undo, redo and the zoom, at the bottom of the sheet. */
export function ZoomBar({
  state,
  commands,
  viewport: { view, zoom, fit },
}: {
  state: EditorState;
  commands: Commands;
  viewport: Viewport;
}) {
  return (
    <div
      className="sk-figure-float sk-figure-zoom"
      role="toolbar"
      aria-label={t("View")}
    >
      <IconButton
        label={t("Undo")}
        shortcut={`${MOD}Z`}
        disabled={!state.mayUndo}
        onClick={commands.undo}
      >
        <Undo2 />
      </IconButton>
      <IconButton
        label={t("Redo")}
        shortcut={`${SHIFT_MOD}Z`}
        disabled={!state.mayRedo}
        onClick={commands.redo}
      >
        <Redo2 />
      </IconButton>
      <hr />
      <IconButton
        label={t("Tidy up")}
        shortcut={`${SHIFT}T`}
        disabled={!canTidy(state)}
        onClick={commands.tidy}
      >
        <Network />
      </IconButton>
      <hr />
      <IconButton
        label={t("Zoom out")}
        shortcut={`${MOD}−`}
        onClick={() => zoom(view.k / 1.25)}
      >
        <Minus />
      </IconButton>
      <button
        type="button"
        className="sk-figure-percent"
        title={t("Show at 100%")}
        onClick={() => zoom(1)}
      >
        {`${Math.round(view.k * 100)}%`}
      </button>
      <IconButton
        label={t("Zoom in")}
        shortcut={`${MOD}+`}
        onClick={() => zoom(view.k * 1.25)}
      >
        <Plus />
      </IconButton>
      <IconButton
        label={t("Show the whole drawing")}
        shortcut={`${MOD}0`}
        onClick={fit}
      >
        <Maximize />
      </IconButton>
    </div>
  );
}
