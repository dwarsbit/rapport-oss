// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberWritten, useGrowthGoal } from "./activation";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const reach = vi.fn();

function Counter({ count }: { count: number | null }) {
  useGrowthGoal(count, 5, reach);
  return null;
}

const show = (count: number | null) =>
  act(() => root.render(<Counter count={count} />));

beforeEach(() => {
  reach.mockClear();
  root = createRoot(document.createElement("div"));
});

afterEach(() => {
  act(() => root.unmount());
  localStorage.clear();
});

describe("useGrowthGoal", () => {
  it("calls once the count climbs to the goal", async () => {
    await show(null);
    await show(3);
    await show(4);
    expect(reach).not.toHaveBeenCalled();
    await show(5);
    await show(6);
    expect(reach).toHaveBeenCalledTimes(1);
  });

  it("leaves out what was there when it opened", async () => {
    await show(20);
    await show(20);
    expect(reach).not.toHaveBeenCalled();
    await show(21);
    expect(reach).toHaveBeenCalledTimes(1);
  });

  it("leaves a count that only goes down", async () => {
    await show(8);
    await show(6);
    expect(reach).not.toHaveBeenCalled();
  });
});

describe("rememberWritten", () => {
  it("counts the places per app, each once", () => {
    expect(rememberWritten("cursive", "a/Intro.md")).toBe(1);
    expect(rememberWritten("cursive", "a/Intro.md")).toBe(1);
    expect(rememberWritten("cursive", "b/Intro.md")).toBe(2);
    expect(rememberWritten("binder", "a/Intro.md")).toBe(1);
  });
});
