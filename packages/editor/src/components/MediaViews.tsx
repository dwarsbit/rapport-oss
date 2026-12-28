import type { AnyExtension, Node as TiptapNode } from "@tiptap/core";
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";
import {
  ChartColumn,
  ChartSpline,
  ExternalLink,
  File,
  FileArchive,
  FileImage,
  Hexagon,
  FileSpreadsheet,
  FileText,
  ImageOff,
  PencilLine,
  Workflow,
} from "lucide-react";
import { useRef, useState } from "react";
import { useEditorState } from "@tiptap/react";
import { newTargetId, numberingOf } from "../editor/numbering";
import { useFile, useWorkspace } from "../lib/workspace";
import { cn } from "../lib/cn";
import { ChartNotes, useSentence } from "./ChartNotes";
import { PageLinkView } from "./PageLinks";
import { isDiagramPath, useDiagramPicture } from "@scholarkit/diagrams";
import { t } from "@scholarkit/i18n";
import { madeIn, workInDark } from "@scholarkit/account-menu/work";
import { picturesOn } from "../editor/media";
import { rich } from "@scholarkit/i18n/react";

/** The name of the file at the end of an address. */
export function fileName(href: string): string {
  const name =
    href
      .replace(/[?#].*$/, "")
      .split("/")
      .pop() ?? href;
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** Whether a picture is a plot, which holds the formulas it was made from. */
const isPlotPath = (path: string) => /\.formula\.svg$/i.test(path);

/** Whether a picture is a chart, which holds the table it was made from. */
const isChartPath = (path: string) => /\.chart\.svg$/i.test(path);

/** Whether a picture was drawn in Molecule, which opens it again. */
const isMoleculePath = (path: string) => /\.molecule\.svg$/i.test(path);

/**
 * An image on a line of its own. Selected in a page you edit, it shows
 * the field for its description: what the image shows, for readers
 * who can't see it. A numbered figure shows its description as the
 * caption under it.
 */
export function ImageView({
  node,
  selected,
  editor,
  updateAttributes,
  getPos,
}: ReactNodeViewProps) {
  const src = node.attrs.src as string;
  const alt = node.attrs.alt as string;
  const id = node.attrs.id as string;
  const label = useEditorState({
    editor,
    selector: ({ editor: e }) => (id ? numberingOf(e.state).get(id)?.label : undefined),
  });
  const file = useFile(src);
  const figure = useRef<HTMLDivElement>(null);
  const app = madeIn(src);
  const drawn =
    (app && app.host !== "figure") || isMoleculePath(src) ? workInDark : undefined;
  const url = useDiagramPicture(src, file.url, figure, drawn);
  const { diagrams, formula, charts, molecules, works, openWork, active } =
    useWorkspace();
  const diagram =
    diagrams && editor.isEditable && file.path && file.url && isDiagramPath(file.path)
      ? file.path
      : null;
  const made =
    works && editor.isEditable && file.path && file.url && works.opens(file.path)
      ? file.path
      : null;
  const change = async () => {
    const added = await works!.edit(made!);
    // What was made from it, such as its DFA, goes under it, wherever it is by now.
    const at = getPos();
    if (!added.length || editor.isDestroyed || at === undefined) return;
    const size = editor.state.doc.nodeAt(at)?.nodeSize ?? 0;
    const images = picturesOn(active, added).map(({ href, alt }) => ({
      type: "image",
      attrs: { src: href, alt, title: "" },
    }));
    editor
      .chain()
      .focus()
      .insertContentAt(at + size, images)
      .run();
  };
  const plot =
    formula && editor.isEditable && file.path && file.url && isPlotPath(file.path)
      ? file.path
      : null;
  const chart =
    charts && editor.isEditable && file.path && file.url && isChartPath(file.path)
      ? file.path
      : null;
  const molecule =
    molecules && editor.isEditable && file.path && file.url && isMoleculePath(file.path)
      ? file.path
      : null;
  const sentence = useSentence(editor, getPos);
  /** What this app opens again itself, and who has it open now. */
  const own = diagram
    ? { edit: () => diagrams!.edit(diagram), by: diagrams!.editing(diagram) }
    : plot
      ? { edit: () => formula!.edit(plot), by: formula!.editing(plot) }
      : chart
        ? {
            edit: () => void charts!.edit(chart).then(sentence.follow),
            by: charts!.editing(chart),
          }
        : molecule
          ? { edit: () => molecules!.edit(molecule), by: molecules!.editing(molecule) }
          : made
            ? { edit: () => void change(), by: works!.editing(made) }
            : null;
  // What this app changes itself doesn't need another app.
  const work = openWork && !own && editor.isEditable && file.path && app;
  const [broken, setBroken] = useState<string | null>(null);
  const failed = url === null || (url !== undefined && broken === url);
  return (
    <NodeViewWrapper
      as="figure"
      className={cn("image-block", editor.isEditable && selected && "is-selected")}
    >
      {url === undefined ? (
        <div
          className="image-missing media-loading"
          aria-label={t("Loading the image")}
        >
          <FileImage aria-hidden />
        </div>
      ) : failed ? (
        <div className="image-missing">
          <ImageOff aria-hidden />
          <span>
            {rich(
              "This image can't be shown: <0>{file}</0> is not in the project.",
              [(file) => <code>{file}</code>],
              { file: fileName(src) || src },
            )}
          </span>
        </div>
      ) : (
        <div
          ref={figure}
          className={cn("image-shown", own && "diagram-block")}
          onDoubleClick={own?.edit}
        >
          <img
            src={url}
            alt={alt}
            // The project file, so an export can name the image it checks.
            data-file={src}
            title={(node.attrs.title as string) || undefined}
            draggable={false}
            onError={() => setBroken(url)}
          />
          {own && (
            <button type="button" className="diagram-edit" onClick={own.edit}>
              {diagram ? (
                <Workflow aria-hidden />
              ) : plot ? (
                <ChartSpline aria-hidden />
              ) : chart ? (
                <ChartColumn aria-hidden />
              ) : molecule ? (
                <Hexagon aria-hidden />
              ) : (
                <PencilLine aria-hidden />
              )}
              {diagram
                ? t("Edit diagram")
                : plot
                  ? t("Edit plot")
                  : chart
                    ? t("Edit chart")
                    : molecule
                      ? t("Edit molecule")
                      : t("Edit")}
            </button>
          )}
          {own?.by && (
            <span className="diagram-drawing">
              {diagram
                ? t("{name} is editing this diagram", { name: own.by })
                : plot
                  ? t("{name} is editing this plot", { name: own.by })
                  : chart
                    ? t("{name} is editing this chart", { name: own.by })
                    : t("{name} is editing this", { name: own.by })}
            </span>
          )}
          {work && (
            <button
              type="button"
              className="image-open"
              onClick={() => openWork!(file.path!)}
            >
              <ExternalLink aria-hidden />
              {t("Open in {app}", { app: work.name })}
            </button>
          )}
        </div>
      )}
      {chart && <ChartNotes editor={editor} path={chart} sentence={sentence} />}
      {label && !(editor.isEditable && selected) && (
        <figcaption className="figure-caption">
          <span className="figure-number">{label}.</span> {alt}
        </figcaption>
      )}
      {editor.isEditable && selected && (
        <div className="image-fields">
          <input
            className="image-alt"
            value={alt}
            aria-label={id ? t("Caption") : t("Image description")}
            placeholder={
              id ? t("Scores per week") : t("A chart of the scores per week")
            }
            onChange={(event) => updateAttributes({ alt: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === "Escape") {
                event.preventDefault();
                editor.commands.focus();
              }
            }}
          />
          <label
            className="image-number"
            title={t("Number this image as a figure, so the text can refer to it")}
          >
            <input
              type="checkbox"
              checked={Boolean(id)}
              onChange={(event) =>
                updateAttributes({
                  id: event.target.checked
                    ? newTargetId(
                        "fig",
                        alt || fileName(src),
                        numberingOf(editor.state).keys(),
                      )
                    : "",
                })
              }
            />
            {label ?? t("Numbered figure")}
          </label>
        </div>
      )}
    </NodeViewWrapper>
  );
}

/** An image in a line of text. */
export function InlineImageView({ node, selected, editor }: ReactNodeViewProps) {
  const src = node.attrs.src as string;
  const { url } = useFile(src);
  return (
    <NodeViewWrapper
      as="span"
      className={cn("inline-image", editor.isEditable && selected && "is-selected")}
    >
      {url ? (
        <img src={url} alt={node.attrs.alt as string} draggable={false} />
      ) : (
        <span className="attachment attachment-missing">
          <ImageOff aria-hidden />
          {(node.attrs.alt as string) || fileName(src)}
        </span>
      )}
    </NodeViewWrapper>
  );
}

const ICONS: Array<[RegExp, typeof File]> = [
  [/\.(?:png|jpe?g|gif|webp|svg|avif|bmp|heic)$/i, FileImage],
  [/\.(?:csv|tsv|xlsx?|ods|numbers)$/i, FileSpreadsheet],
  [/\.(?:zip|gz|tgz|7z|rar)$/i, FileArchive],
  [/\.(?:pdf|docx?|odt|rtf|txt|pptx?|key|tex|bib)$/i, FileText],
];

/** A file in the text: its name, and a click opens it. */
export function AttachmentView({ node, selected, editor }: ReactNodeViewProps) {
  const href = node.attrs.href as string;
  const name = (node.attrs.name as string) || fileName(href);
  const { path, url } = useFile(href);
  const { openFile } = useWorkspace();
  const missing = url === null;
  const Icon = ICONS.find(([test]) => test.test(fileName(href)))?.[1] ?? File;
  return (
    <NodeViewWrapper
      as="span"
      className={cn(
        "attachment",
        missing && "attachment-missing",
        editor.isEditable && selected && "is-selected",
      )}
      title={
        missing
          ? t("{fileName} is not in the project", { fileName: fileName(href) })
          : `Open ${fileName(href)}`
      }
      onClick={(event: React.MouseEvent) => {
        event.preventDefault();
        if (path && !missing) openFile(path);
      }}
    >
      <Icon aria-hidden />
      {name}
    </NodeViewWrapper>
  );
}

const VIEWS: Record<string, React.ComponentType<ReactNodeViewProps>> = {
  image: ImageView,
  inlineImage: InlineImageView,
  attachment: AttachmentView,
  pageLink: PageLinkView,
};

/** The document's images, files and page links, drawn from the project around the page. */
export const withPageViews = (extensions: AnyExtension[]): AnyExtension[] =>
  extensions.map((extension) => {
    const view = VIEWS[extension.name];
    if (!view || extension.type !== "node") return extension;
    return (extension as TiptapNode).extend({
      addNodeView() {
        return ReactNodeViewRenderer(view);
      },
    });
  });
