import { computePosition, flip, offset, shift } from "@floating-ui/dom";
import type { Editor } from "@tiptap/core";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { equationsBefore, insertBelow } from "../editor/equations";
import { newTargetId, numberingOf } from "../editor/numbering";
import { cn } from "../lib/cn";
import { relativeHref } from "../lib/links";
import { parentOf } from "../lib/paths";
import { useWorkspace } from "../lib/workspace";
import { t } from "@scholarkit/i18n";

export interface MathTarget {
  pos: number;
  kind: "blockMath" | "inlineMath";
}

/** Menus open outside the field, and a click in one is no click elsewhere. */
const MENUS = ".sk-menu-layer";

/** A small field under an equation to write its TeX, and what the app can do with it. */
export function MathPopover({
  editor,
  target,
  onClose,
}: {
  editor: Editor;
  target: MathTarget;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const node = editor.state.doc.nodeAt(target.pos);
  const [latex, setLatex] = useState((node?.attrs.latex as string | undefined) ?? "");

  const { formula, active } = useWorkspace();

  // How tall the popover is: an answer or a plot in it can need another place.
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const popover = ref.current;
    if (!popover || !formula) return;
    const watch = new ResizeObserver(() => setHeight(popover.offsetHeight));
    watch.observe(popover);
    return () => watch.disconnect();
  }, [formula]);

  useLayoutEffect(() => {
    const popover = ref.current;
    const anchor = editor.view.nodeDOM(target.pos);
    if (!popover || !(anchor instanceof HTMLElement)) return;
    void computePosition(anchor, popover, {
      placement: "bottom",
      strategy: "fixed",
      middleware: [
        offset(6),
        flip({ padding: 8 }),
        // Rather over the equation than out of the window.
        shift({ padding: 8, crossAxis: Boolean(formula) }),
      ],
    }).then(({ x, y }) => {
      popover.style.left = `${x}px`;
      popover.style.top = `${y}px`;
      popover.style.opacity = "1";
    });
  }, [editor, target.pos, latex, height, formula]);

  // The editor takes the focus back a frame after a block is inserted,
  // so the field asks for it after that.
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => field.current?.focus());
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);

  const [id, setId] = useState((node?.attrs.id as string | undefined) ?? "");

  /** Numbers the equation, or takes its number away. */
  const number = (on: boolean) => {
    const next = on ? newTargetId("eq", "", numberingOf(editor.state).keys()) : "";
    setId(next);
    editor
      .chain()
      .command(({ tr }) => {
        const current = tr.doc.nodeAt(target.pos);
        if (current?.type.name !== "blockMath") return false;
        tr.setNodeMarkup(target.pos, undefined, { ...current.attrs, id: next });
        return true;
      })
      .run();
    field.current?.focus();
  };

  const update = (value: string) => {
    setLatex(value);
    editor
      .chain()
      .command(({ tr }) => {
        const current = tr.doc.nodeAt(target.pos);
        if (current?.type.name !== target.kind) return false;
        tr.setNodeMarkup(target.pos, undefined, { ...current.attrs, latex: value });
        return true;
      })
      .run();
  };

  /**
   * Closes the field. Enter goes on writing under the equation, Escape
   * leaves it selected, and a click elsewhere keeps the caret there.
   */
  const finish = (how: "enter" | "escape" | "outside") => {
    onClose();
    const current = editor.state.doc.nodeAt(target.pos);
    if (current?.type.name !== target.kind) return;
    const end = target.pos + current.nodeSize;
    if (!latex.trim()) {
      // An equation left empty is removed again.
      editor.commands.deleteRange({ from: target.pos, to: end });
    } else if (how === "escape") {
      editor.commands.setNodeSelection(target.pos);
    } else if (how === "enter" && target.kind === "inlineMath") {
      editor.commands.setTextSelection(end);
    } else if (how === "enter") {
      const next = editor.state.doc.nodeAt(end);
      const chain = editor.chain();
      if (next?.type.name !== "paragraph" || next.content.size > 0) {
        chain.insertContentAt(end, { type: "paragraph" });
      }
      chain.setTextSelection(end + 1).run();
    }
    // The page takes the keys again at once, so nothing typed is lost.
    if (how !== "outside") editor.view.focus();
  };
  const onOutside = useEffectEvent(() => finish("outside"));
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const at = event.target as Element;
      if (!ref.current?.contains(at) && !at.closest(MENUS)) onOutside();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  /** Under a dialog the equation stays selected, so a plot finds its place when it is kept. */
  const inDialog = useRef(false);
  const insertAnswer = (answer: string) => {
    onClose();
    insertBelow(editor, target.pos, { type: "blockMath", attrs: { latex: answer } });
    editor.view.focus();
  };
  const insertPlot = (path: string) => {
    if (!inDialog.current) onClose();
    if (editor.isDestroyed) return;
    const alt = t("Plot");
    insertBelow(editor, inDialog.current ? editor.state.selection.from : target.pos, {
      type: "image",
      attrs: {
        src: relativeHref(active ? parentOf(active) : "", path),
        alt,
        title: "",
        id: newTargetId("fig", alt, numberingOf(editor.state).keys()),
      },
    });
    editor.view.focus();
  };

  return (
    <div
      ref={ref}
      className={cn(
        "popover fixed z-30 p-2",
        formula
          ? "max-h-[calc(100vh-1rem)] w-[min(35rem,calc(100vw-1rem))] overflow-y-auto"
          : "w-[min(22rem,calc(100vw-1rem))]",
      )}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        finish("escape");
      }}
      // Transparent until it is placed; a hidden field could not take the focus.
      style={{ opacity: 0 }}
    >
      <textarea
        ref={field}
        autoFocus
        rows={
          // With an answer under it, the field is only as tall as what is in it.
          formula ? latex.split("\n").length : target.kind === "blockMath" ? 3 : 1
        }
        value={latex}
        spellCheck={false}
        aria-label={t("Equation in TeX")}
        placeholder={t("E = mc^2")}
        onChange={(event) => update(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            finish("enter");
          }
        }}
        className="block w-full resize-none rounded-md border bg-background px-2 py-1.5 font-mono text-[13px] outline-none focus:border-ring"
      />
      <p className="px-1 pt-1.5 text-2xs text-muted-foreground">
        {t("Written in TeX. Enter to finish, Shift + Enter for a new line.")}
      </p>
      {target.kind === "blockMath" && (
        <label
          className="flex items-center gap-1.5 px-1 pt-1.5 text-xs text-muted-foreground"
          title={t("Number this equation, so the text can refer to it")}
        >
          <input
            type="checkbox"
            className="accent-[var(--tint)]"
            checked={Boolean(id)}
            onChange={(event) => number(event.target.checked)}
          />
          {t("Numbered equation")}
        </label>
      )}
      {formula && latex.trim() && (
        <div className="mt-2 border-t px-1 pt-2.5 text-xs text-muted-foreground">
          <formula.Card
            tex={latex}
            above={equationsBefore(editor.state.doc, target.pos)}
            onAdd={insertAnswer}
            onPlot={insertPlot}
            onSheet={() => {
              inDialog.current = true;
              finish("escape");
            }}
          />
        </div>
      )}
    </div>
  );
}
