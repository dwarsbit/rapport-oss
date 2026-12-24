import { t } from "@scholarkit/i18n";
import {
  Hand,
  Image,
  LayoutTemplate,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  Undo2,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DRAWN_KINDS, type DrawnKind } from "../model";
import type { Commands } from "./commands";
import { HeadIcon, MoreShapesIcon, RouteIcon, ShapeIcon } from "./icons";
import { MOD, SHIFT_MOD, routeName, shapeName } from "./names";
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

const IN_BAR: readonly DrawnKind[] = ["rounded", "ellipse", "diamond", "text", "frame"];
const MORE = DRAWN_KINDS.filter((kind) => !IN_BAR.includes(kind));

/** A line without arrowheads is an arrow too: here it is a choice of its own. */
const ARROWS: readonly { style: ArrowStyle; line?: boolean }[] = [
  { style: { route: "corners", startHead: "none", endHead: "filled" } },
  { style: { route: "straight", startHead: "none", endHead: "filled" } },
  { style: { route: "curved", startHead: "none", endHead: "filled" } },
  { style: { route: "straight", startHead: "none", endHead: "none" }, line: true },
];

/** The tools at the left of the sheet. */
export function Tools({
  store,
  state: { tool, arrow, more },
  commands,
  templates,
  onTemplates,
  picking,
  onPicture,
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
          if (MORE.includes(kind)) store.set({ more: kind });
          pick(kind);
        }
      }}
    >
      <ShapeIcon kind={kind} />
    </IconButton>
  );
  const plain = arrow.startHead === "none" && arrow.endHead === "none";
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
          on={MORE.includes(tool as DrawnKind)}
          aria-expanded={open === "shapes"}
          onClick={() => setOpen(open === "shapes" ? null : "shapes")}
        >
          {MORE.includes(tool as DrawnKind) ? (
            <ShapeIcon kind={more} />
          ) : (
            <MoreShapesIcon />
          )}
        </IconButton>
        {open === "shapes" && (
          <div
            className="sk-figure-float sk-figure-flyout"
            role="group"
            aria-label={t("More shapes")}
          >
            {MORE.map((kind) => shape(kind))}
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
          ) : (
            <RouteIcon route={arrow.route} />
          )}
        </IconButton>
        {open === "arrows" && (
          <div
            className="sk-figure-float sk-figure-flyout"
            role="group"
            aria-label={t("Arrow")}
          >
            {ARROWS.map(({ style, line }) => (
              <IconButton
                key={`${style.route} ${style.endHead}`}
                label={line ? t("Line") : routeName(style.route)}
                on={arrow.route === style.route && plain === Boolean(line)}
                onClick={() => {
                  store.set({ arrow: style });
                  pick("arrow");
                }}
              >
                {line ? <HeadIcon head="none" /> : <RouteIcon route={style.route} />}
              </IconButton>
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
