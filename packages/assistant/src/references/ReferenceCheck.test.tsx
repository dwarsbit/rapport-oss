// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReferenceCheck, referenceRows } from "./ReferenceCheck";
import type {
  AskNotices,
  AskReferences,
  CheckedWork,
  FoundVersion,
  PaperNotice,
} from "./types";
import { forgetKept, useNotices } from "./use-notices";
import { useVersions } from "./use-versions";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const work = (id: string, doi = "", title = id): CheckedWork => ({
  id,
  title,
  about: "",
  author: "",
  year: "",
  container: "",
  doi,
  arxiv: "",
  pmid: "",
  kind: "article",
});
const WORKS = [
  work("shu", "10.1073/pnas.1209746109", "Signing at the beginning"),
  work("mazar", "10.1509/jmkr.45.6.633", "The dishonesty of honest people"),
  work("fine", "10.1/fine", "Do defaults save lives?"),
  work("nudge", "", "Nudge"),
];
const SHU: PaperNotice = {
  key: "doi:10.1073/pnas.1209746109",
  kind: "retracted",
  date: "2021-09-13",
  reasons: ["Investigation by third party", "Unreliable data"],
  notice: "https://doi.org/10.1073/pnas.2115397118",
};
const MAZAR: PaperNotice = {
  key: "doi:10.1509/jmkr.45.6.633",
  kind: "concern",
  date: "2024-09-20",
  reasons: [],
  notice: "",
};

let root: Root;
let host: HTMLElement;
const opened = vi.fn();

const used = vi.fn();

function Check({
  ask,
  look,
  works = WORKS,
}: {
  ask?: AskNotices;
  look?: AskReferences;
  works?: CheckedWork[];
}) {
  const notices = useNotices("thesis", works, ask);
  const versions = useVersions("thesis", works, look);
  return (
    <ReferenceCheck
      rows={referenceRows(works, notices, versions)}
      notices={notices}
      versions={versions}
      onUse={used}
      onOpenWork={(entry) => opened(entry.id)}
    />
  );
}
const show = (ask?: AskNotices, works?: CheckedWork[], look?: AskReferences) =>
  act(async () => root.render(<Check ask={ask} works={works} look={look} />));
/** Lets the timers and the hashing of the keys run. */
const settle = async (ms = 2000) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await vi.waitFor(async () => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
  });
};
const button = (text: string) =>
  [...host.querySelectorAll("button")].find((entry) =>
    entry.textContent?.startsWith(text),
  )!;
const click = (text: string) => act(async () => button(text).click());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  localStorage.clear();
  forgetKept();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  opened.mockReset();
  used.mockReset();
  vi.useRealTimers();
});

const answer = () => Promise.resolve({ notices: [SHU, MAZAR], current: "" });

describe("the reference check", () => {
  it("lists the retracted paper and the concern, with why", async () => {
    const ask = vi.fn(answer);
    await show(ask);
    expect(host.textContent).toContain("haven't been checked yet");
    await settle();
    await vi.waitFor(() => expect(host.textContent).toContain("Signing at"));
    expect(button("To look at").textContent).toBe("To look at2");
    expect(host.textContent).toContain(
      "This paper was retracted on September 13, 2021. Reasons given: Investigation by third party, unreliable data.",
    );
    expect(host.textContent).toContain(
      "The journal published an expression of concern on September 20, 2024.",
    );
    expect(host.querySelector("a")?.href).toBe(SHU.notice);
    await click("Signing at");
    expect(opened).toHaveBeenCalledWith("shu");
  });

  it("says which works have nothing, and which can't be checked", async () => {
    await show(answer);
    await settle();
    await vi.waitFor(() => expect(button("Nothing found").textContent).toMatch(/1$/));
    await click("Nothing found");
    expect(host.textContent).toContain("Do defaults save lives?");
    await click("Can't check");
    expect(host.textContent).toContain("Nudge");
    expect(host.textContent).not.toContain("Do defaults");
  });

  it("stops marking what the person knows, until a later notice", async () => {
    await show(answer);
    await settle();
    await vi.waitFor(() => expect(button("I know")).toBeTruthy());
    await click("I know");
    expect(button("To look at").textContent).toBe("To look at1");
    await click("Nothing found");
    expect(host.textContent).toContain("Signing at the beginning");
    expect(button("Mark it again")).toBeTruthy();

    // The paper's journal retracts the other one too: that is news.
    const later = vi.fn(() =>
      Promise.resolve({
        notices: [SHU, { ...MAZAR, kind: "retracted" as const, date: "2025-01-02" }],
        current: "",
      }),
    );
    await click("To look at");
    await click("I know");
    expect(button("To look at").textContent).toBe("To look at0");
    await show(later);
    await settle(7 * 3_600_000);
    await vi.waitFor(() =>
      expect(button("To look at").textContent).toBe("To look at1"),
    );
  });

  it("shows what it knew at once the next time, also without the server", async () => {
    await show(answer);
    await settle();
    await vi.waitFor(() => expect(host.textContent).toContain("Signing at"));
    act(() => root.unmount());
    forgetKept();
    root = createRoot(host);
    await show(undefined);
    expect(host.textContent).toContain("Signing at the beginning");
  });

  it("asks again when a work is added, and not for anything else", async () => {
    const ask = vi.fn(answer);
    await show(ask);
    await settle();
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    await show(ask, [...WORKS]);
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    await show(ask, [...WORKS, work("new", "10.1/new")]);
    await settle();
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
  });
});

describe("missing DOIs and published versions", () => {
  const version = (change: Partial<FoundVersion>): FoundVersion => ({
    type: "article",
    author: [],
    editor: [],
    title: "",
    year: "",
    container: "",
    publisher: "",
    place: "",
    volume: "",
    issue: "",
    pages: "",
    doi: "",
    url: "",
    isbn: "",
    arxiv: "",
    pmid: "",
    ...change,
  });
  const works = [
    { ...work("defaults", "", "Do defaults save lives?"), author: "Johnson" },
    { ...work("prospect", "", "Prospect theory"), author: "Kahneman" },
    { ...work("rcts", "10.3386/w27594", "RCTs to scale"), year: "2020" },
    { ...work("nudge", "", "Nudge"), kind: "book" as const },
    work("fine", "10.1/fine", "A complete reference"),
    { ...work("page", "", "A web page"), kind: "" as const },
  ];
  const FOUND: Record<string, FoundVersion> = {
    "Do defaults save lives?": version({
      doi: "10.1126/science.1091721",
      container: "Science",
      year: "2003",
    }),
    "Prospect theory": version({ doi: "10.2307/1914185", container: "Econometrica" }),
    "RCTs to scale": version({
      doi: "10.3982/ecta18709",
      container: "Econometrica",
      volume: "90",
      issue: "1",
      pages: "81–116",
      year: "2022",
    }),
  };
  const look = () =>
    vi.fn<AskReferences>(({ works: asked }) =>
      Promise.resolve({
        works: asked.map(({ id, title }) => ({
          id,
          work: FOUND[title] ?? null,
          failed: false,
        })),
      }),
    );

  it("asks nothing until the person says so, and then only for what lacks something", async () => {
    const ask = look();
    await show(undefined, works, ask);
    expect(host.textContent).toContain("4 works have no DOI or are preprints.");
    expect(ask).not.toHaveBeenCalled();
    await click("Look them up");
    await vi.waitFor(() => expect(host.textContent).toContain("DOI found"));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(
      ask.mock.calls[0]![0].works.map((entry) => [entry.ask, entry.title]),
    ).toEqual([
      ["doi", "Do defaults save lives?"],
      ["doi", "Prospect theory"],
      ["published", "RCTs to scale"],
      ["doi", "Nudge"],
    ]);
    expect(host.textContent).toContain("Econometrica 90(1), 81–116");
    expect(host.textContent).not.toContain("Look them up");
    expect(button("To look at").textContent).toBe("To look at3");
  });

  it("changes a reference on a click, one or all", async () => {
    await show(undefined, works, look());
    await click("Look them up");
    await vi.waitFor(() => expect(button("Use published version")).toBeTruthy());
    expect(used).not.toHaveBeenCalled();
    await click("Use published version");
    expect(used.mock.calls[0]![0]).toMatchObject([
      { work: { id: "rcts" }, proposal: { version: { doi: "10.3982/ecta18709" } } },
    ]);
    await click("Add all 2");
    expect(used.mock.calls[1]![0]).toMatchObject([
      { work: { id: "defaults" } },
      { work: { id: "prospect" } },
    ]);
  });

  it("doesn't propose again what was turned down", async () => {
    await show(undefined, works, look());
    await click("Look them up");
    await vi.waitFor(() => expect(button("Keep preprint")).toBeTruthy());
    await click("Keep preprint");
    expect(host.textContent).not.toContain("Published since");
    expect(button("To look at").textContent).toBe("To look at2");
  });

  it("says when it found nothing", async () => {
    await show(undefined, [{ ...work("nudge", "", "Nudge"), kind: "book" }], look());
    await click("Look it up");
    await vi.waitFor(() =>
      expect(host.textContent).toContain(
        "Nothing found: no DOI and no published version.",
      ),
    );
  });

  it("says when the sources didn't answer, and tries those again", async () => {
    let failed = true;
    const answer = look();
    await show(undefined, works, (question) =>
      failed
        ? Promise.resolve({
            works: question.works.map(({ id }) => ({
              id,
              work: null,
              failed: id === "0",
            })),
          })
        : answer(question),
    );
    await click("Look them up");
    await vi.waitFor(() =>
      expect(host.textContent).toContain("The sources didn't answer for 1 work."),
    );
    failed = false;
    await click("Try again");
    await vi.waitFor(() =>
      expect(host.textContent).toContain("10.1126/science.1091721"),
    );
    expect(answer.mock.calls[0]![0].works).toHaveLength(1);
  });
});
