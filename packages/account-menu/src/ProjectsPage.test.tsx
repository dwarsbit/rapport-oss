// @vitest-environment happy-dom
import { closeContextMenu, ContextMenuHost } from "@scholarkit/menu";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectsPage, type ProjectsClient } from "./ProjectsPage";
import type { ListedProject } from "./projects";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const own: ListedProject = {
  id: "p1",
  name: "Strange loops",
  role: "owner",
  owner: { id: "me", name: "Robin" },
  source: "online",
  updatedAt: "2020-01-02T10:00:00.000Z",
};
const shared: ListedProject = {
  ...own,
  id: "p2",
  name: "Seminar",
  role: "editor",
  owner: { id: "other", name: "Mira" },
  updatedAt: new Date().toISOString(),
};

// The page's signals from the server, without a server.
const signals = vi.hoisted(() => ({ read: () => Promise.resolve() }));
vi.mock("./signals", () => ({
  useAccountChanges: (_changes: unknown, read: () => Promise<void>) => {
    signals.read = read;
  },
}));

let root: Root;
let host: HTMLElement;
let list: ListedProject[];
const onOpen = vi.fn();
const client = {
  projects: vi.fn<ProjectsClient["projects"]>(),
  renameProject: vi.fn<ProjectsClient["renameProject"]>(),
  deleteProject: vi.fn<ProjectsClient["deleteProject"]>(),
  removeMember: vi.fn<ProjectsClient["removeMember"]>(),
};

beforeEach(() => {
  list = [own, shared];
  client.projects.mockImplementation(async () => list);
  client.renameProject.mockResolvedValue(undefined);
  client.deleteProject.mockResolvedValue(undefined);
  client.removeMember.mockResolvedValue(undefined);
});

afterEach(() => {
  act(() => {
    closeContextMenu();
    root.unmount();
  });
  host.remove();
  vi.clearAllMocks();
});

async function render() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <>
        <ProjectsPage
          appName="Cursive"
          kind="project"
          client={client}
          userId="me"
          mark={<i />}
          hrefOf={(id) => `/projects/${id}`}
          onOpen={onOpen}
          start={<p>First project</p>}
          dialog={(close) => (
            <button type="button" onClick={close}>
              The form
            </button>
          )}
        />
        <ContextMenuHost />
      </>,
    ),
  );
}

const names = () => [...host.querySelectorAll("li a")].map((a) => a.textContent);
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
  )!;
const click = (element: HTMLElement) => act(async () => element.click());
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
      input,
      value,
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("ProjectsPage", () => {
  it("lists the app's projects by when they were last edited", async () => {
    await render();
    expect([...host.querySelectorAll("h2")].map((h) => h.textContent)).toEqual([
      "Today",
      "Older",
    ]);
    expect(names()).toEqual(["Seminar", "Strange loops"]);
    expect(host.textContent).toContain("Shared by Mira · Editor");
    expect(host.textContent).toContain("Made in your browser");
    expect(document.title).toBe("Projects · Cursive");
  });

  it("opens a project in place, and leaves a click for a new tab to the browser", async () => {
    await render();
    const link = host.querySelector<HTMLAnchorElement>("li a")!;
    expect(link.getAttribute("href")).toBe("/projects/p2");
    link.addEventListener("click", (event) => event.preventDefault());
    await act(async () =>
      link.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }),
      ),
    );
    expect(onOpen).not.toHaveBeenCalled();
    await click(link);
    expect(onOpen).toHaveBeenCalledWith("p2");
  });

  it("searches by name", async () => {
    await render();
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    await type(input, "loops");
    expect(names()).toEqual(["Strange loops"]);
    await type(input, "nothing");
    expect(host.textContent).toContain("No projects match “nothing”.");
  });

  it("opens the form from New project", async () => {
    await render();
    await click(button("New project"));
    await click(button("The form"));
    expect(button("The form")).toBeUndefined();
  });

  it("gives an account with nothing yet the form itself", async () => {
    list = [];
    await render();
    expect(host.textContent).toBe("First project");
  });

  it("says so when the list can't be read, and still makes new ones", async () => {
    client.projects.mockRejectedValue(new Error("offline"));
    await render();
    expect(host.querySelector('[role="alert"]')!.textContent).toBe(
      "Your projects couldn’t be loaded. Reload the page to try again.",
    );
    expect(button("New project")).toBeDefined();
  });

  it("renames your own project", async () => {
    await render();
    await click(button("More actions for Strange loops"));
    await click(button("Rename…"));
    await type(host.querySelector<HTMLInputElement>("dialog input")!, " Loops ");
    list = [{ ...own, name: "Loops" }, shared];
    await click(button("Rename"));
    expect(client.renameProject).toHaveBeenCalledWith("p1", "Loops");
    expect(names()).toEqual(["Seminar", "Loops"]);
    expect(host.querySelector("dialog")).toBeNull();
  });

  it("deletes your own project, also when it is gone already", async () => {
    client.deleteProject.mockRejectedValue(
      Object.assign(new Error("Gone"), { status: 404 }),
    );
    await render();
    await click(button("More actions for Strange loops"));
    await click(button("Delete…"));
    list = [shared];
    await click(button("Delete"));
    expect(client.deleteProject).toHaveBeenCalledWith("p1");
    expect(names()).toEqual(["Seminar"]);
  });

  it("leaves a project someone shared, and says when that failed", async () => {
    client.removeMember.mockRejectedValueOnce(new Error("offline"));
    await render();
    await click(button("More actions for Seminar"));
    expect(button("Delete…")).toBeUndefined();
    await click(button("Leave…"));
    await click(button("Leave"));
    expect(host.querySelector("dialog")!.textContent).toContain(
      "Couldn't leave. Try again.",
    );
    list = [own];
    await click(button("Leave"));
    expect(client.removeMember).toHaveBeenLastCalledWith("p2", "me");
    expect(names()).toEqual(["Strange loops"]);
  });

  it("shows a project made elsewhere, and keeps the list when it can't be read", async () => {
    list = [own];
    await render();
    list = [own, shared];
    await act(() => signals.read());
    expect(names()).toEqual(["Seminar", "Strange loops"]);
    client.projects.mockRejectedValue(new Error("offline"));
    await act(() => signals.read().catch(() => {}));
    expect(names()).toEqual(["Seminar", "Strange loops"]);
  });

  it("keeps the form for the first project once the reader has begun with it", async () => {
    list = [];
    await render();
    await click(host.querySelector("p")!);
    list = [shared];
    await act(() => signals.read());
    expect(host.textContent).toBe("First project");
  });

  it("shows a first project made elsewhere while the form is untouched", async () => {
    list = [];
    await render();
    list = [shared];
    await act(() => signals.read());
    expect(names()).toEqual(["Seminar"]);
  });
});
