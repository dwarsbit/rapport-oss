import { computePosition, flip, offset, shift } from "@floating-ui/dom";
import type { Editor, Range } from "@tiptap/core";
import { BookMarked, Library, Settings, Sparkles } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { exitSuggestion } from "@tiptap/suggestion";
import {
  citeKey,
  matchesWords,
  type CiteController,
  type CiteState,
} from "../editor/cite";
import { insertCrossRef, numberingOf, type Target } from "../editor/numbering";
import { entryPlain } from "../references/styles";
import { mayHold, usePageReferences } from "../references/context";
import {
  putReference,
  readBibliography,
  toBibliographyFence,
  writeBibliography,
  type Reference,
} from "../references/reference";
import {
  foundWork,
  lookUp,
  lookupOf,
  paperDetails,
  paperSearch,
  type FoundPaper,
} from "../references/lookup";
import { ServerError } from "../lib/account";
import {
  binderReference,
  searchBinders,
  useBinderChoice,
  useBinderSource,
  type BinderWork,
} from "../references/binders";
import {
  activeBibFiles,
  activeSources,
  readBibFile,
  sourceName,
  useSources,
  type BibSource,
} from "../references/sources";
import {
  librariesOf,
  searchZotero,
  zoteroReference,
  zoteroYear,
  type ZoteroItem,
  type ZoteroLibrary,
} from "../references/zotero";
import { paperIds, usePaperMarks, type PaperIds } from "../references/paper-marks";
import { cn } from "../lib/cn";
import { messageOf } from "./Dialog";
import {
  betterPaperSearchOffer,
  paperSearchOffer,
  useUpgrade,
} from "@scholarkit/account-menu";
import { t } from "@scholarkit/i18n";

/** What a lookup's group is called, for screen readers: the names of the IDs. */
const LOOKUP_NAMES = {
  doi: "DOI",
  isbn: "ISBN",
  arxiv: "arXiv",
  pubmed: "PubMed",
} as const;

type Option =
  | { kind: "page"; ref: Reference }
  | { kind: "target"; target: Target }
  | { kind: "zotero"; item: ZoteroItem; library: ZoteroLibrary }
  | { kind: "bib"; ref: Reference; source: BibSource }
  | { kind: "lookup"; ref: Reference }
  | { kind: "binder"; work: BinderWork }
  | { kind: "paper"; paper: FoundPaper };

/** What a work the menu offers is known by, to tell when it was retracted. */
function idsOf(option: Option): PaperIds | null {
  switch (option.kind) {
    case "target":
      return null;
    case "zotero":
      return paperIds({ doi: option.item.DOI ?? "", url: option.item.url ?? "" });
    case "binder":
      return option.work;
    case "paper":
      return option.paper;
    default:
      return paperIds(option.ref);
  }
}

/** Papers are searched for once there are this many characters, and typing pauses. */
const PAPER_MIN_CHARS = 3;
const PAPER_PAUSE_MS = 400;

/**
 * Why papers aren't searched for now, and until when: no plan, a refused
 * key, no account. The menu shows it instead of asking the server again
 * at every `@`.
 */
let paperPause: { code: string; message: string; until: number } | null = null;

const pausedPapers = () =>
  paperPause && paperPause.until > Date.now() ? paperPause : null;

/** Notices that wait a while before papers are searched for again. */
const PAUSE_MS: Record<string, number> = {
  plus_needed: 10 * 60_000,
  key_refused: 10 * 60_000,
  key_budget_used: 10 * 60_000,
  unauthorized: 60_000,
  rate_limited: 60_000,
};

interface Papers {
  query: string;
  works: FoundPaper[];
  betterWithPro: boolean;
  problem: string | null;
}

/** Asks the app to open its settings at the references. */
export const openReferenceSettings = () =>
  window.dispatchEvent(new CustomEvent("cursive:settings", { detail: "sources" }));

function matches(ref: Reference, query: string): boolean {
  return matchesWords(
    [ref.key, ref.title, ref.year, ...ref.author].join(" ").split(/[\s,]+/),
    query,
  );
}

function targetMatches(target: Target, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (target.id.startsWith(q)) return true;
  return matchesWords(
    [target.label, target.kind === "eq" ? "" : target.caption]
      .join(" ")
      .split(/[\s,.]+/),
    query,
  );
}

/**
 * Puts a citation where `@` and the query were typed, and the work in
 * the page's references: in the bibliography block of this editor, or
 * where `elsewhere` keeps them, or in a new bibliography at the end.
 */
export function insertCitation(
  editor: Editor,
  range: Range,
  ref: Reference,
  elsewhere?: (ref: Reference) => void,
): void {
  editor
    .chain()
    .focus()
    .deleteRange(range)
    .insertContent([
      { type: "citation", attrs: { items: [{ key: ref.key, locator: "" }] } },
      { type: "text", text: " " },
    ])
    .command(({ tr }) => {
      let found = -1;
      tr.doc.descendants((node, pos) => {
        if (found >= 0) return false;
        if (node.type.name === "bibliography") found = pos;
        return node.isBlock;
      });
      if (found >= 0) {
        const node = tr.doc.nodeAt(found)!;
        const refs = readBibliography(node.attrs.source as string) ?? [];
        if (refs.some((other) => other.key === ref.key)) return true;
        tr.setNodeMarkup(found, undefined, {
          ...node.attrs,
          source: writeBibliography(putReference(refs, ref)),
        });
        return true;
      }
      if (elsewhere) return true;
      const type = tr.doc.type.schema.nodes.bibliography;
      tr.insert(tr.doc.content.size, type.create({ source: writeBibliography([ref]) }));
      return true;
    })
    .run();
  // A presentation keeps its references on one slide; this one has none.
  const here = editor.state.doc.toJSON() as { content?: Array<{ type: string }> };
  if (elsewhere && !here.content?.some((node) => node.type === "bibliography"))
    elsewhere(ref);
}

/**
 * Puts a work in the page's references without citing it here, or in
 * place of the one with its key: in the bibliography block of this
 * editor, or where `elsewhere` keeps them, or in a new bibliography at
 * the end.
 */
export function addReference(
  editor: Editor,
  ref: Reference,
  elsewhere?: (ref: Reference) => void,
): void {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found >= 0) return false;
    if (node.type.name === "bibliography") found = pos;
    return node.isBlock;
  });
  if (found < 0 && elsewhere) {
    elsewhere(ref);
    return;
  }
  editor
    .chain()
    .command(({ tr }) => {
      if (found < 0) {
        const type = tr.doc.type.schema.nodes.bibliography;
        tr.insert(
          tr.doc.content.size,
          type.create({ source: writeBibliography([ref]) }),
        );
        return true;
      }
      const node = tr.doc.nodeAt(found)!;
      const refs = readBibliography(node.attrs.source as string) ?? [];
      const source = writeBibliography(putReference(refs, ref));
      if (source !== writeBibliography(refs))
        tr.setNodeMarkup(found, undefined, { ...node.attrs, source });
      return true;
    })
    .run();
}

export const bibliographyFence = (refs: Reference[]) =>
  toBibliographyFence(writeBibliography(refs));

const GROUP_HEAD = "px-2 pt-2 pb-1 text-2xs font-medium text-muted-foreground";
const NOTE = "px-2 py-2 text-xs text-muted-foreground";

/** Works in the account's binders for the words. */
interface BinderHits {
  query: string;
  works: BinderWork[];
}

interface Found {
  query: string;
  zotero: Option[];
  bib: Option[];
  problem: string | null;
}

/**
 * The works to cite under a typed `@`: the page's first, then its
 * figures, tables and equations, then the binders', Zotero's and the
 * BibTeX files', then papers from OpenAlex.
 * A DOI, an ISBN, an arXiv or PubMed ID is looked up on the server.
 */
export function CiteMenu({
  state,
  controller,
}: {
  state: CiteState;
  controller: CiteController;
}) {
  const { editor, query, range, rect } = state;
  const { refs, addElsewhere, style } = usePageReferences();
  const sources = useSources();
  const [found, setFound] = useState<Found | null>(null);
  const [looked, setLooked] = useState<{
    query: string;
    ref: Reference | null;
    problem: string | null;
  } | null>(null);
  const [papers, setPapers] = useState<Papers | null>(null);
  const [binderHits, setBinderHits] = useState<BinderHits | null>(null);
  const binderWay = useBinderSource();
  const binderChoice = useBinderChoice();
  const [selected, setSelected] = useState(0);
  const [lastQuery, setLastQuery] = useState(query);
  const menuRef = useRef<HTMLDivElement>(null);

  if (query !== lastQuery) {
    setLastQuery(query);
    setSelected(0);
  }

  const hasZotero = sources.some(
    (source) => source.enabled && source.kind !== "bibtex",
  );
  const hasBib = sources.some((source) => source.enabled && source.kind === "bibtex");
  const hasSources = hasZotero || hasBib;
  const lookup = lookupOf(query);
  const hasBinders = binderWay !== null && binderChoice.on && !lookup;
  const onPage: Option[] = [...refs.values()]
    .filter((ref) => matches(ref, query))
    .slice(0, 5)
    .map((ref) => ({ kind: "page", ref }));
  const targets: Option[] = [...numberingOf(editor.state).values()]
    .filter((target) => targetMatches(target, query))
    .slice(0, 5)
    .map((target) => ({ kind: "target", target }));
  const pageItems = new Set(
    onPage.map((o) => (o.kind === "page" ? o.ref.zotero?.item : "")),
  );
  const current = found?.query === query ? found : null;
  const fromZotero = (current?.zotero ?? []).filter(
    (o) => o.kind === "zotero" && !pageItems.has(o.item.key),
  );
  const fromBib = (current?.bib ?? []).filter(
    (o) => o.kind === "bib" && !refs.has(o.ref.key),
  );
  // Works in the binders, unless the page has them already.
  const pageBinderItems = new Set(
    [...refs.values()].map((ref) =>
      ref.binder ? `${ref.binder.id}:${ref.binder.item}` : "",
    ),
  );
  const pageDois = new Set(
    [...refs.values()].map((ref) => ref.doi.toLowerCase()).filter(Boolean),
  );
  const currentBinders = hasBinders && binderHits?.query === query ? binderHits : null;
  const fromBinders: Option[] = (currentBinders?.works ?? [])
    .filter(
      (work) =>
        !pageBinderItems.has(`${work.binder}:${work.item}`) &&
        (!work.doi || !pageDois.has(work.doi.toLowerCase())),
    )
    .slice(0, 6)
    .map((work) => ({ kind: "binder", work }));
  const lookedUp = looked?.query === query ? looked : null;
  const fromLookup: Option[] =
    lookedUp?.ref && !refs.has(lookedUp.ref.key)
      ? [{ kind: "lookup", ref: lookedUp.ref }]
      : [];
  // Papers from OpenAlex, by title or authors, after the works in the libraries.
  const searcher = paperSearch();
  const upgrade = useUpgrade();
  // The upgrade dialog where the app has one, else the account's plans.
  const plans =
    upgrade && searcher
      ? (pro: boolean) => upgrade(pro ? betterPaperSearchOffer() : paperSearchOffer())
      : searcher?.plans
        ? () => searcher.plans?.()
        : null;
  const paperWords = query.trim();
  const paused = pausedPapers();
  const pause = paused?.code === "unauthorized" ? null : paused;
  const wantsPapers =
    searcher !== null && !lookup && paperWords.length >= PAPER_MIN_CHARS;
  const foundPapers = papers?.query === paperWords ? papers : null;
  const binderDois = new Set(
    fromBinders.map((o) => (o.kind === "binder" ? o.work.doi.toLowerCase() : "")),
  );
  const fromPapers: Option[] = wantsPapers
    ? (foundPapers?.works ?? [])
        .filter(
          (paper) =>
            !paper.doi ||
            !(
              pageDois.has(paper.doi.toLowerCase()) ||
              binderDois.has(paper.doi.toLowerCase())
            ),
        )
        .slice(0, 5)
        .map((paper) => ({ kind: "paper", paper }))
    : [];
  const options = [
    ...onPage,
    ...targets,
    ...fromLookup,
    ...fromBinders,
    ...fromZotero,
    ...fromBib,
    ...fromPapers,
  ];
  const searching =
    (hasSources && !current) || (hasBinders && query.trim() !== "" && !currentBinders);
  const index = Math.min(selected, Math.max(0, options.length - 1));
  // Past the first word, a search that finds nothing anywhere closes the menu:
  // the words are part of the sentence.
  const nothingFound =
    /\s/.test(query.trim()) &&
    !options.length &&
    (!hasSources || current !== null) &&
    (!hasBinders || currentBinders !== null) &&
    (!lookup || lookedUp !== null) &&
    (!wantsPapers || foundPapers !== null || paused !== null);

  useEffect(() => {
    if (nothingFound) exitSuggestion(editor.view, citeKey);
  }, [nothingFound, editor]);

  // Zotero and the BibTeX files are asked a moment after the typing rests.
  useEffect(() => {
    if (!hasSources) return;
    let live = true;
    const timer = setTimeout(() => {
      void (async () => {
        const zotero: Option[] = [];
        const bib: Option[] = [];
        const seen = new Set<string>();
        let failure: string | null = null;
        for (const source of await activeSources()) {
          for (const library of librariesOf(source)) {
            try {
              for (const item of await searchZotero(library, query)) {
                if (seen.has(`${library.id}:${item.key}`)) continue;
                seen.add(`${library.id}:${item.key}`);
                zotero.push({ kind: "zotero", item, library });
              }
            } catch (error) {
              failure = messageOf(error);
            }
          }
        }
        for (const source of await activeBibFiles()) {
          try {
            for (const ref of (await readBibFile(source))
              .filter((ref) => query.trim() && matches(ref, query))
              .slice(0, 12)) {
              bib.push({ kind: "bib", ref, source });
            }
          } catch (error) {
            failure = messageOf(error);
          }
        }
        if (!live) return;
        setFound({
          query,
          zotero,
          bib,
          problem: zotero.length || bib.length ? null : failure,
        });
      })();
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, hasSources]);

  // The binders are asked on the server a moment after the typing rests.
  useEffect(() => {
    if (!hasBinders || !query.trim()) return;
    let live = true;
    const timer = setTimeout(() => {
      searchBinders(query)
        // Signed out or offline, the menu just shows nothing from the binders.
        .catch(() => [])
        .then((works) => {
          if (live) setBinderHits({ query, works });
        });
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, hasBinders, binderChoice]);

  // A DOI, an ISBN, an arXiv or PubMed ID is looked up once the typing rests.
  const lookupKey = lookup ? `${lookup.kind}:${lookup.id}` : "";
  useEffect(() => {
    const wanted = lookupOf(query);
    if (!wanted) return;
    let live = true;
    const timer = setTimeout(() => {
      lookUp(wanted, refs.keys())
        .then((ref) => {
          if (live)
            setLooked({
              query,
              ref,
              problem: ref
                ? null
                : {
                    doi: t("No work has this DOI."),
                    isbn: t("Open Library has no book with this ISBN."),
                    arxiv: t("arXiv has no preprint with this ID."),
                    pubmed: t("PubMed has no article with this ID."),
                  }[wanted.kind],
            });
        })
        .catch((error: unknown) => {
          if (live) setLooked({ query, ref: null, problem: messageOf(error) });
        });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // The lookup is asked again only when what it looks up changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookupKey]);

  useEffect(() => {
    if (!wantsPapers || pausedPapers()) return;
    let live = true;
    const timer = setTimeout(() => {
      searcher
        .search(paperWords)
        .then((answer) => {
          if (live)
            setPapers({
              query: paperWords,
              works: answer.works,
              betterWithPro: Boolean(answer.betterWithPro),
              problem: null,
            });
        })
        .catch((error: unknown) => {
          const answered = error instanceof ServerError && error.status > 0;
          const code = !answered
            ? ""
            : error.status === 401
              ? "unauthorized"
              : error.code;
          if (answered && PAUSE_MS[code])
            paperPause = {
              code,
              message: error.message,
              until: Date.now() + PAUSE_MS[code],
            };
          // Signed out or offline, the menu just shows no papers.
          if (live)
            setPapers({
              query: paperWords,
              works: [],
              betterWithPro: false,
              problem: answered && code !== "unauthorized" ? messageOf(error) : null,
            });
        });
    }, PAPER_PAUSE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // Asked again only when the words change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsPapers, paperWords]);

  // The works on offer are asked about once typing rests: a retracted one says so here.
  const marks = usePaperMarks();
  const offered = JSON.stringify(
    options.flatMap((option) => {
      const ids = idsOf(option);
      return ids?.doi || ids?.arxiv || ids?.pmid
        ? [{ doi: ids.doi, arxiv: ids.arxiv, pmid: ids.pmid }]
        : [];
    }),
  );
  const { look } = marks;
  useEffect(() => {
    const timer = setTimeout(() => look(JSON.parse(offered) as PaperIds[]), 300);
    return () => clearTimeout(timer);
  }, [offered, look]);

  const pick = (option: Option) => {
    if (option.kind === "paper") {
      // On Plus the search gave the title, authors and DOI: the rest is looked up first.
      const taken = [...refs.keys()];
      void paperDetails(option.paper).then((work) => {
        controller.close();
        insertCitation(editor, range, foundWork(work, taken), addElsewhere);
      });
      return;
    }
    controller.close();
    if (option.kind === "target") {
      insertCrossRef(editor, range, option.target.id);
      return;
    }
    if (option.kind === "page" || option.kind === "bib" || option.kind === "lookup") {
      insertCitation(editor, range, option.ref, addElsewhere);
      return;
    }
    if (option.kind === "binder") {
      insertCitation(
        editor,
        range,
        binderReference(option.work, refs.keys()),
        addElsewhere,
      );
      return;
    }
    const known = [...refs.values()].find(
      (ref) =>
        ref.zotero?.item === option.item.key &&
        mayHold(option.library.id, ref.zotero.library),
    );
    const ref = known ?? zoteroReference(option.item, option.library.id, refs.keys());
    insertCitation(editor, range, ref, addElsewhere);
  };

  useEffect(() =>
    controller.handleKeys((event) => {
      if (!options.length) return false;
      if (event.key === "ArrowDown") {
        setSelected((index + 1) % options.length);
        return true;
      }
      if (event.key === "ArrowUp") {
        setSelected((index + options.length - 1) % options.length);
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        pick(options[index]);
        return true;
      }
      return false;
    }),
  );

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    void computePosition(
      { getBoundingClientRect: () => rect() ?? new DOMRect() },
      menu,
      {
        placement: "bottom-start",
        strategy: "fixed",
        middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
      },
    ).then(({ x, y }) => {
      menu.style.left = `${x}px`;
      menu.style.top = `${y}px`;
      menu.style.visibility = "visible";
    });
  }, [rect, options.length]);

  useEffect(() => {
    menuRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [index, query]);

  const zoteroLibraries = new Set(
    fromZotero.map((o) => (o.kind === "zotero" ? o.library.id : "")),
  ).size;
  const bibFiles = new Set(fromBib.map((o) => (o.kind === "bib" ? o.source.id : "")))
    .size;
  const refDetail = (ref: Reference) =>
    [
      ref.author
        .map((name) => name.split(",")[0])
        .slice(0, 3)
        .join(", "),
      ref.year,
    ]
      .filter(Boolean)
      .join(" · ");

  const row = (option: Option, at: number) => {
    const on = at === index;
    let title: string;
    let detail: string;
    let key: string;
    let tag = "";
    if (option.kind === "binder") {
      title = option.work.title;
      detail = [
        option.work.author
          .map((name) => name.split(",")[0])
          .slice(0, 3)
          .join(", "),
        option.work.year,
        option.work.container,
      ]
        .filter(Boolean)
        .join(" · ");
      tag = option.work.binderName;
      key = `d:${option.work.binder}:${option.work.item}`;
    } else if (option.kind === "page") {
      title = option.ref.title;
      detail = `@${option.ref.key}`;
      key = `p:${option.ref.key}`;
    } else if (option.kind === "target") {
      title = [option.target.label, option.target.caption].filter(Boolean).join(". ");
      detail = `@${option.target.id}`;
      key = `t:${option.target.id}`;
    } else if (option.kind === "zotero") {
      title = option.item.title ?? "";
      detail = [
        (option.item.creators ?? [])
          .map((c) => c.lastName || c.name || "")
          .filter(Boolean)
          .slice(0, 3)
          .join(", "),
        zoteroYear(option.item.date),
        zoteroLibraries > 1
          ? option.library.group || sourceName(option.library.source)
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      key = `z:${option.library.id}:${option.item.key}`;
    } else if (option.kind === "bib") {
      title = option.ref.title;
      detail = [
        `@${option.ref.key}`,
        refDetail(option.ref),
        bibFiles > 1 ? sourceName(option.source) : "",
      ]
        .filter(Boolean)
        .join(" · ");
      key = `b:${option.source.id}:${option.ref.key}`;
    } else if (option.kind === "paper") {
      title = option.paper.title;
      detail = [
        option.paper.author
          .map((name) => name.split(",")[0])
          .slice(0, 3)
          .join(", "),
        option.paper.year,
        option.paper.container,
      ]
        .filter(Boolean)
        .join(" · ");
      key = `o:${option.paper.openAlexId || option.paper.doi || option.paper.title}`;
    } else {
      title = option.ref.title;
      detail = refDetail(option.ref);
      key = `l:${option.ref.key}`;
    }
    const ids = idsOf(option);
    return (
      <button
        key={key}
        type="button"
        role="option"
        aria-selected={on}
        className={cn(
          "flex w-full flex-col rounded-md px-2 py-[5px] text-left",
          on && "bg-accent",
        )}
        title={
          option.kind === "page" || option.kind === "bib" || option.kind === "lookup"
            ? entryPlain(style, option.ref)
            : undefined
        }
        onMouseEnter={() => setSelected(at)}
        onClick={() => pick(option)}
      >
        <span className="flex w-full min-w-0 items-center gap-2">
          <span className="block min-w-0 flex-1 truncate font-medium">
            {title || "Untitled"}
          </span>
          {ids && marks.pill(ids)}
          {tag && (
            <span
              className="inline-flex max-w-[40%] flex-none items-center gap-1 rounded-full bg-muted px-1.5 text-2xs text-muted-foreground"
              title={t("From the binder {name}", { name: tag })}
            >
              <Library className="size-3 flex-none" aria-hidden />
              <span className="truncate">{tag}</span>
            </span>
          )}
        </span>
        <span className="block w-full truncate text-xs text-muted-foreground">
          {detail}
        </span>
      </button>
    );
  };

  let at = 0;
  const rows = (list: Option[]) => list.map((option) => row(option, at++));

  return (
    <div
      ref={menuRef}
      role="listbox"
      aria-label={t("Cite a work")}
      className="popover fixed z-30 flex max-h-[min(22rem,60vh)] w-[340px] flex-col text-[13px]"
      style={{ visibility: "hidden" }}
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {onPage.length > 0 && (
          <div role="group" aria-label={t("On this page")}>
            <div className={GROUP_HEAD}>{t("On this page")}</div>
            {rows(onPage)}
          </div>
        )}
        {targets.length > 0 && (
          <div role="group" aria-label={t("Figures, tables and equations")}>
            <div className={GROUP_HEAD}>{t("Figures, tables and equations")}</div>
            {rows(targets)}
          </div>
        )}
        {lookup && (
          <div role="group" aria-label={LOOKUP_NAMES[lookup.kind]}>
            <div className={GROUP_HEAD}>
              {
                {
                  doi: t("Found by DOI"),
                  isbn: t("Found by ISBN"),
                  arxiv: t("Found by arXiv ID"),
                  pubmed: t("Found by PubMed ID"),
                }[lookup.kind]
              }
            </div>
            {rows(fromLookup)}
            {!lookedUp && (
              <p className={NOTE}>
                {
                  {
                    doi: t("Looking up the DOI…"),
                    isbn: t("Looking up the ISBN…"),
                    arxiv: t("Looking up the arXiv ID…"),
                    pubmed: t("Looking up the PubMed ID…"),
                  }[lookup.kind]
                }
              </p>
            )}
            {lookedUp?.problem && <p className={NOTE}>{lookedUp.problem}</p>}
            {lookedUp?.ref && !fromLookup.length && (
              <p className={NOTE}>{t("The page has this work already.")}</p>
            )}
          </div>
        )}
        {fromBinders.length > 0 && (
          <div role="group" aria-label={t("Binder")}>
            <div className={GROUP_HEAD}>{t("Binder")}</div>
            {rows(fromBinders)}
          </div>
        )}
        {hasZotero && (fromZotero.length > 0 || current) && (
          <div role="group" aria-label={t("Zotero")}>
            <div className={GROUP_HEAD}>{t("Zotero")}</div>
            {rows(fromZotero)}
            {current && fromZotero.length === 0 && !lookup && (
              <p className={NOTE}>
                {current.problem ??
                  (query
                    ? t("Nothing in Zotero matches “{query}”.", { query })
                    : t("Type to search Zotero."))}
              </p>
            )}
          </div>
        )}
        {hasBib && fromBib.length > 0 && (
          <div role="group" aria-label={t("BibTeX")}>
            <div className={GROUP_HEAD}>{t("BibTeX")}</div>
            {rows(fromBib)}
          </div>
        )}
        {hasBib && !hasZotero && current && fromBib.length === 0 && !lookup && (
          <p className={NOTE}>
            {current.problem ??
              (query
                ? t("Nothing in your BibTeX files matches “{query}”.", { query })
                : t("Type to search your BibTeX files."))}
          </p>
        )}
        {wantsPapers && (fromPapers.length > 0 || pause || foundPapers?.problem) && (
          <div role="group" aria-label={t("Papers from OpenAlex")}>
            <div className={GROUP_HEAD}>{t("Papers from OpenAlex")}</div>
            {rows(fromPapers)}
            {pause?.code === "plus_needed" ? (
              <button
                type="button"
                className="mt-0.5 flex w-full items-start gap-1.5 rounded-md bg-muted px-2 py-1.5 text-left text-xs text-tint-foreground"
                onClick={() => {
                  if (!plans) return;
                  controller.close();
                  plans(false);
                }}
              >
                <Sparkles className="mt-px size-3.5 flex-none" aria-hidden />
                <span>
                  {t("Find papers by their title or authors with Plus and Pro.")}{" "}
                  {plans && (
                    <span className="font-medium underline-offset-2 hover:underline">
                      {t("See plans")}
                    </span>
                  )}
                </span>
              </button>
            ) : pause ? (
              <p className={NOTE}>{pause.message}</p>
            ) : (
              foundPapers?.problem && <p className={NOTE}>{foundPapers.problem}</p>
            )}
            {foundPapers?.betterWithPro && fromPapers.length > 0 && plans && (
              <button
                type="button"
                className="mt-0.5 flex w-full items-center gap-1.5 rounded-md bg-muted px-2 py-1.5 text-left text-xs font-medium text-tint-foreground hover:underline"
                onClick={() => {
                  controller.close();
                  plans(true);
                }}
              >
                <Sparkles className="size-3.5 flex-none" aria-hidden />
                {t("Get better results with Pro")}
              </button>
            )}
          </div>
        )}
        {searching &&
          fromZotero.length === 0 &&
          fromBib.length === 0 &&
          fromBinders.length === 0 && <p className={NOTE}>{t("Searching…")}</p>}
        {!hasSources &&
          !lookup &&
          fromPapers.length === 0 &&
          fromBinders.length === 0 &&
          !(hasBinders && !currentBinders) && (
            <div className="flex flex-col items-start gap-2 px-2 py-2.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <BookMarked className="size-3.5" aria-hidden />
                {t(
                  "Connect Zotero or add a BibTeX file to cite works from your library, or type a DOI, an ISBN, or an arXiv or PubMed ID.",
                )}
              </span>
              <button
                type="button"
                className="inline-flex h-6 items-center gap-1.5 rounded-[5px] border bg-background px-2 font-medium text-foreground hover:bg-muted"
                onClick={() => {
                  controller.close();
                  openReferenceSettings();
                }}
              >
                <Settings className="size-3.5" aria-hidden />
                {t("Open settings")}
              </button>
            </div>
          )}
      </div>
      <div className="flex flex-none justify-between border-t px-3 py-1.5 text-2xs text-muted-foreground">
        <span>{t("↑↓ to choose, ↵ to cite")}</span>
        <span>{t("Esc to close")}</span>
      </div>
    </div>
  );
}
