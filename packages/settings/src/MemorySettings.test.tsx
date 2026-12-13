// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MemorySettings,
  type MemoryControls,
  type MemorySelectProps,
  type MemoryState,
} from "./MemorySettings";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

const flush = () => act(async () => {});

async function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
  await flush();
  return host;
}

/** A plain select, so the test reads the options and picks one. */
const select = (props: MemorySelectProps) => (
  <select
    id={props.id}
    aria-label={props.label}
    value={props.value}
    disabled={props.disabled}
    onChange={(event) =>
      props.onChange(event.target.value as MemorySelectProps["value"])
    }
  >
    {props.options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);

const state = (over: Partial<MemoryState> = {}): MemoryState => ({
  planAllows: true,
  account: true,
  app: null,
  project: null,
  on: true,
  ...over,
});

function controls(start: MemoryState, project = true) {
  let now = start;
  return {
    project,
    settings: vi.fn(async () => now),
    set: vi.fn(async (which: "app" | "project", value: MemoryState["app"]) => {
      now = { ...now, [which]: value === "follow" ? null : value };
      return now;
    }),
    clear: vi.fn(async () => {}),
  } satisfies MemoryControls;
}

const options = (el: HTMLElement, id: string) =>
  [...el.querySelectorAll<HTMLOptionElement>(`#${id} option`)].map((o) => o.text);

function pick(el: HTMLElement, id: string, value: string) {
  const box = el.querySelector<HTMLSelectElement>(`#${id}`)!;
  act(() => {
    box.value = value;
    box.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const button = (el: HTMLElement, text: string) =>
  [...el.querySelectorAll("button")].find((b) => b.textContent === text)!;

describe("MemorySettings", () => {
  it("shows the app and the project following the account, and changes them", async () => {
    const memory = controls(state());
    const el = await mount(
      <MemorySettings
        memory={memory}
        appName="Cursive"
        projectName="Thesis"
        select={select}
      />,
    );
    expect(el.textContent).toContain("Your account has memory on.");
    expect(el.textContent).toContain("Thesis. Only for you");
    expect(options(el, "memory-app")).toEqual([
      "Same as your account (on)",
      "On",
      "Off",
    ]);
    expect(options(el, "memory-project")).toEqual([
      "Same as Cursive (on)",
      "On",
      "Off",
    ]);
    pick(el, "memory-app", "off");
    await flush();
    expect(memory.set).toHaveBeenCalledWith("app", "off");
    expect(options(el, "memory-project")[0]).toBe("Same as Cursive (off)");
  });

  it("leaves the project out without one, and says binder in Binder", async () => {
    const el = await mount(
      <MemorySettings
        memory={controls(state(), false)}
        appName="Cursive"
        select={select}
      />,
    );
    expect(el.querySelector("#memory-project")).toBeNull();
    act(() => button(el, "Clear…").click());
    expect(
      [...el.querySelectorAll("[role=menuitem]")].map((b) => b.textContent),
    ).toEqual(["About Cursive", "Everything, in all apps"]);
    act(() => root?.unmount());
    const binder = await mount(
      <MemorySettings
        memory={controls(state())}
        appName="Binder"
        binder
        select={select}
      />,
    );
    expect(binder.textContent).toContain("In this binder");
    act(() => button(binder, "Clear…").click());
    expect(binder.textContent).toContain("About this binder");
  });

  it("clears after asking, and says so", async () => {
    const memory = controls(state());
    const el = await mount(
      <MemorySettings memory={memory} appName="Cursive" select={select} />,
    );
    act(() => button(el, "Clear…").click());
    act(() => button(el, "About this project").click());
    expect(el.textContent).toContain(
      "Clear what the assistant remembers about this project?",
    );
    expect(memory.clear).not.toHaveBeenCalled();
    act(() => button(el, "Clear memory").click());
    await flush();
    expect(memory.clear).toHaveBeenCalledWith("project");
    expect(el.textContent).toContain("Memory cleared.");
  });

  it("offers the plans on Free, and still lets you clear", async () => {
    const onPlans = vi.fn();
    const el = await mount(
      <MemorySettings
        memory={controls(state({ planAllows: false, on: false }))}
        appName="Cursive"
        select={select}
        onPlans={onPlans}
      />,
    );
    expect(el.textContent).toContain("Assistant memory comes with Plus and Pro.");
    expect(el.querySelector("#memory-app")).toBeNull();
    act(() => button(el, "See plans").click());
    expect(onPlans).toHaveBeenCalled();
    expect(button(el, "Clear…")).toBeTruthy();
  });
});
