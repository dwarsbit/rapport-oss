import { describe, expect, it } from "vitest";
import { newPicture, type PictureShape } from "../model";
import { commandsOf } from "./commands";
import { DrawingStore } from "./store";
import type { Viewport } from "./viewport";

const viewport = {
  latest: { current: { x: 0, y: 0, k: 1 } },
  reveal: () => {},
} as unknown as Viewport;

function editor() {
  const picture = newPicture(
    { src: "data:image/png;base64,AAAA", width: 400, height: 200 },
    { x: 0, y: 0, width: 200, height: 100 },
  );
  const store = new DrawingStore({ items: [picture] });
  store.select([picture.id]);
  const commands = commandsOf(store, viewport);
  const now = () => (store.get().drawing.items[0] as PictureShape).picture;
  /** Adds a label as someone does who clicks and types. */
  const label = (x: number, y: number, words: string) => {
    commands.addLabel({ x, y });
    if (words) commands.typed(picture.id, [{ text: words }]);
    commands.doneTyping();
  };
  return { picture, store, commands, now, label };
}

describe("labeling a picture", () => {
  it("is one step for each label, and the tool stays on", () => {
    const { store, commands, now, label } = editor();
    commands.labelSpots();
    label(50, 50, "One");
    label(500, 50, "Two");
    expect(store.get().tool).toBe("label");
    expect(now().labels).toEqual([
      { x: 100, y: 100, text: [{ text: "One" }] },
      { x: 400, y: 100, text: [{ text: "Two" }] },
    ]);
    commands.undo();
    expect(now().labels).toHaveLength(1);
    commands.undo();
    expect(now().labels).toHaveLength(0);
    expect(store.get().mayUndo).toBe(false);
  });

  it("leaves nothing behind for a label without words", () => {
    const { store, now, label } = editor();
    label(50, 50, "");
    expect(now().labels).toEqual([]);
    expect(store.get().mayUndo).toBe(false);
  });

  it("styles and deletes only the label that is selected", () => {
    const { picture, commands, now, label } = editor();
    label(50, 50, "One");
    label(60, 60, "Two");
    commands.rewrite(picture.id, null, [{ text: "A caption" }]);
    commands.selectLabel(1);
    commands.toggle("bold");
    expect(now().labels.map(({ text }) => text)).toEqual([
      [{ text: "One" }],
      [{ text: "Two", bold: true }],
    ]);
    commands.removeLabel(0);
    expect(now().labels).toHaveLength(1);
  });

  it("puts labels without a pointer beside each other", () => {
    const { picture, commands, now } = editor();
    for (const words of ["One", "Two"]) {
      commands.addLabel();
      commands.typed(picture.id, [{ text: words }]);
      commands.doneTyping();
    }
    expect(now().labels.map(({ x, y }) => [x, y])).toEqual([
      [200, 100],
      [232, 132],
    ]);
  });
});

describe("cropping", () => {
  it("is one step, and Cancel brings the old crop back", () => {
    const { picture, store, commands, now } = editor();
    commands.crop(picture.id);
    commands.cropSize({ x: -50, y: 0 });
    commands.cropUnder({ x: -10, y: 0 });
    commands.mask("rounded");
    commands.doneTyping();
    expect(now().crop).toEqual({ x: 20, y: 0, width: 300, height: 200 });
    commands.crop(picture.id);
    commands.cropNothing();
    commands.cancelCrop();
    expect(now().crop).toEqual({ x: 20, y: 0, width: 300, height: 200 });
    commands.undo();
    expect(now()).toMatchObject({ crop: null, mask: "rectangle" });
    expect(store.get().mayUndo).toBe(false);
  });
});
