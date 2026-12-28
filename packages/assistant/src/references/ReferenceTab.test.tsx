// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CitationMark } from "../citations/CitationPanel";
import type { Cited } from "../citations/types";
import { referenceRows } from "./ReferenceCheck";
import { ReferenceTab, type ReferenceTabProps } from "./ReferenceTab";
import type { CheckedWork, FoundVersion, PaperNotice } from "./types";
import type { Notices } from "./use-notices";
import type { Versions } from "./use-versions";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const work = (id: string, change: Partial<CheckedWork> = {}): CheckedWork => ({
  id,
  title: `The title of ${id}`,
  about: "",
  author: "Shu",
  year: "2012",
  container: "",
  doi: `10.1/${id}`,
  arxiv: "",
  pmid: "",
  kind: "article",
  ...change,
});
const WORKS = [
  work("nudge", { doi: "", author: "Thaler", year: "2008" }),
  work("shu"),
  work("fine"),
];
const NOTICE: PaperNotice = {
  key: "doi:10.1/shu",
  kind: "retracted",
  date: "2021-09-13",
  reasons: ["Unreliable data"],
  notice: "https://doi.org/10.1/notice",
};
const notices: Notices = {
  of: ({ doi }) => (doi === "10.1/shu" ? { notice: NOTICE, known: false } : null),
  marked: () => null,
  setKnown: vi.fn(),
  at: 1,
  renew: async () => {},
  look: () => {},
};
const VERSION = {
  doi: "10.2/nudge",
  container: "",
  publisher: "",
  volume: "",
  pages: "",
  year: "",
} as FoundVersion;
const versions: Versions = {
  of: ({ id }) => (id === "nudge" ? { kind: "doi", version: VERSION } : null),
  open: [],
  running: null,
  stop: () => {},
  problem: null,
  turnDown: vi.fn(),
  nothing: false,
};
const cited = (key: string) => ({ id: `${key}-1`, key }) as Cited;

let root: Root;
let host: HTMLElement;
let marks: CitationMark[];
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const citations = ({ id }: CheckedWork) => (id === "shu" ? [cited("shu")] : []);
const onMarks = (next: CitationMark[]) => {
  marks = next;
};
const show = (props: Partial<ReferenceTabProps> = {}) =>
  act(() =>
    root.render(
      <ReferenceTab
        rows={referenceRows(WORKS, notices, versions)}
        where="on this page"
        notices={notices}
        versions={versions}
        signedIn
        citations={citations}
        onShow={() => {}}
        onMarks={onMarks}
        {...props}
      />,
    ),
  );
const click = (label: string) => {
  const found = [...host.querySelectorAll("button")].find((entry) =>
    entry.textContent?.startsWith(label),
  );
  if (!found) throw new Error(`No button ${label}`);
  return act(async () => found.click());
};

describe("ReferenceTab", () => {
  it("shows a card for each thing found, retractions first", async () => {
    await show();
    expect(host.textContent).toContain("3 works on this page");
    expect(
      [...host.querySelectorAll(".citation-card-top")].map((card) => card.textContent),
    ).toEqual(["RetractedShu 2012", "DOI foundThaler 2008"]);
  });

  it("marks where a retracted paper is cited, and stops when it closes", async () => {
    const onShow = vi.fn();
    await show({ onShow });
    expect(marks).toMatchObject([
      { cited: { key: "shu" }, tone: "bad", selected: false },
    ]);
    await click("Retracted");
    expect(marks).toMatchObject([{ selected: true }]);
    expect(onShow).toHaveBeenCalledWith(WORKS[1]);
    expect(host.textContent).toContain("retracted on September 13, 2021");
    expect(host.textContent).toContain("You cite it once.");
    act(() => root.render(null));
    expect(marks).toEqual([]);
  });

  it("changes a reference on a click, and says why when it can't", async () => {
    const onUse = vi.fn(() => Promise.reject(new Error("The page is locked.")));
    await show({ onUse });
    await click("DOI found");
    await click("Add DOI");
    expect(onUse).toHaveBeenCalledWith([
      { work: WORKS[0], proposal: { kind: "doi", version: VERSION } },
    ]);
    expect(host.textContent).toContain("The page is locked.");
  });

  it("has no buttons that change the text where it can't change", async () => {
    await show();
    await click("DOI found");
    expect(host.textContent).toContain("10.2/nudge");
    expect(host.textContent).not.toContain("Add DOI");
  });

  it("lists the works nothing was found about, and those it can't check", async () => {
    await show({
      rows: referenceRows([...WORKS, work("page", { doi: "", kind: "" })], notices, {
        ...versions,
        of: () => null,
      }),
    });
    await click("Nothing found");
    expect(host.textContent).toContain("The title of fine");
    await click("Can't check");
    expect(host.textContent).toContain("The title of page");
  });
});
