// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockDrag, gapAt, SLOT_HEIGHT, startBlockDrag } from "./block-drag";
import { documentExtensions } from "./extensions";

describe("the gap a block lands in", () => {
  // The second of four blocks is dragged; it left a slot of 40px.
  const blocks = [
    { pos: 0, top: 0, height: 40 },
    { pos: 20, top: 80, height: 40 },
    { pos: 30, top: 120, height: 200 },
  ];

  it("changes at the middle of each other block", () => {
    expect(gapAt(blocks, 10, 1)).toBe(0);
    expect(gapAt(blocks, 110, 1)).toBe(2);
    expect(gapAt(blocks, 210, 1)).toBe(2);
    expect(gapAt(blocks, 230, 1)).toBe(3);
    expect(gapAt(blocks, 900, 1)).toBe(3);
  });

  it("is none from the middle of the block above to that of the block below", () => {
    expect(gapAt(blocks, 25, 1)).toBeNull();
    expect(gapAt(blocks, 95, 1)).toBeNull();
  });
});

describe("dragging a block", () => {
  let editor: Editor | null = null;
  afterEach(() => {
    editor?.destroy();
    editor = null;
    vi.restoreAllMocks();
  });

  /** A page of three lines of 40px each. */
  const open = () => {
    const onUpdate = vi.fn();
    editor = new Editor({
      element: document.createElement("div"),
      extensions: [...documentExtensions(), BlockDrag],
      content: "One\n\nTwo\n\nThree",
      contentType: "markdown",
      onUpdate,
    });
    const { view } = editor;
    [...view.dom.children].forEach((child, index) =>
      vi
        .spyOn(child, "getBoundingClientRect")
        .mockReturnValue({ top: index * 40, height: 40 } as DOMRect),
    );
    vi.spyOn(view.dom, "getBoundingClientRect").mockReturnValue({ top: 0 } as DOMRect);
    const drawn = () =>
      [...view.dom.children]
        .filter((child) => !child.classList.contains("block-away"))
        .map((child) =>
          child.classList.contains("block-slot") ? "-" : child.textContent,
        );
    return { editor, view, drawn, onUpdate };
  };

  it("draws a slot where it lands, without changing the page", () => {
    const { view, drawn, onUpdate } = open();
    const drag = startBlockDrag(view, 0, 40);
    expect(drawn()).toEqual(["-", "Two", "Three"]);
    drag.move(70);
    expect(drawn()).toEqual(["Two", "-", "Three"]);
    drag.move(200);
    expect(drawn()).toEqual(["Two", "Three", "-"]);
    expect(drag.end()).toEqual({ from: 0, to: view.state.doc.content.size });
    expect(drawn()).toEqual(["One", "Two", "Three"]);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("gives a tall block a shorter slot", () => {
    const { view } = open();
    startBlockDrag(view, 0, 900);
    const slot = view.dom.querySelector<HTMLElement>(".block-slot");
    expect(slot?.style.height).toBe(`${SLOT_HEIGHT}px`);
  });

  it("follows the page when someone else changes it, and stops when the block is gone", () => {
    const { editor, view, drawn } = open();
    let drag = startBlockDrag(view, 5, 40);
    drag.move(10);
    drag.move(200);
    editor.commands.insertContentAt(0, { type: "paragraph" });
    expect(drawn()).toEqual(["", "One", "Three", "-"]);
    expect(drag.end()).toEqual({ from: 7, to: view.state.doc.content.size });
    drag = startBlockDrag(view, 7, 40);
    editor.commands.deleteRange({ from: 7, to: 12 });
    expect(drag.end()).toBeNull();
  });
});
