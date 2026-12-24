// @vitest-environment happy-dom
import type { Editor as TiptapEditor } from "@tiptap/core";
import { act, createRef, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startMention, toggleBlock } from "../lib/editor-focus";
import { BLOCKS } from "../editor/blocks";
import {
  useWorkspace,
  WorkspaceProvider,
  type DiagramHost,
  type FormulaHost,
  type WorkHost,
  type Workspace,
} from "../lib/workspace";
import { Editor } from "./Editor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});

/** Marks made in Rapport, as they come into an item's notes. */
const MARKS =
  "- [00:03](Recording%2022%20dec%2C%2020%2040.transcript.md#t=00:02&highlight=64cpkz)\n" +
  "- [00:06](Recording%2022%20dec%2C%2020%2040.transcript.md#t=00:02&highlight=64cpkz)\n";

function mount(
  markdown: string,
  placeholder?: string,
  phone?: boolean,
  around = (editor: ReactNode) => editor,
) {
  const onChange = vi.fn();
  const editorRef = createRef<TiptapEditor>() as React.RefObject<TiptapEditor | null>;
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() =>
    root!.render(
      around(
        <Editor
          markdown={markdown}
          onChange={onChange}
          editorRef={editorRef}
          placeholder={placeholder}
          phone={phone}
        />,
      ),
    ),
  );
  return { onChange, editor: editorRef.current!, container };
}

const PICTURE = "attachments/Study design.figure.svg";
const TABLE = "attachments/Late train.logic.svg";

/**
 * A project with a diagram and a truth table in it, in an app that draws the one when `diagrams`
 * is given and makes the other when `works` is.
 */
function Project({
  diagrams,
  formula,
  works,
  children,
}: {
  diagrams?: DiagramHost;
  formula?: FormulaHost;
  works?: WorkHost;
  children: ReactNode;
}) {
  const workspace = {
    ...useWorkspace(),
    active: "Plan.md",
    files: new Set([PICTURE, TABLE, "attachments/Plot.formula.svg"]),
    fileUrl: () => Promise.resolve("data:image/svg+xml,%3Csvg/%3E"),
    diagrams,
    formula,
    works,
  };
  return <WorkspaceProvider value={workspace}>{children}</WorkspaceProvider>;
}

describe("a picture made in a small app", () => {
  const PATH = "attachments/Ends in 01.automata.svg";
  const show = async (openWork?: (path: string) => void) => {
    const workspace = {
      pages: [],
      active: "Week 3.md",
      files: new Set([PATH]),
      filesVersion: 0,
      fileUrl: () => Promise.resolve("blob:1"),
      openWork,
    } as unknown as Workspace;
    const container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <WorkspaceProvider value={workspace}>
          <Editor
            markdown={"![Ends in 01](attachments/Ends%20in%2001.automata.svg)"}
            onChange={() => {}}
          />
        </WorkspaceProvider>,
      ),
    );
    expect(container.querySelector("img")).not.toBeNull();
    return container.querySelector<HTMLButtonElement>(".image-open");
  };

  it("opens in that app", async () => {
    const openWork = vi.fn();
    const button = await show(openWork);
    expect(button?.textContent).toBe("Open in Automata");
    act(() => button!.click());
    expect(openWork).toHaveBeenCalledWith(PATH);
  });

  it("is only a picture where the project isn't in the account", async () => {
    expect(await show()).toBeNull();
  });
});

describe("Editor", () => {
  it("doesn't report its own empty line under a list as an edit", () => {
    const { onChange, editor } = mount(MARKS);
    act(() => editor.view.dispatch(editor.state.tr.setMeta("anything", true)));
    expect(editor.state.doc.lastChild?.type.name).toBe("paragraph");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the links to a transcript as written when a label is added after one", () => {
    const { onChange, editor } = mount(MARKS);
    act(() => {
      const end = editor.state.doc.firstChild!.firstChild!.nodeSize - 1;
      editor.view.dispatch(
        editor.state.tr.insert(end, editor.schema.text(" Good opening")),
      );
    });
    expect(onChange).toHaveBeenLastCalledWith({
      markdown: MARKS.replace("64cpkz)\n", "64cpkz) Good opening\n").trimEnd(),
    });
  });

  it("shows no toolbar over selected text and no block handle on a phone", async () => {
    const select = async (phone: boolean) => {
      const { editor } = mount("Some words to select", undefined, phone);
      await act(async () => {
        editor.view.dom.focus();
        editor.commands.setTextSelection({ from: 1, to: 5 });
        await new Promise((done) => setTimeout(done, 400));
      });
      const shown = [".selection-toolbar", ".block-handle"].map((part) =>
        Boolean(document.querySelector(part)),
      );
      act(() => root?.unmount());
      document.body.innerHTML = "";
      return shown;
    };
    expect(await select(false)).toEqual([true, true]);
    expect(await select(true)).toEqual([false, false]);
  });

  it("turns text into a list and back with the same button", () => {
    const { editor } = mount("Some words");
    for (const id of ["bulleted-list", "numbered-list", "to-do", "quote"]) {
      act(() => toggleBlock(editor, id));
      expect(editor.state.doc.firstChild?.type.name).not.toBe("paragraph");
      act(() => toggleBlock(editor, id));
      expect(editor.state.doc.firstChild?.type.name).toBe("paragraph");
      expect(editor.state.doc.textContent).toBe("Some words");
    }
  });

  it("starts a citation or a page link after the text, which stays", () => {
    const { editor } = mount("Some words");
    const start = (id: "citation" | "page-link", from: number, to: number) => {
      act(() => {
        editor.commands.setTextSelection({ from, to });
        startMention(editor, id);
      });
      const text = editor.state.doc.textContent;
      act(() => void editor.commands.undo());
      return text;
    };
    expect(start("citation", 5, 5)).toBe("Some @ words");
    expect(start("citation", 6, 6)).toBe("Some @words");
    expect(start("citation", 1, 5)).toBe("Some @ words");
    expect(start("page-link", 1, 5)).toBe("Some[[ words");
  });

  it("puts a new diagram where the caret is, as a picture with its name", async () => {
    const create = vi.fn(() =>
      Promise.resolve({ path: PICTURE, name: "Study design" }),
    );
    const host: DiagramHost = { create, edit: vi.fn(), editing: () => null };
    const { editor, onChange } = mount("Before\n\nAfter", undefined, false, (page) => (
      <Project diagrams={host}>{page}</Project>
    ));
    await act(async () => {
      editor.view.focus();
      editor.commands.setTextSelection(7);
      const diagram = BLOCKS.find((block) => block.id === "diagram")!;
      diagram.run(editor.chain()).run();
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(create).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenLastCalledWith({
      markdown:
        "Before\n\n![Study design](attachments/Study%20design.figure.svg)\n\nAfter",
    });
  });

  it("opens a diagram again where the app draws them, and says who else has it open", async () => {
    const page = "![Study design](attachments/Study%20design.figure.svg)";
    const shown = async (diagrams?: DiagramHost) => {
      const { container } = mount(page, undefined, false, (editor) => (
        <Project diagrams={diagrams}>{editor}</Project>
      ));
      await act(() => new Promise((done) => setTimeout(done, 20)));
      return container;
    };
    const edit = vi.fn();
    const host: DiagramHost = {
      create: () => Promise.resolve(null),
      edit,
      editing: () => "Sara",
    };
    const drawn = await shown(host);
    drawn.querySelector<HTMLButtonElement>(".diagram-edit")!.click();
    expect(edit).toHaveBeenCalledWith(PICTURE);
    expect(drawn.textContent).toContain("Sara is editing this diagram");
    act(() => root?.unmount());
    const plain = await shown();
    expect(plain.querySelector("img")).not.toBeNull();
    expect(plain.querySelector(".diagram-edit")).toBeNull();
  });

  it("shows what the app can do with an equation, and puts answers and plots under it", async () => {
    const edit = vi.fn();
    const formula: FormulaHost = {
      Card: ({ tex, above, onAdd, onPlot }) => (
        <>
          <output>{JSON.stringify({ tex, above })}</output>
          <button onClick={() => onAdd("x = 2")}>answer</button>
          <button onClick={() => onPlot("attachments/Plot.formula.svg")}>plot</button>
        </>
      ),
      edit,
      editing: () => null,
    };
    const page = "With $k = 2$ we get\n\n$$\nx = k\n$$\n\nThe end.\n\n$$\ny = 1\n$$";
    const { onChange, container } = mount(page, undefined, false, (editor) => (
      <Project formula={formula}>{editor}</Project>
    ));
    const open = () =>
      act(() => {
        container
          .querySelector<HTMLElement>('[data-type="block-math"]')!
          .dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    const press = (name: string) =>
      act(() =>
        [...document.querySelectorAll("button")]
          .find((one) => one.textContent === name)!
          .click(),
      );
    open();
    expect(JSON.parse(document.querySelector("output")!.textContent)).toEqual({
      tex: "x = k",
      above: ["k = 2"],
    });
    press("answer");
    expect(document.querySelector("output")).toBeNull();
    open();
    press("plot");
    expect(onChange).toHaveBeenLastCalledWith({
      markdown: page.replace(
        "\n\nThe end",
        () =>
          "\n\n![Plot](attachments/Plot.formula.svg){#fig-plot}\n\n$$\nx = 2\n$$\n\nThe end",
      ),
    });
    await act(() => new Promise((done) => setTimeout(done, 20)));
    press("Edit plot");
    expect(edit).toHaveBeenCalledWith("attachments/Plot.formula.svg");
  });

  it("puts what the dialog of Automata or Logic made where the caret is, in order", async () => {
    const create = vi.fn(() =>
      Promise.resolve([
        { path: "attachments/Ends in 01.automata.svg", name: "Ends in 01" },
        { path: "attachments/As a DFA.automata.svg", name: "As a DFA" },
      ]),
    );
    const host: WorkHost = {
      create,
      edit: vi.fn(),
      opens: () => true,
      editing: () => null,
    };
    const { editor, onChange } = mount("Before\n\nAfter", undefined, false, (page) => (
      <Project works={host}>{page}</Project>
    ));
    await act(async () => {
      editor.view.focus();
      editor.commands.setTextSelection(7);
      const block = BLOCKS.find(({ id }) => id === "finite-automaton")!;
      block.run(editor.chain()).run();
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(create).toHaveBeenCalledExactlyOnceWith({ app: "automata", kind: "fa" });
    expect(onChange).toHaveBeenLastCalledWith({
      markdown:
        "Before\n\n![Ends in 01](attachments/Ends%20in%2001.automata.svg)\n\n![As a DFA](attachments/As%20a%20DFA.automata.svg)\n\nAfter",
    });
  });

  it("opens a truth table again, and puts what was made from it under it", async () => {
    const edit = vi.fn(() =>
      Promise.resolve([{ path: "attachments/A proof.logic.svg", name: "A proof" }]),
    );
    const host: WorkHost = {
      create: () => Promise.resolve([]),
      edit,
      opens: (path) => path.endsWith(".logic.svg"),
      editing: () => "Sara",
    };
    const { container, onChange } = mount(
      "![Late train](attachments/Late%20train.logic.svg)\n\nAfter",
      undefined,
      false,
      (page) => <Project works={host}>{page}</Project>,
    );
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(container.textContent).toContain("Sara is editing this");
    await act(async () => {
      container.querySelector<HTMLButtonElement>(".diagram-edit")!.click();
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(edit).toHaveBeenCalledExactlyOnceWith(TABLE);
    expect(onChange).toHaveBeenLastCalledWith({
      markdown:
        "![Late train](attachments/Late%20train.logic.svg)\n\n![A proof](attachments/A%20proof.logic.svg)\n\nAfter",
    });
  });

  it("says what an empty page is for", () => {
    const { container } = mount("", "Your notes on this item");
    expect(container.querySelector("[data-placeholder]")).toHaveProperty(
      "dataset.placeholder",
      "Your notes on this item",
    );
  });
});
