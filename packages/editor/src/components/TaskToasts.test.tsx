// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { taskFailed, TaskToasts, useTasks, type Tasks } from "./TaskToasts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let tasks: Tasks;
const opened = vi.fn<(found: number) => void>();

function App() {
  const made = useTasks();
  useEffect(() => {
    tasks = made;
  });
  return <TaskToasts tasks={made} />;
}
const text = () => document.body.textContent ?? "";
const click = (name: string) =>
  act(async () =>
    [...document.querySelectorAll("button")]
      .find((one) => (one.getAttribute("aria-label") ?? one.textContent) === name)!
      .click(),
  );
const start = (run: () => Promise<number>) =>
  act(async () =>
    tasks.start({
      title: "Reading guide.pdf",
      run,
      done: (found) => ({
        title: `Found ${found}`,
        action: { label: "Review", onSelect: () => opened(found) },
      }),
      failed: (error) => taskFailed("Couldn't read guide.pdf", error),
    }),
  );

beforeEach(async () => {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<App />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  opened.mockReset();
});

describe("long work in a toast", () => {
  it("says what it does, and opens what came of it", async () => {
    let end = (_: number) => {};
    await start(() => new Promise((resolve) => (end = resolve)));
    expect(text()).toContain("Reading guide.pdf");
    await act(async () => end(3));
    expect(text()).toContain("Found 3");
    expect(opened).not.toHaveBeenCalled();
    await click("Review");
    expect(opened).toHaveBeenCalledWith(3);
    expect(document.querySelector(".task-toast")).toBeNull();
  });

  it("says why it failed, and tries again", async () => {
    const run = vi
      .fn<() => Promise<number>>()
      .mockRejectedValueOnce(new Error("This took too long."))
      .mockResolvedValueOnce(2);
    await start(run);
    expect(text()).toContain("Couldn't read guide.pdf");
    expect(text()).toContain("This took too long.");
    await click("Try again");
    expect(text()).toContain("Found 2");
    expect(document.querySelectorAll(".task-toast")).toHaveLength(1);
  });

  it("stays away once it was stopped", async () => {
    let end = (_: number) => {};
    await start(() => new Promise((resolve) => (end = resolve)));
    await click("Stop");
    await act(async () => end(3));
    expect(document.querySelector(".task-toast")).toBeNull();
  });
});
