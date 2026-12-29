import {
  ArrowUpDown,
  ArrowUpRight,
  Ellipsis,
  Lock,
  ListFilter,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Type,
} from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { formatNumber, t, tn } from "@scholarkit/i18n";
import { cn } from "../lib/cn";
import {
  VIEW_TYPES,
  applyView,
  cellOf,
  dateField,
  groupField,
  fieldName,
  freeKey,
  isAutomatic,
  readValues,
  toCsv,
  viewFields,
  type CellValue,
  type DatabaseSettings,
  type Entry,
  type Field,
  type FillHost,
  type Summary,
  type View,
  type ViewType,
} from "../lib/database";
import {
  ADD_WIDTH,
  columnWidth,
  databaseWidth,
  TEXT_WIDTH,
  TITLE_WIDTH,
} from "../editor/wide";
import type { BinderWork } from "../references/binders";
import { AddFromBinder } from "./AddFromBinder";
import { ContextMenu, type MenuAt } from "./ContextMenu";
import { FillBar, FillMenu, Proposed, useFill } from "./DatabaseFill";
import { SummaryCell } from "./DatabaseSummary";
import {
  BoardLayout,
  CalendarLayout,
  GalleryLayout,
  LAYOUT_ICONS,
  ListLayout,
  ViewMenu,
  layoutLabel,
  type LayoutProps,
} from "./DatabaseLayouts";

import {
  ICONS,
  Popover,
  DraftInput,
  Cell,
  FieldMenu,
  FilterMenu,
  SortMenu,
  filterText,
  valuesFor,
  goalOf,
} from "./DatabaseParts";

export interface DatabaseViewProps {
  settings: DatabaseSettings;
  entries: Entry[];
  onSettings: (next: DatabaseSettings) => void;
  onSetValue: (entry: string, field: Field, value: CellValue) => void;
  /** Gives an entry a title, and its file the name that goes with it. */
  onRename: (entry: string, title: string) => void;
  /** Adds an entry with these values. Gives its path. */
  onCreate: (values: Record<string, CellValue>) => string | null;
  onOpen: (entry: string) => void;
  onDelete: (entry: string) => void;
  /** Adds the entries of a CSV file, with fields for columns the database doesn't have. */
  onImport?: (csv: string) => void;
  /** Saves a view's entries as a CSV file. */
  onExport?: (csv: string, name: string) => void;
  /** Adds one entry per work from a binder, where the database has a citation property. */
  onAddWorks?: (works: BinderWork[]) => void;
  /** Asks the assistant for an entry's value, for Fill column. */
  /** Makes a chart of what a view shows. */
  onChart?: (view: View) => void;
  /** The database's file, where the assistant can fill in its properties. */
  path?: string;
  fill?: FillHost;
  /** The view shown, by name, when a page's block chooses it. */
  view?: string;
  onViewChange?: (name: string) => void;
  /** Shown in a page, under a block's header, rather than as the database's own page. */
  embedded?: boolean;
  /** Comes first in the bar: a block's database name. */
  header?: ReactNode;
}

type Open =
  | { kind: "field"; key: string; anchor: HTMLElement }
  | { kind: "filter" | "sort" | "view" | "fill"; anchor: HTMLElement };

/**
 * A database's entries in a table, with the database's views as tabs
 * above it. Every cell writes its entry's front matter; the title
 * opens the entry's page.
 */
export function DatabaseView({
  settings,
  entries,
  onSettings,
  onSetValue,
  onRename,
  onCreate,
  onOpen,
  onDelete,
  onImport,
  onExport,
  onAddWorks,
  path,
  fill: filler,
  onChart,
  view: chosen,
  onViewChange,
  embedded,
  header,
}: DatabaseViewProps) {
  const [ownIndex, setOwnIndex] = useState(0);
  const [search, setSearch] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [addingWorks, setAddingWorks] = useState(false);
  const canAddWorks =
    Boolean(onAddWorks) &&
    settings.properties.some((field) => field.kind === "citation");
  const titles = useMemo(
    () => new Set(entries.map((entry) => entry.title.trim().toLowerCase())),
    [entries],
  );
  const [renamingView, setRenamingView] = useState<number | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

  const named =
    chosen === undefined ? -1 : settings.views.findIndex((v) => v.name === chosen);
  const index = Math.min(named >= 0 ? named : ownIndex, settings.views.length - 1);
  const view = settings.views[index];
  const fill = useFill(filler, path ?? "", settings.properties, entries);
  const setViewIndex = (at: number) => {
    setOwnIndex(at);
    const name = settings.views[at]?.name;
    if (onViewChange && name !== undefined) onViewChange(name);
  };
  const fields = settings.properties;
  const columns = viewFields(view, fields);
  const shown = useMemo(
    () => applyView(entries, view, fields, search ?? ""),
    [entries, view, fields, search],
  );

  const setView = (next: View) =>
    onSettings({
      ...settings,
      views: settings.views.map((other, at) => (at === index ? next : other)),
    });
  const hide = (key: string) => {
    setOpen(null);
    setView({
      ...view,
      columns: (view.columns ?? fields.map((field) => field.key)).filter(
        (k) => k !== key,
      ),
    });
  };
  const setField = (key: string, next: Field) =>
    onSettings({
      ...settings,
      properties: fields.map((field) => (field.key === key ? next : field)),
    });
  const deleteField = (key: string) => {
    setOpen(null);
    onSettings({
      properties: fields.filter((field) => field.key !== key),
      views: settings.views.map((other) => ({
        ...other,
        ...(other.columns
          ? { columns: other.columns.filter((column) => column !== key) }
          : {}),
        ...(other.filter ? { filter: other.filter.filter((f) => f.key !== key) } : {}),
        ...(other.sort ? { sort: other.sort.filter((s) => s.key !== key) } : {}),
      })),
    });
  };
  const addField = (anchor: HTMLElement) => {
    const field: Field = { key: freeKey(t("Property"), fields), kind: "text" };
    if (fieldName(field) !== t("Property")) field.name = t("Property");
    onSettings({
      properties: [...fields, field],
      views: settings.views.map((other, at) =>
        at === index && other.columns
          ? { ...other, columns: [...other.columns, field.key] }
          : other,
      ),
    });
    setOpen({ kind: "field", key: field.key, anchor });
  };
  const addView = (type: ViewType) => {
    const names = new Set(settings.views.map((other) => other.name));
    const label = layoutLabel(type);
    let name = label;
    for (let n = 2; names.has(name); n++) name = `${label} ${n}`;
    const next: View = { name, type };
    if (type === "board") next.group = groupField(next, fields)?.key;
    if (type === "calendar") next.date = dateField(next, fields)?.key;
    if (!next.group) delete next.group;
    if (!next.date) delete next.date;
    const views = [...settings.views, next];
    onSettings({ ...settings, views });
    setOwnIndex(views.length - 1);
    onViewChange?.(name);
  };
  const create = (extra: Record<string, CellValue> = {}) => {
    const path = onCreate({ ...valuesFor(view, fields), ...extra });
    if (path && view.type === "table") setFocus(path);
    else if (path) onOpen(path);
  };
  const entryMenu = (entry: Entry, at: { x: number; y: number }) =>
    setMenu({
      ...at,
      entries: [
        { label: t("Open"), onSelect: () => onOpen(entry.path) },
        "separator",
        { label: t("Delete"), destructive: true, onSelect: () => onDelete(entry.path) },
      ],
    });
  const layout: LayoutProps = {
    view,
    entries: shown,
    shown: columns,
    onOpen,
    onSetValue,
    onCreate: create,
    onMenu: entryMenu,
  };
  const hiddenCount = fields.length - columns.length;
  const filling = fill.state;
  const accept = (entry: string) => {
    const value = filling?.proposed.get(entry);
    if (filling && value !== undefined) onSetValue(entry, filling.field, value);
    fill.settle(entry);
  };
  const setSummary = (key: string, summary: Summary | undefined) => {
    const next = { ...view.summary };
    if (summary) next[key] = summary;
    else delete next[key];
    setView({ ...view, summary: Object.keys(next).length ? next : undefined });
  };

  return (
    <section
      className={cn(
        "database",
        embedded && "database-embedded",
        embedded && databaseWidth(settings) > TEXT_WIDTH && "block-wide",
      )}
      aria-label={t("Database")}
    >
      {header}
      <div className="db-bar">
        <div role="tablist" aria-label={t("Views")} className="db-tabs">
          {settings.views.map((other, at) =>
            renamingView === at ? (
              <DraftInput
                key={at}
                value={other.name}
                autoFocus
                aria-label={t("View name")}
                className="db-field w-32"
                onCommit={(name) => {
                  setRenamingView(null);
                  if (!name.trim()) return;
                  onSettings({
                    ...settings,
                    views: settings.views.map((v, i) =>
                      i === at ? { ...v, name: name.trim() } : v,
                    ),
                  });
                }}
                onBlur={() => setRenamingView(null)}
              />
            ) : (
              <button
                key={at}
                type="button"
                role="tab"
                aria-selected={at === index}
                className={cn("db-tab", at === index && "db-tab-on")}
                onClick={() => setViewIndex(at)}
                onDoubleClick={() => setRenamingView(at)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({
                    x: event.clientX,
                    y: event.clientY,
                    entries: [
                      { label: t("Rename…"), onSelect: () => setRenamingView(at) },
                      {
                        label: t("Duplicate"),
                        onSelect: () => {
                          onSettings({
                            ...settings,
                            views: [
                              ...settings.views.slice(0, at + 1),
                              {
                                ...other,
                                name: t("{name} copy", { name: other.name }),
                              },
                              ...settings.views.slice(at + 1),
                            ],
                          });
                          setViewIndex(at + 1);
                        },
                      },
                      ...(settings.views.length > 1
                        ? [
                            "separator" as const,
                            {
                              label: t("Delete"),
                              destructive: true,
                              onSelect: () => {
                                onSettings({
                                  ...settings,
                                  views: settings.views.filter((_, i) => i !== at),
                                });
                                setViewIndex(0);
                              },
                            },
                          ]
                        : []),
                    ],
                  });
                }}
              >
                {(() => {
                  const Icon = LAYOUT_ICONS[other.type];
                  return <Icon className="size-3.5" aria-hidden />;
                })()}
                {other.name}
              </button>
            ),
          )}
          <button
            type="button"
            aria-label={t("Add view")}
            title={t("Add view")}
            className="db-icon-button"
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              setMenu({
                x: box.left,
                y: box.bottom + 4,
                entries: VIEW_TYPES.map((type) => ({
                  label: layoutLabel(type),
                  onSelect: () => addView(type),
                })),
              });
            }}
          >
            <Plus className="size-3.5" aria-hidden />
          </button>
        </div>
        <span className="flex-1" />
        {search === null ? (
          <button
            type="button"
            aria-label={t("Search entries")}
            title={t("Search entries")}
            className="db-icon-button"
            onClick={() => setSearch("")}
          >
            <Search className="size-3.5" aria-hidden />
          </button>
        ) : (
          <input
            autoFocus
            value={search}
            placeholder={t("Search entries")}
            aria-label={t("Search entries")}
            onChange={(event) => setSearch(event.target.value)}
            onBlur={() => !search && setSearch(null)}
            onKeyDown={(event) => event.key === "Escape" && setSearch(null)}
            className="db-field w-44"
          />
        )}
        <button
          type="button"
          aria-label={t("View settings")}
          title={t("View settings")}
          className="db-icon-button"
          onClick={(event) => setOpen({ kind: "view", anchor: event.currentTarget })}
        >
          <SlidersHorizontal className="size-3.5" aria-hidden />
        </button>
        {filler && view.type === "table" && (
          <button
            type="button"
            className="db-tool"
            onClick={(event) => setOpen({ kind: "fill", anchor: event.currentTarget })}
          >
            <Sparkles className="size-3.5" aria-hidden />
            {t("Fill column")}
          </button>
        )}
        <button
          type="button"
          className="db-tool"
          onClick={(event) => setOpen({ kind: "filter", anchor: event.currentTarget })}
        >
          <ListFilter className="size-3.5" aria-hidden />
          {t("Filter")}
        </button>
        <button
          type="button"
          className="db-tool"
          onClick={(event) => setOpen({ kind: "sort", anchor: event.currentTarget })}
        >
          <ArrowUpDown className="size-3.5" aria-hidden />
          {t("Sort")}
        </button>
        {(onImport || onExport || onChart || canAddWorks) && (
          <button
            type="button"
            aria-label={t("More")}
            title={t("More")}
            className="db-icon-button"
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              setMenu({
                x: box.left,
                y: box.bottom + 4,
                entries: [
                  ...(canAddWorks
                    ? [
                        {
                          label: t("Add from Binder…"),
                          onSelect: () => setAddingWorks(true),
                        },
                      ]
                    : []),
                  ...(onChart
                    ? [{ label: t("Make a chart"), onSelect: () => onChart(view) }]
                    : []),
                  ...(onImport
                    ? [
                        {
                          label: t("Import CSV…"),
                          onSelect: () => importInput.current?.click(),
                        },
                      ]
                    : []),
                  ...(onExport
                    ? [
                        {
                          label: t("Export this view as CSV"),
                          onSelect: () =>
                            onExport(toCsv(shown, columns, t("Title")), view.name),
                        },
                      ]
                    : []),
                ],
              });
            }}
          >
            <Ellipsis className="size-3.5" aria-hidden />
          </button>
        )}
        <button type="button" className="db-new" onClick={() => create()}>
          <Plus className="size-3.5" aria-hidden />
          {t("New")}
        </button>
        {onImport && (
          <input
            ref={importInput}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void file.text().then(onImport);
            }}
          />
        )}
      </div>

      {((view.filter?.length ?? 0) > 0 || (view.sort?.length ?? 0) > 0) && (
        <div className="db-chips">
          {(view.filter ?? []).map((filter, at) => (
            <button
              key={`f${at}`}
              type="button"
              className="db-chip"
              onClick={(event) =>
                setOpen({ kind: "filter", anchor: event.currentTarget })
              }
            >
              <ListFilter className="size-3" aria-hidden />
              {filterText(filter, fields)}
            </button>
          ))}
          {(view.sort ?? []).map((sort, at) => {
            const field = fields.find((other) => other.key === sort.key);
            const name = field ? fieldName(field) : t("Title");
            return (
              <button
                key={`s${at}`}
                type="button"
                className="db-chip"
                onClick={(event) =>
                  setOpen({ kind: "sort", anchor: event.currentTarget })
                }
              >
                <ArrowUpDown className="size-3" aria-hidden />
                {sort.descending
                  ? t("{name}, descending", { name })
                  : t("{name}, ascending", { name })}
              </button>
            );
          })}
        </div>
      )}

      {filling && (
        <FillBar
          state={filling}
          onStop={fill.stop}
          onTryAgain={fill.tryAgain}
          onAcceptAll={() => {
            for (const entry of [...filling.proposed.keys()]) accept(entry);
            fill.clear();
          }}
          onRejectAll={fill.clear}
        />
      )}

      {view.type === "board" && (
        <BoardLayout {...layout} group={groupField(view, fields)} />
      )}
      {view.type === "list" && (
        <ListLayout {...layout} group={groupField(view, fields)} />
      )}
      {view.type === "gallery" && <GalleryLayout {...layout} />}
      {view.type === "calendar" && (
        <CalendarLayout {...layout} date={dateField(view, fields)} />
      )}
      {view.type === "table" && (
        <div className="db-scroll">
          <table className="db-table">
            <colgroup>
              <col style={{ width: TITLE_WIDTH }} />
              {columns.map((field) => (
                <col key={field.key} style={{ width: columnWidth(field) }} />
              ))}
              <col style={{ width: ADD_WIDTH }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">
                  <span className="db-th">
                    <Type className="size-3.5" aria-hidden />
                    {t("Title")}
                  </span>
                </th>
                {columns.map((field) => {
                  const Icon = ICONS[field.kind];
                  return (
                    <th key={field.key} scope="col">
                      <button
                        type="button"
                        className="db-th"
                        onClick={(event) =>
                          setOpen({
                            kind: "field",
                            key: field.key,
                            anchor: event.currentTarget,
                          })
                        }
                      >
                        <Icon className="size-3.5 flex-none" aria-hidden />
                        <span className="truncate">{fieldName(field)}</span>
                        {field.private && (
                          <Lock
                            className="size-3 flex-none text-muted-foreground"
                            role="img"
                            aria-label={t("Not on published sites")}
                          />
                        )}
                      </button>
                    </th>
                  );
                })}
                <th>
                  <button
                    type="button"
                    aria-label={t("Add a property")}
                    title={t("Add a property")}
                    className="db-icon-button"
                    onClick={(event) => addField(event.currentTarget)}
                  >
                    <Plus className="size-3.5" aria-hidden />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((entry) => (
                <tr
                  key={entry.path}
                  onContextMenu={(event) => {
                    if ((event.target as HTMLElement).closest("input")) return;
                    event.preventDefault();
                    entryMenu(entry, { x: event.clientX, y: event.clientY });
                  }}
                >
                  <td className="db-title">
                    <span className="flex items-center">
                      <DraftInput
                        value={entry.title}
                        autoFocus={focus === entry.path}
                        placeholder={t("Untitled")}
                        aria-label={t("Title")}
                        className="font-medium"
                        onCommit={(title) => onRename(entry.path, title.trim())}
                      />
                      <button
                        type="button"
                        className="db-open"
                        aria-label={t("Open {title}", {
                          title: entry.title || t("Untitled"),
                        })}
                        title={t("Open")}
                        onClick={() => onOpen(entry.path)}
                      >
                        <ArrowUpRight className="size-3.5" aria-hidden />
                      </button>
                    </span>
                  </td>
                  {columns.map((field) => (
                    <td
                      key={field.key}
                      className={cn(isAutomatic(field.kind) && "db-auto")}
                    >
                      {filling?.field.key === field.key &&
                      filling.proposed.has(entry.path) ? (
                        <Proposed
                          value={filling.proposed.get(entry.path) ?? null}
                          onAccept={() => accept(entry.path)}
                          onReject={() => fill.settle(entry.path)}
                        />
                      ) : (
                        <Cell
                          field={field}
                          value={cellOf(entry, field.key, field.kind)}
                          goal={goalOf(field, entry.values)}
                          label={`${fieldName(field)}, ${entry.title || t("Untitled")}`}
                          onChange={(value) => onSetValue(entry.path, field, value)}
                        />
                      )}
                    </td>
                  ))}
                  <td />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td />
                {columns.map((field) => (
                  <td key={field.key}>
                    <SummaryCell
                      field={field}
                      entries={shown}
                      summary={view.summary?.[field.key]}
                      onMenu={setMenu}
                      onChange={(summary) => setSummary(field.key, summary)}
                    />
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <div className="db-foot">
        {view.type !== "board" && view.type !== "calendar" && (
          <button
            type="button"
            className="db-menu-item w-auto"
            onClick={() => create()}
          >
            <Plus className="size-3.5" aria-hidden />
            {t("New entry")}
          </button>
        )}
        <span className="flex-1" />
        {hiddenCount > 0 && (
          <button
            type="button"
            className="db-menu-item w-auto"
            onClick={() => setView({ ...view, columns: undefined })}
          >
            {tn(
              hiddenCount,
              "Show {count} hidden property",
              "Show {count} hidden properties",
              {
                count: hiddenCount,
              },
            )}
          </button>
        )}
        <span className="tabular-nums">
          {shown.length === entries.length
            ? tn(entries.length, "{count} entry", "{count} entries", {
                count: formatNumber(entries.length),
              })
            : t("{shown} of {total} entries", {
                shown: formatNumber(shown.length),
                total: formatNumber(entries.length),
              })}
        </span>
      </div>

      {open?.kind === "field" &&
        (() => {
          const field = fields.find((other) => other.key === open.key);
          if (!field) return null;
          return (
            <Popover anchor={open.anchor} onClose={() => setOpen(null)}>
              <FieldMenu
                field={field}
                fields={fields}
                view={view}
                onChange={(next) => setField(field.key, next)}
                onView={setView}
                onHide={() => hide(field.key)}
                onDelete={() => deleteField(field.key)}
              />
            </Popover>
          );
        })()}
      {open?.kind === "view" && (
        <Popover anchor={open.anchor} onClose={() => setOpen(null)}>
          <ViewMenu view={view} fields={fields} onView={setView} />
        </Popover>
      )}
      {open?.kind === "fill" && (
        <Popover anchor={open.anchor} onClose={() => setOpen(null)}>
          <FillMenu
            fields={columns}
            entries={shown}
            onStart={(field, ask, onlyEmpty) => {
              setOpen(null);
              void fill.start(shown, field, ask, onlyEmpty);
            }}
          />
        </Popover>
      )}
      {open?.kind === "filter" && (
        <Popover anchor={open.anchor} onClose={() => setOpen(null)}>
          <FilterMenu view={view} fields={fields} onView={setView} />
        </Popover>
      )}
      {open?.kind === "sort" && (
        <Popover anchor={open.anchor} onClose={() => setOpen(null)}>
          <SortMenu view={view} fields={fields} onView={setView} />
        </Popover>
      )}
      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
      {addingWorks && onAddWorks && (
        <AddFromBinder
          onAdd={onAddWorks}
          onClose={() => setAddingWorks(false)}
          has={(title) => titles.has(title.trim().toLowerCase())}
        />
      )}
    </section>
  );
}

/** An entry's values at the top of its page, each edited as in its database's table. */
export function EntryProperties({
  fields,
  properties,
  words,
  onSetValue,
}: {
  fields: Field[];
  /** The entry's front matter lines of these fields. */
  properties: string;
  words: number;
  onSetValue: (field: Field, value: CellValue) => void;
}) {
  const values = readValues(properties);
  if (fields.length === 0) return null;
  return (
    <div className="props db-entry-props">
      <dl>
        {fields.map((field) => {
          const Icon = ICONS[field.kind];
          const label = fieldName(field);
          return (
            <div key={field.key} className="prop-row">
              <dt>
                <Icon className="size-3.5 flex-none" aria-hidden />
                <span className="truncate">{label}</span>
              </dt>
              <dd>
                <Cell
                  field={field}
                  value={field.kind === "words" ? words : (values[field.key] ?? null)}
                  goal={goalOf(field, values)}
                  label={label}
                  onChange={(value) => onSetValue(field, value)}
                />
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
