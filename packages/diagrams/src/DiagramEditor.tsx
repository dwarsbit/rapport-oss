import { t } from "@scholarkit/i18n";
import { useEffect, useState } from "react";
import type {
  DrawingEditor,
  DrawingEditorProps,
  EditorSession,
} from "./editor/DrawingEditor";
import { readyFor } from "./formula";
import { EMPTY, NewerFormat, openDrawing, toJson, type Drawing } from "./model";

export interface DiagramEditorProps extends Passed {
  /** A diagram's file or its JSON; null for a new one. Another one later needs another `key`. */
  source: string | null;
  onReady: (session: EditorSession) => void;
  /** After each step. `empty` when nothing is drawn; `json` is the drawing, which opens too. */
  onChange: (empty: boolean, json: string) => void;
}
type Passed = Pick<
  DrawingEditorProps,
  "pictures" | "takesFiles" | "assistant" | "text"
>;

/** The drawing in a file, or why it can't be opened. */
function opened(source: string | null): Drawing | string {
  if (source === null) return EMPTY;
  try {
    const drawing = openDrawing(source);
    if (drawing) return drawing;
  } catch (error) {
    if (error instanceof NewerFormat)
      return t(
        "This diagram was saved with a newer version of the editor. Update the app or reload the page to open it.",
      );
    throw error;
  }
  return t("This picture has no drawing inside, so it can’t be changed here.");
}

/** The editor, loaded when it is first needed: most pages never draw a diagram. */
export function DiagramEditor({
  source,
  onReady,
  onChange,
  ...passed
}: DiagramEditorProps) {
  const [start] = useState(() => opened(source));
  const [Editor, setEditor] = useState<typeof DrawingEditor | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    Promise.all([
      import("./editor/DrawingEditor"),
      typeof start === "string" ? null : readyFor(start),
    ]).then(
      ([module]) => gone || setEditor(() => module.DrawingEditor),
      () => gone || setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [start]);
  if (typeof start === "string" || failed || !Editor)
    return (
      <p className="sk-diagram-wait" role={failed ? "alert" : "status"}>
        {typeof start === "string"
          ? start
          : failed
            ? t("The editor didn’t open. Check your connection and try again.")
            : t("Opening the editor…")}
      </p>
    );
  return (
    <Editor
      drawing={start}
      onReady={onReady}
      onChange={(drawing) => onChange(drawing.items.length === 0, toJson(drawing))}
      autoFocus
      {...passed}
    />
  );
}
