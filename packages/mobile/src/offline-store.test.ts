import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { readPages, writeDocPage } from "@scholarkit/editor/lib/project-doc";
import type { Connect } from "@scholarkit/editor/lib/sync";
import { offlineStore, type DocCache } from "./offline-store";
import { offlineConnect } from "./offline-connect";

const memoryCache = (): DocCache & { map: Map<string, Uint8Array> } => {
  const map = new Map<string, Uint8Array>();
  return {
    map,
    get: (id) => Promise.resolve(map.get(id) ?? null),
    set: (id, state) => {
      map.set(id, state);
      return Promise.resolve();
    },
    remove: (id) => {
      map.delete(id);
      return Promise.resolve();
    },
    ids: () => Promise.resolve([...map.keys()]),
    clear: () => Promise.resolve(map.clear()),
  };
};

/** A server holding one document, which phones connect to while `up` says so. */
function fakeServer() {
  const server = new Y.Doc();
  const state = { up: false };
  const connect: Connect = (_id, doc) => {
    if (!state.up) return Promise.reject(new Error("offline"));
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(server, Y.encodeStateVector(doc)));
    Y.applyUpdate(server, Y.encodeStateAsUpdate(doc, Y.encodeStateVector(server)));
    const forward = (update: Uint8Array, origin: unknown) => {
      if (origin !== "server") Y.applyUpdate(server, update);
    };
    const back = (update: Uint8Array, origin: unknown) => {
      if (origin !== "phone") Y.applyUpdate(doc, update, "server");
    };
    doc.on("update", forward);
    server.on("update", back);
    return Promise.resolve({
      unsynced: () => 0,
      onUnsynced: () => {},
      close: () => {
        doc.off("update", forward);
        server.off("update", back);
      },
    });
  };
  return { server, state, connect };
}

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

describe("offlineStore", () => {
  it("needs the server the first time a degree opens on the phone", async () => {
    const { connect } = fakeServer();
    const store = offlineStore("d1", connect, memoryCache(), { retryMs: 1_000 });
    await expect(store.load()).rejects.toThrow(/first time/);
    store.close();
  });

  it("keeps a copy, opens from it offline and keeps changes made offline", async () => {
    const { server, state, connect } = fakeServer();
    writeDocPage(server, "degree.md", "# Physics");
    const cache = memoryCache();

    state.up = true;
    const first = offlineStore("d1", connect, cache, { saveMs: 1 });
    expect((await first.load())["degree.md"]).toBe("# Physics");
    first.close();
    await tick();
    expect(cache.map.has("d1")).toBe(true);

    state.up = false;
    const offline = offlineStore("d1", connect, cache, { saveMs: 1, retryMs: 1_000 });
    expect((await offline.load())["degree.md"]).toBe("# Physics");
    expect(offline.online()).toBe(false);
    await offline.writePage("year-2/year.md", "starts: 2026-09-01");
    expect(offline.saved()).toBe(false);
    await tick();
    expect(offline.saved()).toBe(true);
    offline.close();
    await tick();

    const again = offlineStore("d1", connect, cache, { retryMs: 1_000 });
    expect((await again.load())["year-2/year.md"]).toBe("starts: 2026-09-01");
    again.close();
  });

  it("says it is online after a first open, which waits for the server", async () => {
    const { server, state, connect } = fakeServer();
    writeDocPage(server, "degree.md", "# Physics");
    state.up = true;
    const store = offlineStore("d1", connect, memoryCache());
    // As the app listens: from the start, reading what it says each time it is told.
    let shown = store.online();
    store.onOnline(() => (shown = store.online()));
    expect(shown).toBe(false);
    await store.load();
    expect(shown).toBe(true);
    store.close();
  });

  it("merges what changed offline with what changed elsewhere once online", async () => {
    const { server, state, connect } = fakeServer();
    writeDocPage(server, "degree.md", "# Physics");
    const cache = memoryCache();
    state.up = true;
    const first = offlineStore("d1", connect, cache, { saveMs: 1 });
    await first.load();
    first.close();
    await tick();

    state.up = false;
    const phone = offlineStore("d1", connect, cache, { saveMs: 1, retryMs: 10 });
    await phone.load();
    await phone.writePage("year-2/thermo.md", "# Thermodynamics");
    // Meanwhile, on the desktop.
    writeDocPage(server, "year-2/quantum.md", "# Quantum mechanics");

    const seen: Record<string, string>[] = [];
    phone.subscribe((pages) => seen.push(pages));
    state.up = true;
    await tick(40);

    expect(phone.online()).toBe(true);
    expect(seen.at(-1)?.["year-2/quantum.md"]).toBe("# Quantum mechanics");
    expect(readPages(server)["year-2/thermo.md"]).toBe("# Thermodynamics");
    phone.close();
  });
});

describe("offlineConnect", () => {
  it("opens a document from the phone's copy, for stores that take a Connect", async () => {
    const { server, state, connect } = fakeServer();
    writeDocPage(server, "binder.md", "# Urban heat");
    const cache = memoryCache();
    const open = offlineConnect(connect, cache, { saveMs: 1, retryMs: 1_000 });

    await expect(open("b1", new Y.Doc())).rejects.toThrow(/first time/);

    state.up = true;
    const first = new Y.Doc();
    const online = await open("b1", first);
    expect(online.online()).toBe(true);
    expect(readPages(first)["binder.md"]).toBe("# Urban heat");
    online.close();
    await tick();

    state.up = false;
    const doc = new Y.Doc();
    const offline = await open("b1", doc);
    expect(offline.online()).toBe(false);
    expect(readPages(doc)["binder.md"]).toBe("# Urban heat");
    writeDocPage(doc, "items/okafor-2021.md", "# Okafor 2021");
    expect(offline.unsynced()).toBe(1);
    await tick();
    expect(offline.unsynced()).toBe(0);
    offline.close();
    await tick();

    const again = new Y.Doc();
    (await open("b1", again)).close();
    expect(readPages(again)["items/okafor-2021.md"]).toBe("# Okafor 2021");
  });
});
