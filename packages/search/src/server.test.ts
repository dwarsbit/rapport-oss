import { describe, expect, it } from "vitest";
import cases from "./cases.json";
import type { SearchEntry, SearchResults } from "./engine.js";
import { MemorySearch } from "./memory.js";
import { ServerSearch } from "./server.js";

const entries = cases.entries as SearchEntry[];

describe("ServerSearch", () => {
  it("answers with the server's results and the app's own labels", async () => {
    const memory = new MemorySearch();
    await memory.set(entries.map((entry) => ({ ...entry, meta: "From the server" })));
    const engine = new ServerSearch((query) => memory.search(query));
    await engine.set(entries);
    const results = await engine.search({ text: "argument" });
    const paper = results.groups.find(
      (group) => group.item === "items/Screen or paper.md",
    );
    expect(paper?.meta).toBe("Okafor and Brandt · 2021 · Article");
  });

  it("searches in memory while the server is away, and asks again a minute later", async () => {
    let clock = 0;
    let up = false;
    let asked = 0;
    const engine = new ServerSearch(
      () => {
        asked++;
        return up
          ? Promise.resolve<SearchResults>({ groups: [], scopes: {}, total: 0 })
          : Promise.reject(new Error("away"));
      },
      () => clock,
    );
    await engine.set(entries);
    expect((await engine.search({ text: "students" })).groups.length).toBeGreaterThan(
      0,
    );
    expect(engine.failed).toBe(true);
    await engine.search({ text: "paper" });
    expect(asked).toBe(1);
    up = true;
    clock += 61_000;
    expect((await engine.search({ text: "students" })).groups).toEqual([]);
    expect(asked).toBe(2);
  });

  it("searches by meaning on the server, and stops asking where the plan doesn't allow it", async () => {
    let status = 0;
    let asked = 0;
    const engine = new ServerSearch(
      () => Promise.resolve({ groups: [], scopes: {}, total: 0 }),
      Date.now,
      () => {
        asked++;
        if (status) return Promise.reject(Object.assign(new Error("no"), { status }));
        return Promise.resolve({
          groups: [
            {
              item: "items/Screen or paper.md",
              title: "From the server",
              meta: "",
              scope: "sources" as const,
              count: 1,
              hits: [],
              meaning: true,
            },
          ],
          scopes: { sources: 1 },
          total: 1,
          ready: true,
        });
      },
    );
    await engine.set(entries);
    const found = await engine.searchMeaning({ text: "remember less" });
    expect(found?.groups[0]?.title).not.toBe("From the server");
    expect(found?.groups[0]?.meaning).toBe(true);
    status = 429;
    expect(await engine.searchMeaning({ text: "remember less" })).toBeNull();
    status = 403;
    expect(await engine.searchMeaning({ text: "remember less" })).toBeNull();
    status = 0;
    expect(await engine.searchMeaning({ text: "remember less" })).toBeNull();
    expect(asked).toBe(3);
  });

  it("doesn't search by meaning without the server's meaning search", async () => {
    const engine = new ServerSearch(() =>
      Promise.resolve({ groups: [], scopes: {}, total: 0 }),
    );
    expect(await engine.searchMeaning({ text: "anything" })).toBeNull();
  });
});
