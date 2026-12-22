import { describe, expect, it } from "vitest";
import {
  arrived,
  failedRemotes,
  partRequest,
  queued,
  refusedForGood,
  retryDelay,
  sentPart,
  shownInAccount,
  transcribed,
  withFailures,
  type Sending,
} from "./queue";
import type { PhoneRecording } from "./recorder";
import type { Recording } from "./server";

const recording: PhoneRecording = {
  id: "local-1",
  name: "Lecture 4",
  started: Date.UTC(2027, 0, 11, 13, 5),
  state: "stopped",
  seconds: 10_800 + 600.4,
  parts: [
    { path: "/r/a/part-1.m4a", type: "audio/mp4", seconds: 10_800, size: 64_000_000 },
    { path: "/r/a/part-2.m4a", type: "audio/mp4", seconds: 600.4, size: 4_000_000 },
  ],
  marks: [{ seconds: 12.6, label: " Exam " }, { seconds: 10_830 }, { seconds: 10_800 }],
};
const details = {
  name: "Lecture 4",
  binder: null,
  newBinder: "Urban ecology",
  language: "nl",
  speakers: [],
  terms: ["volkstuin"],
  keep: true,
  recorded: "2027-01-11",
};

describe("the phone's queue", () => {
  it("sends a recording past three hours as parts, with the marks that fall in each", () => {
    const [entry] = queued([], recording, "recorder", details);
    expect(partRequest(entry!, 0)).toEqual({
      name: "Lecture 4 (part 1)",
      newBinder: "Urban ecology",
      language: "nl",
      speakers: [],
      terms: ["volkstuin"],
      keep: true,
      recorded: "2027-01-11",
      seconds: 10_800,
      size: 64_000_000,
      marks: [{ seconds: 12, label: "Exam" }],
    });
    expect(partRequest(entry!, 1)).toMatchObject({
      name: "Lecture 4 (part 2)",
      seconds: 601,
      marks: [{ seconds: 30 }, { seconds: 0 }],
    });
  });

  it("keeps the parts already sent when a recording is sent again", () => {
    const [first] = queued([], recording, "recorder", details);
    const half = {
      ...first!,
      parts: [{ ...first!.parts[0]!, remote: "r1", sent: true }, first!.parts[1]!],
      refused: "No room",
    };
    const again = queued([half], recording, "recorder", { ...details, keep: false });
    expect(again).toHaveLength(1);
    expect(again[0]!.parts[0]).toMatchObject({ remote: "r1", sent: true });
    expect(again[0]!.parts[1]!.sent).toBeUndefined();
    expect(again[0]!.refused).toBeNull();
    expect(sentPart(again[0]!, 0.5)).toBeCloseTo((64 + 2) / 68);
  });

  /** Both parts on the server, as r1 and r2. */
  const sentEntry = (): Sending => {
    const [entry] = queued([], recording, "recorder", details);
    return {
      ...entry!,
      parts: entry!.parts.map((part, i) => ({
        ...part,
        remote: `r${i + 1}`,
        sent: true,
      })),
    };
  };
  const listed = (...ids: string[]) => ids.map((id) => ({ id }) as Recording);

  it("shows an arrived recording once: on the phone until the account lists it", () => {
    const entry = sentEntry();
    expect(arrived(entry)).toBe(true);
    expect(shownInAccount(entry, null)).toBe(false);
    expect(shownInAccount(entry, listed("r1"))).toBe(false);
    expect(shownInAccount(entry, listed("r1", "r2", "other"))).toBe(true);
    const half = { ...entry, parts: [entry.parts[0]!, recording.parts[1]!] };
    expect(shownInAccount(half, listed("r1"))).toBe(false);
  });

  it("lets the phone's copy go only once every part is transcribed", () => {
    const entry = sentEntry();
    const as = (r1: Recording["status"], r2?: Recording["status"]) => (id: string) =>
      id === "r1" ? r1 : r2;
    expect(transcribed(entry, as("done", "checked"))).toBe(true);
    expect(transcribed(entry, as("done", "transcribing"))).toBe(false);
    expect(transcribed(entry, as("done", "failed"))).toBe(false);
    expect(transcribed(entry, as("done"))).toBe(false);
  });

  it("sends only the parts again that couldn't be transcribed", () => {
    const failed = withFailures(sentEntry(), (id) => (id === "r2" ? "failed" : "done"));
    expect(failedRemotes(failed)).toEqual(["r2"]);
    // The phone's row comes back, to send it again from.
    expect(shownInAccount(failed, listed("r1", "r2"))).toBe(false);
    const [again] = queued([failed], recording, "recorder", details);
    expect(again!.parts[0]).toMatchObject({ remote: "r1", sent: true });
    expect(again!.parts[1]).toEqual(recording.parts[1]);
    expect(arrived(again!)).toBe(false);
  });

  it("waits longer after each failure, and stops on a refusal", () => {
    expect([1, 2, 3, 9].map(retryDelay)).toEqual([10_000, 30_000, 120_000, 1_800_000]);
    expect(refusedForGood(402)).toBe(true);
    expect(refusedForGood(429)).toBe(false);
    expect(refusedForGood(503)).toBe(false);
  });
});
