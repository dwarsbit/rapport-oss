// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startHash } from "@scholarkit/account-menu/starts";
import { server, type RecordingList } from "@/lib/server";
import { App } from "./App";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal("__APP_VERSION__", "0.0.0");

const list: RecordingList = {
  recordings: [],
  minutes: { used: 0, limit: 600 },
  defaultBinder: null,
  on: true,
};

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  // Anything else the page asks for has no answer.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 404 })),
  );
  vi.spyOn(server, "me").mockResolvedValue({
    id: "u1",
    name: "Ada",
    email: "ada@example.com",
  } as Awaited<ReturnType<typeof server.me>>);
  vi.spyOn(server, "binders").mockResolvedValue([]);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

async function open(hash: string, answer = list) {
  vi.spyOn(server, "recordings").mockResolvedValue(answer);
  window.history.replaceState(null, "", `/${hash}`);
  await act(async () => root.render(<App />));
  expect(document.body.textContent).toContain("All recordings");
  return document.querySelector("dialog")?.textContent ?? null;
}

describe("New transcription on the dashboard", () => {
  it("opens New recording, once", async () => {
    expect(await open(startHash({}))).toContain("Choose recordings");
    expect(window.location.hash).toBe("");
  });

  it("shows the plans on Free, which can't send recordings", async () => {
    const free = { ...list, minutes: { used: 0, limit: 0 } };
    expect(await open(startHash({}), free)).toBeNull();
    expect(window.location.hash).toBe("");
  });

  it("leaves any other address as it is", async () => {
    expect(await open("")).toBeNull();
  });
});
