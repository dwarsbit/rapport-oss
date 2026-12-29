import { parse, stringify } from "yaml";

/** A ```sites block: how a landing page shows the sites below it. */
export interface SitesBlock {
  view: "cards" | "list";
  /** What was chosen for a site, by its name in the address, in the order they show. */
  sites: SiteChoice[];
}
export interface SiteChoice {
  name: string;
  /** Shown under the site's title, in place of what we take from the site. */
  line?: string;
  hidden?: boolean;
}

/** A site below the project's own, as the account knows it. */
export interface SiteBelow {
  /** Its name in the address. */
  slug: string;
  title: string;
  url: string;
  /** Only invited readers can view it. */
  closed: boolean;
  description: string;
  logo: string | null;
  accent: string | null;
  onAccent: string | null;
}

export const LINE_MOST = 300;

/** Reads the text of a ```sites block. An empty one shows every site as a card. */
export function readSitesBlock(code: string): SitesBlock {
  let raw: unknown;
  try {
    raw = parse(code);
  } catch {
    raw = null;
  }
  const { view, sites } = (
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}
  ) as { view?: unknown; sites?: unknown };
  const choices: SiteChoice[] = [];
  for (const item of Array.isArray(sites) ? sites : []) {
    const { name, line, hidden }: { name?: unknown; line?: unknown; hidden?: unknown } =
      typeof item === "string" ? { name: item } : (item ?? {});
    if (typeof name !== "string" || !name || choices.some((one) => one.name === name))
      continue;
    choices.push({
      name,
      ...(typeof line === "string" && line.trim() ? { line: line.trim() } : {}),
      ...(hidden === true ? { hidden } : {}),
    });
  }
  return { view: view === "list" ? "list" : "cards", sites: choices };
}

/** Writes the text of a ```sites block: nothing for what goes by itself. */
export function writeSitesBlock({ view, sites }: SitesBlock): string {
  const block = {
    ...(view === "list" ? { view } : {}),
    ...(sites.length
      ? {
          sites: sites.map(({ name, line, hidden }) => ({
            name,
            ...(line?.trim() ? { line: line.trim() } : {}),
            ...(hidden ? { hidden } : {}),
          })),
        }
      : {}),
  };
  return Object.keys(block).length ? stringify(block, { lineWidth: 0 }).trimEnd() : "";
}

/** Every site below with what the block says of it: the named ones first, then the rest. */
export function chosenSites(
  { sites }: SitesBlock,
  below: SiteBelow[],
): Array<{ site: SiteBelow; line: string; hidden: boolean }> {
  const place = new Map(sites.map((choice, at) => [choice.name, at]));
  return below
    .map((site, n) => ({ site, at: place.get(site.slug) ?? sites.length + n }))
    .sort((a, b) => a.at - b.at)
    .map(({ site }) => {
      const choice = sites[place.get(site.slug) ?? -1];
      return { site, line: choice?.line ?? "", hidden: choice?.hidden ?? false };
    });
}

/**
 * What the block says after a change in the list of sites. A block that leaves everything as it
 * would be anyway names none, so that it follows along; else it names all of them, as the named
 * ones go first. Sites that aren't below now keep what was said of them.
 */
export function chooseSites(
  before: SitesBlock,
  below: SiteBelow[],
  rows: Array<{ site: SiteBelow; line: string; hidden: boolean }>,
): SitesBlock {
  const known = new Set(below.map((site) => site.slug));
  const others = before.sites.filter(
    (choice) => !known.has(choice.name) && (choice.line || choice.hidden),
  );
  const plain =
    others.length === 0 &&
    rows.every(
      (row, n) => row.site.slug === below[n]?.slug && !row.line.trim() && !row.hidden,
    );
  return {
    view: before.view,
    sites: plain
      ? []
      : [
          ...rows.map(({ site, line, hidden }) => ({ name: site.slug, line, hidden })),
          ...others,
        ],
  };
}
