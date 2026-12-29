import type { AnyExtension, Node as TiptapNode } from "@tiptap/core";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { DragHandle } from "@tiptap/extension-drag-handle-react";
import { InlineMath } from "@tiptap/extension-mathematics";
import { Placeholder } from "@tiptap/extensions";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { Editor as TiptapEditor } from "@tiptap/core";
import {
  EditorContent,
  ReactNodeViewRenderer,
  useEditor,
  type ReactNodeViewProps,
} from "@tiptap/react";
import { GripVertical, Plus } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { BlockDrag, SLOT_HEIGHT, startBlockDrag } from "../editor/block-drag";
import { documentExtensions, lowlight } from "../editor/extensions";
import { Equation } from "../editor/numbering";
import { chartUnder } from "../editor/make-chart";
import { pageTables } from "../editor/page-tables";
import { followViewWidth, WideTables } from "../editor/wide";
import { Footnote, inlineNumberedNotes } from "../editor/footnote";
import { Cite, createCiteController } from "../editor/cite";
import {
  mergeMarkdown,
  noteWritten,
  REMOTE_CHANGE,
  RemoteCarets,
  setRemoteCarets,
  type RemoteCaret,
} from "../editor/collab";
import { CitationMarks } from "../editor/citation-marks";
import { TextMarks } from "../editor/text-marks";
import { Find, findTargetFor } from "../editor/find";
import { NEW_DIAGRAM, newDiagram } from "../editor/diagrams";
import {
  createFileDropController,
  FileDrop,
  insertFiles,
  picturesOn,
} from "../editor/media";
import { offerFindTarget } from "../lib/find";
import { createLinkMenuController, PageLinkMenu } from "../editor/page-link";
import { relativeHref } from "../lib/links";
import { parentOf } from "../lib/paths";
import { useWorkspace, type MadePicture } from "../lib/workspace";
import { createWritingController, Writing } from "../editor/writing";
import { createSlashController, Slash } from "../editor/slash";
import { tidyMarkdown } from "../lib/page-file";
import { scrollNearEdge, startPointerDrag } from "../lib/pointer-drag";
import type { TutorialKind } from "../tutorial/blocks";
import { CiteMenu } from "./CiteMenu";
import { CodeBlockView, inDatabaseBlock } from "./CodeBlockView";
import { FootnotePopover } from "./FootnotePopover";
import { Footnotes } from "./Footnotes";
import { MathPopover, type MathTarget } from "./MathPopover";
import { withPageViews } from "./MediaViews";
import { LinkMenu } from "./PageLinks";
import { BibliographyView, CitationView } from "./ReferenceViews";
import { SelectionToolbar } from "./SelectionToolbar";
import { SlashMenu } from "./SlashMenu";
import {
  BlanksView,
  CompareView,
  ExerciseView,
  FlashcardsView,
  GoalsView,
  OrderView,
  TermsView,
  VideoView,
} from "./TutorialBlockViews";
import { AssignmentView, QuizView } from "./TutorialViews";
import { t } from "@scholarkit/i18n";
import { openContextMenu, showMenu, type MenuItem } from "@scholarkit/menu";
import {
  BLOCKS,
  currentBlock,
  type BlockItem,
  type WorkRequest,
} from "../editor/blocks";

export interface EditorChange {
  markdown: string;
}

const VIEWS: Record<
  TutorialKind | "citation" | "bibliography",
  React.ComponentType<ReactNodeViewProps>
> = {
  citation: CitationView,
  bibliography: BibliographyView,
  quiz: QuizView,
  assignment: AssignmentView,
  goals: GoalsView,
  terms: TermsView,
  video: VideoView,
  compare: CompareView,
  blanks: BlanksView,
  order: OrderView,
  exercise: ExerciseView,
  flashcards: FlashcardsView,
};

/** The document's blocks, with the tutorial blocks drawn as forms and references in APA style. */
const withTutorialViews = (extensions: AnyExtension[]): AnyExtension[] =>
  extensions.map((extension) => {
    const view = VIEWS[extension.name as keyof typeof VIEWS] as
      React.ComponentType<ReactNodeViewProps> | undefined;
    if (!view || extension.type !== "node") return extension;
    return (extension as TiptapNode).extend({
      addNodeView() {
        return ReactNodeViewRenderer(view);
      },
    });
  });

/** The dragged block, loose from the page: a picture of it that follows the pointer. */
interface LiftedBlock {
  picture: HTMLElement;
  left: number;
  top: number;
  width: number;
}

/** A copy of a block to look at: nothing in it loads, runs or answers to an id. */
function pictureOf(block: HTMLElement): HTMLElement {
  const picture = block.cloneNode(true) as HTMLElement;
  for (const part of [picture, ...picture.querySelectorAll("[id]")])
    part.removeAttribute("id");
  for (const part of picture.querySelectorAll("iframe, video, audio, source"))
    for (const address of ["src", "srcdoc"]) part.removeAttribute(address);
  return picture;
}

function Lifted({ block }: { block: LiftedBlock }) {
  const { picture, left, top, width } = block;
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => box.current?.replaceChildren(picture), [picture]);
  return createPortal(
    <div inert className="popover block-lifted" style={{ left, top }}>
      <div
        ref={box}
        className="doc"
        style={{ width, maxHeight: SLOT_HEIGHT, overflow: "hidden" }}
      />
    </div>,
    document.body,
  );
}

/** Moves the top-level block at `from` to the position `to` between blocks. */
function moveBlock(view: EditorView, from: number, to: number): void {
  const node = view.state.doc.nodeAt(from);
  if (!node || to === from || to === from + node.nodeSize) return;
  const tr = view.state.tr.delete(from, from + node.nodeSize);
  const at = tr.mapping.map(to);
  tr.insert(at, node);
  tr.setSelection(
    node.isTextblock
      ? TextSelection.near(tr.doc.resolve(at + 1))
      : NodeSelection.create(tr.doc, at),
  );
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/** The visual face of a page: blocks you edit in place. */
export function Editor({
  markdown,
  onChange,
  focusRef,
  focusEndRef,
  editorRef,
  inSlide = false,
  onSlide = false,
  remote,
  others,
  onSelection,
  onAsk,
  readOnly = false,
  offers,
  placeholder,
  phone = false,
}: {
  /**
   * The page when the editor opens; later edits live in the editor. When
   * `remote` goes up, the page changed elsewhere and `markdown` comes in.
   */
  markdown: string;
  onChange: (change: EditorChange) => void;
  /** Filled with a function that puts the caret at the start of the page. */
  focusRef?: React.RefObject<(() => void) | null>;
  /**
   * Filled with a function that puts the caret on the last line, under
   * a new empty line when the page ends in a block without text.
   */
  focusEndRef?: React.RefObject<(() => void) | null>;
  /** Filled with the editor, for whoever works on its blocks from outside. */
  editorRef?: React.RefObject<TiptapEditor | null>;
  /**
   * The page is a slide: it is drawn scaled, so its menus hang from
   * the window and not from the page, and blocks have no handle.
   */
  inSlide?: boolean;
  /** The page is a slide of a presentation, so the slash menu can start the next one. */
  onSlide?: boolean;
  /** Counts the changes to the page from elsewhere; each one brings `markdown` in. */
  remote?: number;
  /** Other people's carets in this page. */
  others?: RemoteCaret[];
  /** Called when your caret or selection moves, for others to see. */
  onSelection?: (selection: { anchor: number; head: number }) => void;
  /** Asks the app's assistant about the selection: an Ask button in its toolbar. */
  onAsk?: (editor: TiptapEditor) => void;
  /** The page can be read, selected and copied, but not changed. */
  readOnly?: boolean;
  /**
   * Which blocks the slash menu offers, of those the app has: a phone offers the ones that
   * fit it. Every one when left out.
   */
  offers?: (item: BlockItem) => boolean;
  /** What a page with nothing on it says, in place of how to add a block. */
  placeholder?: string;
  /**
   * The page is in a phone app: selected text has the system's own menu and the app's bar on the
   * keyboard, so no toolbar shows over it, and blocks have no handle.
   */
  phone?: boolean;
}) {
  const [math, setMath] = useState<MathTarget | null>(null);
  const [note, setNote] = useState<number | null>(null);
  const [controller] = useState(createSlashController);
  const slash = useSyncExternalStore(controller.subscribe, controller.getState);
  const [citer] = useState(createCiteController);
  const cite = useSyncExternalStore(citer.subscribe, citer.getState);
  const [linker] = useState(createLinkMenuController);
  const linking = useSyncExternalStore(linker.subscribe, linker.getState);
  const [writer] = useState(createWritingController);
  const workspace = useWorkspace();
  const workspaceRef = useRef(workspace);
  useEffect(() => {
    workspaceRef.current = workspace;
  });
  const { writing } = workspace;
  useEffect(() => writer.set(writing), [writer, writing]);
  // The Database block only where the app has databases, the Argument map where it maps arguments.
  const hasDatabases = Boolean(workspace.databases);
  const hasArguments = Boolean(workspace.arguments);
  const hasDiagrams = Boolean(workspace.diagrams);
  const hasWorks = Boolean(workspace.works);
  const hasCharts = Boolean(workspace.charts);
  const hasMolecules = Boolean(workspace.molecules);
  const hasSymbols = Boolean(workspace.symbols);
  const hasLessons = Boolean(workspace.lessons);
  const hasSites = Boolean(workspace.sites?.offered);
  useEffect(
    () =>
      controller.setOffers(
        (item) =>
          (!item.needsDatabases || hasDatabases) &&
          (!item.needsArguments || hasArguments) &&
          (!item.needsDiagrams || hasDiagrams) &&
          (!item.needsWorks || hasWorks) &&
          (!item.needsCharts || hasCharts) &&
          (!item.needsMolecules || hasMolecules) &&
          (!item.needsSymbols || hasSymbols) &&
          (!item.needsLessons || hasLessons) &&
          (!item.needsSites || hasSites) &&
          (!item.needsSlide || onSlide) &&
          (!offers || offers(item)),
      ),
    [
      controller,
      hasDatabases,
      hasArguments,
      hasDiagrams,
      hasWorks,
      hasCharts,
      hasMolecules,
      hasSymbols,
      hasLessons,
      hasSites,
      onSlide,
      offers,
    ],
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const fileKind = useRef<"image" | "file">("image");
  const filesAt = useRef<number | null>(null);
  const hovered = useRef<{ node: ProseNode; pos: number } | null>(null);
  const [lifted, setLifted] = useState<LiftedBlock | null>(null);
  const onChangeRef = useRef(onChange);
  const onSelectionRef = useRef(onSelection);
  const markdownRef = useRef(markdown);
  useEffect(() => {
    markdownRef.current = markdown;
    onChangeRef.current = onChange;
    onSelectionRef.current = onSelection;
  });

  // The page's Markdown as the editor last gave it, null once a change from elsewhere came in.
  // Its own housekeeping, such as an empty line under a list at the end, is no edit.
  const given = useRef<string | null>(null);

  const [dropper] = useState(createFileDropController);

  /** Adds files to the project and puts them in the page at `pos`, or at the caret. */
  const addFiles = (target: TiptapEditor, files: File[], pos: number | null) => {
    const { addFiles: add, active, canAddFiles } = workspaceRef.current;
    if (!canAddFiles || !files.length) return false;
    void add(files).then((paths) => {
      const dir = active ? parentOf(active) : "";
      insertFiles(
        target,
        paths.map((path, index) => ({
          href: relativeHref(dir, path),
          name: files[index]?.name ?? path,
          image: files[index]?.type.startsWith("image/") ?? false,
        })),
        pos ?? undefined,
      );
    });
    return true;
  };

  const [extensions] = useState(() => [
    ...withPageViews(
      withTutorialViews(
        documentExtensions({
          codeBlock: CodeBlockLowlight.extend({
            addNodeView() {
              return ReactNodeViewRenderer(CodeBlockView, {
                stopEvent: ({ event }) => inDatabaseBlock(event.target),
              });
            },
          }).configure({ lowlight }),
          mathematics: Equation.configure({
            katexOptions: { throwOnError: false, displayMode: true },
            onClick: (_node, pos) => setMath({ pos, kind: "blockMath" }),
          }),
          inlineMath: InlineMath.configure({
            katexOptions: { throwOnError: false },
            onClick: (_node, pos) => setMath({ pos, kind: "inlineMath" }),
          }),
          footnote: Footnote.configure({ onOpen: setNote }),
        }),
      ),
    ),
    Placeholder.configure({
      placeholder: ({ editor: e, node }) => {
        if (placeholder && e.isEmpty) return placeholder;
        if (node.type.name === "heading")
          return t("Heading {level}", { level: node.attrs.level });
        if (node.type.name === "detailsSummary") return t("Toggle");
        if (node.type.name === "tableCaption") return t("Caption");
        if (node.type.name === "paragraph") return t("Type / for commands");
        return "";
      },
      showOnlyCurrent: true,
      includeChildren: true,
    }),
    Slash.configure(controller.options),
    Cite.configure(citer.options),
    PageLinkMenu.configure(linker.options),
    FileDrop.configure(dropper.options),
    Find,
    CitationMarks,
    TextMarks,
    RemoteCarets,
    Writing.configure(writer.options),
    WideTables,
    BlockDrag,
  ]);

  const editor = useEditor({
    extensions,
    editable: !readOnly,
    content: inlineNumberedNotes(markdown),
    contentType: "markdown",
    editorProps: {
      attributes: {
        class: "doc",
        "aria-label": inSlide ? t("Slide") : t("Page"),
        // Not both: the browser's check knows neither the language nor your dictionary.
        spellcheck: String(!writing),
      },
    },
    onCreate: ({ editor: e }) => noteWritten(e, markdown),
    onTransaction: ({ editor: e, transaction }) => {
      if (transaction.docChanged || transaction.selectionSet) {
        const { anchor, head } = e.state.selection;
        onSelectionRef.current?.({ anchor, head });
      }
    },
    onUpdate: ({ editor: e, transaction }) => {
      // A change from elsewhere is already in the page.
      if (transaction.getMeta(REMOTE_CHANGE)) {
        given.current = null;
        return;
      }
      const next = tidyMarkdown(e.getMarkdown());
      if (next === given.current) return;
      given.current = next;
      noteWritten(e, next);
      onChangeRef.current({ markdown: next });
      // A new equation is empty: open its field right away.
      if (!transaction.docChanged) return;
      e.state.doc.descendants((node, pos) => {
        if (node.type.name === "blockMath" && !node.attrs.latex) {
          setMath((open) => open ?? { pos, kind: "blockMath" });
        }
        return !node.isTextblock;
      });
    },
  });

  useEffect(() => {
    if (focusRef) focusRef.current = () => editor.commands.focus("start");
    if (focusEndRef) {
      focusEndRef.current = () => {
        const { doc } = editor.state;
        if (Selection.atEnd(doc) instanceof TextSelection) {
          editor.commands.focus("end");
        } else {
          editor
            .chain()
            .insertContentAt(doc.content.size, { type: "paragraph" })
            .focus("end")
            .run();
        }
      };
    }
    if (editorRef) editorRef.current = editor;
  }, [editor, focusRef, focusEndRef, editorRef]);

  // Before the menus set themselves up in the editor, which starts its housekeeping.
  useLayoutEffect(() => {
    given.current = tidyMarkdown(editor.getMarkdown());
  }, [editor]);

  // Before the page is painted, so a wide block is wide from the start.
  useLayoutEffect(() => followViewWidth(editor.view.dom), [editor]);

  useEffect(() => {
    if (editor.isEditable === readOnly) editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  // The page changed elsewhere: bring it in. It comes in right away, even while you
  // compose a character, so the next edit here builds on it instead of writing over it.
  useEffect(() => {
    if (remote) mergeMarkdown(editor, markdownRef.current);
  }, [editor, remote]);

  useEffect(() => {
    if (others) setRemoteCarets(editor, others);
  }, [editor, others]);

  const addFilesHere = useRef(addFiles);
  useEffect(() => {
    addFilesHere.current = addFiles;
  });
  useEffect(
    () => dropper.handle((files, pos) => addFilesHere.current(editor, files, pos)),
    [dropper, editor],
  );

  // The find bar works on this page, or on the slide shown.
  useEffect(() => offerFindTarget(findTargetFor(editor)), [editor]);

  // The Image and File blocks of the slash menu ask for files to add.
  useEffect(() => {
    const pick = (event: Event) => {
      if (!editor.view.hasFocus() || !workspaceRef.current.canAddFiles) return;
      fileKind.current = (event as CustomEvent<"image" | "file">).detail;
      // Where the caret is once the slash menu took its text away.
      filesAt.current = editor.state.selection.from;
      queueMicrotask(() => {
        filesAt.current = editor.state.selection.from;
      });
      const input = fileInput.current;
      if (!input) return;
      input.accept = fileKind.current === "image" ? "image/*" : "";
      input.value = "";
      input.click();
    };
    window.addEventListener("cursive:add-files", pick);
    return () => window.removeEventListener("cursive:add-files", pick);
  }, [editor]);

  // The Diagram block of the slash menu opens the app's diagram editor, and Chart, Molecule,
  // Automata and Logic their dialogs. What these save goes where the caret was, as pictures.
  useEffect(() => {
    const draw = () => {
      if (!editor.view.hasFocus()) return;
      queueMicrotask(() => void newDiagram(editor, workspaceRef.current));
    };
    const make = (dialog: () => Promise<MadePicture[]>) => {
      if (!editor.view.hasFocus()) return;
      queueMicrotask(() => {
        const { active } = workspaceRef.current;
        void dialog().then((made) => {
          if (editor.isDestroyed) return;
          // Read now: a co-author may have written above the caret in the meantime.
          const at = editor.state.selection.from;
          if (!made.length) return void editor.commands.focus();
          insertFiles(editor, picturesOn(active, made), at);
        });
      });
    };
    const chart = () => {
      const { charts, databases } = workspaceRef.current;
      if (!charts) return;
      const tables = pageTables(editor.state.doc, databases);
      make(async () => [await charts.create({ tables })].filter((one) => !!one));
    };
    const molecule = () => {
      const { molecules } = workspaceRef.current;
      if (molecules)
        make(async () => [await molecules.create()].filter((one) => !!one));
    };
    const work = (event: Event) => {
      const { works } = workspaceRef.current;
      const { detail } = event as CustomEvent<WorkRequest>;
      if (works) make(() => works.create(detail));
    };
    // The Symbol block: a formula in the line, with the finder open under it.
    const symbol = () => {
      if (!workspaceRef.current.symbols || !editor.view.hasFocus()) return;
      queueMicrotask(() => {
        const pos = editor.state.selection.from;
        editor.commands.insertContent({ type: "inlineMath", attrs: { latex: "" } });
        setMath({ pos, kind: "inlineMath", finding: true });
      });
    };
    window.addEventListener(NEW_DIAGRAM, draw);
    window.addEventListener("cursive:new-chart", chart);
    window.addEventListener("cursive:new-molecule", molecule);
    window.addEventListener("cursive:new-work", work);
    window.addEventListener("cursive:new-symbol", symbol);
    return () => {
      window.removeEventListener(NEW_DIAGRAM, draw);
      window.removeEventListener("cursive:new-chart", chart);
      window.removeEventListener("cursive:new-molecule", molecule);
      window.removeEventListener("cursive:new-work", work);
      window.removeEventListener("cursive:new-symbol", symbol);
    };
  }, [editor]);

  // Blocks move with the pointer, not the browser's drag and drop: the
  // handle never starts one.
  useEffect(() => {
    const stop = (event: DragEvent) => {
      if ((event.target as Element | null)?.closest?.(".block-handle")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("dragstart", stop, true);
    return () => window.removeEventListener("dragstart", stop, true);
  }, []);

  const lockHandle = (locked: boolean) =>
    editor.view.dispatch(editor.state.tr.setMeta("lockDragHandle", locked));

  /** Pressing the grip: dragging it moves the hovered block. */
  const pressGrip = (event: React.PointerEvent) => {
    const source = hovered.current;
    if (event.button !== 0 || !source) return;
    event.preventDefault();
    const view = editor.view;
    const from = source.pos;
    const dom = view.nodeDOM(from);
    if (!(dom instanceof HTMLElement)) return;
    const box = dom.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    const scroller = view.dom.closest("#page-scroll");
    let picture: HTMLElement | null = null;
    let drag: ReturnType<typeof startBlockDrag> | null = null;
    // The handle stays on the pressed block while the pointer travels.
    lockHandle(true);
    startPointerDrag(event, {
      onStart: () => {
        picture = pictureOf(dom);
        drag = startBlockDrag(view, from, box.height);
      },
      onMove: (move) => {
        scrollNearEdge(scroller, move.clientY);
        drag?.move(move.clientY);
        if (picture)
          setLifted({
            picture,
            left: move.clientX - x,
            top: move.clientY - y,
            width: box.width,
          });
      },
      onDrop: () => {
        const landing = drag?.end();
        if (landing) moveBlock(view, landing.from, landing.to);
      },
      onEnd: () => {
        drag?.end();
        setLifted(null);
        lockHandle(false);
      },
    });
  };

  /** The + on a block: a new line under it with the slash menu open. */
  const addBelow = (target = hovered.current) => {
    if (!target) return;
    const at = target.pos + target.node.nodeSize;
    const empty =
      target.node.type.name === "paragraph" && target.node.content.size === 0;
    if (empty) {
      editor
        .chain()
        .focus(target.pos + 1)
        .insertContent("/")
        .run();
      return;
    }
    editor
      .chain()
      .insertContentAt(at, { type: "paragraph" })
      .focus(at + 1)
      .insertContent("/")
      .run();
  };

  /** The grip's menu, on a click or a right-click: what can be done with the whole block. */
  const blockMenu = (event: React.MouseEvent) => {
    const target = hovered.current;
    if (!target) return;
    const { node, pos } = target;
    const view = editor.view;
    // The menu acts on this block only while it is still where it was.
    const still = () => view.state.doc.nodeAt(pos) === node;
    const doc = view.state.doc;
    let before: number | null = null;
    let after: number | null = null;
    for (let index = 0, at = 0; index < doc.childCount; index++) {
      const size = doc.child(index).nodeSize;
      if (at === pos) {
        after =
          index + 1 < doc.childCount ? at + size + doc.child(index + 1).nodeSize : null;
        break;
      }
      before = at;
      at += size;
    }
    const textual = node.isTextblock || Boolean(node.firstChild?.isTextblock);
    if (textual) {
      editor.commands.setTextSelection(Selection.near(doc.resolve(pos + 1)).from);
    }
    const current = textual ? currentBlock(editor) : null;
    const entries: MenuItem[] = [];
    if (current) {
      entries.push(
        {
          label: t("Turn into"),
          items: BLOCKS.filter((item) => item.turnInto).map((item) => ({
            label: item.title,
            checked: item.id === current.id,
            onSelect: () => {
              if (still()) item.run(editor.chain().focus()).run();
            },
          })),
        },
        "separator",
      );
    }
    if (hasCharts && node.type.name === "table") {
      entries.push({
        label: t("Make a chart"),
        onSelect: () => {
          if (still()) void chartUnder(editor, workspaceRef.current, pos);
        },
      });
    }
    entries.push(
      {
        label: t("Add block below"),
        onSelect: () => {
          if (still()) addBelow(target);
        },
      },
      {
        label: t("Duplicate"),
        onSelect: () => {
          if (!still()) return;
          view.dispatch(
            view.state.tr.insert(pos + node.nodeSize, node.copy(node.content)),
          );
          view.focus();
        },
      },
      {
        label: t("Copy"),
        onSelect: () => {
          if (!still()) return;
          view.dispatch(
            view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)),
          );
          view.focus();
          document.execCommand("copy");
        },
      },
      "separator",
      {
        label: t("Move up"),
        disabled: before === null,
        onSelect: () => {
          if (still() && before !== null) moveBlock(view, pos, before);
        },
      },
      {
        label: t("Move down"),
        disabled: after === null,
        onSelect: () => {
          if (still() && after !== null) moveBlock(view, pos, after);
        },
      },
      "separator",
      {
        label: t("Delete"),
        destructive: true,
        onSelect: () => {
          if (!still()) return;
          view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize));
          view.focus();
        },
      },
    );
    if (event.type === "contextmenu") {
      openContextMenu(event, entries, { text: true });
    } else {
      const box = event.currentTarget.getBoundingClientRect();
      showMenu({ x: box.left, y: box.bottom + 4, entries });
    }
  };

  const menus = (
    <>
      {slash && <SlashMenu state={slash} controller={controller} />}
      {cite && <CiteMenu state={cite} controller={citer} />}
      {linking && <LinkMenu state={linking} controller={linker} />}
      {math && (
        <MathPopover
          key={`${math.kind}:${math.pos}`}
          editor={editor}
          target={math}
          onClose={() => setMath(null)}
        />
      )}
      {note !== null && (
        <FootnotePopover
          key={note}
          editor={editor}
          pos={note}
          onClose={() => setNote(null)}
        />
      )}
    </>
  );

  const picker = (
    <input
      ref={fileInput}
      type="file"
      multiple
      hidden
      onChange={(event) => {
        const files = [...(event.target.files ?? [])];
        if (files.length) addFiles(editor, files, filesAt.current);
      }}
    />
  );

  // Read-only, the page has no handles, menus or formatting bar: only its blocks.
  if (readOnly) {
    return (
      <>
        <EditorContent editor={editor} />
        <Footnotes editor={editor} onOpen={setNote} />
      </>
    );
  }

  if (inSlide) {
    return (
      <>
        {picker}
        <EditorContent editor={editor} />
        <Footnotes editor={editor} onOpen={setNote} />
        <SelectionToolbar
          editor={editor}
          appendTo={() => document.body}
          onAsk={onAsk}
        />
        {createPortal(menus, document.body)}
      </>
    );
  }

  if (phone) {
    return (
      <>
        {picker}
        <EditorContent editor={editor} />
        <Footnotes editor={editor} onOpen={setNote} />
        {menus}
      </>
    );
  }

  return (
    <>
      <DragHandle
        editor={editor}
        className="block-handle"
        onNodeChange={({ node, pos }) => {
          hovered.current = node ? { node, pos } : null;
        }}
      >
        <button
          type="button"
          aria-label={t("Add block below")}
          title={t("Add block below")}
          onClick={() => addBelow()}
        >
          <Plus aria-hidden />
        </button>
        <span
          className="grip"
          role="button"
          aria-haspopup="menu"
          aria-label={t("Drag to move, click for more")}
          title={t("Drag to move, click for more")}
          onPointerDown={pressGrip}
          onClick={blockMenu}
          onContextMenu={blockMenu}
        >
          <GripVertical aria-hidden />
        </span>
      </DragHandle>
      {picker}
      <EditorContent editor={editor} />
      <Footnotes editor={editor} onOpen={setNote} />
      {lifted && <Lifted block={lifted} />}
      <SelectionToolbar editor={editor} onAsk={onAsk} />
      {menus}
    </>
  );
}
