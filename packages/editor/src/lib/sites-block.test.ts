import { describe, expect, it } from "vitest";
import {
  chooseSites,
  chosenSites,
  readSitesBlock,
  writeSitesBlock,
  type SiteBelow,
} from "./sites-block";

const site = (slug: string): SiteBelow => ({
  slug,
  title: slug.toUpperCase(),
  url: `https://scholark.it/@o/courses/${slug}/`,
  closed: false,
  description: "",
  logo: null,
  accent: null,
  onAccent: null,
});
const below = [site("a"), site("b"), site("c")];
const slugs = (rows: ReturnType<typeof chosenSites>) =>
  rows.map((row) => row.site.slug);

describe("the sites block", () => {
  it("shows every site when it is empty or can't be read", () => {
    for (const code of ["", ": [", "- a", "sites: no"])
      expect(readSitesBlock(code)).toEqual({ view: "cards", sites: [] });
    expect(writeSitesBlock({ view: "cards", sites: [] })).toBe("");
  });

  it("reads back what it writes", () => {
    const block = {
      view: "list" as const,
      sites: [
        { name: "b", line: "Six weeks: questions, scales" },
        { name: "a", hidden: true },
      ],
    };
    expect(readSitesBlock(writeSitesBlock(block))).toEqual(block);
  });

  it("puts the named sites first, and the rest after them", () => {
    expect(
      slugs(chosenSites({ view: "cards", sites: [{ name: "c" }] }, below)),
    ).toEqual(["c", "a", "b"]);
  });

  it("names no site while everything is as it would be", () => {
    const before = readSitesBlock("");
    const rows = chosenSites(before, below);
    expect(chooseSites(before, below, rows).sites).toEqual([]);
    rows[2]!.line = "New";
    const after = chooseSites(before, below, rows);
    // All of them: the named ones go first, and this one has to stay last.
    expect(after.sites.map((choice) => choice.name)).toEqual(["a", "b", "c"]);
    expect(slugs(chosenSites(after, below))).toEqual(["a", "b", "c"]);
  });

  it("keeps what was said of a site that isn't below now", () => {
    const before = readSitesBlock(
      "sites:\n  - name: gone\n    line: Back in spring\n  - name: old",
    );
    const rows = chosenSites(before, below);
    expect(chooseSites(before, below, rows).sites.at(-1)).toEqual({
      name: "gone",
      line: "Back in spring",
    });
  });
});
