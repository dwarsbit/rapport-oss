// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFaded } from "./fade";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;

function Line({ text, calm }: { text: string; calm: boolean }) {
  return <p data-faded={useFaded(text, calm) || undefined}>{text}</p>;
}

const show = (text: string, calm: boolean) =>
  act(() => root.render(<Line text={text} calm={calm} />));
const faded = () => host.querySelector("p")?.hasAttribute("data-faded");
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe("useFaded", () => {
  it("fades a calm line after a moment, and shows the next one again", () => {
    show("Saving…", false);
    wait(5000);
    expect(faded()).toBe(false);
    show("Saved", true);
    expect(faded()).toBe(false);
    wait(2000);
    expect(faded()).toBe(true);
    show("Saving…", false);
    expect(faded()).toBe(false);
    show("Saved", true);
    expect(faded()).toBe(false);
  });

  it("never fades a line that needs attention", () => {
    show("Saved. Sign in to sync", false);
    wait(10000);
    expect(faded()).toBe(false);
  });
});
