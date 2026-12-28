import { t } from "@scholarkit/i18n";
import { openContextMenu } from "@scholarkit/menu";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { AskLayer, isOpen } from "../ask/AskLayer";
import { DiagramChat, useDiagramChat, type DiagramAssistant } from "../ask/chat";
import { showFonts } from "../fonts";
import { nearestCell, wordsIn } from "../grid";
import {
  hasGrid,
  isPicture,
  isShape,
  textOf,
  type Drawing,
  type Item,
  type PictureShape,
  type Side,
} from "../model";
import { toSvg } from "../picture";
import { sceneOf, shapesOf } from "../scene";
import { useDark } from "../use-picture";
import { boxOfItems, only, unitOf } from "./arrange";
import { keep, pasted, read, written } from "./clipboard";
import { commandsOf } from "./commands";
import { CropBar } from "./CropFrame";
import { FormulaField } from "./FormulaField";
import { gesturesOf, type Hint } from "./gestures";
import { menuOf } from "./menu";
import { isMod, shapeName } from "./names";
import { NoticeBar } from "./NoticeBar";
import { Panel } from "./Panel";
import { PictureMenu, pickPictures, type ProjectPictures } from "./PictureMenu";
import { Sheet } from "./Sheet";
import { DrawingStore, mayStillTidy, type Tool } from "./store";
import { Templates } from "./Templates";
import { TextBox } from "./TextBox";
import { TidyBar } from "./TidyBar";
import { TOOL_KEYS, Tools, ZoomBar } from "./Tools";
import { useViewport } from "./viewport";

/** How long after the last letter a text that is still being typed is kept. */
const KEEP_TYPING_MS = 400;

/** An open editor, for the app around it. */
export interface EditorSession {
  drawing: () => Drawing;
  /** The diagram's file: its picture, with the drawing inside. */
  file: () => Promise<string>;
  focus: () => void;
  /**
   * Selects these items and brings them in view, left of what covers `aside` pixels of the sheet
   * at the right.
   */
  select: (ids: readonly string[], aside?: number) => void;
  /** Adds picture files: at a point of the window, or in the middle of the sheet. */
  addPictures: (
    files: readonly Blob[],
    at?: { clientX: number; clientY: number },
  ) => Promise<void>;
}

export interface DrawingEditorProps {
  /** The drawing to start with. Another one later needs another `key`. */
  drawing: Drawing;
  onReady?: (session: EditorSession) => void;
  /** After each step, also a step back. */
  onChange?: (drawing: Drawing) => void;
  /** Whether the keyboard goes to the sheet when the editor opens. */
  autoFocus?: boolean;
  /** The pictures of the project around the editor, to pick from. */
  pictures?: ProjectPictures | undefined;
  /**
   * Whether files dropped on the editor are pictures for the sheet. An app that opens what is
   * dropped decides itself, and gives the pictures to the session.
   */
  takesFiles?: boolean;
  /** Draws from text and makes changes, in a bar over the sheet. Without one there is no Ask. */
  assistant?: DiagramAssistant | undefined;
  /** A text to draw as soon as the editor opens. */
  text?: string | undefined;
}

/** Draws diagrams. It fills the box it is in. */
export function DrawingEditor({
  drawing: first,
  onReady,
  onChange,
  autoFocus = false,
  pictures,
  takesFiles = true,
  assistant,
  text,
}: DrawingEditorProps) {
  const stage = useRef<HTMLDivElement>(null);
  const [store] = useState(() => new DrawingStore(first));
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const { drawing, selected, editing, tool } = state;
  const dark = useDark();
  const viewport = useViewport(stage, () => {
    const now = store.get().drawing;
    return now.items.length ? sceneOf(now).box : null;
  });
  const [hint, setHint] = useState<Hint>({});
  const commands = useMemo(() => commandsOf(store, viewport), [store, viewport]);
  const gestures = useMemo(
    () => gesturesOf(store, viewport, commands, setHint),
    [store, viewport, commands],
  );
  const [chat] = useState(
    () =>
      new DiagramChat({
        drawing: () => {
          commands.doneTyping();
          return store.get().drawing;
        },
        selected: () => store.get().selected,
        apply: commands.draft,
      }),
  );
  const { state: asking } = useDiagramChat(chat);
  const [panning, setPanning] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** The templates show over the drawing. */
  const [browsing, setBrowsing] = useState(false);
  /** Where to get a picture from shows: a new one, or one in the place of another. */
  const [picking, setPicking] = useState<{ replaces: string | null } | null>(null);
  const closePicking = useCallback(() => setPicking(null), []);
  const add = (files: readonly File[], replaces: string | null) => {
    const [file] = files;
    if (file && replaces) void commands.replace(replaces, file);
    else void commands.addPictures(files);
  };
  const askPicture = (replaces: string | null) => {
    commands.doneTyping();
    if (!pictures) void pickPictures(!replaces).then((files) => add(files, replaces));
    else setPicking(picking?.replaces === replaces ? null : { replaces });
  };
  const addPicture = () => askPicture(null);
  /** Said to a screen reader. */
  const [said, setSaid] = useState("");

  /** What of the sheet the app covers, since it last selected something. */
  const aside = useRef(0);

  useEffect(showFonts, []);
  useEffect(() => store.onStep((now) => onChange?.(now)), [store, onChange]);
  // Typing is one step once it is done. It is kept on its way there too, so closing or reloading
  // the page in the middle of a label doesn't lose it.
  useEffect(() => {
    if (editing === null || !onChange || store.before === drawing) return;
    const item = drawing.items.find(({ id }) => id === editing);
    // A text without words yet goes again when nothing is typed in it.
    if (item?.kind === "text" && !item.text.length) return;
    const timer = setTimeout(() => onChange(drawing), KEEP_TYPING_MS);
    return () => clearTimeout(timer);
  }, [store, editing, drawing, onChange]);
  const ready = useEffectEvent(() => {
    onReady?.({
      drawing: () => {
        // What is being typed belongs to it too.
        commands.doneTyping();
        return store.get().drawing;
      },
      file: async () => {
        commands.doneTyping();
        await commands.settled();
        return toSvg(store.get().drawing);
      },
      focus: () => stage.current?.focus({ preventScroll: true }),
      select: (ids, room = 0) => {
        commands.doneTyping();
        const { drawing: now } = store.get();
        const items = only(now, new Set(ids));
        const [item] = items;
        // One item of a group is selected alone, as after a click in the group.
        store.select(
          items.map(({ id }) => id),
          (items.length === 1 && item!.groups[0]) || null,
        );
        aside.current = room;
        const box = boxOfItems(now, store.get().selected);
        if (box) viewport.present(box, room);
      },
      addPictures: (files, at) =>
        commands.addPictures(files, at ? viewport.at(at) : undefined),
    });
    if (autoFocus) stage.current?.focus({ preventScroll: true });
    if (assistant && text) {
      chat.use(assistant);
      if (assistant.blocked) chat.show();
      else chat.draw(text);
    }
  });
  useEffect(() => ready(), []);

  // The panel opens beside or under the sheet: what it is about must not end up behind it.
  const { width, height } = viewport.size;
  const seen = useRef({ width, height });
  useEffect(() => {
    const before = seen.current;
    if (dragging || (before.width === width && before.height === height)) return;
    const shrunk = width < before.width || height < before.height;
    seen.current = { width, height };
    const box = shrunk ? boxOfItems(drawing, selected) : null;
    const shown = viewport.shown();
    if (box && aside.current) viewport.present(box, aside.current);
    else if (box && box.width < shown.width && box.height < shown.height)
      viewport.reveal(box);
    aside.current = 0;
  }, [width, height, dragging, drawing, selected, viewport]);

  /* ---------- Copying ---------- */

  const onCopy = (event: ClipboardEvent, cut: boolean) => {
    if (!selected.size || !event.clipboardData || inField(event.target)) return;
    event.preventDefault();
    const copy = written(drawing, selected);
    keep(copy);
    event.clipboardData.setData("text/html", copy.html);
    event.clipboardData.setData("text/plain", copy.text);
    commands.copied();
    if (cut) commands.remove();
  };
  const onPaste = (event: ClipboardEvent) => {
    if (!event.clipboardData || inField(event.target)) return;
    const data = event.clipboardData;
    const [html, text] = [data.getData("text/html"), data.getData("text/plain")];
    const files = pasted([...data.files], html, text);
    if (files.length) {
      event.preventDefault();
      return void commands.addPictures(files);
    }
    const items = read(html, text);
    if (!items.length) return;
    event.preventDefault();
    commands.paste(items);
  };
  const clip = useEffectEvent((event: Event) => {
    // The page around the editor may copy and paste things of its own.
    event.stopPropagation();
    if (event.type === "paste") onPaste(event as ClipboardEvent);
    else if (event.type === "beforecopy" || event.type === "beforecut") {
      // Safari only copies without selected text when it is told that it can.
      if (selected.size && !inField(event.target)) event.preventDefault();
    } else onCopy(event as ClipboardEvent, event.type === "cut");
  });
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const kinds = ["copy", "cut", "paste", "beforecopy", "beforecut"];
    const listen = (event: Event) => clip(event);
    // With no text selected, Firefox hands these to the page's body instead of the drawing.
    const fromBody = (event: Event) => {
      if (event.target === document.body && element.contains(document.activeElement))
        clip(event);
    };
    kinds.forEach((kind) => {
      element.addEventListener(kind, listen);
      document.addEventListener(kind, fromBody);
    });
    return () =>
      kinds.forEach((kind) => {
        element.removeEventListener(kind, listen);
        document.removeEventListener(kind, fromBody);
      });
  }, []);
  const copyFromMenu = (cut: boolean) => {
    stage.current?.focus({ preventScroll: true });
    document.execCommand(cut ? "cut" : "copy");
  };

  /* ---------- The keyboard ---------- */

  const say = (item: Item | null) => {
    if (!item) return;
    const name = isShape(item) ? shapeName(item.kind) : t("Arrow");
    const words = hasGrid(item) ? wordsIn(item) : textOf(item.text);
    const text = words.replace(/[\n\t]+/g, " ");
    setSaid(text ? `${name}: ${text}` : name);
  };

  /** What a key does. False leaves it to the browser. */
  const press = (event: KeyboardEvent): boolean => {
    const { shiftKey, altKey } = event;
    const mod = isMod(event);
    const name = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const { selection } = store;
    const [item] = selection;
    const single = selection.length === 1 && item ? item : null;
    const move = ARROWS[name];

    if (state.crop) {
      const zooms = mod && ["0", "+", "=", "-"].includes(name);
      if (move && !mod) {
        const by = altKey || shiftKey ? 10 : 1;
        const step = { x: move.x * by, y: move.y * by };
        if (altKey) commands.cropSize(step);
        else commands.cropUnder(step);
        return true;
      }
      if (name === "Escape") commands.cancelCrop();
      else if (name === "Enter") commands.doneTyping();
      // The frame's own buttons are next.
      else if (name === "Tab") return false;
      // Undo, copy and the like are about the picture as it is now.
      else if (mod && !zooms && name !== "Control" && name !== "Meta")
        commands.doneTyping();
      if (!mod) return name.length === 1 || name === "Escape" || name === "Enter";
    }
    if (mod && altKey) {
      // With Alt, a Mac types another letter: the key itself counts.
      if (event.code === "KeyC") commands.copyStyle();
      else if (event.code === "KeyV") commands.pasteStyle();
      else return false;
      return true;
    }
    if (mod) {
      if (move) {
        if (!single || !isShape(single)) return false;
        commands.extend(single, move.side);
        return true;
      }
      const does: Record<string, (() => void) | undefined> = {
        z: shiftKey ? commands.redo : commands.undo,
        y: commands.redo,
        a: commands.selectAll,
        d: commands.duplicate,
        g: shiftKey ? commands.ungroup : commands.group,
        b: () => commands.toggle("bold"),
        i: () => commands.toggle("italic"),
        "]": () => commands.order("forward"),
        "[": () => commands.order("backward"),
        "0": viewport.fit,
        "+": () => viewport.zoom(viewport.view.k * 1.25),
        "=": () => viewport.zoom(viewport.view.k * 1.25),
        "-": () => viewport.zoom(viewport.view.k / 1.25),
      };
      if (!does[name]) return false;
      does[name]();
      return true;
    }
    if (altKey) return false;
    const { label } = state;
    if (move) {
      const by = shiftKey ? 10 : 1;
      if (!selection.length) return false;
      const step = { x: move.x * by, y: move.y * by };
      if (label === null) commands.move(step);
      else commands.moveSpot(step);
      return true;
    }
    switch (name) {
      case "Delete":
      case "Backspace":
        if (label === null) commands.remove();
        else commands.removeLabel(label);
        return true;
      case "Tab": {
        const next = commands.next(shiftKey);
        say(next);
        // After the last one, the keyboard goes on to the tools and the panel.
        return next !== null;
      }
      case "Enter":
      case "F2":
        if (!single) return false;
        commands.type(single.id, null, label);
        return true;
      case "Escape":
        if (mayStillTidy(state)) {
          commands.keepTidy();
          return true;
        }
        // Nothing left to let go of: Escape is for the window around the editor.
        if (tool === "select" && !selection.length) return false;
        if (tool !== "select") store.set({ tool: "select" });
        else if (label !== null) commands.selectLabel(null);
        else if (state.inside && item) store.select(unitOf(drawing, item.id, null).ids);
        else store.select([]);
        return true;
      case " ":
        setPanning(true);
        return true;
      case "]":
        commands.order("front");
        return true;
      case "[":
        commands.order("back");
        return true;
    }
    if (event.key.length !== 1 || event.nativeEvent.isComposing) return false;
    // On a shape, a letter starts its text. Without one, it picks a tool.
    if (single) {
      commands.type(single.id, event.key, label);
      return true;
    }
    if (name === "t" && shiftKey) {
      commands.tidy();
      return true;
    }
    if (name === "i" && !shiftKey && !selection.length) {
      addPicture();
      return true;
    }
    const picked = (Object.keys(TOOL_KEYS) as Tool[]).find(
      (one) => TOOL_KEYS[one]!.toLowerCase() === name,
    );
    if (!picked || shiftKey || selection.length) return false;
    store.set({ tool: picked });
    return true;
  };

  const start = !drawing.items.length && tool === "select" && !dragging;
  useEffect(() => {
    if (!browsing) return;
    const away = (event: Event) => {
      const { target } = event;
      if (event instanceof globalThis.KeyboardEvent) {
        if (event.key !== "Escape") return;
        // The dialog around the editor would close too.
        event.preventDefault();
        event.stopPropagation();
      } else if (
        target instanceof Element &&
        target.closest(".sk-figure-templates, .sk-figure-browse")
      )
        return;
      setBrowsing(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", away, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", away, true);
    };
  }, [browsing]);

  const asks =
    assistant !== undefined && isOpen(asking.open, start, Boolean(assistant.blocked));
  const { selection } = store;
  const cropped = selection.find(
    (item): item is PictureShape => item.id === state.crop && isPicture(item),
  );
  const typed =
    editing === null ? undefined : drawing.items.find(({ id }) => id === editing);
  return (
    <div
      ref={root}
      className="sk-figure"
      onDragOver={(event) => {
        if (!takesFiles || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        const files = [...event.dataTransfer.files];
        if (!takesFiles || !files.length) return;
        event.preventDefault();
        event.stopPropagation();
        void commands.addPictures(files, viewport.at(event));
      }}
    >
      <Sheet
        stage={stage}
        state={state}
        viewport={viewport}
        gestures={gestures}
        commands={commands}
        hint={hint}
        dark={dark}
        panning={panning}
        dragging={dragging}
        setDragging={setDragging}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget || !press(event)) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        onKeyUp={(event) => {
          if (event.key === " ") setPanning(false);
        }}
        onBlur={() => setPanning(false)}
        onContextMenu={(event) => {
          if (inField(event.target)) return;
          commands.doneTyping();
          const pointer = event.clientX !== 0 || event.clientY !== 0;
          const at = viewport.at(event);
          const item = pointer ? gestures.under(at) : null;
          if (pointer && !(item && store.get().selected.has(item.id)))
            store.select(item ? unitOf(drawing, item.id, state.inside).ids : []);
          if (pointer) commands.selectLabel(gestures.labelUnder(at)?.index ?? null);
          openContextMenu(
            event,
            menuOf(
              store.get(),
              store.selection,
              commands,
              copyFromMenu,
              pointer && !item ? at : undefined,
              askPicture,
              item && hasGrid(item) ? nearestCell(item, at) : null,
            ),
          );
        }}
      >
        {typed && (
          <TextBox
            key={`${typed.id} ${state.typings}`}
            item={typed}
            cell={state.cell}
            label={state.label}
            shapes={shapesOf(drawing)}
            view={viewport.view}
            dark={dark}
            first={state.first}
            after={state.after}
            commands={commands}
            onDone={() => {
              commands.doneTyping();
              stage.current?.focus({ preventScroll: true });
            }}
          />
        )}
        {state.crop && cropped && (
          <CropBar
            shape={cropped}
            viewport={viewport}
            commands={commands}
            onDone={(keeps) => {
              if (keeps) commands.doneTyping();
              else commands.cancelCrop();
              stage.current?.focus({ preventScroll: true });
            }}
          />
        )}
        {state.formula && (
          <FormulaField
            formula={state.formula}
            cell={state.cell}
            drawing={drawing}
            viewport={viewport}
            commands={commands}
            onDone={(remove) => {
              commands.doneFormula(remove);
              // Where text is typed again, that has the keyboard.
              if (!store.get().editing) stage.current?.focus({ preventScroll: true });
            }}
          />
        )}
      </Sheet>
      {(start || browsing) && (
        <Templates
          start={start}
          asks={asks && !assistant.blocked}
          size={viewport.size}
          dark={dark}
          onPick={(template) => {
            setBrowsing(false);
            commands.insert(template);
            stage.current?.focus({ preventScroll: true });
          }}
        />
      )}
      <Tools
        store={store}
        state={state}
        commands={commands}
        templates={start || browsing}
        onTemplates={() => {
          commands.doneTyping();
          // On an empty sheet they show as long as no other tool is picked.
          if (store.get().drawing.items.length) setBrowsing(!browsing);
          else store.set({ tool: "select" });
        }}
        picking={picking?.replaces === null}
        onPicture={addPicture}
        asks={asks}
        onAsk={
          assistant &&
          (() => {
            commands.doneTyping();
            if (asks) chat.hide();
            else chat.show();
          })
        }
      />
      {picking && pictures && (
        <PictureMenu
          key={picking.replaces}
          pictures={pictures}
          replaces={picking.replaces !== null}
          onClose={closePicking}
          onPick={(files) => {
            setPicking(null);
            stage.current?.focus({ preventScroll: true });
            add(files, picking.replaces);
          }}
        />
      )}
      <NoticeBar notice={state.notice} onClose={commands.quiet} />
      <ZoomBar state={state} commands={commands} viewport={viewport} />
      <TidyBar
        state={state}
        commands={commands}
        onDone={() => stage.current?.focus({ preventScroll: true })}
      />
      {assistant && (
        <AskLayer
          chat={chat}
          assistant={assistant}
          drawing={drawing}
          viewport={viewport}
          root={root}
          start={start}
          hushed={mayStillTidy(state)}
          onUndo={commands.undo}
          onShow={(id) => {
            store.select([id]);
            const box = boxOfItems(store.get().drawing, new Set([id]));
            if (box) viewport.present(box);
          }}
          onLeave={() => stage.current?.focus({ preventScroll: true })}
        />
      )}
      {selection.length > 0 && (
        <Panel
          state={state}
          selection={selection}
          commands={commands}
          dark={dark}
          onReplace={askPicture}
        />
      )}
      <div className="sk-figure-said" role="status">
        {said}
      </div>
    </div>
  );
}

const ARROWS: Record<string, { x: number; y: number; side: Side }> = {
  ArrowUp: { x: 0, y: -1, side: "top" },
  ArrowRight: { x: 1, y: 0, side: "right" },
  ArrowDown: { x: 0, y: 1, side: "bottom" },
  ArrowLeft: { x: -1, y: 0, side: "left" },
};

const inField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches("input, textarea"));
