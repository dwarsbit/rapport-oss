import type { AssistantReply, ChatMessage } from "@scholarkit/assistant";
import { describe, expect, it, vi } from "vitest";
import { commandsOf } from "../editor/commands";
import { DrawingStore } from "../editor/store";
import type { Viewport } from "../editor/viewport";
import { TRIALS } from "../draft/trials";
import { EMPTY, isShape, textOf, type Drawing } from "../model";
import { DiagramChat } from "./chat";
import type { DrawnCard } from "./tools";

const { text, draft } = TRIALS.trial!;
const says = (content: string): AssistantReply => ({ role: "assistant", content });
const calls = (name: string, args: unknown): AssistantReply => ({
  role: "assistant",
  content: "",
  tool_calls: [
    { id: "1", type: "function", function: { name, arguments: JSON.stringify(args) } },
  ],
});

/** A sheet with its undo, and a model that gives these answers one by one. */
function opened(answers: AssistantReply[], drawing: Drawing = EMPTY) {
  const store = new DrawingStore(drawing);
  const commands = commandsOf(store, { fit: vi.fn() } as unknown as Viewport);
  const seen: ChatMessage[][] = [];
  const chat = new DiagramChat({
    drawing: () => store.get().drawing,
    selected: () => store.get().selected,
    apply: commands.draft,
  });
  const onAnswered = vi.fn();
  chat.use({
    send: () => (messages) => {
      seen.push(structuredClone(messages));
      return Promise.resolve(answers.shift()!);
    },
    onAnswered,
  });
  const cards = (): DrawnCard[] =>
    chat.entries().flatMap((one) => (one.kind === "assistant" ? one.attachments : []));
  const words = () =>
    store
      .get()
      .drawing.items.filter(isShape)
      .map((one) => textOf(one.text));
  return { store, chat, seen, cards, words, onAnswered };
}

describe("asking about a diagram", () => {
  it("draws a text as one step to undo", async () => {
    const { store, chat, cards, seen, onAnswered } = opened([
      calls("draw_diagram", draft),
      says("Done."),
    ]);
    await chat.ask(text);
    expect(cards()).toMatchObject([{ shapes: 9, flags: [], hasNumbers: true }]);
    expect(seen[0]!.at(-1)!.content).toContain("The sheet is empty.");
    expect(seen[1]!.at(-1)!.content).toContain(
      '- a [start] "Assessed for eligibility (n = 412)"',
    );
    expect(onAnswered).toHaveBeenCalledOnce();
    store.undo();
    expect(store.get().drawing).toBe(EMPTY);
  });

  it("keeps a correction in the same step and on the same card", async () => {
    const wrong = draft.shapes.map((one) =>
      one.id === "ca" ? { ...one, text: "Analyzed (n = 144)" } : one,
    );
    const { store, chat, cards, seen } = opened([
      calls("draw_diagram", { ...draft, shapes: wrong }),
      calls("change_diagram", { set: [{ id: "ca", text: "Analyzed (n = 142)" }] }),
      says("Done."),
    ]);
    await chat.ask(text);
    expect(seen[1]!.at(-1)!.content).toContain("- ca: 144 isn't in the user's text");
    expect(cards()).toMatchObject([{ shapes: 9, flags: [] }]);
    store.undo();
    expect(store.get().drawing).toBe(EMPTY);
  });

  it("flags what isn't in the text", async () => {
    const shapes = draft.shapes.map((one) => {
      if (one.id === "ca") return { ...one, text: "Analyzed (n = 144)" };
      return one.id === "r"
        ? { ...one, text: "Baseline", from: "we took a baseline" }
        : one;
    });
    const { chat, cards } = opened([
      calls("draw_diagram", { ...draft, shapes }),
      says("Done."),
    ]);
    await chat.ask(text);
    expect(cards()[0]!.flags.map(({ words, unknown }) => [words, unknown])).toEqual([
      ["Baseline", []],
      ["Analyzed (n\u00a0=\u00a0144)", ["144"]],
    ]);
  });

  it("tells the model where groups merge and split again, or a shape has no arrow", async () => {
    const { chat, seen } = opened([
      calls("draw_diagram", {
        way: "right",
        shapes: [
          { id: "r", is: "step", text: "Assigned (n = 320)" },
          { id: "x", is: "side", text: "Excluded (n = 92)" },
          { id: "c", is: "step", text: "Sleep course" },
          { id: "u", is: "step", text: "Usual advice" },
          { id: "w", is: "step", text: "After eight weeks" },
          { id: "ca", is: "step", text: "Analyzed (n = 142)" },
          { id: "ua", is: "step", text: "Analyzed (n = 149)" },
        ],
        arrows: ["r>c", "r>u", "c>w", "u>w", "w>ca", "w>ua"].map((one) => ({
          from: one.split(">")[0],
          to: one.split(">")[1],
        })),
      }),
      says("Done."),
      calls("draw_diagram", { ...draft, replace: true }),
      says("Done."),
    ]);
    await chat.ask(text);
    const [first] = seen[1]!.at(-1)!.content.split("[On the sheet now]");
    expect(first).toContain("- x: no arrow joins it to the rest");
    expect(first).toMatch(/- w: 2 arrows come together in it and 2 leave it/);
    expect(first).not.toMatch(/- [rcu]:.*arrow/);
    await chat.ask("Again");
    expect(seen[3]!.at(-1)!.content).not.toContain("[Look at these again]");
  });

  it("lets the model correct a draft that can't be drawn", async () => {
    const { chat, cards, seen, words } = opened([
      calls("draw_diagram", { ...draft, arrows: [{ from: "a", to: "nowhere" }] }),
      calls("draw_diagram", draft),
      says("Done."),
    ]);
    await chat.ask(text);
    expect(seen[1]!.at(-1)!.content).toBe(
      'Error: Arrow a -> nowhere: there is no shape "nowhere".',
    );
    expect(cards()).toHaveLength(1);
    expect(words()).toHaveLength(9);
  });

  it("goes on from what the user changed, and says what is selected", async () => {
    const { store, chat, seen, words, cards } = opened([
      calls("draw_diagram", draft),
      says("Done."),
      calls("change_diagram", {
        add: [
          { id: "p", is: "side", text: "No phone (n = 5)", from: "without a phone" },
        ],
        arrows: [{ from: "r", to: "p" }],
      }),
      says("Done."),
    ]);
    await chat.ask(text);
    const [first] = store.get().drawing.items.filter(isShape);
    store.select([first!.id]);
    await chat.ask("Leave out the 5 people without a phone");
    expect(seen[2]!.at(-1)!.content).toMatch(/- a \[start\] .* \(selected\)/);
    expect(words()).toHaveLength(10);
    expect(cards().at(-1)).toMatchObject({ shapes: 1, flags: [] });
    store.undo();
    expect(words()).toHaveLength(9);
  });

  it("draws beside what is there, or in its place", async () => {
    const other = TRIALS.model!;
    const { store, chat, words } = opened([
      calls("draw_diagram", draft),
      says("Done."),
      calls("draw_diagram", other.draft),
      // Second thoughts within one question take the place of the first ones only.
      calls("draw_diagram", { ...other.draft, replace: true }),
      says("Done."),
      calls("draw_diagram", { ...other.draft, replace: true }),
      says("Done."),
    ]);
    await chat.ask(text);
    await chat.ask(other.text);
    expect(words()).toHaveLength(9 + 5);
    store.undo();
    expect(words()).toHaveLength(9);
    store.redo();
    await chat.ask("Again, and only that");
    expect(words()).toHaveLength(5);
  });

  it("draws a text chosen elsewhere, and starts over", async () => {
    const { chat, seen, words } = opened([calls("draw_diagram", draft), says("Done.")]);
    chat.draw(text);
    await vi.waitFor(() => expect(chat.working).toBe(false));
    expect(seen[0]!.at(-1)!.content).toContain(`[The text]\n${text}`);
    expect(chat.entries()[0]).toMatchObject({ text: "Draw a diagram of this text" });
    chat.clear();
    expect(chat.entries()).toEqual([]);
    expect(words()).toHaveLength(9);
  });

  it("says so when no model can answer", async () => {
    const { chat } = opened([]);
    chat.use({ send: () => null });
    await chat.ask("Draw");
    expect(chat.entries().at(-1)).toMatchObject({ status: "failed" });
  });
});
