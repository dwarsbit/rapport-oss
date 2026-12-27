import { AskBar, AssistantFloating, Icon } from "@scholarkit/assistant";
import { t, tn } from "@scholarkit/i18n";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { Drawing } from "../model";
import { textOf } from "../model";
import type { View, Viewport } from "../editor/viewport";
import { useDiagramChat, type DiagramAssistant, type DiagramChat } from "./chat";
import type { DrawnCard } from "./tools";

const isAskKey = (event: KeyboardEvent) =>
  event.key.toLowerCase() === "j" &&
  (event.metaKey || event.ctrlKey) &&
  !event.shiftKey &&
  !event.altKey;

/** What the assistant did, whether it holds against the text, and the way back. */
function Card({
  card: { shapes, after, flags, hasNumbers },
  drawing,
  onUndo,
  onShow,
}: {
  card: DrawnCard;
  drawing: Drawing;
  onUndo: () => void;
  onShow: (id: string) => void;
}) {
  // What someone changed by hand is theirs: that needs no check.
  const open = flags.filter(({ id, words }) =>
    drawing.items.some((item) => item.id === id && textOf(item.text) === words),
  );
  return (
    <div className="assistant-card sk-figure-drawn">
      <div className="assistant-card-head">
        <Icon name="circle-check" size={14} />
        <span>
          {shapes
            ? tn(shapes, "Drew {count} shape", "Drew {count} shapes")
            : t("Changed the diagram")}
        </span>
        <span className="assistant-grow" />
        {after === drawing && (
          <button
            type="button"
            className="assistant-button"
            data-variant="ghost"
            onClick={onUndo}
          >
            {t("Undo")}
          </button>
        )}
      </div>
      {open.length > 0 ? (
        <div className="sk-figure-flags">
          <p>
            <Icon name="triangle-alert" size={14} />
            {t("Not in your text. Check these:")}
          </p>
          <ul>
            {open.map(({ id, words, unknown }) => (
              <li key={id}>
                <span title={words}>{words.replaceAll("\n", ", ")}</span>
                <small>
                  {unknown.length
                    ? tn(
                        unknown.length,
                        "Number not found: {numbers}",
                        "Numbers not found: {numbers}",
                        { numbers: unknown.join(", ") },
                      )
                    : t("No words in your text say this")}
                </small>
                <button
                  type="button"
                  className="assistant-button"
                  data-variant="ghost"
                  onClick={() => onShow(id)}
                >
                  {t("Show")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        hasNumbers &&
        flags.length === 0 && (
          <p className="sk-figure-found">{t("Every number is in your text.")}</p>
        )
      )}
    </div>
  );
}

/** The bar to ask from over the sheet, with the latest answer above it. */
export function AskLayer({
  chat,
  assistant,
  drawing,
  viewport,
  root,
  start,
  hushed,
  onUndo,
  onShow,
  onLeave,
}: {
  chat: DiagramChat;
  assistant: DiagramAssistant;
  drawing: Drawing;
  viewport: Viewport;
  /** The whole editor: only one that shows takes the keyboard's shortcut. */
  root: RefObject<HTMLElement | null>;
  /** Nothing is drawn yet: the bar shows by itself. */
  start: boolean;
  /** Something else needs the room above the bar. */
  hushed: boolean;
  onUndo: () => void;
  onShow: (id: string) => void;
  /** The keyboard goes back to the sheet. */
  onLeave: () => void;
}) {
  const { state, entries, working } = useDiagramChat(chat);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const blocked = assistant.blocked ?? null;
  const open = isOpen(state.open, start, blocked !== null);

  useEffect(() => chat.use(assistant));
  // React may take the editor away and put it back at once: that stops nothing.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => mounted.current || chat.stop());
    };
  }, [chat]);
  useEffect(() => {
    if (state.focus > 0) input.current?.focus();
  }, [state.focus]);

  const toggle = useEffectEvent((event: KeyboardEvent) => {
    const { current } = root;
    if (!isAskKey(event) || !current?.getClientRects().length) return;
    const dialogs = [...document.querySelectorAll("dialog[open], [role=dialog]")];
    if (!dialogs.every((dialog) => dialog.contains(current))) return;
    event.preventDefault();
    // The app around the editor may have an assistant of its own.
    event.stopPropagation();
    if (open && layer.current?.contains(document.activeElement)) {
      chat.hide();
      onLeave();
    } else chat.show();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => toggle(event);
    window.addEventListener("keydown", listen, true);
    return () => window.removeEventListener("keydown", listen, true);
  }, []);

  /* What was drawn stays in view above the answer, until someone moves the sheet. */
  const placed = useRef<View | null>(null);
  const fit = useCallback(() => {
    const covers =
      layer.current?.firstElementChild?.getBoundingClientRect().height ?? 0;
    const most = viewport.size.height * 0.55;
    placed.current = viewport.fitAbove(Math.min(most, covers + 40));
  }, [viewport]);
  const last = entries.findLast((entry) => entry.kind === "assistant");
  const after = last?.attachments.at(-1)?.after ?? null;
  const ended = useEffectEvent(() => {
    if (placed.current && placed.current === viewport.latest.current) fit();
  });
  const drew = useEffectEvent(() => {
    if (after && after === drawing) fit();
  });
  useEffect(() => drew(), [after]);
  useEffect(() => ended(), [working, state.sheet]);

  if (!open) return null;
  const send = () => {
    if (!draft.trim() || working) return;
    setDraft("");
    void chat.ask(draft);
  };
  return (
    <div
      ref={layer}
      className="sk-figure-ask"
      style={viewport.size}
      onKeyDown={(event) => {
        // Escape closes the answer first, then the bar.
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        chat.hide();
        onLeave();
      }}
    >
      <AssistantFloating
        entries={entries}
        open={state.sheet && !hushed}
        onClose={() => {
          chat.set({ sheet: false });
          input.current?.focus();
        }}
        onNew={() => chat.clear()}
        plan={assistant.plan}
        renderAttachment={(card) => (
          <Card card={card} drawing={drawing} onUndo={onUndo} onShow={onShow} />
        )}
        bar={
          <AskBar
            value={draft}
            onChange={setDraft}
            onSend={send}
            onStop={() => chat.stop()}
            working={working}
            placeholder={
              blocked?.words ??
              (start
                ? t("Describe a diagram, or paste your method")
                : t("Ask for a change, or paste a text to draw"))
            }
            chips={blocked ? [] : chat.chips()}
            onRemoveChip={() => chat.set({ about: false })}
            model={assistant.model}
            disabled={blocked !== null}
            extra={
              blocked?.action && (
                <button
                  type="button"
                  className="assistant-button"
                  data-variant="primary"
                  onClick={blocked.action.onClick}
                >
                  {blocked.action.label}
                </button>
              )
            }
            inputRef={input}
          />
        }
      />
    </div>
  );
}

/** The bar shows by itself on an empty sheet, but not to say that it can't be used. */
export const isOpen = (chosen: boolean | null, start: boolean, blocked: boolean) =>
  chosen ?? (start && !blocked);
