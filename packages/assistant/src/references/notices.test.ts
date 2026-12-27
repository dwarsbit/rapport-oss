import { describe, expect, it, vi } from "vitest";
import { findNotices, noticeKeys, noticeOf } from "./notices";
import type { PaperNotice } from "./types";

const none = { doi: "", pmid: "", arxiv: "" };
const notice = (key: string, kind: PaperNotice["kind"] = "retracted"): PaperNotice => ({
  key,
  kind,
  date: "2021-09-13",
  reasons: [],
  notice: "",
});

describe("noticeKeys", () => {
  it("names a work by its DOI, however it is written, and its PubMed ID", () => {
    expect(
      noticeKeys({
        ...none,
        doi: "https://doi.org/10.1073/PNAS.1209746109",
        pmid: " 22927408 ",
      }),
    ).toEqual(["doi:10.1073/pnas.1209746109", "pmid:22927408"]);
    expect(noticeKeys({ ...none, doi: "doi: 10.1/A" })).toEqual(["doi:10.1/a"]);
  });

  it("names a preprint by arXiv's own DOI, without its version", () => {
    expect(noticeKeys({ ...none, arxiv: "arXiv:1706.03762v5" })).toEqual([
      "doi:10.48550/arxiv.1706.03762",
    ]);
  });

  it("has nothing for a work without an ID, or with a broken one", () => {
    expect(noticeKeys(none)).toEqual([]);
    expect(noticeKeys({ ...none, doi: "see the publisher", pmid: "PMC12" })).toEqual(
      [],
    );
  });
});

describe("findNotices", () => {
  it("sends only the first characters of a hash, and keeps only its own", async () => {
    const own = notice("doi:10.1073/pnas.1209746109");
    const ask = vi.fn(() =>
      Promise.resolve({
        notices: [own, notice("doi:10.1/someone-elses")],
        current: "",
      }),
    );
    expect(await findNotices([own.key], ask)).toEqual([own]);
    expect(ask).toHaveBeenCalledTimes(1);
    const [prefixes] = ask.mock.calls[0] as unknown as [string[]];
    expect(prefixes).toHaveLength(1);
    expect(prefixes[0]).toMatch(/^[0-9a-f]{4}$/);
  });
});

describe("noticeOf", () => {
  it("takes a retraction before a concern", () => {
    const list = [notice("doi:10.1/a", "concern"), notice("pmid:7")];
    const byKey = new Map(list.map((entry) => [entry.key, entry]));
    expect(noticeOf({ ...none, doi: "10.1/A", pmid: "7" }, byKey)).toBe(list[1]);
    expect(noticeOf({ ...none, doi: "10.1/a" }, byKey)).toBe(list[0]);
    expect(noticeOf({ ...none, doi: "10.1/b" }, byKey)).toBeNull();
  });
});
