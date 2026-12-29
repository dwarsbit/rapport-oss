/* The sites below a landing page: the block that shows them, and the list to choose from. */
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  LayoutGrid,
  List,
  Lock,
  Settings2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { t, tn } from "@scholarkit/i18n";
import { cn } from "../lib/cn";
import {
  chooseSites,
  chosenSites,
  LINE_MOST,
  type SiteBelow,
  type SitesBlock as Block,
} from "../lib/sites-block";
import { useWorkspace } from "../lib/workspace";
import { BUTTON, Dialog, PRIMARY_BUTTON } from "./Dialog";

/** A site's logo, or its first letter on its own color. */
export function SiteTile({
  site,
  className,
}: {
  site: Pick<SiteBelow, "title" | "logo" | "accent" | "onAccent">;
  className?: string;
}) {
  if (site.logo)
    return <img className={cn("site-tile", className)} src={site.logo} alt="" />;
  return (
    <span
      className={cn("site-tile site-tile-letter", className)}
      style={
        site.accent
          ? { background: site.accent, color: site.onAccent ?? "#ffffff" }
          : undefined
      }
      aria-hidden
    >
      {[...site.title.trim()][0]?.toUpperCase() ?? "@"}
    </span>
  );
}

/** What shows under a site's title when nothing was written there. */
const ownLine = (site: SiteBelow) =>
  site.closed ? t("For invited readers") : site.description;

/**
 * What a ```sites block shows: the sites below this one, as visitors see them. They come from the
 * account, so the block and the published page follow along when sites are added or moved.
 */
export function SitesBlock({
  block,
  onChange,
}: {
  block: Block;
  /** Missing where the page can't be changed. */
  onChange?: (next: Block) => void;
}) {
  const host = useWorkspace().sites;
  const load = host?.load;
  const [below, setBelow] = useState<SiteBelow[] | "failed" | null>(
    () => host?.last() ?? null,
  );
  const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    if (!load) return;
    let current = true;
    const read = () =>
      void load().then(
        (sites) => current && setBelow(sites),
        () => current && setBelow((was) => was ?? "failed"),
      );
    read();
    // Another site may have been published or moved in another window.
    window.addEventListener("focus", read);
    return () => {
      current = false;
      window.removeEventListener("focus", read);
    };
  }, [load]);

  const sites = Array.isArray(below) ? below : [];
  const shown = chosenSites(block, sites).filter((row) => !row.hidden);
  const view = (to: Block["view"], label: string, Icon: typeof List) => (
    <button
      type="button"
      aria-pressed={block.view === to}
      onClick={() => onChange?.({ ...block, view: to })}
    >
      <Icon aria-hidden />
      {label}
    </button>
  );

  return (
    <div className="site-block">
      {onChange && (
        <div className="site-block-bar popover" role="toolbar" aria-label={t("Sites")}>
          {view("cards", t("Cards"), LayoutGrid)}
          {view("list", t("List"), List)}
          {sites.length > 0 && (
            <button type="button" onClick={() => setChoosing(true)}>
              <Settings2 aria-hidden />
              {tn(shown.length, "{count} site", "{count} sites")}
            </button>
          )}
        </div>
      )}
      {shown.length > 0 ? (
        <ul className={block.view === "list" ? "site-rows" : "site-cards"}>
          {shown.map(({ site, line }) => (
            <li key={site.slug}>
              <SiteTile site={site} />
              <span className="site-about">
                <span className="site-name">
                  {site.title}
                  {site.closed && (
                    <Lock aria-label={t("For invited readers")} role="img" />
                  )}
                </span>
                {(line || ownLine(site)) && (
                  <span className="site-line">{line || ownLine(site)}</span>
                )}
              </span>
              {block.view === "list" && <ChevronRight aria-hidden />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="site-block-empty">
          {below === null
            ? t("Loading the sites below this one…")
            : below === "failed"
              ? t(
                  "The sites below this one couldn't be loaded. Your published page still shows them.",
                )
              : sites.length > 0
                ? t("Every site is hidden. Choose which ones to show.")
                : t(
                    "No sites below this one yet. Publish another project, and choose this site under Address.",
                  )}
        </p>
      )}
      {choosing &&
        onChange &&
        createPortal(
          <ChooseSites
            block={block}
            below={sites}
            onClose={() => setChoosing(false)}
            onSave={(next) => {
              setChoosing(false);
              onChange(next);
            }}
          />,
          document.body,
        )}
    </div>
  );
}

function ChooseSites({
  block,
  below,
  onClose,
  onSave,
}: {
  block: Block;
  below: SiteBelow[];
  onClose: () => void;
  onSave: (next: Block) => void;
}) {
  const [rows, setRows] = useState(() => chosenSites(block, below));
  const change = (at: number, to: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((row, n) => (n === at ? { ...row, ...to } : row)));
  const move = (at: number, by: number) => {
    const next = [...rows];
    next.splice(at + by, 0, ...next.splice(at, 1));
    setRows(next);
  };
  return (
    <Dialog title={t("Sites on this page")} onClose={onClose} className="site-choose">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(chooseSites(block, below, rows));
        }}
      >
        <ul>
          {rows.map(({ site, line, hidden }, at) => (
            <li key={site.slug} className={hidden ? "site-off" : undefined}>
              <input
                type="checkbox"
                aria-label={t("Show {title}", { title: site.title })}
                checked={!hidden}
                onChange={(event) => change(at, { hidden: !event.target.checked })}
              />
              <SiteTile site={site} className="site-tile-small" />
              <span className="site-about">
                <span className="site-name">
                  {site.title}
                  {site.closed && (
                    <Lock aria-label={t("For invited readers")} role="img" />
                  )}
                </span>
                <input
                  type="text"
                  value={line}
                  maxLength={LINE_MOST}
                  disabled={hidden}
                  aria-label={t("A line under {title}", { title: site.title })}
                  placeholder={ownLine(site) || t("Write a line")}
                  onChange={(event) => change(at, { line: event.target.value })}
                />
              </span>
              <button
                type="button"
                aria-label={t("Move {title} up", { title: site.title })}
                title={t("Move up")}
                disabled={at === 0}
                onClick={() => move(at, -1)}
              >
                <ArrowUp aria-hidden />
              </button>
              <button
                type="button"
                aria-label={t("Move {title} down", { title: site.title })}
                title={t("Move down")}
                disabled={at === rows.length - 1}
                onClick={() => move(at, 1)}
              >
                <ArrowDown aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <p className="site-choose-hint">
          {t("A site you add later shows up by itself, after these.")}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={BUTTON} onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className={PRIMARY_BUTTON}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
