// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskTray, taskPage, type TaskTrayProps } from "./TaskTray";
import { connectTasks, forgetTasks, holdTask, type TaskInfo } from "./tasks";

const info = (id: string, more: Partial<TaskInfo> = {}): TaskInfo => ({
  id,
  app: "cursive",
  kind: "draft-talk",
  name: "Literature review",
  place: { project: "p1", path: "review.md" },
  state: "running",
  done: 0,
  total: 1,
  problem: null,
  startedAt: "2027-01-01T10:00:00.000Z",
  endedAt: null,
  later: false,
  ...more,
});
const done = (id: string, more: Partial<TaskInfo> = {}) =>
  info(id, { state: "done", done: 1, endedAt: "2027-01-01T11:00:00.000Z", ...more });

let root: Root;
let page: HTMLElement;
let tasks: TaskInfo[];
let disconnect: () => void;
const call = vi.fn((method: string, _path: string) =>
  Promise.resolve(method === "GET" ? { tasks } : undefined),
);

async function render(props: Partial<TaskTrayProps> = {}) {
  await act(async () => {
    disconnect = connectTasks({ call, live: false });
    root.render(<TaskTray app="cursive" {...props} />);
    await Promise.resolve();
  });
  await act(async () => {});
}
const one = (selector: string) => page.querySelector<HTMLElement>(selector);
const press = async (name: string, within: ParentNode = page) => {
  const button = [...within.querySelectorAll("button")].find(
    (el) => el.textContent === name || el.getAttribute("aria-label") === name,
  );
  if (!button) throw new Error(`no button ${name}`);
  await act(async () => {
    button.click();
    await Promise.resolve();
  });
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  tasks = [];
  call.mockClear();
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
    disconnect();
    forgetTasks();
    await Promise.resolve();
  });
  page.remove();
  history.replaceState(null, "", "/");
});

describe("TaskTray", () => {
  it("isn't there without tasks", async () => {
    await render();
    expect(page.textContent).toBe("");
  });

  it("says how much runs, and lists it with how far it is", async () => {
    tasks = [info("a"), info("b", { kind: "citations", done: 9, total: 24 })];
    await render();
    expect(one(".task-tray-pill")!.textContent).toBe("2 running");
    expect(one(".task-tray-card")).toBeNull();
    await press("2 running");
    expect(one("header")!.textContent).toBe("2 running");
    const [talk, check] = page.querySelectorAll("li");
    expect(talk!.textContent).toContain("Drafting a talk from “Literature review”");
    expect(check!.textContent).toContain("9 of 24 done");
    expect(
      check!.querySelector("[role=progressbar]")!.getAttribute("aria-valuenow"),
    ).toBe("9");
    await press("Stop", check!);
    expect(call).toHaveBeenCalledWith("POST", "/api/tasks/b/stop");
  });

  it("brings up a card for what is ready, until the person puts it off", async () => {
    tasks = [done("a"), info("b")];
    await render();
    expect(one(".task-tray-card")!.textContent).toContain("Your talk is ready");
    await press("Later");
    expect(one(".task-tray-card")).toBeNull();
    expect(call).toHaveBeenCalledWith("POST", "/api/tasks/a/later");
    await press("1 running");
    expect(one("header")!.textContent).toBe("1 running, 1 ready");
  });

  it("brings up no card for a task that the page shows itself", async () => {
    tasks = [done("a")];
    const stop = holdTask("a");
    await render();
    expect(one(".task-tray-card")).toBeNull();
    await act(async () => {
      stop();
      await Promise.resolve();
    });
    expect(one(".task-tray-card")).not.toBeNull();
  });

  it("opens a result here, or its own app at the project", async () => {
    tasks = [done("a")];
    const onOpen = vi.fn(() => Promise.resolve(true));
    const openPage = vi.fn();
    await render({ onOpen, openPage });
    await press("Open");
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }));
    expect(openPage).not.toHaveBeenCalled();
    onOpen.mockResolvedValue(false);
    await press("1 ready");
    await press("Open");
    expect(openPage).toHaveBeenCalledWith("/cursive/projects/p1?task=a");
  });

  it("says why a result can't be shown", async () => {
    tasks = [done("a")];
    await render({
      onOpen: () => Promise.reject(new Error("There was no draft in it.")),
    });
    await press("Open");
    expect(one("li")!.textContent).toContain("There was no draft in it.");
  });

  it("opens the task the page was opened for, once the project is there", async () => {
    history.replaceState(null, "", "/projects/p1?task=a&item=2");
    tasks = [done("a", { later: true })];
    const onOpen = vi.fn(() => true);
    await render({ onOpen, ready: false });
    expect(onOpen).not.toHaveBeenCalled();
    expect(location.search).toBe("?item=2");
    await act(async () => {
      root.render(<TaskTray app="cursive" onOpen={onOpen} />);
      await Promise.resolve();
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("says why a task failed, and tries it again", async () => {
    tasks = [
      info("a", {
        state: "failed",
        endedAt: "2027-01-01T11:00:00.000Z",
        problem: { code: "assistant_used_up", message: "…" },
      }),
    ];
    await render();
    const card = one(".task-tray-card")!;
    expect(card.textContent).toContain("Couldn't draft the talk");
    expect(card.textContent).toContain("You've used this month's AI credits.");
    await press("Try again");
    expect(call).toHaveBeenCalledWith("POST", "/api/tasks/a/again");
  });

  it("doesn't offer to open work that is on one computer only", async () => {
    tasks = [done("a", { place: { device: "d1", path: "review.md" } })];
    await render({ app: "binder" });
    const card = one(".task-tray-card")!;
    expect(card.textContent).toContain(
      "Open it in Cursive, on the computer where you started it.",
    );
    expect(card.querySelector("[data-main]")).toBeNull();
  });

  it("knows where each app opens a result", () => {
    expect(taskPage(info("a"))).toBe("/cursive/projects/p1?task=a");
    expect(taskPage(info("a", { app: "primer", place: {} }))).toBe("/primer/?task=a");
    expect(taskPage(info("a", { app: "rapport", place: { path: "r1" } }))).toBe(
      "/rapport/recordings/r1",
    );
    expect(taskPage(info("a", { place: {} }))).toBeNull();
  });
});
