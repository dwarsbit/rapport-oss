/* Adding papers to a database from the binders of the account. */
import { Check, Library, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { formatNumber, t, tn } from "@scholarkit/i18n";
import { cn } from "../lib/cn";
import {
  searchBinders,
  useBinderChoice,
  useBinderSource,
  type BinderWork,
} from "../references/binders";
import { BUTTON, Dialog, PRIMARY_BUTTON } from "./Dialog";

const workId = (work: BinderWork) => `${work.binder}/${work.item}`;

const byline = (work: BinderWork) =>
  [
    work.author.length > 2
      ? `${work.author[0].split(",")[0]} et al.`
      : work.author.map((name) => name.split(",")[0]).join(" and "),
    work.year,
    work.binderName,
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * Finds works in the binders and adds the ones ticked, one entry each.
 * `has` tells which titles the database already holds.
 */
export function AddFromBinder({
  onAdd,
  onClose,
  has,
}: {
  onAdd: (works: BinderWork[]) => void;
  onClose: () => void;
  has: (title: string) => boolean;
}) {
  const source = useBinderSource();
  const choice = useBinderChoice();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; works: BinderWork[] }>({
    query: "",
    works: [],
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<Map<string, BinderWork>>(new Map());

  useEffect(() => {
    const words = query.trim();
    if (!words) return;
    let live = true;
    const timer = window.setTimeout(() => {
      searchBinders(words).then(
        (works) => {
          if (!live) return;
          setProblem(null);
          setFound({ query: words, works });
        },
        (error: unknown) => {
          if (live) setProblem(error instanceof Error ? error.message : String(error));
        },
      );
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const toggle = (work: BinderWork) =>
    setPicked((now) => {
      const next = new Map(now);
      if (next.has(workId(work))) next.delete(workId(work));
      else next.set(workId(work), work);
      return next;
    });

  const works = query.trim() ? found.works : [];
  const closed = !source
    ? t("Sign in to add papers from your binders.")
    : !choice.on
      ? t("Binders are off in Settings, under Sources.")
      : null;

  return (
    <Dialog title={t("Add from Binder")} onClose={onClose} className="db-binder-dialog">
      {closed ? (
        <p className="mt-1.5 text-[13px] text-muted-foreground">{closed}</p>
      ) : (
        <>
          <label className="db-binder-search">
            <Search className="size-3.5 flex-none text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={query}
              placeholder={t("Search your binders…")}
              aria-label={t("Search your binders")}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="db-binder-list" role="list">
            {problem && <p className="db-binder-note">{problem}</p>}
            {!problem && !query.trim() && (
              <p className="db-binder-note">
                {t("Type a title, an author or a year to find papers in your binders.")}
              </p>
            )}
            {!problem &&
              query.trim() &&
              found.query === query.trim() &&
              !works.length && (
                <p className="db-binder-note">{t("No papers found.")}</p>
              )}
            {works.map((work) => {
              const on = picked.has(workId(work));
              const added = has(work.title);
              return (
                <button
                  key={workId(work)}
                  type="button"
                  role="listitem"
                  aria-pressed={on}
                  className={cn("db-binder-work", on && "db-binder-work-on")}
                  onClick={() => toggle(work)}
                >
                  <span className={cn("db-binder-check", on && "db-binder-check-on")}>
                    {on && <Check className="size-3" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="db-binder-title">{work.title}</span>
                    <span className="db-binder-by">{byline(work)}</span>
                  </span>
                  {added && (
                    <span className="db-binder-added">{t("In this database")}</span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onClose}>
          {t("Cancel")}
        </button>
        {!closed && (
          <button
            type="button"
            className={cn(PRIMARY_BUTTON, "inline-flex items-center gap-1.5")}
            disabled={!picked.size}
            onClick={() => {
              onAdd([...picked.values()]);
              onClose();
            }}
          >
            <Library className="size-3.5" aria-hidden />
            {picked.size
              ? tn(picked.size, "Add {count} paper", "Add {count} papers", {
                  count: formatNumber(picked.size),
                })
              : t("Add papers")}
          </button>
        )}
      </div>
    </Dialog>
  );
}
