import { describe, expect, it } from "vitest";
import { keptUnder, lacks, toAsk } from "./versions";
import { NOTHING_KEPT } from "./store";
import type { CheckedWork } from "./types";

const work = (change: Partial<CheckedWork>): CheckedWork => ({
  id: "a",
  title: "A title",
  about: "",
  author: "",
  year: "",
  container: "",
  doi: "",
  arxiv: "",
  pmid: "",
  kind: "article",
  ...change,
});

describe("lacks", () => {
  it.each([
    [{ doi: "10.48550/arXiv.1706.03762" }],
    [{ doi: "https://doi.org/10.1101/2020.03.22.002386" }],
    [{ doi: "10.1101/123456" }],
    [{ doi: "10.2139/ssrn.1234567" }],
    [{ doi: "10.31234/osf.io/abcde" }],
    [{ arxiv: "1706.03762" }],
    [{ container: "bioRxiv" }],
    [{ container: "NBER Working Paper 27594" }],
  ])("looks for the published version of %o", (change) => {
    expect(lacks(work(change))).toBe("published");
  });

  it.each([
    [{ doi: "10.1101/gr.107524.110" }],
    [{ doi: "10.1126/science.1091721" }],
    [{ doi: "10.1038/s41586-021-03819-2", arxiv: "2106.00001" }],
    [{ kind: "" as const }],
    [{ title: " " }],
  ])("has nothing to look for with %o", (change) => {
    expect(lacks(work(change))).toBeNull();
  });

  it("looks for the DOI of an article, a book or a chapter without one", () => {
    expect(lacks(work({}))).toBe("doi");
    expect(lacks(work({ kind: "book", container: "" }))).toBe("doi");
  });
});

describe("toAsk", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const one = work({});
  const kept = (at: number) => ({
    ...NOTHING_KEPT,
    found: { [keptUnder(one, "doi")]: { at, work: null } },
  });

  it("asks about a work once, and again after a month or a correction", () => {
    expect(toAsk([one], NOTHING_KEPT, DAY)).toEqual([one]);
    expect(toAsk([one], kept(0), DAY)).toEqual([]);
    expect(toAsk([one], kept(0), 40 * DAY)).toEqual([one]);
    const corrected = work({ year: "2003" });
    expect(toAsk([corrected], kept(0), DAY)).toEqual([corrected]);
  });
});
