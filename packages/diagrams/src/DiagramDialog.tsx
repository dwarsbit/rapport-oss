import { t } from "@scholarkit/i18n";
import { useEffect, useId, useRef, useState } from "react";
import type { DiagramAssistant } from "./ask/chat";
import { DiagramEditor } from "./DiagramEditor";
import type { EditorSession } from "./editor/DrawingEditor";
import type { ProjectPictures } from "./editor/PictureMenu";

export interface DiagramDialogProps {
  /** The diagram's name, without its file ending. */
  name: string;
  /** The diagram's file, or null for a new one, which can still be named. */
  source: string | null;
  /** Someone else who has the same diagram open: the last to save would win. */
  editing?: string | null;
  /** The project's pictures, to put in the diagram. */
  pictures?: ProjectPictures | undefined;
  /** Draws from text and makes changes. Without one there is no Ask. */
  assistant?: DiagramAssistant | undefined;
  /** A text to draw when the dialog opens. */
  text?: string | undefined;
  /** Keeps the diagram's file. The dialog closes when it is kept, and shows why when it isn't. */
  onSave: (svg: string, name: string) => Promise<void>;
  onClose: () => void;
}

/** Draws a diagram: the editor, with Save diagram and Cancel of our own around it. */
export function DiagramDialog({
  name,
  source,
  editing,
  pictures,
  assistant,
  text,
  onSave,
  onClose,
}: DiagramDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [typed, setTyped] = useState(name);
  const [session, setSession] = useState<EditorSession | null>(null);
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);
  const [empty, setEmpty] = useState(source === null);
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const mayRename = source === null;
  const maySave =
    session !== null &&
    !saving &&
    !empty &&
    (changed || mayRename) &&
    typed.trim() !== "";

  const save = async () => {
    if (!maySave) return;
    setSaving(true);
    setProblem(null);
    setLeaving(false);
    try {
      await onSave(await session.file(), typed.trim());
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      setSaving(false);
    }
  };
  const cancel = () => {
    if (saving) return;
    if (changed && !empty) setLeaving(true);
    else onClose();
  };
  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
  }, []);

  // Closing the window would lose what was drawn.
  const unsaved = changed && !empty;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  return (
    <dialog
      ref={dialog}
      className="sk-diagram"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      // Keys typed here are the dialog's, not the page's behind it.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (
          (event.metaKey || event.ctrlKey) &&
          !event.altKey &&
          event.key.toLowerCase() === "s"
        ) {
          event.preventDefault();
          void save();
        }
      }}
    >
      <header className="sk-diagram-bar">
        <h2 id={titleId} className="sk-diagram-title">
          {mayRename ? t("New diagram") : name}
        </h2>
        {mayRename && (
          <input
            className="sk-diagram-name"
            aria-label={t("Name")}
            value={typed}
            maxLength={120}
            onChange={(event) => setTyped(event.target.value)}
          />
        )}
        <div className="sk-diagram-note" role="status">
          {leaving
            ? t("Discard your changes?")
            : (problem ??
              (editing
                ? t(
                    "{name} is editing this diagram too. The last one to save replaces the other’s changes.",
                    { name: editing },
                  )
                : null))}
        </div>
        {leaving ? (
          <>
            <button
              type="button"
              className="sk-diagram-button"
              autoFocus
              onClick={() => {
                setLeaving(false);
                session?.focus();
              }}
            >
              {t("Keep drawing")}
            </button>
            <button
              type="button"
              className="sk-diagram-button sk-diagram-danger"
              onClick={onClose}
            >
              {t("Discard")}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="sk-diagram-button" onClick={cancel}>
              {t("Cancel")}
            </button>
            <button
              type="button"
              className="sk-diagram-button sk-diagram-primary"
              disabled={!maySave}
              onClick={() => void save()}
            >
              {saving ? t("Saving…") : t("Save diagram")}
            </button>
          </>
        )}
      </header>
      <div className="sk-diagram-stage">
        <DiagramEditor
          source={source}
          pictures={pictures}
          assistant={assistant}
          text={text}
          onReady={setSession}
          onChange={(nothing) => {
            setChanged(true);
            setEmpty(nothing);
          }}
        />
      </div>
    </dialog>
  );
}
