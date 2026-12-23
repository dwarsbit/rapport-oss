// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onAccountChange } from "./signals";

class FakeSocket {
  static all: FakeSocket[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  closed = false;
  readonly url: URL;
  constructor(url: URL) {
    this.url = url;
    FakeSocket.all.push(this);
  }
  close() {
    this.closed = true;
  }
  send(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  drop(code = 1006) {
    this.onclose?.({ code });
  }
}

let visibility = "visible";
const show = (state: "visible" | "hidden") => {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
};
const latest = () => FakeSocket.all.at(-1)!;
const stops: (() => void)[] = [];
const listen = (...args: Parameters<typeof onAccountChange>) => {
  const stop = onAccountChange(...args);
  stops.push(stop);
  return stop;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility as DocumentVisibilityState,
  );
  FakeSocket.all = [];
  visibility = "visible";
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("onAccountChange", () => {
  it("reads again on its own kind of signal, once for signals close together", async () => {
    const recordings = vi.fn();
    const projects = vi.fn();
    listen(["recordings"], recordings);
    listen(["projects"], projects);
    expect(FakeSocket.all).toHaveLength(1);
    expect(latest().url.pathname).toBe("/api/signals");
    latest().send({ ready: true });
    latest().send({ changed: "recordings" });
    latest().send({ changed: "recordings" });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(recordings).toHaveBeenCalledTimes(1);
    expect(projects).not.toHaveBeenCalled();
  });

  it("never reads twice at once: a change meanwhile is read after", async () => {
    const answers: (() => void)[] = [];
    const read = vi.fn(() => new Promise<void>((done) => answers.push(done)));
    listen(["projects"], read);
    latest().send({ changed: "projects" });
    await vi.advanceTimersByTimeAsync(200);
    latest().send({ changed: "projects" });
    await vi.advanceTimersByTimeAsync(200);
    expect(read).toHaveBeenCalledTimes(1);
    answers[0]!();
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("leaves a hidden page alone, and reads when the reader is back", async () => {
    const read = vi.fn();
    listen(["projects"], read);
    show("hidden");
    latest().send({ changed: "projects" });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(read).not.toHaveBeenCalled();
    show("visible");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("connects again when the connection drops, and reads what it missed", async () => {
    const read = vi.fn();
    listen(["projects"], read);
    latest().send({ ready: true });
    latest().drop();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeSocket.all).toHaveLength(2);
    expect(read).not.toHaveBeenCalled();
    latest().send({ ready: true });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("waits longer after each failure, and stops while signed out", async () => {
    listen(["projects"], vi.fn());
    for (let n = 0; n < 12; n++) {
      latest().drop();
      await vi.advanceTimersByTimeAsync(60_000);
    }
    const tried = FakeSocket.all.length;
    latest().drop();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(FakeSocket.all).toHaveLength(tried);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(FakeSocket.all).toHaveLength(tried + 1);
    latest().drop(4401);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(FakeSocket.all).toHaveLength(tried + 1);
    show("hidden");
    show("visible");
    expect(FakeSocket.all).toHaveLength(tried + 2);
  });

  it("closes the connection with the last listener", () => {
    const stop = listen(["projects"], vi.fn());
    const other = listen(["recordings"], vi.fn());
    stop();
    expect(latest().closed).toBe(false);
    other();
    expect(latest().closed).toBe(true);
  });
});
