import { describe, expect, it } from "vitest";
import { fileCache, memoryFiles } from "./file-cache";

const bytes = (size: number) => new Uint8Array(size).buffer;

describe("fileCache", () => {
  it("keeps files and clears those opened longest ago past the limit", async () => {
    let clock = 0;
    const cache = fileCache(memoryFiles(), { limit: 10, now: () => ++clock });
    await cache.put("a", bytes(4));
    await cache.put("b", bytes(4));
    // Opening a makes b the oldest.
    expect(await cache.get("a")).not.toBeNull();
    await cache.put("c", bytes(4));
    expect(await cache.has("a")).toBe(true);
    expect(await cache.has("b")).toBe(false);
    expect(await cache.has("c")).toBe(true);
    expect(await cache.used()).toBe(8);
  });

  it("clears files kept on purpose last", async () => {
    let clock = 0;
    const cache = fileCache(memoryFiles(), { limit: 10, now: () => ++clock });
    await cache.put("kept", bytes(4), { keep: true });
    await cache.put("b", bytes(4));
    await cache.put("c", bytes(4));
    expect(await cache.has("kept")).toBe(true);
    expect(await cache.has("b")).toBe(false);
    expect((await cache.list()).map((file) => [file.hash, file.keep])).toEqual([
      ["kept", true],
      ["c", false],
    ]);
    await cache.keep("kept", false);
    await cache.put("d", bytes(4));
    expect(await cache.has("kept")).toBe(false);
  });

  it("reads from the phone first, else fetches once and keeps it", async () => {
    const cache = fileCache(memoryFiles());
    let fetched = 0;
    const fetch = async () => {
      fetched += 1;
      return bytes(3);
    };
    expect((await cache.read("pdf", fetch))?.byteLength).toBe(3);
    expect((await cache.read("pdf", fetch))?.byteLength).toBe(3);
    expect(fetched).toBe(1);
    expect(await cache.read("missing", async () => null)).toBeNull();
    expect(
      await cache.read("offline", () => Promise.reject(new Error("offline"))),
    ).toBeNull();
    await cache.clear();
    expect(await cache.used()).toBe(0);
  });
});
