// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryOffer, moreAssistantOffer } from "./offers";
import { UpgradeProvider, useAccountPlan, useUpgrade } from "./upgrade";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

/** A feature deep in an app: its See plans opens the dialog when it can. */
function Feature({ pro = false }: { pro?: boolean }) {
  const upgrade = useUpgrade();
  const plan = useAccountPlan();
  return (
    <>
      <span data-plan={plan ?? "none"} />
      <button
        type="button"
        onClick={() => upgrade?.(pro ? moreAssistantOffer() : memoryOffer())}
      >
        {upgrade ? "See plans" : "No dialog"}
      </button>
    </>
  );
}

async function render(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
}

const button = (label: string) =>
  [...host!.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  )!;
const click = (element: HTMLElement) => act(async () => element.click());

describe("UpgradeProvider", () => {
  it("opens the dialog with the feature's offer and goes to the account with the choice", async () => {
    const onUpgrade = vi.fn();
    await render(
      <UpgradeProvider onUpgrade={onUpgrade}>
        <Feature />
      </UpgradeProvider>,
    );
    expect(host!.querySelector("dialog")).toBeNull();
    await click(button("See plans"));
    expect(host!.querySelector("dialog")?.textContent).toContain(
      "Get assistant memory and more with Plus",
    );
    await click(button("Get Plus"));
    expect(onUpgrade).toHaveBeenCalledWith("/account?plan=plus&interval=month#plan");
    expect(host!.querySelector("dialog")).toBeNull();
  });

  it("offers Pro for more of the assistant", async () => {
    await render(
      <UpgradeProvider onUpgrade={vi.fn()} plan="plus">
        <Feature pro />
      </UpgradeProvider>,
    );
    expect(host!.querySelector("[data-plan]")?.getAttribute("data-plan")).toBe("plus");
    await click(button("See plans"));
    expect(host!.querySelector("dialog")?.textContent).toContain(
      "Pro has 3 credits a month",
    );
  });

  it("closes without going anywhere", async () => {
    const onUpgrade = vi.fn();
    await render(
      <UpgradeProvider onUpgrade={onUpgrade}>
        <Feature />
      </UpgradeProvider>,
    );
    await click(button("See plans"));
    await click(button("Close"));
    expect(host!.querySelector("dialog")).toBeNull();
    expect(onUpgrade).not.toHaveBeenCalled();
  });

  it("has no dialog while signed out or outside a provider", async () => {
    await render(
      <UpgradeProvider onUpgrade={null}>
        <Feature />
      </UpgradeProvider>,
    );
    expect(button("No dialog")).toBeDefined();
    act(() => root?.unmount());
    await render(<Feature />);
    expect(button("No dialog")).toBeDefined();
    expect(host!.querySelector("[data-plan]")?.getAttribute("data-plan")).toBe("none");
  });
});
