import { describe, expect, it } from "vitest";
import { OpenBinder } from "./binder-doc";
import { marksIn } from "./phone";
import { findTurn, readTranscript, timeWithin, withText } from "./transcript";
import {
  canStartAt,
  changeTurns,
  placeIn,
  speakerName,
  turnKeys,
  wordsAround,
  type TurnChange,
} from "./turns";

const ITEM = "interviews/Interview with P06.md";
const TRANSCRIPT = "interviews/Interview with P06.transcript.md";
const HIGHLIGHTS = "interviews/Interview with P06.highlights.md";
const NOTE = "notes/Reading.md";

const LINK = "Interview%20with%20P06.transcript.md";
const pages = (): Record<string, string> => ({
  [ITEM]: `---\ntitle: Interview with P06\nspeakers: [You, P06, Observer]\nfile: Interview with P06.transcript.md\n---\n\n- [00:14](${LINK}#t=00:10&highlight=aaa111) reading\n- [00:22](${LINK}#t=00:10&highlight=bbb222)\n`,
  [TRANSCRIPT]:
    "---\ntranscript-of: Interview with P06.md\nrapport: r6\n---\n\n[00:02] **You:** What do you do first?\n\n[00:10] **P06:** I look at the headings. Then I plan. And why is that? Because it saves time.\n\n[00:30] **You:** Thanks.\n",
  [HIGHLIGHTS]:
    "---\nhighlights-of: Interview with P06.md\n---\n\n- **Quote** · t. 00:10 · “I look at the headings.” · [[Recall]] ^aaa111\n- **Event** · t. 00:10 · 2025-09 · Planning · “plan. And why” · [[Plans]] [[people/P06]] ^bbb222\n- **Claim** · t. 00:30 · “Thanks.” ^ccc333\n- A line of my own.\n",
  [NOTE]: `See [it](../interviews/${LINK}#t=00:10&highlight=bbb222), [the turn](../interviews/${LINK}#t=00:10) and [another](Other.transcript.md#t=00:10).\n`,
});

const WORDS =
  "I look at the headings. Then I plan. And why is that? Because it saves time.";
const change = (what: TurnChange, from = pages()) => changeTurns(from, ITEM, what);
const turnsOf = (writes: Record<string, string>) =>
  readTranscript(writes[TRANSCRIPT]!).turns.map(
    ({ time, speaker, text }) => `${time} ${speaker}: ${text}`,
  );

describe("changing turns", () => {
  it("gives one turn to another speaker, and only that", () => {
    const writes = change({ kind: "speaker", index: 2, speaker: "P06" });
    expect(turnsOf(writes)[2]).toBe("30 P06: Thanks.");
    expect(Object.keys(writes)).toEqual([TRANSCRIPT]);
  });

  it("keeps the interview's speakers up to date", () => {
    expect(change({ kind: "speaker", index: 1, speaker: " P07:* " })[ITEM]).toContain(
      "speakers: [You, Observer, P07]",
    );
    const item = pages()[ITEM]!.replace(/speakers: .*\n/, "");
    expect(
      change(
        { kind: "speaker", index: 1, speaker: "P07" },
        { ...pages(), [ITEM]: item },
      ),
    ).not.toHaveProperty([ITEM]);
  });

  it("splits a turn, and takes its highlights and links along", () => {
    const at = WORDS.indexOf("And why");
    const writes = change({ kind: "split", index: 1, at });
    const [, first, second] = readTranscript(writes[TRANSCRIPT]!).turns;
    expect(first).toEqual({
      time: 10,
      speaker: "P06",
      text: "I look at the headings. Then I plan.",
    });
    expect(second!.text).toBe("And why is that? Because it saves time.");
    expect(second!.time).toBeGreaterThan(10);
    expect(second!.time).toBeLessThan(30);

    const lines = writes[HIGHLIGHTS]!.split("\n").slice(4);
    expect(lines[0]).toBe(pages()[HIGHLIGHTS]!.split("\n")[4]);
    // It ran across the split: one in each part, the event only once.
    expect(lines[1]).toBe(
      "- **Event** · t. 00:10 · 2025-09 · Planning · “plan.” · [[Plans]] [[people/P06]] ^bbb222",
    );
    expect(lines[2]).toMatch(
      /^- \*\*Quote\*\* · t\. 00:1\d · “And why” · \[\[Plans\]\] \[\[people\/P06\]\] \^[a-z0-9]{6}$/,
    );
    expect(lines.slice(3, 5)).toEqual([
      "- **Claim** · t. 00:30 · “Thanks.” ^ccc333",
      "- A line of my own.",
    ]);
    expect(writes).not.toHaveProperty([NOTE]);
  });

  it("moves the marks and links of a highlight in the second part", () => {
    const writes = change({ kind: "split", index: 1, at: WORDS.indexOf("Then") });
    const { time } = readTranscript(writes[TRANSCRIPT]!).turns[2]!;
    const marks = marksIn(writes[ITEM]!);
    expect(marks.get(10)).toEqual([{ at: "00:14", label: "reading" }]);
    expect(marks.get(time!)).toEqual([{ at: "00:22", label: "" }]);
    expect(writes[NOTE]).toBe(
      pages()[NOTE]!.replace("t=00:10&highlight", `t=00:${time}&highlight`),
    );
  });

  it("splits nothing off at the start or the end", () => {
    expect(change({ kind: "split", index: 1, at: 0 })).toEqual({});
    expect(change({ kind: "split", index: 1, at: WORDS.length })).toEqual({});
    expect(change({ kind: "split", index: 9, at: 3 })).toEqual({});
  });

  it("gives words in a turn to another speaker", () => {
    const from = WORDS.indexOf("And");
    const to = WORDS.indexOf("that?") + 3;
    expect(
      turnsOf(change({ kind: "part", index: 1, from, to, speaker: "You" })).slice(1, 4),
    ).toEqual([
      "10 P06: I look at the headings. Then I plan.",
      expect.stringMatching(/^1\d You: And why is that\?$/),
      expect.stringMatching(/^1\d P06: Because it saves time\.$/),
    ]);
    // The words at the start of the turn keep its time, and all of them are just another speaker's.
    expect(
      turnsOf(change({ kind: "part", index: 1, from: 0, to: 23, speaker: "You" }))[1],
    ).toBe("10 You: I look at the headings.");
    const all = change({
      kind: "part",
      index: 1,
      from: 0,
      to: WORDS.length,
      speaker: "You",
    });
    expect(turnsOf(all)[1]).toBe(`10 You: ${WORDS}`);
    expect(Object.keys(all).sort()).toEqual([ITEM, TRANSCRIPT].sort());
  });

  it("joins a turn to the one above, with its highlights and links", () => {
    const writes = change({ kind: "join", index: 1 });
    expect(turnsOf(writes)).toEqual([
      `2 You: What do you do first? ${WORDS}`,
      "30 You: Thanks.",
    ]);
    expect(writes[HIGHLIGHTS]!.match(/t\. 00:02/g)).toHaveLength(2);
    expect(marksIn(writes[ITEM]!).get(2)).toHaveLength(2);
    expect(writes[ITEM]).toContain("speakers: [You, Observer]");
    expect(writes[NOTE]).toBe(
      `See [it](../interviews/${LINK}#t=00:02&highlight=bbb222), [the turn](../interviews/${LINK}#t=00:02) and [another](Other.transcript.md#t=00:10).\n`,
    );
    expect(change({ kind: "join", index: 0 })).toEqual({});
  });

  it("starts a turn at another time, between its neighbours", () => {
    const writes = change({ kind: "time", index: 1, time: 12 });
    expect(turnsOf(writes)[1]).toBe(`12 P06: ${WORDS}`);
    expect(marksIn(writes[ITEM]!).get(12)).toHaveLength(2);
    expect(change({ kind: "time", index: 1, time: 30 })).toEqual({});
    const { turns } = readTranscript(pages()[TRANSCRIPT]!);
    expect([0, 2, 3, 10, 29, 30].filter((time) => canStartAt(turns, 1, time))).toEqual([
      3, 29,
    ]);
    expect(canStartAt(turns, 0, 0)).toBe(true);
  });

  it("leaves the highlights of another turn in the same second alone", () => {
    const from = pages();
    from[TRANSCRIPT] = from[TRANSCRIPT]!.replace("[00:30]", "[00:10]");
    from[HIGHLIGHTS] = from[HIGHLIGHTS]!.replace("t. 00:30", "t. 00:10");
    const writes = change({ kind: "join", index: 1 }, from);
    expect(writes[HIGHLIGHTS]).toContain("- **Claim** · t. 00:10 · “Thanks.” ^ccc333");
    expect(writes[HIGHLIGHTS]!.match(/t\. 00:02/g)).toHaveLength(2);
  });

  it("takes a change back, and keeps what was typed since", async () => {
    const binder = new OpenBinder(
      "b1",
      async () =>
        ({
          close: () => {},
          unsynced: () => 0,
          onUnsynced: () => () => {},
        }) as never,
    );
    await Promise.resolve();
    for (const [path, source] of Object.entries(pages())) binder.write(path, source);
    const undo = binder.writeAll(change({ kind: "join", index: 1 }, binder.pages()));
    expect(binder.read(ITEM)).toContain("#t=00:02");
    binder.write(TRANSCRIPT, withText(binder.read(TRANSCRIPT)!, 1, "Thanks a lot."));
    undo();
    expect(binder.pages()).toEqual({
      ...pages(),
      [TRANSCRIPT]: pages()[TRANSCRIPT]!.replace("Thanks.", "Thanks a lot."),
    });
    binder.close();
  });
});

describe("places in turns", () => {
  it("shares out a turn's time, between its start and the next turn", () => {
    const turns = [
      { time: 10, speaker: "A", text: "x".repeat(80) },
      { time: 12, speaker: "B", text: "x".repeat(80) },
      { time: 13, speaker: "A", text: "x".repeat(80) },
    ];
    expect(timeWithin(turns, 0, 79)).toBe(11);
    expect(timeWithin(turns, 1, 40)).toBe(12);
    expect(timeWithin(turns, 2, 1)).toBe(14);
    expect(timeWithin(turns, 2, 40)).toBe(18);
    expect(timeWithin(turns, 2, 79, 16)).toBe(15);
  });

  it("takes whole words", () => {
    expect(wordsAround("And why is that?", 5, 9)).toEqual({ from: 4, to: 10 });
    expect(wordsAround("And why", 3, 4)).toBeNull();
    expect(wordsAround("And why", 2, 2)).toBeNull();
    expect(placeIn("  And\n\nwhy", 7)).toBe(4);
  });

  it("finds a turn again after others came or went", () => {
    const { turns } = readTranscript(pages()[TRANSCRIPT]!);
    expect(findTurn(turns, 1, turns[2]!)).toBe(2);
    expect(findTurn(turns, 1, { time: 11, speaker: "P06" })).toBe(-1);
    expect(withText(pages()[TRANSCRIPT]!, 0, "Bye.", turns[2])).toBe(
      pages()[TRANSCRIPT]!.replace("Thanks.", "Bye."),
    );
    expect(turnKeys([...turns, turns[2]!])).toEqual(["2-0", "10-0", "30-0", "30-1"]);
    expect(speakerName("  Anna *B*\n C ")).toBe("Anna B C");
  });
});
