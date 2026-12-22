import { describe, expect, it } from "vitest";
import { isOlder, needsUpdate } from "./version";

describe("isOlder", () => {
  it("compares each part as a number", () => {
    expect(isOlder("1.2.3", "1.10.0")).toBe(true);
    expect(isOlder("1.10.0", "1.2.3")).toBe(false);
    expect(isOlder("1.0.0", "1.0.0")).toBe(false);
    expect(isOlder("0.9.9", "1.0.0")).toBe(true);
    expect(isOlder("1.0", "1.0.1")).toBe(true);
  });

  it("reads a prerelease as its version and doesn't block on nonsense", () => {
    expect(isOlder("1.0.0-beta.2", "1.0.0")).toBe(false);
    expect(isOlder("abc", "1.0.0")).toBe(false);
    expect(isOlder("1.0.0", "")).toBe(false);
  });
});

describe("needsUpdate", () => {
  it("asks only when the server answers with a newer minimum", async () => {
    expect(await needsUpdate("1.0.0", async () => "1.1.0")).toBe(true);
    expect(await needsUpdate("1.1.0", async () => "1.1.0")).toBe(false);
    expect(await needsUpdate("1.0.0", () => Promise.reject(new Error("offline")))).toBe(
      false,
    );
  });
});
