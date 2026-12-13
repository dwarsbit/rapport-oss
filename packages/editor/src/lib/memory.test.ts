// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { AccountServer, type Body, type Transport } from "./account";
import { folderMemoryId, memoryAt } from "./memory";

function server() {
  const calls: { method: string; path: string; body?: Body }[] = [];
  const send: Transport = async (method, path, body) => {
    calls.push({ method, path, body });
    return {
      status: 200,
      body: JSON.stringify({ on: true, you: [], app: [], project: [] }),
    };
  };
  return { client: new AccountServer(send, "binder"), calls };
}

describe("memoryAt", () => {
  it("asks for the project's memory, in the app", async () => {
    const { client, calls } = server();
    const memory = memoryAt(client, "Binder", { project: "p1" });
    expect(memory.project).toBe(true);
    await memory.load();
    await memory.settings();
    await memory.set("project", "off");
    await memory.remember("project", "Reads in Dutch.", "n1");
    await memory.clear("project");
    await memory.clear("all");
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "GET /api/assistant/memory/context?app=binder&project=p1",
      "GET /api/assistant/memory/settings?app=binder&project=p1",
      "PUT /api/assistant/memory/settings",
      "POST /api/assistant/memory",
      "DELETE /api/assistant/memory?clear=project&app=binder&project=p1",
      "DELETE /api/assistant/memory?clear=all&app=binder",
    ]);
    expect(calls[2].body).toEqual({
      json: { place: { app: "binder", project: "p1" }, set: "project", value: "off" },
    });
    expect(calls[3].body).toEqual({
      json: {
        place: { app: "binder", project: "p1" },
        level: "project",
        note: "Reads in Dutch.",
        replaces: "n1",
      },
    });
  });

  it("names a folder outside the account by its id", async () => {
    const { client, calls } = server();
    const memory = memoryAt(client, "Binder", { folder: "f".repeat(32) });
    await memory.load();
    expect(calls[0].path).toBe(
      `/api/assistant/memory/context?app=binder&folder=${"f".repeat(32)}`,
    );
    expect(memoryAt(client, "Binder", {}).project).toBe(false);
  });
});

describe("folderMemoryId", () => {
  it("keeps one id per folder", () => {
    localStorage.clear();
    const a = folderMemoryId("test.memoryFolders", "/Users/me/Thesis");
    const b = folderMemoryId("test.memoryFolders", "/Users/me/Notes");
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(b).not.toBe(a);
    expect(folderMemoryId("test.memoryFolders", "/Users/me/Thesis")).toBe(a);
  });
});
