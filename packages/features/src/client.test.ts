// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "scholarkit-features";

/** A fresh copy of the module, as each start of an app has. */
async function start(...args: Parameters<typeof import("./client").startFeatures>) {
  vi.resetModules();
  const client = await import("./client");
  await client.startFeatures(...args);
  return client.isShown;
}
const answer = (shown: unknown) => () => Promise.resolve({ shown });
const never = () => new Promise(() => {});

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("startFeatures", () => {
  it("shows what the server names, and nothing else", async () => {
    const isShown = await start({ ask: answer(["chart", "something-else"]) });
    expect(isShown("chart")).toBe(true);
    expect(isShown("chart-tests")).toBe(false);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toContain("chart");
  });

  it("goes by the last answer when the server can't be reached", async () => {
    await start({ ask: answer(["formula"]) });
    const isShown = await start({ ask: () => Promise.reject(new Error("offline")) });
    expect(isShown("formula")).toBe(true);
    expect(isShown("chart")).toBe(false);
  });

  it("shows nothing without any answer, and everything while developing", async () => {
    const ask = () => Promise.reject(new Error("offline"));
    expect((await start({ ask }))("chart")).toBe(false);
    expect((await start({ ask, dev: true }))("chart")).toBe(true);
  });

  it("doesn't wait long, and keeps a late answer for the next start", async () => {
    let late = (_: unknown) => {};
    const isShown = await start({
      ask: () => new Promise((done) => (late = done)),
      wait: 5,
    });
    expect(isShown("chart")).toBe(false);
    late({ shown: ["chart"] });
    await vi.waitFor(() => expect(localStorage.getItem(KEY)).toContain("chart"));
    expect(isShown("chart")).toBe(false);
    expect((await start({ ask: never, wait: 5 }))("chart")).toBe(true);
  });

  it("takes a page or an error from the server for no answer", async () => {
    await start({ ask: answer(["chart"]) });
    for (const response of [
      new Response("<!doctype html>", { status: 200 }),
      new Response('{"error":"x"}', { status: 500 }),
      new Response("{}", { status: 200 }),
    ]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
      expect((await start())("chart")).toBe(true);
    }
  });

  it("works without storage", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect((await start({ ask: answer(["chart"]) }))("chart")).toBe(true);
    const ask = () => Promise.reject(new Error("offline"));
    expect((await start({ ask }))("chart")).toBe(false);
  });

  it("asks through a desktop app, unless its check for updates is off", async () => {
    const client = await import("./client");
    const text = { status: 200, body: '{"shown":["chart"]}' };
    const request = vi.fn(() =>
      Promise.resolve<{ status: number; body: unknown }>(text),
    );
    const ask = client.askThrough(request);
    expect((await start({ ask }))("chart")).toBe(true);
    request.mockResolvedValue({ status: 200, body: { shown: ["formula"] } });
    expect((await start({ ask }))("formula")).toBe(true);
    request.mockResolvedValue({ status: 502, body: "" });
    expect((await start({ ask }))("formula")).toBe(true);

    localStorage.clear();
    localStorage.setItem("scholarkit.updates.auto", "false");
    request.mockClear();
    expect((await start({ ask }))("formula")).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it("asks nothing on a phone, where the build decides", async () => {
    const ask = vi.fn(answer(["chart"]));
    expect((await start({ ask, phone: true }))("chart")).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it("shows everything in tests that don't start an app", async () => {
    vi.resetModules();
    const { isShown } = await import("./client");
    expect(isShown("chart-tests")).toBe(true);
  });
});
