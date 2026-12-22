// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckBox, Chips, Switch } from "./Parts";
import { AnswerFoot, SharedActions } from "./Report";
import { Sheet } from "./Sheet";
import { TabBar } from "./TabBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}

describe("TabBar", () => {
  const tabs = [
    { id: "today" as const, label: "Today", icon: <svg /> },
    { id: "deadlines" as const, label: "Deadlines", icon: <svg />, badge: 3 },
    { id: "tracker" as const, label: "Tracker", icon: <svg />, badge: 0 },
  ];

  it("marks the open tab, shows counts above 0 and picks a tab", () => {
    const onSelect = vi.fn();
    const shown = mount(
      <TabBar tabs={tabs} active="today" onSelect={onSelect} label="Views" />,
    );
    const buttons = [...shown.querySelectorAll("button")];
    expect(buttons.map((button) => button.getAttribute("aria-current"))).toEqual([
      "page",
      null,
      null,
    ]);
    expect([...shown.querySelectorAll("em")].map((em) => em.textContent)).toEqual([
      "3",
    ]);
    act(() => buttons[1]!.click());
    expect(onSelect).toHaveBeenCalledWith("deadlines");
  });
});

describe("Sheet", () => {
  it("is a labelled dialog that closes on Cancel, the scrim and Escape", () => {
    const onClose = vi.fn();
    const shown = mount(
      <Sheet title="Add a deadline" onClose={onClose}>
        <input />
      </Sheet>,
    );
    const dialog = shown.querySelector("[role=dialog]")!;
    const heading = shown.querySelector(
      `#${CSS.escape(dialog.getAttribute("aria-labelledby")!)}`,
    );
    expect(heading?.textContent).toBe("Add a deadline");
    expect(document.activeElement).toBe(dialog);

    act(() => shown.querySelector<HTMLButtonElement>(".phone-link")!.click());
    act(() => shown.querySelector<HTMLElement>(".phone-scrim")!.click());
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

describe("CheckBox", () => {
  it("is a checkbox that ticks without opening its row", () => {
    const onChange = vi.fn();
    const onRow = vi.fn();
    const shown = mount(
      <div onClick={onRow}>
        <CheckBox
          checked={false}
          label="Mark Problem set 5 as done"
          onChange={onChange}
        />
      </div>,
    );
    const box = shown.querySelector("[role=checkbox]")!;
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(box.getAttribute("aria-label")).toBe("Mark Problem set 5 as done");
    act(() => (box as HTMLElement).click());
    expect(onChange).toHaveBeenCalledOnce();
    expect(onRow).not.toHaveBeenCalled();
  });
});

describe("Switch", () => {
  it("is a labelled switch that turns the other way", () => {
    const onChange = vi.fn();
    const shown = mount(
      <Switch checked label="Send over mobile data" onChange={onChange} />,
    );
    const button = shown.querySelector("[role=switch]") as HTMLElement;
    expect(button.getAttribute("aria-checked")).toBe("true");
    expect(button.getAttribute("aria-label")).toBe("Send over mobile data");
    act(() => button.click());
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe("Chips", () => {
  it("presses the chosen chip and chooses another", () => {
    const onChoose = vi.fn();
    const shown = mount(
      <Chips
        label="Courses"
        chosen="all"
        onChoose={onChoose}
        chips={[
          { id: "all", label: "All courses" },
          { id: "qm", label: "Quantum mechanics", dot: "blue" },
        ]}
      />,
    );
    const buttons = [...shown.querySelectorAll("button")];
    expect(buttons.map((button) => button.getAttribute("aria-pressed"))).toEqual([
      "true",
      "false",
    ]);
    act(() => buttons[1].click());
    expect(onChoose).toHaveBeenCalledWith("qm");
  });
});

describe("Purchase sheets", () => {
  const store = {
    platform: "ios" as const,
    prices: async () => ({}),
    buy: async () => null,
    restore: async () => [],
    manageAddress: () => "",
  };
  const price = (label: string) => ({ label, micros: null });

  it("sells credit packs of 1, 5 or 10", async () => {
    const { CreditsSheet } = await import("./Purchases");
    const onBuy = vi.fn(async () => true);
    const page = mount(
      <CreditsSheet
        prices={{
          credit: price("€9.00"),
          credits5: price("€45.00"),
          credits10: price("€90.00"),
        }}
        store={store}
        canBuy
        onBuy={onBuy}
        onClose={() => {}}
      />,
    );
    const radios = [...page.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(radios.map((one) => one.textContent)).toEqual([
      "1 credit",
      "5 credits",
      "10 credits",
    ]);
    act(() => radios[1]!.click());
    const buy = [...page.querySelectorAll("button")].find((one) =>
      one.textContent?.startsWith("Buy"),
    )!;
    expect(buy.textContent).toBe("Buy 5 credits for €45.00");
    await act(async () => buy.click());
    expect(onBuy).toHaveBeenCalledWith("credits5");
  });

  it("warns that deleting the account doesn't cancel a store plan", async () => {
    const { DeleteSheet } = await import("./Purchases");
    const page = mount(
      <DeleteSheet
        billing={
          {
            enabled: true,
            studentPrice: true,
            studentEmail: true,
            plan: "plus",
            grant: null,
            subscription: {
              status: "active",
              interval: "month",
              plan: "plus",
              student: false,
              renewsAt: null,
              endsAt: null,
              trialEndsAt: null,
              source: "apple",
              app: "binder",
            },
          } as never
        }
        store={store}
        onManage={() => {}}
        onDelete={() => {}}
        onClose={() => {}}
      />,
    );
    expect(page.textContent).toContain("Cancel Plus first");
    expect(page.textContent).toContain("Apple keeps billing your subscription");
  });
});

/** A button in the page, sheets included, by its words. */
const pressed = (label: string) => {
  const found = [...document.querySelectorAll("button")].findLast(
    (b) => b.textContent === label,
  );
  if (!found) throw new Error(`No button "${label}"`);
  return found;
};
const press = (label: string) => act(async () => pressed(label).click());

describe("AnswerFoot", () => {
  it("reports an answer with its question, once a reason is chosen", async () => {
    const report = vi
      .fn()
      .mockRejectedValueOnce(new Error("No connection."))
      .mockResolvedValue(undefined);
    mount(
      <AnswerFoot app="binder" question="Why?" answer="Because." server={{ report }} />,
    );
    await press("Report");
    expect(pressed("Send report").disabled).toBe(true);
    const wrong = document.querySelector<HTMLInputElement>('input[value="wrong"]')!;
    act(() => wrong.click());
    await press("Send report");
    // It says what went wrong, and what was chosen is still there.
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "No connection.",
    );
    expect(wrong.checked).toBe(true);
    await press("Send report");
    expect(report).toHaveBeenLastCalledWith({
      about: "answer",
      app: "binder",
      reason: "wrong",
      details: "",
      question: "Why?",
      answer: "Because.",
    });
    expect(document.querySelector('[role="status"]')?.textContent).toContain("Thanks");
    await press("Close");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("SharedActions", () => {
  const words = {
    leave: "Leave this binder",
    leaveTitle: "Leave “Thesis”?",
    leaveText: "It goes.",
    report: "Report this binder",
  };

  it("asks before leaving", async () => {
    const leave = vi.fn().mockResolvedValue(undefined);
    mount(
      <SharedActions shared={{ by: "Sam", leave, report: vi.fn() }} words={words} />,
    );
    expect(document.body.textContent).toContain("Shared by Sam");
    await press("Leave this binder");
    expect(leave).not.toHaveBeenCalled();
    await press("Leave this binder");
    expect(leave).toHaveBeenCalledOnce();
  });

  it("offers only the report where a team shares it", () => {
    mount(<SharedActions shared={{ by: "Sam", report: vi.fn() }} words={words} />);
    expect(document.body.textContent).not.toContain("Leave this binder");
    expect(document.body.textContent).toContain("Report this binder");
  });
});
