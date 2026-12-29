import {
  NodeViewContent,
  NodeViewWrapper,
  type ReactNodeViewProps,
} from "@tiptap/react";
import { Fragment } from "@tiptap/pm/model";
import { useState } from "react";
import { lowlight } from "../editor/extensions";
import { chartUnder } from "../editor/make-chart";
import { TEXT_WIDTH } from "../editor/wide";
import { cn } from "../lib/cn";
import { readDatabaseBlock, writeDatabaseBlock } from "../lib/database";
import { readSitesBlock, writeSitesBlock } from "../lib/sites-block";
import { useWorkspace } from "../lib/workspace";
import { ArgumentMap, argumentMapWidth } from "./ArgumentMap";
import { DatabaseBlock } from "./DatabaseBlock";
import { SitesBlock } from "./SitesBlock";
import { Select } from "./Select";
import { t } from "@scholarkit/i18n";

const LANGUAGE_NAMES: Record<string, string> = {
  bash: "Bash",
  c: "C",
  cpp: "C++",
  csharp: "C#",
  css: "CSS",
  diff: "Diff",
  go: "Go",
  graphql: "GraphQL",
  ini: "INI",
  java: "Java",
  javascript: "JavaScript",
  json: "JSON",
  kotlin: "Kotlin",
  latex: "LaTeX",
  less: "Less",
  lua: "Lua",
  makefile: "Makefile",
  markdown: "Markdown",
  objectivec: "Objective-C",
  perl: "Perl",
  php: "PHP",
  "php-template": "PHP template",
  plaintext: t("Plain text"),
  python: "Python",
  "python-repl": "Python REPL",
  r: "R",
  ruby: "Ruby",
  rust: "Rust",
  scss: "SCSS",
  shell: "Shell",
  sql: "SQL",
  swift: "Swift",
  typescript: "TypeScript",
  vbnet: "VB.NET",
  wasm: "WebAssembly",
  xml: "HTML, XML",
  yaml: "YAML",
};

const LANGUAGES = lowlight
  .listLanguages()
  .map((id) => ({ id, name: LANGUAGE_NAMES[id] ?? id }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Events inside a database, an argument map or a list of sites are the block's own, not the editor's. */
export const inDatabaseBlock = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest(".database-block, .argument-block, .sites-block") !== null;

/**
 * A code block with its language and a Copy button above the code. A
 * block in the language `database` shows the database it names, in an
 * app that has databases, and `sites` the sites below this one.
 */
export function CodeBlockView({
  node,
  updateAttributes,
  editor,
  getPos,
}: ReactNodeViewProps) {
  const [copied, setCopied] = useState(false);
  const workspace = useWorkspace();
  const { databases, arguments: argumentHost, charts, sites } = workspace;
  const raw = (node.attrs.language as string | null) ?? "";

  /** Puts new text in the block, as one change the editor can undo. */
  const replaceText = (text: string) => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    editor.view.dispatch(
      editor.state.tr.replaceWith(
        pos + 1,
        pos + node.nodeSize - 1,
        text ? editor.schema.text(text) : Fragment.empty,
      ),
    );
  };

  if (raw === "argdown") {
    const wide = argumentMapWidth(node.textContent) > TEXT_WIDTH;
    return (
      <NodeViewWrapper className={cn("argument-block", wide && "block-wide")}>
        <ArgumentMap
          source={node.textContent}
          readOnly={!editor.isEditable}
          host={argumentHost}
          onChange={replaceText}
        />
        <pre hidden>
          <NodeViewContent<"code"> as="code" />
        </pre>
      </NodeViewWrapper>
    );
  }

  if (raw === "database" && databases) {
    const block = readDatabaseBlock(node.textContent);
    const write = (next: { source: string; view?: string }) =>
      replaceText(writeDatabaseBlock(next));
    return (
      <NodeViewWrapper className="database-block">
        <div contentEditable={false}>
          <DatabaseBlock
            source={block?.source ?? ""}
            view={block?.view}
            onChange={write}
            onChart={
              charts && editor.isEditable
                ? (table) => {
                    const pos = getPos();
                    if (typeof pos === "number")
                      void chartUnder(editor, workspace, pos, table);
                  }
                : undefined
            }
          />
        </div>
        <pre hidden>
          <NodeViewContent<"code"> as="code" />
        </pre>
      </NodeViewWrapper>
    );
  }
  if (raw === "sites" && sites)
    return (
      <NodeViewWrapper className="sites-block">
        <div contentEditable={false}>
          <SitesBlock
            block={readSitesBlock(node.textContent)}
            onChange={
              editor.isEditable
                ? (next) => replaceText(writeSitesBlock(next))
                : undefined
            }
          />
        </div>
        <pre hidden>
          <NodeViewContent<"code"> as="code" />
        </pre>
      </NodeViewWrapper>
    );

  // A language from a file that the list doesn't know stays as written.
  const language = lowlight.registered(raw)
    ? (LANGUAGES.find((l) => l.id === raw)?.id ?? raw)
    : raw;
  const known = LANGUAGES.some((l) => l.id === language);

  const copy = () => {
    const done = () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    };
    navigator.clipboard.writeText(node.textContent).then(done, () => {});
  };

  return (
    <NodeViewWrapper className="code-block">
      <div className="code-bar" contentEditable={false}>
        <Select
          aria-label={t("Language")}
          value={language}
          options={[
            { value: "", label: t("Plain text") },
            ...(!known && language ? [{ value: language, label: language }] : []),
            ...LANGUAGES.filter((l) => l.id !== "plaintext").map((l) => ({
              value: l.id,
              label: l.name,
            })),
          ]}
          onChange={(value) => updateAttributes({ language: value || null })}
        />
        <button type="button" onClick={copy}>
          {copied ? t("Copied") : t("Copy")}
        </button>
      </div>
      <pre spellCheck={false}>
        <NodeViewContent<"code"> as="code" />
      </pre>
    </NodeViewWrapper>
  );
}
