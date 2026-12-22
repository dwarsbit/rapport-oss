/* The layouts of a database view other than the table: board, list, gallery and calendar. */
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  FileText,
  LayoutGrid,
  List,
  Plus,
  Quote,
  SquareCheck,
  Table,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { formatNumber, t, tn } from "@scholarkit/i18n";
import { cn } from "../lib/cn";
import {
  VIEW_TYPES,
  cellOf,
  dateField,
  dayOf,
  fieldName,
  groupEntries,
  groupField,
  monthDays,
  type CellValue,
  type Entry,
  type Field,
  type View,
  type ViewType,
} from "../lib/database";
import { startPointerDrag } from "../lib/pointer-drag";
import { useWorkspace } from "../lib/workspace";
import { ICONS, OptionPill, WordsValue, goalOf, usePageName } from "./DatabaseParts";
import { Select } from "./Select";

export const LAYOUT_ICONS: Record<ViewType, LucideIcon> = {
  table: Table,
  board: Columns3,
  list: List,
  gallery: LayoutGrid,
  calendar: CalendarDays,
};

export function layoutLabel(type: ViewType): string {
  switch (type) {
    case "table":
      return t("Table");
    case "board":
      return t("Board");
    case "list":
      return t("List");
    case "gallery":
      return t("Gallery");
    case "calendar":
      return t("Calendar");
  }
}

/** What every layout gets from the view around it. */
export interface LayoutProps {
  view: View;
  /** The entries the view shows, filtered and sorted. */
  entries: Entry[];
  /** The fields the view shows on each entry. */
  shown: Field[];
  onOpen: (entry: string) => void;
  onSetValue: (entry: string, field: Field, value: CellValue) => void;
  /** Adds an entry with these values on top of the view's own. */
  onCreate: (values: Record<string, CellValue>) => void;
  /** The menu of an entry: Open and Delete. */
  onMenu: (entry: Entry, at: { x: number; y: number }) => void;
}

const DATE = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dateText = (day: string) => DATE.format(new Date(`${day}T00:00:00Z`));

/** Whole numbers under 10,000, such as years, read better without a separator. */
const plainNumber = (value: number) =>
  Number.isInteger(value) && Math.abs(value) < 10000
    ? String(value)
    : formatNumber(value);

/** One value as a card or a list row shows it: short, and only when there is one. */
export function ValueChip({ field, entry }: { field: Field; entry: Entry }) {
  const value = cellOf(entry, field.key, field.kind);
  const name = fieldName(field);
  switch (field.kind) {
    case "words":
      return (
        <span className="db-chip-value" title={name}>
          <WordsValue words={entry.words} goal={goalOf(field, entry.values)} />
        </span>
      );
    case "select":
    case "status":
      return typeof value === "string" && value ? (
        <OptionPill
          name={value}
          option={field.options?.find((option) => option.name === value)}
        />
      ) : null;
    case "tags": {
      const items = Array.isArray(value) ? value : value ? [String(value)] : [];
      return items.length ? (
        <>
          {items.map((item) => (
            <OptionPill
              key={item}
              name={item}
              option={field.options?.find((option) => option.name === item)}
            />
          ))}
        </>
      ) : null;
    }
    case "checkbox":
      return value === true ? (
        <span className="db-chip-value">
          <SquareCheck className="size-3 flex-none" aria-hidden />
          {name}
        </span>
      ) : null;
    case "date": {
      const day = dayOf(value);
      return day ? (
        <span className="db-chip-value tabular-nums" title={name}>
          <CalendarDays className="size-3 flex-none" aria-hidden />
          {dateText(day)}
        </span>
      ) : null;
    }
    case "number":
      return typeof value === "number" && !Number.isNaN(value) ? (
        <span className="db-chip-value tabular-nums" title={name}>
          {name} {plainNumber(value)}
        </span>
      ) : null;
    case "page":
      return <PageChip value={value} name={name} />;
    default: {
      const text = value === null ? "" : String(value);
      return text ? (
        <span className="db-chip-value min-w-0" title={name}>
          {field.kind === "citation" && (
            <Quote className="size-3 flex-none" aria-hidden />
          )}
          <span className="truncate">{text}</span>
        </span>
      ) : null;
    }
  }
}

/** The values of the fields a view shows, as chips. */
function PageChip({ value, name }: { value: CellValue; name: string }) {
  const page = usePageName(value);
  return page ? (
    <span className="db-chip-value min-w-0" title={name}>
      <FileText className="size-3 flex-none" aria-hidden />
      <span className="truncate">{page}</span>
    </span>
  ) : null;
}

function Chips({
  entry,
  shown,
  skip,
}: {
  entry: Entry;
  shown: Field[];
  skip?: string;
}) {
  return (
    <>
      {shown
        .filter((field) => field.key !== skip)
        .map((field) => (
          <ValueChip key={field.key} field={field} entry={entry} />
        ))}
    </>
  );
}

/** An entry as a card: its title, then its values. Opens on a click. */
function Card({
  entry,
  shown,
  skip,
  cover,
  onOpen,
  onMenu,
  onPointerDown,
  lifted,
}: {
  entry: Entry;
  shown: Field[];
  skip?: string;
  cover?: ReactNode;
  onOpen: (entry: string) => void;
  onMenu: LayoutProps["onMenu"];
  onPointerDown?: (event: React.PointerEvent) => void;
  /** Where the card is while it's dragged, loose from its lane. */
  lifted?: { left: number; top: number; width: number };
}) {
  return (
    <button
      type="button"
      className={cn("db-card", lifted && "db-card-lifted")}
      style={lifted}
      inert={lifted !== undefined}
      onClick={() => onOpen(entry.path)}
      onPointerDown={onPointerDown}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(entry, { x: event.clientX, y: event.clientY });
      }}
    >
      {cover}
      <span className="db-card-title">{entry.title || t("Untitled")}</span>
      <span className="db-card-values">
        <Chips entry={entry} shown={shown} skip={skip} />
      </span>
    </button>
  );
}

/** A lane's or section's name: the option as a pill, or "No status" for the rest. */
function GroupName({
  field,
  name,
  count,
}: {
  field: Field;
  name: string;
  count: number;
}) {
  const option = field.options?.find((other) => other.name === name);
  return (
    <span className="db-group-name">
      {name ? (
        <OptionPill name={name} option={option} />
      ) : (
        <span className="text-muted-foreground">
          {t("No {name}", { name: fieldName(field).toLowerCase() })}
        </span>
      )}
      <span className="tabular-nums text-muted-foreground">{formatNumber(count)}</span>
    </span>
  );
}

/** The value an entry gets when it moves from one group to another. */
function movedValue(
  field: Field,
  current: CellValue,
  from: string,
  to: string,
): CellValue {
  if (field.kind !== "tags") return to || null;
  const items = (
    Array.isArray(current) ? current : current ? [String(current)] : []
  ).filter((item) => item !== from);
  if (to && !items.includes(to)) items.push(to);
  return items.length ? items : null;
}

/** Shown in place of a layout that needs a property the database doesn't have. */
function Missing({ children }: { children: ReactNode }) {
  return <p className="db-empty">{children}</p>;
}

/**
 * The lane the pointer is in, also in the space below its cards. Between two lanes it is
 * the nearest one, and outside the board there is none.
 */
function laneAt(board: HTMLElement | null, x: number, y: number): string | null {
  const over = document.elementFromPoint(x, y);
  if (!board || !over || !board.contains(over)) return null;
  let nearest: string | null = null;
  let distance = Infinity;
  for (const lane of board.querySelectorAll<HTMLElement>("[data-lane]")) {
    const { left, right } = lane.getBoundingClientRect();
    const away = Math.max(left - x, x - right, 0);
    if (away < distance) {
      nearest = lane.dataset.lane ?? "";
      distance = away;
    }
  }
  return nearest;
}

interface LiftedCard {
  entry: string;
  /** The lane it comes from, and the one it is over. */
  from: string;
  over: string | null;
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Cards in columns, one per option of a select or status. Dragging a card changes it: the
 * card comes loose and follows the pointer, and a dashed slot shows where it lands.
 */
export function BoardLayout({
  view,
  entries,
  shown,
  group,
  onOpen,
  onSetValue,
  onCreate,
  onMenu,
}: LayoutProps & { group: Field | null }) {
  const [lifted, setLifted] = useState<LiftedCard | null>(null);
  const board = useRef<HTMLDivElement>(null);
  if (!group)
    return (
      <Missing>
        {t("A board needs a select or status property to make its columns.")}
      </Missing>
    );
  const moved = (entry: Entry, from: string, to: string) =>
    movedValue(group, entry.values[group.key] ?? null, from, to);

  const press = (entry: Entry, from: string) => (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    const card = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.clientX - card.left, event.clientY - card.top];
    const over = (move: PointerEvent) =>
      laneAt(board.current, move.clientX, move.clientY);
    startPointerDrag(event, {
      onMove: (move) =>
        setLifted({
          entry: entry.path,
          from,
          over: over(move),
          left: move.clientX - x,
          top: move.clientY - y,
          width: card.width,
          height: card.height,
        }),
      onDrop: (drop) => {
        const to = over(drop);
        if (to !== null && to !== from)
          onSetValue(entry.path, group, moved(entry, from, to));
      },
      onEnd: () => setLifted(null),
    });
  };

  const dragged = lifted && entries.find((entry) => entry.path === lifted.entry);
  // The lane the dragged card lands in when let go now.
  const landing = lifted?.over ?? lifted?.from;
  const shownEntries =
    dragged && lifted && landing !== undefined && landing !== lifted.from
      ? entries.map((entry) =>
          entry === dragged
            ? {
                ...entry,
                values: {
                  ...entry.values,
                  [group.key]: moved(entry, lifted.from, landing),
                },
              }
            : entry,
        )
      : entries;
  const unnamed = groupEntries(entries, group).some(
    (other) => !other.name && other.entries.length,
  );
  const groups = groupEntries(shownEntries, group).filter(
    (other) => other.name || unnamed,
  );

  return (
    <div ref={board} className="db-board" aria-label={view.name}>
      {groups.map((lane) => (
        <section
          key={lane.name || "\0"}
          data-lane={lane.name}
          className={cn("db-lane", lifted?.over === lane.name && "db-lane-over")}
          aria-label={
            lane.name || t("No {name}", { name: fieldName(group).toLowerCase() })
          }
        >
          <GroupName field={group} name={lane.name} count={lane.entries.length} />
          {lane.entries.map((entry) =>
            dragged?.path === entry.path && lane.name === landing ? (
              <div
                key={entry.path}
                className="db-card-slot"
                style={{ height: lifted?.height }}
              />
            ) : (
              <Card
                key={entry.path}
                entry={entry}
                shown={shown}
                skip={group.key}
                onOpen={onOpen}
                onMenu={onMenu}
                onPointerDown={press(entry, lane.name)}
              />
            ),
          )}
          <button
            type="button"
            className="db-menu-item w-auto text-muted-foreground"
            onClick={() =>
              onCreate({
                [group.key]: lane.name
                  ? group.kind === "tags"
                    ? [lane.name]
                    : lane.name
                  : null,
              })
            }
          >
            <Plus className="size-3.5" aria-hidden />
            {t("New entry")}
          </button>
        </section>
      ))}
      {lifted &&
        dragged &&
        createPortal(
          <Card
            entry={dragged}
            shown={shown}
            skip={group.key}
            onOpen={onOpen}
            onMenu={onMenu}
            lifted={{ left: lifted.left, top: lifted.top, width: lifted.width }}
          />,
          document.body,
        )}
    </div>
  );
}

/** One line per entry, its values on the right; in sections when the view groups. */
export function ListLayout({
  entries,
  shown,
  group,
  onOpen,
  onMenu,
}: LayoutProps & { group: Field | null }) {
  const row = (entry: Entry) => (
    <li key={entry.path}>
      <button
        type="button"
        className="db-row"
        onClick={() => onOpen(entry.path)}
        onContextMenu={(event) => {
          event.preventDefault();
          onMenu(entry, { x: event.clientX, y: event.clientY });
        }}
      >
        <span className="db-row-title">{entry.title || t("Untitled")}</span>
        <span className="db-row-values">
          <Chips entry={entry} shown={shown} skip={group?.key} />
        </span>
      </button>
    </li>
  );
  if (!group) return <ul className="db-list">{entries.map(row)}</ul>;
  return (
    <div className="db-sections">
      {groupEntries(entries, group)
        .filter((section) => section.entries.length)
        .map((section) => (
          <section key={section.name || "\0"}>
            <GroupName
              field={group}
              name={section.name}
              count={section.entries.length}
            />
            <ul className="db-list">{section.entries.map(row)}</ul>
          </section>
        ))}
    </div>
  );
}

/** A project file or web address as the window can show it. */
function useImage(src: string | undefined): string | null {
  const { fileUrl, filesVersion } = useWorkspace();
  const remote = src && /^(?:https?:|data:image\/)/i.test(src) ? src : null;
  const [found, setFound] = useState<{ key: string; url: string | null } | null>(null);
  const key = `${src}\n${filesVersion}`;
  useEffect(() => {
    if (!src || remote) return;
    let current = true;
    fileUrl(src).then(
      (url) => current && setFound({ key, url }),
      () => current && setFound({ key, url: null }),
    );
    return () => {
      current = false;
    };
  }, [src, remote, key, fileUrl]);
  if (!src) return null;
  return remote ?? (found?.key === key ? found.url : null);
}

function Cover({ entry }: { entry: Entry }) {
  const url = useImage(entry.image);
  return (
    <span className="db-cover" aria-hidden>
      {url ? <img src={url} alt="" /> : <span>{entry.excerpt}</span>}
    </span>
  );
}

/** Cards in a grid, each with the entry's first picture or the start of its text. */
export function GalleryLayout({ entries, shown, onOpen, onMenu }: LayoutProps) {
  return (
    <div className="db-gallery">
      {entries.map((entry) => (
        <Card
          key={entry.path}
          entry={entry}
          shown={shown}
          cover={<Cover entry={entry} />}
          onOpen={onOpen}
          onMenu={onMenu}
        />
      ))}
    </div>
  );
}

const MONTH = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const WEEKDAY = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  timeZone: "UTC",
});
// 2024-01-01 was a Monday.
const WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
  WEEKDAY.format(new Date(Date.UTC(2024, 0, 1 + i))),
);

const today = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** A month of days, each with the entries dated on it. */
export function CalendarLayout({
  view,
  entries,
  date,
  onOpen,
  onCreate,
  onMenu,
}: LayoutProps & { date: Field | null }) {
  const now = today();
  const [month, setMonth] = useState(() => {
    // The month of the next dated entry, or this month.
    const days = date
      ? entries.map((entry) => dayOf(entry.values[date.key] ?? null)).filter(Boolean)
      : [];
    const next = (days as string[]).filter((day) => day >= now).sort()[0];
    const start = next ?? now;
    return { year: Number(start.slice(0, 4)), month: Number(start.slice(5, 7)) - 1 };
  });
  const byDay = useMemo(() => {
    const map = new Map<string, Entry[]>();
    if (!date) return map;
    for (const entry of entries) {
      const day = dayOf(entry.values[date.key] ?? null);
      if (day) map.set(day, [...(map.get(day) ?? []), entry]);
    }
    return map;
  }, [entries, date]);

  if (!date)
    return (
      <Missing>{t("A calendar needs a date property to place its entries.")}</Missing>
    );
  const days = monthDays(month.year, month.month);
  const inMonth = `${month.year}-${String(month.month + 1).padStart(2, "0")}`;
  const undated = entries.filter(
    (entry) => !dayOf(entry.values[date.key] ?? null),
  ).length;
  const go = (step: number) =>
    setMonth(({ year, month: m }) => {
      const next = new Date(Date.UTC(year, m + step, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });

  return (
    <div className="db-calendar" aria-label={view.name}>
      <div className="db-calendar-bar">
        <h3>{MONTH.format(new Date(Date.UTC(month.year, month.month, 1)))}</h3>
        <span className="flex-1" />
        <button
          type="button"
          className="db-icon-button"
          aria-label={t("Previous month")}
          title={t("Previous month")}
          onClick={() => go(-1)}
        >
          <ChevronLeft className="size-3.5" aria-hidden />
        </button>
        <button
          type="button"
          className="db-tool"
          onClick={() =>
            setMonth({
              year: Number(now.slice(0, 4)),
              month: Number(now.slice(5, 7)) - 1,
            })
          }
        >
          {t("Today")}
        </button>
        <button
          type="button"
          className="db-icon-button"
          aria-label={t("Next month")}
          title={t("Next month")}
          onClick={() => go(1)}
        >
          <ChevronRight className="size-3.5" aria-hidden />
        </button>
      </div>
      <div className="db-month" role="grid">
        {WEEKDAYS.map((name) => (
          <span key={name} className="db-weekday" role="columnheader">
            {name}
          </span>
        ))}
        {days.map((day) => (
          <div
            key={day}
            role="gridcell"
            className={cn(
              "db-day",
              !day.startsWith(inMonth) && "db-day-out",
              day === now && "db-day-today",
            )}
          >
            <span className="db-day-number">{Number(day.slice(8))}</span>
            <button
              type="button"
              className="db-day-add"
              aria-label={t("New entry on {date}", { date: dateText(day) })}
              title={t("New entry")}
              onClick={() => onCreate({ [date.key]: day })}
            >
              <Plus className="size-3" aria-hidden />
            </button>
            {(byDay.get(day) ?? []).map((entry) => (
              <button
                key={entry.path}
                type="button"
                className="db-event"
                onClick={() => onOpen(entry.path)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  onMenu(entry, { x: event.clientX, y: event.clientY });
                }}
              >
                {entry.title || t("Untitled")}
              </button>
            ))}
          </div>
        ))}
      </div>
      {undated > 0 && (
        <p className="db-foot">
          {tn(undated, "{count} entry has no date.", "{count} entries have no date.", {
            count: formatNumber(undated),
          })}
        </p>
      )}
    </div>
  );
}

/** A view's layout, what it groups or dates by, and the properties it shows. */
export function ViewMenu({
  view,
  fields,
  onView,
}: {
  view: View;
  fields: Field[];
  onView: (next: View) => void;
}) {
  const groupable = fields.filter(
    (field) =>
      field.kind === "select" || field.kind === "status" || field.kind === "tags",
  );
  const dates = fields.filter((field) => field.kind === "date");
  const shown = new Set(view.columns ?? fields.map((field) => field.key));
  const group = groupField(view, fields);
  const date = dateField(view, fields);
  const toggle = (key: string) =>
    onView({
      ...view,
      columns: fields
        .map((field) => field.key)
        .filter((other) => (other === key ? !shown.has(key) : shown.has(other))),
    });
  return (
    <div className="flex w-64 flex-col gap-1.5">
      <Select
        value={view.type}
        aria-label={t("Layout")}
        options={VIEW_TYPES.map((type) => {
          const Icon = LAYOUT_ICONS[type];
          return {
            value: type,
            label: layoutLabel(type),
            icon: <Icon className="size-3.5" aria-hidden />,
          };
        })}
        onChange={(type) => {
          const next: View = { ...view, type };
          if (type === "board" && !next.group)
            next.group = groupField(next, fields)?.key;
          if (type === "calendar" && !next.date)
            next.date = dateField(next, fields)?.key;
          onView(next);
        }}
      />
      {(view.type === "board" || view.type === "list") && (
        <Select
          value={group?.key ?? ""}
          aria-label={t("Group by")}
          options={[
            ...(view.type === "list" ? [{ value: "", label: t("No groups") }] : []),
            ...groupable.map((field) => ({
              value: field.key,
              label: t("Group by {name}", { name: fieldName(field) }),
            })),
          ]}
          placeholder={t("Group by")}
          onChange={(key) => onView({ ...view, group: key || undefined })}
        />
      )}
      {view.type === "calendar" && dates.length > 0 && (
        <Select
          value={date?.key ?? ""}
          aria-label={t("Date property")}
          options={dates.map((field) => ({
            value: field.key,
            label: t("By {name}", { name: fieldName(field) }),
          }))}
          onChange={(key) => onView({ ...view, date: key })}
        />
      )}
      {fields.length > 0 && view.type !== "calendar" && (
        <div className="flex flex-col border-t pt-1.5">
          <span className="px-1 pb-1 text-2xs text-muted-foreground">
            {t("Properties")}
          </span>
          {fields.map((field) => {
            const Icon = ICONS[field.kind];
            return (
              <label key={field.key} className="db-menu-item cursor-pointer">
                <Icon className="size-3.5" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{fieldName(field)}</span>
                <input
                  type="checkbox"
                  className="prop-check"
                  checked={shown.has(field.key)}
                  onChange={() => toggle(field.key)}
                />
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
