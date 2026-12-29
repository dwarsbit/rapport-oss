// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentTasks } from "@scholarkit/account-menu";
import type { AssistantReply, SendTurn } from "../types";
import { citedIn } from "./cited";
import {
  CitationPanel,
  type CitationMark,
  type CitationModel,
  type CitationPanelProps,
} from "./CitationPanel";
import { citationsInMarkdown } from "./markdown";
import { readKept } from "./store";
import type { CheckAnswer, CheckRequest, CheckResponse, Passage } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

const PAGE = [
  "To silence an opinion is to assume that we cannot be wrong [@mill1859, p. 4].",
  "As Mill puts it, “the peculiar evil of silencing an opinion is that it robs the human race” [@mill1859, p. 2].",
  "Berlin later called this the negative concept of liberty [@berlin1958].",
  "Tocqueville feared “the tyranny of the majority over opinion” [@tocqueville1835, p. 254].",
].join(" ");

const cited = citedIn("mill.md", citationsInMarkdown(PAGE), (key) =>
  key === "tocqueville1835"
    ? null
    : {
        author: [key === "mill1859" ? "Mill, John Stuart" : "Berlin, Isaiah"],
        year: key === "mill1859" ? "1859" : "1958",
        source: { binder: "b", item: key },
      },
);

const passage: Passage = {
  n: 7,
  page: 2,
  text: "But the peculiar evil of silencing the expression of an opinion is, that it is robbing the human race.",
};

/** The server: Mill has a file, Berlin has none, and Mill's quote is close to page 2. */
const check = vi.fn(async (request: CheckRequest): Promise<CheckResponse> => ({
  citations: request.citations.map((asked): CheckAnswer => {
    if (asked.item === "berlin1958")
      return {
        id: asked.id,
        source: {
          state: "no_file",
          binder: "b",
          item: asked.item,
          title: "Two Concepts",
        },
        quotes: [],
      };
    return {
      id: asked.id,
      source: {
        state: "found",
        binder: "b",
        binderName: "Philosophy",
        item: asked.item,
        title: "On Liberty",
        unit: "page",
      },
      quotes: asked.quotes.map((quote) => ({
        quote,
        found: "close",
        passage,
        onPage: true,
        quoteWords: [
          { text: "the peculiar evil of silencing", same: true },
          { text: "an", same: false },
          { text: "opinion", same: true },
        ],
        sourceWords: [
          { text: "the peculiar evil of silencing", same: true },
          { text: "the expression of an", same: false },
          { text: "opinion", same: true },
        ],
      })),
      ...(asked.passages ? { passages: [passage] } : {}),
    };
  }),
  meaning: "not_asked",
}));

const NONE: CitationPanelProps["references"] = {
  rows: [],
  where: "on this page",
  notices: {
    of: () => null,
    marked: () => null,
    setKnown: () => {},
    at: 0,
    renew: async () => {},
    look: () => {},
  },
  versions: {
    of: () => null,
    open: [],
    running: null,
    stop: () => {},
    problem: null,
    turnDown: () => {},
    nothing: false,
  },
  signedIn: true,
  citations: () => [],
  onShow: () => {},
};

function render(props: Partial<CitationPanelProps> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const all: CitationPanelProps = {
    project: "p1",
    cited,
    where: "on this page",
    draft: "page",
    background: { app: "cursive", place: { project: "p1" }, name: "Mill" },
    references: NONE,
    check,
    model: { state: "setup" },
    selected: null,
    onSelect: () => {},
    onOpenSource: () => {},
    onClose: () => {},
    ...props,
  };
  act(() => root!.render(<CitationPanel {...all} />));
  return host;
}

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 0)));
const button = (label: string) =>
  [...host!.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === label || b.title === label,
  );
const click = (el: Element | undefined) => {
  expect(el).toBeTruthy();
  act(() => el!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
};
const cards = () =>
  [...host!.querySelectorAll(".citation-card")].map((card) => [
    card.querySelector(".citation-pill")?.textContent,
    card.querySelector(".citation-where")?.textContent,
  ]);

describe("CitationPanel", () => {
  it("counts what it will check before it runs, with what the binders have", async () => {
    render();
    await settle();
    expect(check).toHaveBeenCalledTimes(1);
    const text = host!.textContent!;
    expect(text).toContain("1 quote");
    expect(text).toContain("1 paraphrase");
    expect(text).toContain("2 can't be checked");
    expect(text).toContain("Berlin 1958 has no file in Binder.");
    expect(text).toContain("This page has no reference for tocqueville1835.");
    // Without a model, the quotes are all that runs.
    expect(button("Check 1 quote")).toBeTruthy();
    expect(button("Quotes only")).toBeUndefined();
  });

  it("checks the quotes, shows what differs and keeps the results on the device", async () => {
    let marks: CitationMark[] = [];
    const onSelect = vi.fn();
    render({ onMarks: (next) => (marks = next), onSelect });
    await settle();
    click(button("Check 1 quote"));
    await settle();

    expect(cards()).toEqual([["Quote differs", "Mill 1859, p. 2"]]);
    expect(marks.map((mark) => [mark.cited.label, mark.tone])).toEqual(
      expect.arrayContaining([
        ["Mill 1859, p. 2", "warn"],
        ["Berlin 1958", "gray"],
      ]),
    );

    click(host!.querySelector(".citation-card-top") ?? undefined);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ key: "mill1859" }));
    expect(readKept("p1").results[cited[1]!.id]?.verdict).toBe("differs");
    // The paraphrase waits for a model: it is not checked, and the panel says so.
    expect(readKept("p1").results[cited[0]!.id]).toBeUndefined();
    expect(host!.textContent).toContain("1 citation isn't checked yet");

    click(button("Can't check 2") ?? tab("Can't check"));
    expect(cards()).toEqual([
      ["Can't check", "Berlin 1958"],
      ["Can't check", "tocqueville1835, p. 254"],
    ]);
  });

  it("opens with the results of the last check, and marks a citation as fine", async () => {
    render();
    await settle();
    click(button("Check 1 quote"));
    await settle();
    act(() => root?.unmount());
    host?.remove();

    let marks: CitationMark[] = [];
    render({ onMarks: (next) => (marks = next), selected: cited[1]!.id });
    await settle();
    expect(cards()).toEqual([["Quote differs", "Mill 1859, p. 2"]]);
    click(button("Mark as fine"));
    expect(cards()).toEqual([]);
    expect(readKept("p1").fine).toEqual([cited[1]!.id]);
    expect(marks.some((mark) => mark.cited.id === cited[1]!.id)).toBe(false);
  });

  it("has the model judge a paraphrase in the background, also with the panel closed", async () => {
    let answer: (reply: AssistantReply) => void = () => {};
    const own = vi.fn<SendTurn>(() => new Promise((resolve) => (answer = resolve)));
    const model: CitationModel = {
      state: "ready",
      ours: false,
      provider: "Mistral",
      own,
    };
    render({ model });
    await settle();
    expect(button("Quotes only")).toBeTruthy();
    click(button("Check 2 citations"));
    await settle();
    expect(own).toHaveBeenCalledTimes(1);
    expect(own.mock.calls[0]![0][1]!.content).toContain(cited[0]!.found.sentence);
    expect(currentTasks()).toMatchObject([{ kind: "citations", name: "Mill" }]);
    expect(host!.textContent).toContain("Checking 4 of 4…");
    // The quote is there already.
    expect(cards()).toEqual([["Quote differs", "Mill 1859, p. 2"]]);

    act(() => root?.unmount());
    host?.remove();
    await act(async () =>
      answer({
        role: "assistant",
        content: JSON.stringify({
          verdict: "partly",
          passage: 1,
          evidence: "the peculiar evil of silencing the expression of an opinion",
          reason: "The source says this of the expression of an opinion only.",
        }),
      }),
    );
    expect(currentTasks()).toMatchObject([{ state: "done" }]);

    render({ model });
    await settle();
    expect(cards()).toEqual([
      ["Partly supported", "Mill 1859, p. 4"],
      ["Quote differs", "Mill 1859, p. 2"],
    ]);
    // Read, so it's no longer in the list of what is ready.
    expect(currentTasks()).toEqual([]);
  });

  it("says why the model stopped, and keeps what is in", async () => {
    const own: SendTurn = async () => {
      throw new Error("The model at localhost didn't answer.");
    };
    render({ model: { state: "ready", ours: false, provider: "Own", own } });
    await settle();
    click(button("Check 2 citations"));
    await settle();
    await settle();
    expect(host!.textContent).toContain("The model at localhost didn't answer.");
    expect(cards()).toEqual([["Quote differs", "Mill 1859, p. 2"]]);
    expect(currentTasks()).toEqual([]);
  });

  it("asks nobody when no one is signed in", async () => {
    check.mockClear();
    render({ check: null });
    await settle();
    expect(check).not.toHaveBeenCalled();
    expect(host!.textContent).toContain("Sign in");
  });
});

function tab(label: string) {
  return [...host!.querySelectorAll("button")].find((b) =>
    b.textContent?.trim().startsWith(label),
  );
}
