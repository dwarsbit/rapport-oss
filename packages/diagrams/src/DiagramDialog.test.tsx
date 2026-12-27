// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssistantReply } from "@scholarkit/assistant";
import { TRIALS } from "./draft/trials";
import { DiagramDialog, type DiagramDialogProps } from "./DiagramDialog";
import { toJson } from "./model";
import { drawingIn, toSvg } from "./picture";
import { studyDesign } from "./samples";
import { readFontsFromDisk } from "./test-fonts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let file: string;

const button = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (each) => (each.getAttribute("aria-label") ?? each.textContent) === name,
  )!;
const press = (name: string) => act(async () => button(name).click());
const key = (name: string, more: KeyboardEventInit = {}) =>
  act(async () => {
    document.querySelector("[role=application]")!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
        ...more,
      }),
    );
  });

const show = async (props: Partial<DiagramDialogProps>) => {
  await act(async () =>
    root.render(
      <DiagramDialog
        name="Study design"
        source={file}
        onSave={async () => {}}
        onClose={() => {}}
        {...props}
      />,
    ),
  );
  await vi.waitFor(async () => {
    await act(async () => {});
    if (!document.querySelector("[role=application], [role=status].sk-diagram-wait"))
      throw new Error("not open yet");
  });
};

beforeAll(async () => {
  readFontsFromDisk();
  file = await toSvg(studyDesign());
  // The editor's own code is loaded when a dialog opens.
  await import("./editor/DrawingEditor");
});
beforeEach(() => {
  document.body.innerHTML = "<div id=root></div>";
  root = createRoot(document.getElementById("root")!);
});
afterEach(() => act(async () => root.unmount()));

describe("the diagram dialog", () => {
  it("opens a diagram, and saves it with its changes", async () => {
    const onSave = vi.fn(async (_svg: string, _name: string) => {});
    const onClose = vi.fn();
    await show({ onSave, onClose });
    expect(button("Save diagram").disabled).toBe(true);
    await key("Tab");
    await key("ArrowRight");
    await press("Save diagram");
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    const [svg, name] = onSave.mock.calls[0]!;
    expect(name).toBe("Study design");
    const saved = drawingIn(svg)!;
    expect(saved.items[0]).toMatchObject({ x: 151, y: 0 });
    expect(saved.items.map(({ text, color }) => [text, color])).toEqual(
      studyDesign().items.map(({ text, color }) => [text, color]),
    );
  });

  it("asks before it drops changes, and keeps the drawing when saving fails", async () => {
    const onClose = vi.fn();
    await show({
      onClose,
      onSave: async () => {
        throw new Error("There is no room left.");
      },
    });
    await key("Tab");
    await key("Delete");
    await press("Save diagram");
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain("There is no room left."),
    );
    await press("Cancel");
    expect(onClose).not.toHaveBeenCalled();
    await press("Discard");
    expect(onClose).toHaveBeenCalled();
  });

  it("names a new diagram, and saves none that is empty", async () => {
    await show({ source: null, name: "Diagram" });
    expect(document.querySelector("input")!.value).toBe("Diagram");
    expect(button("Save diagram").disabled).toBe(true);
    await press("Rounded rectangle");
    expect(button("Save diagram").disabled).toBe(false);
    await press("Undo");
    expect(button("Save diagram").disabled).toBe(true);
  });

  it("says why it can't open a picture", async () => {
    await show({ source: "<svg></svg>" });
    expect(document.body.textContent).toContain("no drawing inside");
    await act(async () => root.unmount());
    root = createRoot(document.getElementById("root")!);
    const newer = toJson(studyDesign()).replace('"version":1', '"version":99');
    await show({ source: newer });
    expect(document.body.textContent).toContain("newer version");
  });

  it("draws a text with the assistant, and gives the keyboard back", async () => {
    const { text, draft } = TRIALS.trial!;
    const answers: AssistantReply[] = [
      {
        role: "assistant",
        content: "",
        tool_calls: [
          {
            id: "1",
            type: "function",
            function: { name: "draw_diagram", arguments: JSON.stringify(draft) },
          },
        ],
      },
      { role: "assistant", content: "Here it is." },
    ];
    const onSave = vi.fn(async () => {});
    await show({
      source: null,
      text,
      assistant: {
        send: () => (_messages, _tools, onText) => {
          const answer = answers.shift()!;
          onText(answer.content);
          return Promise.resolve(answer);
        },
      },
      onSave,
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(document.body.textContent).toContain("Here it is.");
    });
    expect(document.body.textContent).toContain("Drew 9 shapes");
    expect(document.body.textContent).toContain("Every number is in your text.");
    // Escape closes the answer, then the bar, and not the dialog.
    const escape = () =>
      act(async () => {
        document.querySelector(".assistant-bar textarea")!.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
          }),
        );
      });
    await escape();
    expect(document.querySelector(".assistant-sheet")).toBeNull();
    await escape();
    expect(document.querySelector(".assistant-bar")).toBeNull();
    expect(document.activeElement).toBe(document.querySelector("[role=application]"));
    await press("Ask the assistant");
    expect(document.querySelector(".assistant-sheet")).not.toBeNull();
    await press("Save diagram");
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("has no Ask without an assistant, and says why it can’t be used", async () => {
    await show({ source: null });
    expect(button("Ask the assistant")).toBeUndefined();
    await act(async () => root.unmount());
    root = createRoot(document.getElementById("root")!);
    const onClick = vi.fn();
    const blocked = {
      words: "Comes with Plus",
      action: { label: "See plans", onClick },
    };
    await show({ source: null, assistant: { send: () => null, blocked } });
    // It doesn't show by itself to say no.
    expect(document.querySelector(".assistant-bar")).toBeNull();
    await press("Ask the assistant");
    expect(
      document.querySelector<HTMLTextAreaElement>(".assistant-bar textarea")!,
    ).toMatchObject({ disabled: true, placeholder: "Comes with Plus" });
    await press("See plans");
    expect(onClick).toHaveBeenCalledOnce();
  });
});
