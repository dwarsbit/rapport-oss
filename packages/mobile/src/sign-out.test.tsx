// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { ServerError, type Account } from "@scholarkit/editor/lib/account";
import type { Connect } from "@scholarkit/editor/lib/sync";
import { openOffline } from "./offline-connect";
import type { DocCache } from "./offline-store";
import { PhoneApp, type PhoneAccount } from "./PhoneApp";
import { clearCopies, sendCopies, type KeptCopies } from "./sign-out";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

function memoryCache(): DocCache & { map: Map<string, Uint8Array> } {
  const map = new Map<string, Uint8Array>();
  return {
    map,
    get: async (id) => map.get(id) ?? null,
    set: async (id, state) => void map.set(id, state),
    remove: async (id) => void map.delete(id),
    ids: async () => [...map.keys()],
    clear: async () => map.clear(),
  };
}

/** The account's documents, reached over HTTP while `up`. */
function account(...ids: string[]) {
  const docs = new Map(
    ids.map((id) => {
      const doc = new Y.Doc();
      doc.getText("t").insert(0, "from the account");
      return [id, doc];
    }),
  );
  const state = { up: true };
  const reach = (id: string) => {
    if (!state.up) throw new ServerError(0, "offline", "No connection");
    const doc = docs.get(id);
    if (!doc) throw new ServerError(404, "not_found", "No such project");
    return doc;
  };
  const server = {
    documentSync: vi.fn(async (id: string, vector: Uint8Array) => ({
      update: Y.encodeStateAsUpdate(reach(id), vector),
      stateVector: Y.encodeStateVector(reach(id)),
    })),
    documentUpdate: vi.fn(async (id: string, update: Uint8Array) =>
      Y.applyUpdate(reach(id), update),
    ),
  };
  return { docs, state, server };
}

/** The phone's copy of the account's document, changed on the phone. */
function copyOf(doc: Y.Doc, change: (text: Y.Text) => void = () => {}): Uint8Array {
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
  change(copy.getText("t"));
  return Y.encodeStateAsUpdate(copy);
}

const offline: Connect = () => Promise.reject(new Error("offline"));

beforeEach(() => localStorage.clear());

describe("sendCopies", () => {
  it("sends what was written and what was only deleted on the phone", async () => {
    const { docs, server } = account("a", "b");
    const cache = memoryCache();
    cache.map.set(
      "a",
      copyOf(docs.get("a")!, (text) => text.insert(0, "New. ")),
    );
    cache.map.set(
      "b",
      copyOf(docs.get("b")!, (text) => text.delete(0, 5)),
    );
    const left = await sendCopies({ docs: cache, server }, [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ]);
    expect(left).toEqual([]);
    expect(docs.get("a")!.getText("t").toString()).toBe("New. from the account");
    expect(docs.get("b")!.getText("t").toString()).toBe("the account");
  });

  it("writes nothing to a project that has everything", async () => {
    const { docs, server } = account("a", "b");
    const cache = memoryCache();
    cache.map.set("a", copyOf(docs.get("a")!));
    cache.map.set("b", copyOf(docs.get("b")!));
    // The account is ahead, also with deletions of its own.
    docs.get("a")!.getText("t").delete(0, 5);
    docs.get("b")!.getText("t").insert(0, "More. ");
    const projects = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ];
    expect(await sendCopies({ docs: cache, server }, projects)).toEqual([]);
    expect(server.documentUpdate).not.toHaveBeenCalled();
  });

  it("names the projects it couldn't send, and asks the server once when offline", async () => {
    const { docs, server, state } = account("a", "b");
    const cache = memoryCache();
    cache.map.set("a", copyOf(docs.get("a")!));
    cache.map.set("b", copyOf(docs.get("b")!));
    state.up = false;
    const projects = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "never-opened", name: "C" },
    ];
    expect(
      (await sendCopies({ docs: cache, server }, projects)).map(({ id }) => id),
    ).toEqual(["a", "b"]);
    expect(server.documentSync).toHaveBeenCalledOnce();
  });

  it("goes on after one project is refused, and skips those that are read only", async () => {
    const { docs, server } = account("a", "b");
    const cache = memoryCache();
    cache.map.set("gone", copyOf(docs.get("a")!));
    cache.map.set("a", copyOf(docs.get("a")!));
    cache.map.set(
      "b",
      copyOf(docs.get("b")!, (text) => text.insert(0, "New. ")),
    );
    const left = await sendCopies({ docs: cache, server }, [
      { id: "gone", name: "Gone" },
      { id: "a", name: "A", writable: false },
      { id: "b", name: "B", writable: true },
    ]);
    expect(left).toEqual([{ id: "gone", name: "Gone" }]);
    expect(server.documentSync).not.toHaveBeenCalledWith("a", expect.anything());
    expect(docs.get("b")!.getText("t").toString()).toBe("New. from the account");
  });

  it("includes what an open project hasn't written to its copy yet", async () => {
    const { docs, server } = account("a");
    const cache = memoryCache();
    cache.map.set("a", copyOf(docs.get("a")!));
    const doc = new Y.Doc();
    const open = await openOffline("a", doc, offline, cache, { saveMs: 60_000 });
    doc.getText("t").insert(0, "Just typed. ");
    await sendCopies({ docs: cache, server }, [{ id: "a", name: "A" }]);
    expect(docs.get("a")!.getText("t").toString()).toBe("Just typed. from the account");
    open.close();
  });
});

describe("clearCopies", () => {
  it("leaves nothing an open project could write back, and keeps the phone's settings", async () => {
    const { docs, server } = account("a");
    const cache = memoryCache();
    cache.map.set("a", copyOf(docs.get("a")!));
    const doc = new Y.Doc();
    const open = await openOffline("a", doc, offline, cache, { saveMs: 1 });
    localStorage.setItem("cursive.phone.info.a", "{}");
    localStorage.setItem("cursive.theme", "dark");
    localStorage.setItem("cursive.error-reports", "off");
    localStorage.setItem("scholarkit.language", "nl");
    const clear = vi.fn();
    doc.getText("t").insert(0, "Late. ");
    await clearCopies({ docs: cache, server, clear });
    doc.getText("t").insert(0, "Later. ");
    open.close();
    await tick(20);
    expect(cache.map.size).toBe(0);
    expect(clear).toHaveBeenCalledOnce();
    expect(Object.keys(localStorage).sort()).toEqual([
      "cursive.error-reports",
      "cursive.theme",
      "scholarkit.language",
    ]);
  });
});

describe("PhoneApp signing out", () => {
  let root: Root | null = null;
  let host: HTMLElement | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
  });

  async function start(kept: KeptCopies) {
    localStorage.setItem("last", "a");
    const signOut = vi.fn(async () => {});
    const side: PhoneAccount = {
      signedIn: async () => true,
      me: async () => ({ id: "u", name: "Ada", email: "ada@example.com" }) as Account,
      signIn: () => Promise.reject(new Error("not here")),
      cancelSignIn: () => {},
      signOut,
      projects: async () => [{ id: "a", name: "Thesis" }],
      minVersion: async () => "0.0.0",
    };
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(
        <PhoneApp
          name="Cursive"
          icon={<svg />}
          version="1.0.0"
          account={side}
          kept={kept}
          openStore={() => {}}
          rememberKey="last"
          words={{
            tagline: "Tagline",
            accountLine: "One account",
            opening: "Opening",
            openingList: "Opening the list",
            title: "Projects",
            listTitle: "Your projects",
            empty: "None",
            offline: "Offline",
            create: "New project",
          }}
          tile={<svg />}
          menu={() => null}
          newProject={() => null}
        >
          {({ project, onSignOut }) => (
            <button type="button" onClick={() => void onSignOut()}>
              Leave {project.name}
            </button>
          )}
        </PhoneApp>,
      );
      await tick(20);
    });
    return { shown: host, signOut };
  }
  const press = async (shown: HTMLElement, label: string) => {
    const button = [...shown.querySelectorAll("button")].find(
      (one) => one.textContent === label,
    );
    await act(async () => {
      button!.click();
      await tick(20);
    });
  };

  it("signs out and clears at once when the account has everything", async () => {
    const { docs, server } = account("a");
    const cache = memoryCache();
    cache.map.set(
      "a",
      copyOf(docs.get("a")!, (text) => text.insert(0, "New. ")),
    );
    const { shown, signOut } = await start({ docs: cache, server });
    await press(shown, "Leave Thesis");
    expect(signOut).toHaveBeenCalledOnce();
    expect(cache.map.size).toBe(0);
    expect(localStorage.getItem("last")).toBeNull();
    expect(docs.get("a")!.getText("t").toString()).toBe("New. from the account");
  });

  it("asks first when changes may be on this phone only", async () => {
    const { docs, server, state } = account("a");
    const cache = memoryCache();
    cache.map.set(
      "a",
      copyOf(docs.get("a")!, (text) => text.insert(0, "New. ")),
    );
    state.up = false;
    const { shown, signOut } = await start({ docs: cache, server });
    await press(shown, "Leave Thesis");
    expect(shown.querySelector("[role=dialog] li")?.textContent).toBe("Thesis");
    expect(signOut).not.toHaveBeenCalled();

    await press(shown, "Stay signed in");
    expect(shown.querySelector("[role=dialog]")).toBeNull();
    expect(cache.map.size).toBe(1);

    await press(shown, "Leave Thesis");
    await press(shown, "Sign out anyway");
    expect(signOut).toHaveBeenCalledOnce();
    expect(cache.map.size).toBe(0);
  });
});
