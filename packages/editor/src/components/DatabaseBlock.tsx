/* A database in a page: the block that shows one, and the panel that makes one. */
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Columns3,
  Database,
  FileSpreadsheet,
  Hash,
  List,
  NotebookPen,
  type LucideIcon,
} from "lucide-react";
import { useRef, type ReactNode } from "react";
import { t } from "@scholarkit/i18n";
import { DATABASE_TEMPLATES, type DatabaseTemplate } from "../lib/database-templates";
import { databaseRows } from "../editor/page-tables";
import { entriesFromWorks } from "../lib/database-binder";
import { useWorkspace, type DatabaseStart, type PageTable } from "../lib/workspace";
import { DatabaseView } from "./DatabaseView";
import { Select } from "./Select";

/**
 * A database's views, read from and written to the project through the
 * app's database host. The database's own page shows it this way, and
 * so does a block in any other page.
 */
export function ConnectedDatabaseView({
  path,
  view,
  onViewChange,
  embedded,
  header,
  onChart,
}: {
  path: string;
  view?: string;
  onViewChange?: (name: string) => void;
  embedded?: boolean;
  header?: ReactNode;
  /** Makes a chart of what the view shows. */
  onChart?: (table: PageTable) => void;
}) {
  const host = useWorkspace().databases;
  const data = host?.read(path);
  if (!host || !data) return null;
  return (
    <DatabaseView
      settings={data.settings}
      entries={data.entries}
      view={view}
      onViewChange={onViewChange}
      embedded={embedded}
      header={header}
      onSettings={(next) => host.setSettings(path, next)}
      onSetValue={(entry, field, value) => host.setValue(entry, field, value)}
      onRename={(entry, title) => host.rename(entry, title)}
      onCreate={(values) => host.addEntry(path, values)}
      onOpen={(entry) => host.open(entry)}
      onDelete={(entry) => host.remove(entry)}
      onImport={host.importCsv && ((csv) => host.importCsv?.(path, csv))}
      onExport={host.exportCsv && ((csv, name) => host.exportCsv?.(path, csv, name))}
      path={path}
      fill={host.fill}
      onChart={
        onChart &&
        ((shown) =>
          onChart(
            databaseRows(data.title, data.entries, shown, data.settings.properties),
          ))
      }
      onAddWorks={
        host.addEntries &&
        ((works) =>
          host.addEntries?.(
            path,
            entriesFromWorks(
              works,
              data.settings.properties,
              (host.citations?.() ?? []).map((work) => work.key),
            ),
          ))
      }
    />
  );
}

const TEMPLATE_ICONS: Record<DatabaseTemplate["id"], LucideIcon> = {
  "reading-list": BookOpen,
  "course-schedule": CalendarDays,
  glossary: List,
  "thesis-chapters": Columns3,
  "research-log": NotebookPen,
  "data-table": Hash,
};

/** The six templates, Empty and Import CSV: what a new database can start from. */
export function NewDatabasePanel({
  onPick,
  children,
}: {
  onPick: (start: DatabaseStart) => void;
  /** More to offer under the templates, such as a database the project has. */
  children?: ReactNode;
}) {
  const csvInput = useRef<HTMLInputElement>(null);
  return (
    <div className="db-new-panel">
      <div className="db-templates">
        {DATABASE_TEMPLATES().map((template) => {
          const Icon = TEMPLATE_ICONS[template.id];
          return (
            <button
              key={template.id}
              type="button"
              className="db-template"
              onClick={() => onPick({ template: template.id })}
            >
              <span className="db-template-name">
                <Icon className="size-3.5 flex-none" aria-hidden />
                {template.name}
              </span>
              <span className="db-template-text">{template.description}</span>
            </button>
          );
        })}
      </div>
      <div className="db-new-more">
        <button
          type="button"
          className="db-tool db-tool-edge"
          onClick={() => onPick({ template: "empty" })}
        >
          <Database className="size-3.5" aria-hidden />
          {t("Empty database")}
        </button>
        <button
          type="button"
          className="db-tool db-tool-edge"
          onClick={() => csvInput.current?.click()}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden />
          {t("Import CSV…")}
        </button>
        <input
          ref={csvInput}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file)
              void file
                .text()
                .then((csv) => onPick({ csv, name: file.name.replace(/\.csv$/i, "") }));
          }}
        />
        {children}
      </div>
    </div>
  );
}

/**
 * What a ```database block shows: the database it names with its
 * views, or, while it names none, the panel to make one or pick one.
 */
export function DatabaseBlock({
  source,
  view,
  onChange,
  onChart,
}: {
  source: string;
  view?: string;
  onChange: (block: { source: string; view?: string }) => void;
  onChart?: (table: PageTable) => void;
}) {
  const host = useWorkspace().databases;
  if (!host) return null;
  const path = source ? host.find(source) : null;

  if (!path) {
    const pick = (start: DatabaseStart) => {
      const made = host.create(start);
      if (made) onChange({ source: host.nameFor(made) });
    };
    return (
      <div className="db-block-new" contentEditable={false}>
        <div className="db-block-head">
          <Database className="size-4 text-muted-foreground" aria-hidden />
          {source
            ? t("No database called {name}", { name: source })
            : t("New database")}
        </div>
        <NewDatabasePanel onPick={pick}>
          {host.list.length > 0 && (
            <Select
              value=""
              aria-label={t("Show a database")}
              placeholder={t("Show a database…")}
              options={host.list.map((item) => ({
                value: item.path,
                label: item.title,
              }))}
              onChange={(chosen) =>
                chosen && onChange({ source: host.nameFor(chosen) })
              }
            />
          )}
        </NewDatabasePanel>
      </div>
    );
  }

  const title = host.read(path)?.title ?? source;
  return (
    <ConnectedDatabaseView
      path={path}
      view={view}
      onViewChange={(name) => onChange({ source, view: name })}
      embedded
      onChart={onChart}
      header={
        <div className="db-block-head">
          <button
            type="button"
            className="inline-flex items-center gap-1.5"
            onClick={() => host.open(path)}
          >
            <Database className="size-4 text-muted-foreground" aria-hidden />
            {title}
            <ArrowUpRight className="size-3.5 text-muted-foreground" aria-hidden />
          </button>
        </div>
      }
    />
  );
}
