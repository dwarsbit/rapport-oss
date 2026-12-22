import { describe, expect, it } from "vitest";
import { marksIn, newestFirst, phoneStatus, recordingLine, whenLabel } from "./phone";
import type { Recording } from "./server";

const recording = (changes: Partial<Recording>): Recording => ({
  id: "r1",
  name: "Interview with Joost",
  binder: { id: "b1", name: "Thesis interviews" },
  language: "nl",
  speakers: [],
  recorded: null,
  seconds: 55 * 60,
  minutes: 55,
  status: "transcribing",
  item: null,
  kept: false,
  createdAt: "2027-01-11T13:05:00.000Z",
  finishedAt: null,
  ...changes,
});

describe("the phone's list of recordings", () => {
  const now = new Date(2027, 0, 11, 15, 0);

  it("says when, how long and where", () => {
    expect(recordingLine(recording({ recorded: "2027-01-10" }), now)).toBe(
      "Yesterday · 55 min · Thesis interviews",
    );
    expect(
      recordingLine(recording({ recorded: "2027-01-11", binder: null }), now),
    ).toBe("Today · 55 min");
    expect(whenLabel(new Date(2027, 0, 11, 14, 5), { now, language: "en-GB" })).toBe(
      "Today 14:05",
    );
    expect(whenLabel(new Date(2027, 0, 8), { now, language: "en-GB" })).toBe("8 Jan");
    expect(whenLabel(new Date(2026, 11, 8), { now, language: "en-GB" })).toBe(
      "8 Dec 2026",
    );
  });

  it("tells sending and transcribing apart from checking", () => {
    expect(phoneStatus(recording({ status: "uploading" }))).toBe("transcribing");
    expect(phoneStatus(recording({ status: "done" }))).toBe("to-check");
    expect(phoneStatus(recording({ status: "checked" }))).toBe("checked");
    expect(phoneStatus(recording({ status: "failed" }))).toBe("failed");
  });

  it("lists the newest first", () => {
    const list = newestFirst([
      recording({ id: "old", recorded: "2027-01-02" }),
      recording({ id: "new", recorded: "2027-01-10" }),
      recording({ id: "sent", recorded: null }),
    ]);
    expect(list.map((entry) => entry.id)).toEqual(["sent", "new", "old"]);
  });
});

describe("marksIn", () => {
  it("reads the marks Rapport listed in the notes, by the turn they fall in", () => {
    const notes = [
      "- [12:04](Fatma.transcript.md#t=11:47&highlight=k3x9q2) Waiting list",
      "- [12:20](Fatma.transcript.md#t=11:47&highlight=k3x9q2)",
      "- [1:03:20](Fatma.transcript.md#t=1:02:05&highlight=b71zdm)",
      "- [00:05](Other.md) not a mark",
    ].join("\n");
    expect([...marksIn(notes)]).toEqual([
      [
        707,
        [
          { at: "12:04", label: "Waiting list" },
          { at: "12:20", label: "" },
        ],
      ],
      [3725, [{ at: "1:03:20", label: "" }]],
    ]);
  });
});
