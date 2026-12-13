// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { planPath, readPlanChoice } from "./plans";
import { UpgradeDialog, type UpgradeDialogProps } from "./UpgradeDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

async function render(props: Partial<UpgradeDialogProps> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const all: UpgradeDialogProps = {
    plan: "plus",
    onChoose: vi.fn(),
    onClose: vi.fn(),
    ...props,
  };
  await act(async () => root!.render(<UpgradeDialog {...all} />));
  return all;
}

const dialog = () => host!.querySelector("dialog")!;
const text = () => dialog().textContent ?? "";
const button = (label: string) =>
  [...host!.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  )!;
const click = (element: HTMLElement) => act(async () => element.click());

describe("UpgradeDialog", () => {
  it("names the feature, the plan and its monthly price first", async () => {
    await render({
      feature: "Practice",
      sentence: "Practice asks from your notes.",
      highlight: "Practice in Primer, from your notes and readings",
      replaces: "study",
    });
    expect(dialog().open).toBe(true);
    expect(text()).toContain("Get Practice and more with Plus");
    expect(text()).toContain("Practice asks from your notes.");
    expect(text()).toContain("€12 /month");
    const lines = [...dialog().querySelectorAll("li")].map((li) => li.textContent);
    expect(lines).toEqual([
      "Practice in Primer, from your notes and readings",
      "The assistant on our model, in every app",
      "Paper search by title or author, in every app",
      "Share a project with up to 2 people",
    ]);
  });

  it("chooses yearly and the student price on Plus", async () => {
    const props = await render();
    await click(button("Yearly · 2 months free"));
    expect(text()).toContain("€119 /year");
    const student = dialog().querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(student.parentElement?.textContent).toBe("I'm a student: €59 a year");
    await click(student);
    expect(text()).toContain("€59 /year");
    await click(button("Get Plus"));
    expect(props.onChoose).toHaveBeenCalledWith({
      plan: "plus",
      interval: "year",
      student: true,
    });
  });

  it("has no student price on Pro", async () => {
    const props = await render({ plan: "pro" });
    expect(text()).toContain("Get more with Pro");
    expect(text()).toContain("€29 /month");
    expect(dialog().querySelector('input[type="checkbox"]')).toBeNull();
    await click(button("Get Pro"));
    expect(props.onChoose).toHaveBeenCalledWith({
      plan: "pro",
      interval: "month",
      student: false,
    });
  });

  it("takes a title of its own and links to the pricing page", async () => {
    await render({ plan: "pro", feature: "Assistant", title: "Pro has 4× more" });
    expect(dialog().querySelector("h2")?.textContent).toBe("Pro has 4× more");
    expect(dialog().querySelector("a")?.getAttribute("href")).toBe(
      "https://scholarkit.app/pricing",
    );
  });

  it("closes with the close button", async () => {
    const props = await render();
    await click(button("Close"));
    expect(props.onClose).toHaveBeenCalledOnce();
  });
});

describe("planPath and readPlanChoice", () => {
  it("puts the choice in the account page's address", () => {
    expect(planPath()).toBe("/account#plan");
    expect(planPath({ plan: "plus", interval: "year", student: true })).toBe(
      "/account?plan=plus&interval=year&student=1#plan",
    );
    expect(planPath({ plan: "pro", interval: "month", student: true })).toBe(
      "/account?plan=pro&interval=month#plan",
    );
  });

  it("reads it back and leaves out what it doesn't know", () => {
    expect(readPlanChoice({ plan: "plus", interval: "year", student: "1" })).toEqual({
      plan: "plus",
      interval: "year",
      student: true,
    });
    expect(readPlanChoice({ plan: "pro", student: "1" })).toEqual({ plan: "pro" });
    expect(readPlanChoice({ plan: "ultimate", interval: ["year"] })).toEqual({});
  });
});
