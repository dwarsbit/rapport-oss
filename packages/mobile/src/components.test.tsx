// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiConsentRow, AiConsentSettings, AiConsentSheet } from "./AiConsent";
import { aiAllowed, setAiAllowed, withAiConsent } from "./ai-consent";
import { KeyboardBar, KeyboardButton } from "./KeyboardBar";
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

describe("KeyboardBar", () => {
  it("keeps the focus and the selection in the text when a button is pressed", () => {
    const press = vi.fn();
    mount(
      <KeyboardBar open label="Formatting">
        <KeyboardButton label="Bold" onPress={press}>
          B
        </KeyboardButton>
      </KeyboardBar>,
    );
    const button = document.querySelector<HTMLElement>("[aria-label=Bold]")!;
    const send = (type: string) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true });
      act(() => void button.dispatchEvent(event));
      return event.defaultPrevented;
    };
    // The iPhone moves the focus on mousedown.
    expect(send("mousedown")).toBe(true);
    send("click");
    expect(press).toHaveBeenCalledOnce();
  });

  it("presses once as the finger lifts, and not when it slid off the button", () => {
    const press = vi.fn();
    mount(
      <KeyboardButton label="Bold" onPress={press}>
        B
      </KeyboardButton>,
    );
    const button = document.querySelector<HTMLElement>("[aria-label=Bold]")!;
    const lift = (under: Element) => {
      const at = vi.spyOn(document, "elementFromPoint").mockReturnValue(under);
      const event = new Event("touchend", { bubbles: true, cancelable: true });
      Object.assign(event, { changedTouches: [{ clientX: 5, clientY: 5 }] });
      act(() => void button.dispatchEvent(event));
      at.mockRestore();
      // No click follows a touchend that was stopped.
      expect(event.defaultPrevented).toBe(true);
    };
    lift(button);
    expect(press).toHaveBeenCalledOnce();
    lift(document.body);
    expect(press).toHaveBeenCalledOnce();
  });
});

describe("Sheet", () => {
  it("opens above an app's own dialog", () => {
    const settings = document.createElement("dialog");
    document.body.append(settings);
    settings.showModal();
    const page = mount(
      <Sheet title="Upgrade your plan" onClose={() => {}}>
        <p>Plus or Pro</p>
      </Sheet>,
    );
    settings.remove();
    const layer = page.querySelector<HTMLDialogElement>("dialog.phone-sheet-layer");
    expect(layer?.open).toBe(true);
    expect(layer?.textContent).toContain("Plus or Pro");
  });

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

describe("AiConsentSheet", () => {
  const refused = new Error("refused");
  const button = (label: string) =>
    [...host!.querySelectorAll("button")].find((one) => one.textContent === label)!;
  afterEach(() => setAiAllowed(false));

  it("asks once before a request, and sends it after Allow", async () => {
    const send = vi.fn((text: string) => Promise.resolve(text.length));
    const ask = withAiConsent(send, () => refused);
    const shown = mount(<AiConsentSheet use="sources" openLink={() => {}} />);
    expect(shown.querySelector("[role=dialog]")).toBeNull();
    let answers!: Promise<number[]>;
    act(() => {
      answers = Promise.all([ask("one"), ask("three")]);
    });
    expect(shown.querySelectorAll("[role=dialog]")).toHaveLength(1);
    expect(shown.textContent).toContain("Mistral");
    expect(send).not.toHaveBeenCalled();
    act(() => button("Allow and ask").click());
    expect(await answers).toEqual([3, 5]);
    expect(shown.querySelector("[role=dialog]")).toBeNull();
    expect(await ask("again")).toBe(5);
  });

  it("sends nothing after Not now, and asks again the next time", async () => {
    const send = vi.fn(() => Promise.resolve());
    const ask = withAiConsent(send, () => refused);
    const shown = mount(<AiConsentSheet use="course" openLink={() => {}} />);
    let answer!: Promise<unknown>;
    act(() => {
      answer = ask().catch((error: unknown) => error);
    });
    act(() => button("Not now").click());
    expect(await answer).toBe(refused);
    expect(send).not.toHaveBeenCalled();
    expect(aiAllowed()).toBe(false);
    act(() => {
      answer = ask().catch((error: unknown) => error);
    });
    expect(shown.querySelector("[role=dialog]")).not.toBeNull();
    act(() => button("Not now").click());
    await answer;
  });

  it("says in Settings what goes to Mistral, and stays off until turned on", () => {
    const shown = mount(<AiConsentSettings use="sources" />);
    const toggle = shown.querySelector("[role=switch]")!;
    expect(toggle.getAttribute("aria-label")).toBe("Enable AI assistant");
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(shown.textContent).toContain("Sends your questions to Mistral in the EU");
  });

  it("is turned off again in Settings", () => {
    setAiAllowed(true);
    const shown = mount(<AiConsentRow use="recording" />);
    const toggle = shown.querySelector("[role=switch]") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    act(() => toggle.click());
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(aiAllowed()).toBe(false);
  });
});
