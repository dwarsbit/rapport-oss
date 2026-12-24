import { t } from "@scholarkit/i18n";
import { Monitor } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { isDiagramPath } from "../svg";
import { PICTURE_TYPES } from "../pixels";

/** The pictures in the project around the editor. */
export interface ProjectPictures {
  /** The paths of the project's files. Those that aren't pictures are left out here. */
  list: () => readonly string[];
  read: (path: string) => Promise<Blob>;
  /** False where the app around the editor keeps dropped files from it. */
  drops?: boolean;
}

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};
const typeOf = (path: string): string | undefined =>
  TYPES[path.slice(path.lastIndexOf(".") + 1).toLowerCase()];

export const picturesIn = (paths: readonly string[]): string[] =>
  paths
    .filter((path) => typeOf(path) && !isDiagramPath(path))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));

/** A picture of the project as a file. Not every project says what kind its files are. */
const readFrom = async (pictures: ProjectPictures, path: string) =>
  new File([await pictures.read(path)], nameOf(path), { type: typeOf(path)! });

/** Asks for pictures on the computer; none when the person changes their mind. */
export function pickPictures(several: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = several;
    input.accept = PICTURE_TYPES;
    input.addEventListener("change", () => resolve([...(input.files ?? [])]));
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}

/** Where a new picture comes from: this computer, or the project. */
export function PictureMenu({
  pictures,
  replaces = false,
  onPick,
  onClose,
}: {
  pictures: ProjectPictures;
  /** For one picture in the place of another, beside the panel that asked for it. */
  replaces?: boolean;
  onPick: (files: File[]) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [paths] = useState(() => picturesIn(pictures.list()));
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    panel.current?.querySelector("button")?.focus({ preventScroll: true });
    const away = (event: Event) => {
      const { target } = event;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        // The dialog around the editor would close too.
        event.preventDefault();
        event.stopPropagation();
      } else if (
        target instanceof Element &&
        target.closest(".sk-figure-pictures, .sk-figure-photo, .sk-figure-replace")
      )
        return;
      onClose();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", away, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", away, true);
    };
  }, [onClose]);
  const title = replaces ? t("Replace the picture") : t("Add a picture");
  const note = failed
    ? t("“{name}” couldn’t be read. Try again.", { name: failed })
    : replaces
      ? null
      : pictures.drops === false
        ? t("You can also paste a picture.")
        : t("You can also paste a picture, or drop one on the sheet.");
  return (
    <div
      ref={panel}
      className="sk-figure-pictures"
      role="group"
      aria-label={title}
      data-replaces={replaces || undefined}
    >
      <h3>{title}</h3>
      <button
        type="button"
        className="sk-diagram-button sk-figure-wide"
        onClick={() => {
          void pickPictures(!replaces).then((files) => {
            if (files.length) onPick(files);
          });
        }}
      >
        <Monitor aria-hidden />
        {t("From your computer…")}
      </button>
      {paths.length > 0 && (
        <>
          <h4>{t("In this project")}</h4>
          <ul className="sk-figure-gallery">
            {paths.map((path) => (
              <Thumb
                key={path}
                path={path}
                pictures={pictures}
                onPick={() =>
                  readFrom(pictures, path).then(
                    (file) => onPick([file]),
                    () => setFailed(nameOf(path)),
                  )
                }
              />
            ))}
          </ul>
        </>
      )}
      {note && <p role="status">{note}</p>}
    </div>
  );
}

function Thumb({
  path,
  pictures,
  onPick,
}: {
  path: string;
  pictures: ProjectPictures;
  onPick: () => void;
}) {
  const row = useRef<HTMLLIElement>(null);
  const [address, setAddress] = useState<string | null>(null);
  const name = useMemo(() => nameOf(path), [path]);
  // A project may hold hundreds: each one is read when it comes into view.
  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
      watch.disconnect();
      readFrom(pictures, path).then(
        (file) => {
          if (gone) return;
          made = URL.createObjectURL(file);
          setAddress(made);
        },
        () => {},
      );
    });
    if (row.current) watch.observe(row.current);
    return () => {
      gone = true;
      watch.disconnect();
      if (made) URL.revokeObjectURL(made);
    };
  }, [path, pictures]);
  return (
    <li ref={row}>
      <button type="button" title={path} onClick={onPick}>
        <span>{address && <img src={address} alt="" />}</span>
        {name}
      </button>
    </li>
  );
}
