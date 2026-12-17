import { afterEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("../lib/platform", () => ({ isDesktop: true }));

import {
  checkZoteroKey,
  KEPT_KEY,
  librariesOf,
  listZoteroGroups,
  zoteroAttachments,
  zoteroItemFile,
  type ZoteroSource,
} from "./zotero";

const cloud = (apiKey: string): ZoteroSource => ({
  id: "z1",
  kind: "cloud",
  enabled: true,
  label: "",
  userId: "42",
  apiKey,
});

afterEach(() => {
  vi.unstubAllGlobals();
  invoke.mockReset();
});

describe("Zotero cloud in the desktop app", () => {
  it("asks zotero.org through the app when the key is kept", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    invoke.mockResolvedValue({
      status: 200,
      body: JSON.stringify([{ id: 7, data: { name: "Lab" } }]),
    });
    expect(await listZoteroGroups(cloud(KEPT_KEY))).toEqual([{ id: "7", name: "Lab" }]);
    expect(invoke).toHaveBeenCalledWith("zotero_cloud_fetch", {
      id: "z1",
      path: "users/42/groups",
      query: "format=json&limit=100",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("words a refused kept key like a refused typed one", async () => {
    invoke.mockResolvedValue({ status: 403, body: "Forbidden" });
    await expect(listZoteroGroups(cloud(KEPT_KEY))).rejects.toThrow(
      /turned the key down/,
    );
  });

  it("checks a kept key through the app, and a typed one directly", async () => {
    invoke.mockResolvedValue({ status: 200, body: '{"userID":42,"username":"ada"}' });
    expect(await checkZoteroKey(KEPT_KEY, "z1")).toEqual({
      userId: "42",
      username: "ada",
    });
    expect(invoke).toHaveBeenCalledWith("zotero_cloud_fetch", {
      id: "z1",
      path: "keys/current",
      query: "",
    });

    const fetch = vi.fn(async () => Response.json({ userID: 5, username: "" }));
    vi.stubGlobal("fetch", fetch);
    expect(await checkZoteroKey(" typed ")).toEqual({ userId: "5", username: "" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.zotero.org/keys/current");
    expect((init.headers as Record<string, string>)["Zotero-API-Key"]).toBe("typed");
  });
});

describe("files from Zotero", () => {
  const library = (source: ZoteroSource) => librariesOf(source)[0];
  const children = [
    {
      data: {
        key: "LINK1",
        itemType: "attachment",
        contentType: "application/pdf",
        linkMode: "linked_file",
        filename: "linked.pdf",
      },
    },
    {
      data: {
        key: "EPUB1",
        itemType: "attachment",
        contentType: "application/epub+zip",
        linkMode: "imported_file",
        filename: "book.epub",
      },
    },
    { data: { key: "NOTE1", itemType: "note" } },
    {
      data: {
        key: "HTML1",
        itemType: "attachment",
        contentType: "text/html",
        linkMode: "imported_url",
        filename: "page.html",
      },
    },
    {
      data: {
        key: "PDF01",
        itemType: "attachment",
        contentType: "application/pdf",
        linkMode: "imported_url",
        filename: "Hartman 2019.pdf",
      },
    },
  ];

  it("lists the PDFs first, and only stored files from zotero.org", async () => {
    invoke.mockResolvedValue({ status: 200, body: JSON.stringify(children) });
    const files = await zoteroAttachments(library(cloud(KEPT_KEY)), "ITEM1");
    expect(files.map((file) => file.key)).toEqual(["PDF01", "EPUB1"]);
    expect(invoke).toHaveBeenCalledWith("zotero_cloud_fetch", {
      id: "z1",
      path: "users/42/items/ITEM1/children",
      query: "format=json",
    });
  });

  it("lists linked files too from the Zotero app, after stored ones", async () => {
    invoke.mockResolvedValue(JSON.stringify(children));
    const app: ZoteroSource = { id: "a", kind: "app", enabled: true };
    const files = await zoteroAttachments(library(app), "ITEM1");
    expect(files.map((file) => file.key)).toEqual(["PDF01", "LINK1", "EPUB1"]);
  });

  it("gets a stored file through the app with a kept key", async () => {
    const bytes = new Uint8Array([37, 80, 68, 70]).buffer;
    invoke
      .mockResolvedValueOnce({ status: 200, body: JSON.stringify(children) })
      .mockResolvedValueOnce(bytes);
    const file = await zoteroItemFile(library(cloud(KEPT_KEY)), "ITEM1");
    expect(file).toEqual({ name: "Hartman 2019.pdf", bytes });
    expect(invoke).toHaveBeenLastCalledWith("zotero_cloud_file", {
      id: "z1",
      path: "users/42/items/PDF01/file",
    });
  });

  it("gets a stored file with a typed key, the key in the address", async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes("/children")
        ? new Response(JSON.stringify(children))
        : new Response(new Uint8Array([37, 80, 68, 70])),
    );
    vi.stubGlobal("fetch", fetch);
    const file = await zoteroItemFile(library(cloud("abc")), "ITEM1");
    expect(file?.name).toBe("Hartman 2019.pdf");
    expect(fetch).toHaveBeenLastCalledWith(
      "https://api.zotero.org/users/42/items/PDF01/file?key=abc",
      expect.anything(),
    );
  });

  it("gives nothing when Zotero keeps no file", async () => {
    invoke.mockResolvedValue({ status: 200, body: "[]" });
    expect(await zoteroItemFile(library(cloud(KEPT_KEY)), "ITEM1")).toBeNull();
  });

  it("asks the app for a file of the Zotero app's library", async () => {
    const bytes = new Uint8Array([1]).buffer;
    invoke.mockResolvedValueOnce(JSON.stringify(children)).mockResolvedValueOnce(bytes);
    const app: ZoteroSource = { id: "a", kind: "app", enabled: true };
    expect((await zoteroItemFile(library(app), "ITEM1"))?.bytes).toBe(bytes);
    expect(invoke).toHaveBeenLastCalledWith("zotero_local_file", {
      library: "users/0",
      key: "PDF01",
    });
  });
});
