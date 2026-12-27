import { t } from "@scholarkit/i18n";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { DiagramAssistant } from "./ask/chat";
import { DiagramDialog } from "./DiagramDialog";
import type { ProjectPictures } from "./editor/PictureMenu";
import { diagramName } from "./svg";

/** What the diagram editor needs from an app's project. */
export interface DiagramFiles {
  /** A diagram's file, as text. Rejects when it can't be read. */
  read: (path: string) => Promise<string>;
  /** Keeps a diagram's file: at `path`, or as a new file named after `name`. Gives its path. */
  save: (path: string | null, svg: string, name: string) => Promise<string>;
  /** The project's pictures, to put in a diagram. */
  pictures?: ProjectPictures;
  /** The app's assistant, to draw from text and make changes. */
  assistant?: DiagramAssistant | undefined;
  /** The first name of someone else who has the diagram open in the editor now. */
  editing?: (path: string) => string | null;
  /** Tells the others which diagram is open here; null once it closes. */
  onEditing?: (path: string | null) => void;
  /** A diagram couldn't be opened. */
  onProblem: (message: string) => void;
}

export interface MadeDiagram {
  path: string;
  name: string;
}

interface Open {
  /** Null for a new diagram. */
  path: string | null;
  source: string | null;
  /** What the assistant draws first. */
  text?: string | undefined;
  done: (made: MadeDiagram | null) => void;
}

/** The diagram editor over an app's project: how to open it, and its dialog while it is open. */
export function useDiagramEditor(files: DiagramFiles): {
  /** A new diagram; with a `text`, the assistant starts by drawing that. */
  create: (text?: string) => Promise<MadeDiagram | null>;
  edit: (path: string) => void;
  dialog: ReactNode;
} {
  const [open, setOpen] = useState<Open | null>(null);
  const latest = useRef(files);
  useEffect(() => {
    latest.current = files;
  });
  // Someone else saved the diagram while it was open here: the person has been told once.
  const told = useRef(false);

  const create = useCallback(
    (text?: string) =>
      new Promise<MadeDiagram | null>((done) => {
        told.current = false;
        setOpen({ path: null, source: null, text, done });
      }),
    [],
  );
  const edit = useCallback((path: string) => {
    latest.current.read(path).then(
      (source) => {
        told.current = false;
        setOpen({ path, source, done: () => {} });
        latest.current.onEditing?.(path);
      },
      () =>
        latest.current.onProblem(
          t("{name} can’t be opened. The file may be damaged or gone.", {
            name: diagramName(path),
          }),
        ),
    );
  }, []);

  if (!open) return { create, edit, dialog: null };

  const save = async (svg: string, name: string) => {
    if (open.path && !told.current) {
      const now = await files.read(open.path).catch(() => null);
      if (now !== null && now !== open.source) {
        told.current = true;
        throw new Error(
          t(
            "Someone changed this diagram while you were drawing. Save again to replace it.",
          ),
        );
      }
    }
    open.done({ path: await files.save(open.path, svg, name), name });
  };
  const close = () => {
    // After a save this changes nothing: the first answer counts.
    open.done(null);
    setOpen(null);
    files.onEditing?.(null);
  };
  return {
    create,
    edit,
    dialog: (
      <DiagramDialog
        name={open.path ? diagramName(open.path) : t("Diagram")}
        source={open.source}
        editing={open.path ? (files.editing?.(open.path) ?? null) : null}
        pictures={files.pictures}
        assistant={files.assistant}
        text={open.text}
        onSave={save}
        onClose={close}
      />
    ),
  };
}
