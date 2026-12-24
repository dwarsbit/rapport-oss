import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { freeShownFiles, shownFiles } from "./shown-files";

const bytes = () => Promise.resolve(new ArrayBuffer(4));
const ref = (hash: string) => ({ hash, type: "image/png" });

describe("the addresses a project's files are shown from", () => {
  let made = 0;
  let freed: string[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    made = 0;
    freed = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${++made}`);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void freed.push(url));
  });

  afterEach(() => {
    freeShownFiles();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reads a file once while its address is kept", async () => {
    const files = shownFiles();
    const read = vi.fn(bytes);
    expect(await files.url(ref("a"), read)).toBe("blob:1");
    expect(await files.url(ref("a"), read)).toBe("blob:1");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("tries a file that couldn't be read again", async () => {
    const files = shownFiles();
    expect(await files.url(ref("a"), () => Promise.resolve(null))).toBeNull();
    await expect(
      files.url(ref("a"), () => Promise.reject(new Error("gone"))),
    ).rejects.toThrow();
    expect(await files.url(ref("a"), bytes)).toBe("blob:1");
  });

  it("keeps the last few and frees the ones asked for longest ago", async () => {
    const files = shownFiles({ most: 2, grace: 1000 });
    await files.url(ref("a"), bytes);
    await files.url(ref("b"), bytes);
    vi.advanceTimersByTime(2000);
    // Asked for again, so it is the newest now.
    await files.url(ref("a"), bytes);
    await files.url(ref("c"), bytes);
    await vi.runAllTimersAsync();
    expect(freed).toEqual(["blob:2"]);
    // What was freed is read again when it is shown again.
    expect(await files.url(ref("b"), bytes)).toBe("blob:4");
  });

  it("frees none that the window may still be loading", async () => {
    const files = shownFiles({ most: 2, grace: 1000 });
    for (const hash of ["a", "b", "c", "d", "e"]) await files.url(ref(hash), bytes);
    expect(freed).toEqual([]);
    vi.advanceTimersByTime(1000);
    await files.url(ref("f"), bytes);
    await vi.runAllTimersAsync();
    expect(freed).toEqual(["blob:1", "blob:2", "blob:3", "blob:4"]);
  });

  it("frees all of them when the project closes or the account signs out", async () => {
    const one = shownFiles();
    const other = shownFiles();
    await one.url(ref("a"), bytes);
    await other.url(ref("a"), bytes);
    await other.url(ref("b"), bytes);
    one.free();
    await vi.runAllTimersAsync();
    expect(freed).toEqual(["blob:1"]);
    freeShownFiles();
    await vi.runAllTimersAsync();
    expect(freed).toEqual(["blob:1", "blob:2", "blob:3"]);
  });
});
