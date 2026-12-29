/* The parts of a database view: cells, menus and the boxes they open in. */
import { DateField } from "./DateField";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckSquare,
  CircleDot,
  EyeOff,
  FileText,
  Globe,
  Hash,
  Link,
  Plus,
  Quote,
  Sigma,
  Tag,
  Trash2,
  Type,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { formatNumber, t, tn } from "@scholarkit/i18n";
import { cn } from "../lib/cn";
import {
  FIELD_KINDS,
  OPTION_COLORS,
  TITLE,
  cellText,
  fieldName,
  type CellValue,
  type Field,
  type FieldKind,
  type FieldOption,
  type Filter,
  type FilterOp,
  type OptionColor,
  type Sort,
  type View,
} from "../lib/database";
import { baseName, withoutMd } from "../lib/paths";
import { useWorkspace } from "../lib/workspace";
import { Select, type SelectOption } from "./Select";

export const ICONS: Record<FieldKind, LucideIcon> = {
  text: Type,
  number: Hash,
  select: Tag,
  status: CircleDot,
  tags: Tag,
  date: Calendar,
  checkbox: CheckSquare,
  link: Link,
  citation: Quote,
  page: FileText,
  words: Sigma,
};

export function kindLabel(kind: FieldKind): string {
  switch (kind) {
    case "text":
      return t("Text");
    case "number":
      return t("Number");
    case "select":
      return t("Select");
    case "status":
      return t("Status");
    case "tags":
      return t("Tags");
    case "date":
      return t("Date");
    case "checkbox":
      return t("Checkbox");
    case "link":
      return t("Link");
    case "citation":
      return t("Citation");
    case "page":
      return t("Page");
    case "words":
      return t("Word count");
  }
}

export function opLabel(op: FilterOp): string {
  switch (op) {
    case "is":
      return t("is");
    case "is-not":
      return t("is not");
    case "contains":
      return t("contains");
    case "empty":
      return t("is empty");
    case "not-empty":
      return t("is not empty");
    case "at-least":
      return t("is at least");
    case "at-most":
      return t("is at most");
  }
}

/** The tests a filter on a field of this kind can make. */
export function opsFor(kind: FieldKind | "title"): FilterOp[] {
  switch (kind) {
    case "number":
    case "words":
    case "date":
      return ["is", "at-least", "at-most", "empty", "not-empty"];
    case "select":
    case "status":
    case "tags":
      return ["is", "is-not", "empty", "not-empty"];
    case "checkbox":
      return ["is"];
    default:
      return ["contains", "is", "is-not", "empty", "not-empty"];
  }
}

export const hasOptions = (kind: FieldKind) =>
  kind === "select" || kind === "status" || kind === "tags";

export const COLOR_NEXT: Record<OptionColor, OptionColor> = Object.fromEntries(
  OPTION_COLORS.map((color, index) => [
    color,
    OPTION_COLORS[(index + 1) % OPTION_COLORS.length],
  ]),
) as Record<OptionColor, OptionColor>;

/** An option as a colored pill. */
export function OptionPill({ option, name }: { option?: FieldOption; name: string }) {
  return <span className={cn("db-pill", `db-${option?.color ?? "gray"}`)}>{name}</span>;
}

/** A box next to a button, closed by a click elsewhere or Escape. */
export function Popover({
  anchor,
  onClose,
  children,
  className,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const box = anchor.getBoundingClientRect();
    const own = ref.current?.getBoundingClientRect();
    const width = own?.width ?? 280;
    const height = own?.height ?? 200;
    const below = box.bottom + 4 + height < window.innerHeight;
    setPlace({
      // Under the button, or ending where it ends when there is no room on the right.
      left: Math.max(
        8,
        box.left + width + 8 <= window.innerWidth
          ? box.left
          : Math.min(box.right - width, window.innerWidth - width - 8),
      ),
      top: below ? box.bottom + 4 : Math.max(8, box.top - height - 4),
    });
  }, [anchor]);
  useEffect(() => {
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchor.contains(target)) return;
      // A list or month that a Select or DateField in the box opened lives elsewhere in the page.
      if ((target as HTMLElement).closest?.("[role=listbox], [data-month]")) return;
      onClose();
    };
    const key = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", key);
    };
  }, [anchor, onClose]);
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      className={cn("popover fixed z-50 p-2 text-[13px]", className)}
      style={{ left: place?.left ?? -9999, top: place?.top ?? -9999 }}
    >
      {children}
    </div>,
    document.body,
  );
}

/** A text field that keeps its own draft and hands it on when you leave it or press Enter. */
export function DraftInput({
  value,
  onCommit,
  className,
  autoFocus,
  ...rest
}: {
  value: string;
  onCommit: (value: string) => void;
  className?: string;
  autoFocus?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const shown = editing ? draft : value;
  return (
    <input
      {...rest}
      autoFocus={autoFocus}
      value={shown}
      onFocus={() => {
        setDraft(value);
        setEditing(true);
      }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        setEditing(false);
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setDraft(value);
          setEditing(false);
          requestAnimationFrame(() => event.currentTarget?.blur());
        }
      }}
      className={cn("db-input", className)}
    />
  );
}

/** Words written, with a bar toward the goal when there is one. */
export function WordsValue({ words, goal }: { words: number; goal?: number }) {
  if (!goal || goal <= 0)
    return (
      <span className="tabular-nums">
        {tn(words, "{count} word", "{count} words", { count: formatNumber(words) })}
      </span>
    );
  return (
    <span className="db-words">
      <span className="db-progress" aria-hidden>
        <span style={{ width: `${Math.min(100, (words / goal) * 100)}%` }} />
      </span>
      <span className="tabular-nums">
        {t("{words} / {goal} words", {
          words: formatNumber(words),
          goal: formatNumber(goal),
        })}
      </span>
    </span>
  );
}

/** The goal a word count names: the entry's value of that number property. */
export function goalOf(
  field: Field,
  values: Record<string, CellValue>,
): number | undefined {
  const goal = field.target ? values[field.target] : undefined;
  return typeof goal === "number" && !Number.isNaN(goal) ? goal : undefined;
}

/** One cell's value, edited in the field that fits its kind. */
export function Cell({
  field,
  value,
  goal,
  label,
  onChange,
}: {
  field: Field;
  value: CellValue;
  /** A word count's goal, from the property it names. */
  goal?: number;
  label: string;
  onChange: (value: CellValue) => void;
}) {
  switch (field.kind) {
    case "words":
      return (
        <span className="db-static">
          <WordsValue words={typeof value === "number" ? value : 0} goal={goal} />
        </span>
      );
    case "checkbox":
      return (
        <input
          type="checkbox"
          checked={value === true}
          aria-label={label}
          onChange={(event) => onChange(event.target.checked)}
          className="prop-check ml-2.5"
        />
      );
    case "date":
      return (
        <DateField
          value={typeof value === "string" ? value : ""}
          aria-label={label}
          clearable
          icon={false}
          placeholder={t("Empty")}
          onChange={(day) => onChange(day || null)}
          className="db-input"
        />
      );
    case "select":
    case "status": {
      const current = typeof value === "string" ? value : "";
      const options: Array<SelectOption> = [
        { value: "", label: t("Empty") },
        ...(field.options ?? []).map((option) => ({
          value: option.name,
          label: option.name,
          icon: <span className={cn("db-dot", `db-${option.color}`)} />,
        })),
      ];
      if (current && !field.options?.some((option) => option.name === current))
        options.push({ value: current, label: current });
      return (
        <div className="db-select">
          <Select
            value={current}
            options={options}
            onChange={(next) => onChange(next || null)}
            aria-label={label}
            className="db-select-button"
          />
          {current && (
            <span className="db-select-pill" aria-hidden>
              <OptionPill
                option={field.options?.find((option) => option.name === current)}
                name={current}
              />
            </span>
          )}
        </div>
      );
    }
    case "tags":
      return <TagsCell field={field} value={value} label={label} onChange={onChange} />;
    case "number":
      return (
        <DraftInput
          value={cellText(value)}
          inputMode="decimal"
          aria-label={label}
          className="text-right tabular-nums"
          onCommit={(text) => onChange(text.trim() === "" ? null : text.trim())}
        />
      );
    case "page":
      return <PageCell value={value} label={label} onChange={onChange} />;
    case "citation":
      return <CitationCell value={value} label={label} onChange={onChange} />;
    default:
      return (
        <DraftInput
          value={cellText(value)}
          aria-label={label}
          type={field.kind === "link" ? "url" : "text"}
          onCommit={(text) => onChange(text.trim() === "" ? null : text)}
        />
      );
  }
}

/** One thing a picker offers: what it stores, and how it reads. */
interface Pick {
  value: string;
  label: string;
  detail?: string;
}

/**
 * The page a page property names, read as its title. A page is stored
 * as its project path without .md, so that two pages with one title
 * stay apart.
 */
export function usePageName(value: CellValue): string {
  const { index, pages } = useWorkspace();
  const target = cellText(value);
  if (!target) return "";
  const path = index.resolve(target);
  return (path && pages.find((page) => page.path === path)?.title) || target;
}

/** The project's pages to pick from, by title, with their folder beside them. */
function PageCell({
  value,
  label,
  onChange,
}: {
  value: CellValue;
  label: string;
  onChange: (value: CellValue) => void;
}) {
  const { pages } = useWorkspace();
  const name = usePageName(value);
  const picks = useMemo(
    () =>
      pages.map((page) => {
        const folder = page.path.includes("/")
          ? page.path.slice(0, page.path.lastIndexOf("/"))
          : "";
        return {
          value: withoutMd(page.path),
          label: page.title || withoutMd(baseName(page.path)),
          detail: folder,
        };
      }),
    [pages],
  );
  return (
    <PickCell
      value={cellText(value)}
      shown={name}
      icon={FileText}
      label={label}
      placeholder={t("Find a page…")}
      picks={picks}
      onChange={onChange}
    />
  );
}

/** The works the project's pages cite, by key, with their title beside them. */
function CitationCell({
  value,
  label,
  onChange,
}: {
  value: CellValue;
  label: string;
  onChange: (value: CellValue) => void;
}) {
  const host = useWorkspace().databases;
  const picks = useMemo(
    () =>
      (host?.citations?.() ?? []).map((work) => ({
        value: work.key,
        label: work.key,
        detail: work.label,
      })),
    [host],
  );
  return (
    <PickCell
      value={cellText(value)}
      icon={Quote}
      label={label}
      placeholder={t("Find a work or type a key…")}
      picks={picks}
      onChange={onChange}
    />
  );
}

/**
 * A cell that opens a list to pick from, with a search field on top.
 * What the search finds nothing for can be stored as typed.
 */
function PickCell({
  value,
  shown,
  icon: Icon,
  label,
  placeholder,
  picks,
  onChange,
}: {
  value: string;
  shown?: string;
  icon: LucideIcon;
  label: string;
  placeholder: string;
  picks: Pick[];
  onChange: (value: CellValue) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const listId = useId();
  const typed = query.trim();
  const found = useMemo(() => {
    const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = picks.filter((pick) => {
      const text = `${pick.label} ${pick.value} ${pick.detail ?? ""}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    const list: Array<Pick & { own?: boolean }> = matches.slice(0, 50);
    if (typed && !picks.some((pick) => pick.value === typed))
      list.push({ value: typed, label: t("Use “{text}”", { text: typed }), own: true });
    return list;
  }, [picks, typed]);
  const close = () => {
    setAnchor(null);
    setQuery("");
  };
  const choose = (next: string | null) => {
    close();
    if (next !== (value || null)) onChange(next);
  };
  return (
    <>
      <button
        type="button"
        className="db-pick"
        aria-label={label}
        aria-haspopup="dialog"
        onClick={(event) => {
          setAnchor(event.currentTarget);
          setAt(0);
        }}
      >
        {value && (
          <Icon className="size-3 flex-none text-muted-foreground" aria-hidden />
        )}
        <span className="truncate">{shown || value}</span>
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close} className="db-pick-menu">
          <input
            autoFocus
            value={query}
            placeholder={placeholder}
            aria-label={label}
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={found[at] ? `${listId}-${at}` : undefined}
            className="db-field mb-1 w-full"
            onChange={(event) => {
              setQuery(event.target.value);
              setAt(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setAt((now) => Math.min(now + 1, found.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setAt((now) => Math.max(now - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (found[at]) choose(found[at].value);
              }
            }}
          />
          <div role="listbox" id={listId} aria-label={label} className="db-pick-list">
            {found.map((pick, i) => (
              <button
                key={`${pick.own ? "own:" : ""}${pick.value}`}
                id={`${listId}-${i}`}
                type="button"
                role="option"
                aria-selected={i === at}
                className={cn("db-menu-item", i === at && "db-menu-item-on")}
                onPointerEnter={() => setAt(i)}
                onClick={() => choose(pick.value)}
              >
                {pick.own ? (
                  <Plus className="size-3.5 flex-none" aria-hidden />
                ) : (
                  <Icon
                    className="size-3.5 flex-none text-muted-foreground"
                    aria-hidden
                  />
                )}
                <span
                  className={cn("truncate", pick.detail && "max-w-[55%] flex-none")}
                >
                  {pick.label}
                </span>
                {pick.detail && (
                  <span className="ml-auto truncate pl-2 text-muted-foreground">
                    {pick.detail}
                  </span>
                )}
              </button>
            ))}
            {!found.length && (
              <p className="px-2 py-1.5 text-muted-foreground">{t("Nothing found")}</p>
            )}
          </div>
          {value && (
            <button
              type="button"
              className="db-menu-item mt-1 border-t border-border pt-1"
              onClick={() => choose(null)}
            >
              <X className="size-3.5" aria-hidden />
              {t("Clear")}
            </button>
          )}
        </Popover>
      )}
    </>
  );
}

export function TagsCell({
  field,
  value,
  label,
  onChange,
}: {
  field: Field;
  value: CellValue;
  label: string;
  onChange: (value: CellValue) => void;
}) {
  const items = Array.isArray(value) ? value : value ? [cellText(value)] : [];
  const [draft, setDraft] = useState("");
  const add = () => {
    const item = draft.trim();
    setDraft("");
    if (item && !items.includes(item)) onChange([...items, item]);
  };
  return (
    <span className="db-tags">
      {items.map((item) => (
        <OptionPill
          key={item}
          name={item}
          option={field.options?.find((option) => option.name === item)}
        />
      ))}
      <input
        value={draft}
        aria-label={t("Add to {label}", { label })}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={add}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            add();
          } else if (event.key === "Backspace" && !draft && items.length) {
            onChange(items.length > 1 ? items.slice(0, -1) : null);
          }
        }}
        className="db-input min-w-10 flex-1"
      />
    </span>
  );
}

/** A property's name, kind and options, and what a view does with it. */
export function FieldMenu({
  field,
  fields,
  view,
  onChange,
  onView,
  onHide,
  onDelete,
}: {
  field: Field;
  /** Every field of the database, for a word count's goal. */
  fields: Field[];
  view: View;
  onChange: (next: Field) => void;
  onView: (next: View) => void;
  onHide: () => void;
  onDelete: () => void;
}) {
  const [option, setOption] = useState("");
  const sorted = view.sort?.find((sort) => sort.key === field.key);
  const sortBy = (descending: boolean) =>
    onView({
      ...view,
      sort: [{ key: field.key, ...(descending ? { descending } : {}) }],
    });
  const addOption = () => {
    const name = option.trim();
    setOption("");
    if (!name || field.options?.some((other) => other.name === name)) return;
    const used = new Set(field.options?.map((other) => other.color));
    const color = OPTION_COLORS.find((c) => !used.has(c)) ?? "gray";
    onChange({ ...field, options: [...(field.options ?? []), { name, color }] });
  };
  return (
    <div className="flex w-64 flex-col gap-1.5">
      <DraftInput
        value={fieldName(field)}
        aria-label={t("Property name")}
        autoFocus
        className="db-field"
        onCommit={(name) =>
          onChange({
            ...field,
            name: name.trim() && name.trim() !== field.key ? name.trim() : undefined,
          })
        }
      />
      <Select
        value={field.kind}
        aria-label={t("Kind")}
        options={FIELD_KINDS.map((kind) => {
          const Icon = ICONS[kind];
          return {
            value: kind,
            label: kindLabel(kind),
            icon: <Icon className="size-3.5" aria-hidden />,
          };
        })}
        onChange={(kind) =>
          onChange({
            ...field,
            kind,
            ...(hasOptions(kind)
              ? { options: field.options ?? [] }
              : { options: undefined }),
            target: undefined,
          })
        }
      />
      {field.kind === "words" && (
        <Select
          value={field.target ?? ""}
          aria-label={t("Goal")}
          options={[
            { value: "", label: t("No goal") },
            ...fields
              .filter((other) => other.kind === "number")
              .map((other) => ({
                value: other.key,
                label: t("Goal: {name}", { name: fieldName(other) }),
              })),
          ]}
          onChange={(target) => onChange({ ...field, target: target || undefined })}
        />
      )}
      {hasOptions(field.kind) && (
        <div className="flex flex-col gap-0.5 border-t pt-1.5">
          <span className="px-1 text-2xs text-muted-foreground">{t("Options")}</span>
          {(field.options ?? []).map((item, index) => (
            <div key={item.name} className="flex h-7 items-center gap-1.5 px-1">
              <button
                type="button"
                title={t("Change color")}
                aria-label={t("Change the color of {name}", { name: item.name })}
                onClick={() =>
                  onChange({
                    ...field,
                    options: field.options?.map((other, at) =>
                      at === index
                        ? { ...other, color: COLOR_NEXT[other.color] }
                        : other,
                    ),
                  })
                }
                className={cn("db-dot size-3 cursor-pointer", `db-${item.color}`)}
              />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <button
                type="button"
                aria-label={t("Remove {item}", { item: item.name })}
                onClick={() =>
                  onChange({
                    ...field,
                    options: field.options?.filter((_, at) => at !== index),
                  })
                }
                className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3" aria-hidden />
              </button>
            </div>
          ))}
          <input
            value={option}
            placeholder={t("Add an option")}
            aria-label={t("Add an option")}
            onChange={(event) => setOption(event.target.value)}
            onBlur={addOption}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addOption();
              }
            }}
            className="db-field"
          />
        </div>
      )}
      <div className="flex flex-col border-t pt-1.5">
        <button type="button" className="db-menu-item" onClick={() => sortBy(false)}>
          <ArrowUp className="size-3.5" aria-hidden />
          {t("Sort ascending")}
          {sorted && !sorted.descending && <span className="ml-auto text-tint">•</span>}
        </button>
        <button type="button" className="db-menu-item" onClick={() => sortBy(true)}>
          <ArrowDown className="size-3.5" aria-hidden />
          {t("Sort descending")}
          {sorted?.descending && <span className="ml-auto text-tint">•</span>}
        </button>
        <button type="button" className="db-menu-item" onClick={onHide}>
          <EyeOff className="size-3.5" aria-hidden />
          {t("Hide in this view")}
        </button>
        <label className="db-menu-item cursor-pointer">
          <Globe className="size-3.5" aria-hidden />
          {t("Show on published sites")}
          <input
            type="checkbox"
            className="prop-check ml-auto"
            checked={!field.private}
            onChange={(event) =>
              onChange({ ...field, private: event.target.checked ? undefined : true })
            }
          />
        </label>
        <button
          type="button"
          className="db-menu-item text-destructive"
          onClick={onDelete}
        >
          <Trash2 className="size-3.5" aria-hidden />
          {t("Delete property")}
        </button>
      </div>
    </div>
  );
}

/** The filters of a view, each a field, a test and a value. */
export function FilterMenu({
  view,
  fields,
  onView,
}: {
  view: View;
  fields: Field[];
  onView: (next: View) => void;
}) {
  const filters = view.filter ?? [];
  const keys: Array<SelectOption> = [
    { value: TITLE, label: t("Title") },
    ...fields.map((field) => ({ value: field.key, label: fieldName(field) })),
  ];
  const kindOf = (key: string) =>
    key === TITLE
      ? "title"
      : (fields.find((field) => field.key === key)?.kind ?? "text");
  const set = (index: number, next: Filter | null) =>
    onView({
      ...view,
      filter: filters.flatMap((filter, at) =>
        at === index ? (next ? [next] : []) : [filter],
      ),
    });
  return (
    <div className="flex w-[440px] flex-col gap-1.5">
      {filters.length === 0 && (
        <p className="px-1 py-1 text-muted-foreground">
          {t("No filters. Every entry shows.")}
        </p>
      )}
      {filters.map((filter, index) => {
        const kind = kindOf(filter.key);
        const field = fields.find((other) => other.key === filter.key);
        const noValue = filter.op === "empty" || filter.op === "not-empty";
        return (
          <div key={index} className="flex items-center gap-1.5">
            <Select
              value={filter.key}
              options={keys}
              aria-label={t("Property")}
              className="w-32"
              onChange={(key) =>
                set(index, { key, op: opsFor(kindOf(key))[0], value: undefined })
              }
            />
            <Select
              value={filter.op}
              options={opsFor(kind).map((op) => ({ value: op, label: opLabel(op) }))}
              aria-label={t("Condition")}
              className="w-32"
              onChange={(op) => set(index, { ...filter, op })}
            />
            {noValue ? (
              <span className="flex-1" />
            ) : kind === "checkbox" ? (
              <Select
                value={filter.value === "true" ? "true" : "false"}
                options={[
                  { value: "true", label: t("Checked") },
                  { value: "false", label: t("Not checked") },
                ]}
                aria-label={t("Value")}
                className="flex-1"
                onChange={(value) => set(index, { ...filter, value })}
              />
            ) : field && hasOptions(field.kind) ? (
              <Select
                value={filter.value ?? ""}
                options={(field.options ?? []).map((option) => ({
                  value: option.name,
                  label: option.name,
                  icon: <span className={cn("db-dot", `db-${option.color}`)} />,
                }))}
                placeholder={t("Choose")}
                aria-label={t("Value")}
                className="flex-1"
                onChange={(value) => set(index, { ...filter, value })}
              />
            ) : kind === "date" ? (
              <DateField
                value={filter.value ?? ""}
                aria-label={t("Value")}
                placeholder={t("Choose")}
                className="db-field flex-1"
                onChange={(value) => set(index, { ...filter, value })}
              />
            ) : (
              <DraftInput
                value={filter.value ?? ""}
                type="text"
                aria-label={t("Value")}
                className="db-field flex-1"
                onCommit={(value) => set(index, { ...filter, value })}
              />
            )}
            <button
              type="button"
              aria-label={t("Remove filter")}
              onClick={() => set(index, null)}
              className="grid size-6 flex-none place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="db-menu-item text-muted-foreground"
        onClick={() =>
          onView({
            ...view,
            filter: [...filters, { key: TITLE, op: "contains", value: "" }],
          })
        }
      >
        <Plus className="size-3.5" aria-hidden />
        {t("Add a filter")}
      </button>
    </div>
  );
}

/** The sorts of a view, the first one first. */
export function SortMenu({
  view,
  fields,
  onView,
}: {
  view: View;
  fields: Field[];
  onView: (next: View) => void;
}) {
  const sorts = view.sort ?? [];
  const keys: Array<SelectOption> = [
    { value: TITLE, label: t("Title") },
    ...fields.map((field) => ({ value: field.key, label: fieldName(field) })),
  ];
  const set = (index: number, next: Sort | null) =>
    onView({
      ...view,
      sort: sorts.flatMap((sort, at) => (at === index ? (next ? [next] : []) : [sort])),
    });
  return (
    <div className="flex w-80 flex-col gap-1.5">
      {sorts.length === 0 && (
        <p className="px-1 py-1 text-muted-foreground">
          {t("No sorts. Entries show in the order you put them in.")}
        </p>
      )}
      {sorts.map((sort, index) => (
        <div key={index} className="flex items-center gap-1.5">
          <Select
            value={sort.key}
            options={keys}
            aria-label={t("Property")}
            className="flex-1"
            onChange={(key) => set(index, { ...sort, key })}
          />
          <Select
            value={sort.descending ? "descending" : "ascending"}
            options={[
              { value: "ascending", label: t("Ascending") },
              { value: "descending", label: t("Descending") },
            ]}
            aria-label={t("Direction")}
            className="w-32"
            onChange={(direction) =>
              set(index, {
                key: sort.key,
                ...(direction === "descending" ? { descending: true } : {}),
              })
            }
          />
          <button
            type="button"
            aria-label={t("Remove sort")}
            onClick={() => set(index, null)}
            className="grid size-6 flex-none place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="db-menu-item text-muted-foreground"
        onClick={() => onView({ ...view, sort: [...sorts, { key: TITLE }] })}
      >
        <Plus className="size-3.5" aria-hidden />
        {t("Add a sort")}
      </button>
    </div>
  );
}

/** What a chip says about a filter: "Year is at least 2000". */
export function filterText(filter: Filter, fields: Field[]): string {
  const field = fields.find((other) => other.key === filter.key);
  const name = field ? fieldName(field) : t("Title");
  const noValue = filter.op === "empty" || filter.op === "not-empty";
  if (field?.kind === "checkbox")
    return filter.value === "true"
      ? t("{name} is checked", { name })
      : t("{name} is not checked", { name });
  return noValue
    ? `${name} ${opLabel(filter.op)}`
    : `${name} ${opLabel(filter.op)} ${filter.value ?? ""}`.trim();
}

/** The values a new entry starts with, so it shows in a view filtered on them. */
export function valuesFor(view: View, fields: Field[]): Record<string, CellValue> {
  const values: Record<string, CellValue> = {};
  for (const filter of view.filter ?? []) {
    const field = fields.find((other) => other.key === filter.key);
    if (!field || filter.op !== "is" || !filter.value) continue;
    values[field.key] =
      field.kind === "checkbox"
        ? filter.value === "true"
        : field.kind === "tags"
          ? [filter.value]
          : field.kind === "number"
            ? Number(filter.value)
            : filter.value;
  }
  return values;
}
