// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateField, monthPage } from "./DateField";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

function show(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

const click = (element: Element | null | undefined) =>
  act(() => {
    (element as HTMLElement).click();
  });
const press = (key: string) =>
  act(() => {
    document
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
const days = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="grid"] button')].filter(
    (button) => !button.classList.contains("text-muted-foreground"),
  );

describe("monthPage", () => {
  it("shows six weeks from the Monday on or before the 1st", () => {
    const page = monthPage(2026, 11);
    expect(page).toHaveLength(42);
    expect(page[0]!.getDate()).toBe(30);
    expect(page[0]!.getMonth()).toBe(10);
    expect(page[1]!.getDate()).toBe(1);
  });
});

describe("DateField", () => {
  it("shows the day in words and picks another from the month", () => {
    const onChange = vi.fn();
    const field = show(<DateField value="2026-12-09" onChange={onChange} />);
    const trigger = field.querySelector("button")!;
    expect(trigger.textContent).toBe("Dec 9, 2026");
    click(trigger);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "December 2026",
    );
    click(days().find((button) => button.textContent === "14"));
    expect(onChange).toHaveBeenCalledWith("2026-12-14");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("leaves its icon out where the field's name has one", () => {
    const field = show(<DateField value="2026-12-09" onChange={vi.fn()} />);
    expect(field.querySelector("svg")).not.toBeNull();
    act(() =>
      root!.render(<DateField value="2026-12-09" icon={false} onChange={vi.fn()} />),
    );
    expect(field.querySelector("svg")).toBeNull();
    click(field.querySelector("button"));
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("moves with the arrows and picks with Enter", () => {
    const onChange = vi.fn();
    const field = show(<DateField value="2026-12-09" onChange={onChange} />);
    click(field.querySelector("button"));
    press("ArrowDown");
    press("ArrowRight");
    press("Enter");
    expect(onChange).toHaveBeenCalledWith("2026-12-17");
  });

  it("leaves days outside min and max alone, and clears when it may", () => {
    const onChange = vi.fn();
    const field = show(
      <DateField
        value="2026-12-09"
        min="2026-12-05"
        max="2026-12-20"
        clearable
        onChange={onChange}
      />,
    );
    click(field.querySelector("button"));
    const day = (text: string) => days().find((button) => button.textContent === text)!;
    expect(day("4").disabled).toBe(true);
    expect(day("21").disabled).toBe(true);
    expect(day("5").disabled).toBe(false);
    click(
      [...document.querySelectorAll("button")].find(
        (button) => button.textContent === "No date",
      ),
    );
    expect(onChange).toHaveBeenCalledWith("");
  });
});
