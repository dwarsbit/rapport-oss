import { describe, expect, it } from "vitest";
import { partRequest, queued, refusedForGood, retryDelay, sentPart } from "./queue";
import type { PhoneRecording } from "./recorder";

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

  it("waits longer after each failure, and stops on a refusal", () => {
    expect([1, 2, 3, 9].map(retryDelay)).toEqual([10_000, 30_000, 120_000, 1_800_000]);
    expect(refusedForGood(402)).toBe(true);
    expect(refusedForGood(429)).toBe(false);
    expect(refusedForGood(503)).toBe(false);
  });
});
