import {
  FileText,
  Search as SearchIcon,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { msg, t, tn } from "@scholarkit/i18n";
import { cn } from "../lib/cn";
import {
  NO_RESULTS,
  type Excerpt,
  type MeaningResults,
  type SearchEngine,
  type SearchFilters,
  type SearchGroup,
  type SearchHit,
  type SearchPlace,
  type SearchResults,
  type SearchScope,
} from "@scholarkit/search";
import { blendResults } from "@scholarkit/search/meaning";
import { Select, type SelectOption } from "./Select";

/** What a filter offers: its options, the first being “any”. */
export interface SearchFilterOptions {
  kinds?: Array<SelectOption>;
  statuses?: Array<SelectOption>;
  tags?: string[];
  /** Whether items have years to filter on. */
  years?: boolean;
}

export interface SearchDialogProps {
  engine: SearchEngine;
  /** Changes when the engine's entries change, so the results are worked out again. */
  version?: unknown;
  initial?: string;
  /** The dialog's name: “Search the binder”. */
  label: string;
  placeholder: string;
  /** What the dialog says before anything is typed. */
  hint: string;
  /** What “nothing matches” calls the things searched: “No items match”. */
  none: (query: string) => string;
  /** The tabs above the results; none when absent. */
  scopes?: SearchScope[];
  filters?: SearchFilterOptions;
  /** A line at the bottom, such as how far reading the files is. */
  status?: ReactNode;
  /**
   * Whether the engine also searches by meaning: its results come into the
   * list a moment later, marked “Same meaning”.
   */
  meaning?: boolean;
  /** A line under the results where search by meaning isn't on the plan: Plus. */
  meaningOffer?: ReactNode;
  /** The icon before a result's title. */
  iconOf?: (group: SearchGroup) => ReactNode;
  /** Opens a result: at one of its places, or at its best one when `hit` is null. */
  onOpen: (group: SearchGroup, hit: SearchHit | null, query: string) => void;
  onClose: () => void;
}

const SCOPE_LABELS: Record<SearchScope, string> = {
  sources: msg("Sources"),
  notes: msg("Notes"),
  highlights: msg("Highlights"),
  topics: msg("Topics"),
  pages: msg("Pages"),
};

/** A time in a transcript: `03:44`, or `1:03:44` from an hour on. */
const clock = (seconds: number) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const rest = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(Math.floor(seconds % 60))}`;
  return h ? `${h}:${rest}` : rest;
};

/** Where in an item a place is, in a few words: “p. 3”, “Highlight”. */
export function placeLabel(place: SearchPlace): string {
  switch (place.kind) {
    case "details":
      return t("Details");
    case "notes":
      return t("Notes");
    case "page":
      return t("p. {page}", { page: place.n });
    case "chapter":
      return t("ch. {chapter}", { chapter: place.n });
    case "webpage":
      return t("Kept page");
    case "picture":
      return t("Picture");
    case "transcript":
      return place.n === null ? t("Transcript") : clock(place.n);
    case "highlight":
      return t("Highlighted");
    case "topic":
      return t("Topic");
  }
}

/** How long after typing stops search by meaning is asked, in ms: it costs more than words. */
const MEANING_PAUSE = 400;

/** What a search by meaning found, and for which search. */
interface ByMeaning {
  key: string;
  results: MeaningResults;
  /** The item selected when they came: it keeps its place. */
  keep?: string;
}

function ExcerptText({ excerpt }: { excerpt: Excerpt }) {
  return (
    <>
      {excerpt.map((part, at) =>
        part.hit ? (
          <mark key={at} className="search-hit">
            {part.text}
          </mark>
        ) : (
          <span key={at}>{part.text}</span>
        ),
      )}
    </>
  );
}

const YEAR_SPANS = ["", "1", "5", "10", "older"] as const;

/** The years a year choice stands for. */
function yearsOf(span: string): Pick<SearchFilters, "yearFrom" | "yearTo"> {
  const now = new Date().getFullYear();
  if (!span) return {};
  if (span === "older") return { yearTo: now - 10 };
  return { yearFrom: now - Number(span) + 1 };
}

/**
 * Search across a binder or a project: words in any order, with typos and
 * other forms of a word, results by item with their best places. Binder
 * and Cursive show it, each with its own engine; see `engine.ts` in `@scholarkit/search`.
 */
export function SearchDialog({
  engine,
  version,
  initial = "",
  label,
  placeholder,
  hint,
  none,
  scopes,
  filters: offered,
  status,
  meaning = false,
  meaningOffer,
  iconOf,
  onOpen,
  onClose,
}: SearchDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(initial);
  const [scope, setScope] = useState<SearchScope | undefined>(undefined);
  const [kind, setKind] = useState("");
  const [state, setState] = useState("");
  const [tag, setTag] = useState("");
  const [span, setSpan] = useState("");
  const [results, setResults] = useState<SearchResults>(NO_RESULTS);
  const [selected, setSelected] = useState(0);
  const asked = useRef(0);
  const [byMeaning, setByMeaning] = useState<ByMeaning | null>(null);
  const keep = useRef<string | undefined>(undefined);

  const filters = useMemo<SearchFilters>(
    () => ({
      ...(kind ? { kind } : {}),
      ...(state ? { status: state } : {}),
      ...(tag ? { tag } : {}),
      ...yearsOf(span),
    }),
    [kind, state, tag, span],
  );

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const id = ++asked.current;
    if (!query.trim()) return;
    // A moment after typing stops, so a slower engine isn't asked for every letter.
    const timer = setTimeout(() => {
      engine
        .search({ text: query, scope, filters })
        .then((found) => {
          if (id === asked.current) setResults(found);
        })
        .catch(() => {
          if (id === asked.current) setResults(NO_RESULTS);
        });
    }, 60);
    return () => clearTimeout(timer);
  }, [engine, version, query, scope, filters]);

  // The search that meaning results belong to: they're shown only with it.
  const key = JSON.stringify([query.trim(), scope ?? "", filters]);
  useEffect(() => {
    if (!meaning || !engine.searchMeaning || !query.trim()) return;
    let current = true;
    const timer = setTimeout(() => {
      engine
        .searchMeaning?.({ text: query, scope, filters })
        .then((found) => {
          if (current && found)
            setByMeaning({ key, results: found, keep: keep.current });
        })
        .catch(() => {});
    }, MEANING_PAUSE);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [engine, meaning, key, query, scope, filters]);

  const meant = meaning && byMeaning?.key === key ? byMeaning : null;
  const words = query.trim() ? results : NO_RESULTS;
  const shown = useMemo(
    () =>
      meant && query.trim() ? blendResults(words, meant.results, meant.keep) : words,
    [meant, words, query],
  );
  const groups = shown.groups;
  const index = Math.min(selected, Math.max(0, groups.length - 1));
  useEffect(() => {
    keep.current = groups[index]?.item;
  });
  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [index, results]);

  const open = (group: SearchGroup, hit: SearchHit | null) =>
    onOpen(group, hit, query.trim());
  const filtering = Boolean(kind || state || tag || span);

  const chip = (on: boolean) =>
    cn(
      "h-6 rounded-full border px-2.5 text-xs",
      on && "border-tint-edge bg-tint-soft font-medium text-tint-foreground",
    );

  return (
    <dialog
      ref={ref}
      className="confirm search-dialog"
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="flex h-11 items-center gap-2 border-b px-3">
        <SearchIcon className="size-4 flex-none text-muted-foreground" aria-hidden />
        <input
          autoFocus
          value={query}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none"
          placeholder={placeholder}
          aria-label={label}
          role="combobox"
          aria-expanded={groups.length > 0}
          aria-controls="search-results"
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && groups.length) {
              event.preventDefault();
              setSelected((index + 1) % groups.length);
            } else if (event.key === "ArrowUp" && groups.length) {
              event.preventDefault();
              setSelected((index + groups.length - 1) % groups.length);
            } else if (event.key === "Enter" && groups[index]) {
              event.preventDefault();
              open(groups[index], groups[index].hits[0] ?? null);
            }
          }}
        />
      </div>
      {scopes && scopes.length > 1 && (
        <div className="flex gap-4 overflow-x-auto border-b px-3.5" role="tablist">
          {[undefined, ...scopes].map((each) => {
            const count = each ? (shown.scopes[each] ?? 0) : shown.total;
            const on = scope === each;
            return (
              <button
                key={each ?? "all"}
                type="button"
                role="tab"
                aria-selected={on}
                className={cn(
                  "flex h-7 flex-none items-center gap-1.5 text-[12.5px]",
                  on
                    ? "font-semibold shadow-[inset_0_-2px_0_var(--tint)]"
                    : "text-muted-foreground hover:text-foreground",
                )}
                onClick={() => {
                  setScope(each);
                  setSelected(0);
                }}
              >
                {each ? t(SCOPE_LABELS[each]) : t("All")}
                {query.trim() && (
                  <span className="text-2xs font-normal text-muted-foreground tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {offered && (
        <div
          className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2"
          role="group"
          aria-label={t("Filters")}
        >
          <SlidersHorizontal
            className="size-3.5 flex-none text-muted-foreground"
            aria-hidden
          />
          {offered.kinds && (
            <Select
              value={kind}
              options={offered.kinds}
              onChange={setKind}
              className={chip(Boolean(kind))}
              aria-label={t("Kind")}
            />
          )}
          {offered.statuses && (
            <Select
              value={state}
              options={offered.statuses}
              onChange={setState}
              className={chip(Boolean(state))}
              aria-label={t("Status")}
            />
          )}
          {offered.tags && offered.tags.length > 0 && (
            <Select
              value={tag}
              options={[
                { value: "", label: t("Any tag") },
                ...offered.tags.map((name) => ({ value: name, label: `#${name}` })),
              ]}
              onChange={setTag}
              className={chip(Boolean(tag))}
              aria-label={t("Tag")}
            />
          )}
          {offered.years && (
            <Select
              value={span}
              options={YEAR_SPANS.map((value) => ({
                value,
                label:
                  value === ""
                    ? t("Any year")
                    : value === "1"
                      ? t("This year")
                      : value === "older"
                        ? t("Older than 10 years")
                        : t("Last {count} years", { count: Number(value) }),
              }))}
              onChange={setSpan}
              className={chip(Boolean(span))}
              aria-label={t("Year")}
            />
          )}
          {filtering && (
            <button
              type="button"
              className="h-6 rounded-full px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => {
                setKind("");
                setState("");
                setTag("");
                setSpan("");
              }}
            >
              {t("Clear")}
            </button>
          )}
        </div>
      )}
      <div
        ref={list}
        id="search-results"
        role="listbox"
        aria-label={t("Results")}
        className="max-h-[min(30rem,58vh)] overflow-y-auto p-1"
      >
        {query.trim() && groups.length === 0 && (
          <p className="px-3 py-3 text-[13px] text-muted-foreground">
            {none(query.trim())}
          </p>
        )}
        {!query.trim() && (
          <p className="px-3 py-3 text-[13px] text-muted-foreground">{hint}</p>
        )}
        {groups.map((group, at) => (
          <div
            key={group.item}
            role="option"
            aria-selected={at === index}
            className={cn(
              "flex w-full cursor-default flex-col gap-0.5 rounded-md px-2.5 py-1.5 text-left",
              at === index && "bg-accent",
            )}
            onMouseEnter={() => setSelected(at)}
            onClick={() => open(group, group.hits[0] ?? null)}
          >
            <span className="flex w-full items-center gap-2 text-[13px] font-medium">
              {iconOf?.(group) ?? (
                <FileText
                  className="size-3.5 flex-none text-muted-foreground"
                  aria-hidden
                />
              )}
              <span className="min-w-0 flex-1 truncate">
                {group.title}
                {group.meta && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · {group.meta}
                  </span>
                )}
              </span>
              {group.meaning ? (
                <span className="flex flex-none items-center gap-1 text-2xs font-normal text-muted-foreground">
                  <Sparkles
                    className="size-3 flex-none text-tint-foreground"
                    aria-hidden
                  />
                  {t("Same meaning")}
                </span>
              ) : (
                group.count > 1 && (
                  <span className="flex-none text-2xs font-normal text-muted-foreground tabular-nums">
                    {tn(group.count, "{count} place", "{count} places")}
                  </span>
                )
              )}
            </span>
            {group.hits.map((hit) => (
              <button
                key={hit.entry}
                type="button"
                tabIndex={-1}
                className="flex w-full gap-2 pl-5.5 text-left text-xs text-muted-foreground hover:text-foreground"
                onClick={(event) => {
                  event.stopPropagation();
                  open(group, hit);
                }}
              >
                {/* With one place an item, as in Cursive, a label says nothing. */}
                {scopes && (
                  <span className="w-16 flex-none truncate">
                    {placeLabel(hit.place)}
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate">
                  <ExcerptText excerpt={hit.excerpt} />
                </span>
              </button>
            ))}
            {group.count > group.hits.length && (
              <span className="pl-5.5 text-xs text-tint-foreground">
                {tn(
                  group.count - group.hits.length,
                  "{count} more place",
                  "{count} more places",
                )}
              </span>
            )}
          </div>
        ))}
        {query.trim() && meant?.results.ready === false && (
          <p className="flex items-center gap-2 px-2.5 py-2 text-xs text-muted-foreground">
            <Sparkles className="size-3 flex-none text-tint-foreground" aria-hidden />
            {t(
              "Getting ready to search by meaning. The first time takes a few minutes.",
            )}
          </p>
        )}
        {query.trim() && !meaning && meaningOffer && (
          <div className="mx-1 mt-2 flex items-center gap-2 rounded-md border border-dashed px-2.5 py-2 text-xs text-muted-foreground">
            <Sparkles className="size-3 flex-none text-tint-foreground" aria-hidden />
            {meaningOffer}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 border-t px-3 py-1.5 text-2xs text-muted-foreground">
        <span className="min-w-0 truncate">
          {status ?? t("↑↓ to choose, ↵ to open")}
        </span>
        <span className="flex-none">
          {t("“Quotes” for a phrase, -word to leave out")}
        </span>
      </div>
    </dialog>
  );
}
