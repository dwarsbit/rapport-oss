// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountCard, AccountMenu, type AccountMenuProps } from "./AccountMenu";
import {
  formatBytes,
  initialsOf,
  planName,
  upgradeFrom,
  type AccountUsage,
} from "./format";
import { formatNumber, t } from "@scholarkit/i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00.000Z") });
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

const ada = { name: "Ada Lovelace", email: "ada@example.com" };

const free: AccountUsage = {
  plan: "free",
  storage: { usedBytes: 42_500, limitBytes: 100_000_000 },
  compile: { usedPercent: 1, resetsAt: "2026-11-26T00:00:00.000Z" },
  reviewLinks: { count: 1, limit: 1 },
};

async function render(props: Partial<AccountMenuProps> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const all: AccountMenuProps = {
    account: ada,
    onManage: vi.fn(),
    onSignOut: vi.fn(),
    ...props,
  };
  await act(async () => root!.render(<AccountMenu {...all} />));
  return all;
}

const trigger = () => host!.querySelector<HTMLButtonElement>("button")!;
const menu = () => host!.querySelector('[role="menu"]');
const text = () => menu()?.textContent ?? "";
const item = (label: string) =>
  [...host!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
    (i) => i.textContent?.trim() === label,
  );

async function open() {
  await act(async () => trigger().click());
}

describe("AccountMenu", () => {
  it("shows who is signed in, the plan and the usage", async () => {
    const loadUsage = vi.fn(async () => free);
    await render({ loadUsage });
    expect(menu()).toBeNull();
    expect(trigger().textContent).toBe("AL");
    await open();
    expect(loadUsage).toHaveBeenCalledOnce();
    expect(text()).toContain("Ada Lovelace");
    expect(text()).toContain("ada@example.com");
    expect(host!.querySelector(".account-menu-plan")?.textContent).toBe("Free");
    expect(text()).toContain("42.5 KB of 100 MB");
    expect(text()).toContain("1% used");
    expect(text()).toContain("1 of 1 active review link");
  });

  it("fetches the usage again each time it opens", async () => {
    const loadUsage = vi.fn(async () => free);
    await render({ loadUsage });
    await open();
    await open();
    await open();
    expect(loadUsage).toHaveBeenCalledTimes(2);
  });

  it("says when a limit is reached", async () => {
    await render({
      loadUsage: async () => ({
        ...free,
        compile: { usedPercent: 100 },
        storage: { usedBytes: 5e9, limitBytes: 5e9 },
      }),
    });
    await open();
    expect(
      host!.querySelectorAll(".account-menu-meter[data-level=danger]"),
    ).toHaveLength(2);
    expect(text()).toContain("More from midnight UTC");
  });

  it("fills the AI bar with what is used, not with what is left", async () => {
    const withCredits = (monthLeft: number, extra: number) => async () => ({
      ...free,
      plan: "pro",
      assistant: {
        usedPercent: 0,
        resetsAt: "2027-01-01T00:00:00.000Z",
        credits: { perMonth: 3, monthLeft, extra },
      },
    });
    const ai = () =>
      [...host!.querySelectorAll(".account-menu-meter")].find((meter) =>
        meter.textContent!.includes("AI this month"),
      )!;
    const width = () =>
      parseFloat(ai().querySelector<HTMLElement>(".account-menu-fill")!.style.width);
    await render({ plan: "pro", loadUsage: withCredits(2.7, 2) });
    await open();
    expect(ai().textContent).toContain("2.7 of 3 credits left");
    expect(width()).toBeCloseTo(10);
    // Bought credits have no total to fill a bar against.
    expect(text()).toContain("2 left");
    expect(host!.querySelectorAll(".account-menu-fill")).toHaveLength(3);

    act(() => root?.unmount());
    await render({ plan: "pro", loadUsage: withCredits(0, 0) });
    await open();
    expect(width()).toBe(100);
    expect(ai().getAttribute("data-level")).toBe("danger");
    expect(ai().textContent).toContain("Resets on January 1");
  });

  it("turns orange from 80% used and red from 90%, and says when it resets", async () => {
    const used = (percent: number) => async () => ({
      ...free,
      plan: "plus",
      storage: { usedBytes: percent, limitBytes: 100 },
      compile: {
        usedPercent: percent,
        period: "week" as const,
        resetsAt: "2026-12-28T00:00:00.000Z",
      },
      assistant: {
        usedPercent: percent,
        resetsAt: "2027-01-01T00:00:00.000Z",
        credits: { perMonth: 1, monthLeft: (100 - percent) / 100, extra: 0 },
      },
    });
    const levels = () =>
      [...host!.querySelectorAll(".account-menu-meter")].map((meter) =>
        meter.getAttribute("data-level"),
      );
    for (const [percent, level] of [
      [79, null],
      [80, "warning"],
      [89, "warning"],
      [90, "danger"],
      [100, "danger"],
    ] as const) {
      await render({ plan: "plus", loadUsage: used(percent) });
      await open();
      expect(levels()).toEqual([level, level, level]);
      expect(text().includes("Resets")).toBe(level !== null);
      act(() => root?.unmount());
    }
  });

  it("says how long until a limit resets in the last week, else the date", async () => {
    for (const [resetsAt, note] of [
      ["2027-01-01T00:00:00.000Z", "Resets on January 1"],
      ["2026-12-29T12:00:00.000Z", "Resets on December 29"],
      ["2026-12-28T00:00:00.000Z", "Resets in 6 days"],
      ["2026-12-25T12:00:00.000Z", "Resets in 3 days"],
      ["2026-12-23T12:00:00.000Z", "Resets in 1 day"],
      ["2026-12-23T00:00:00.000Z", "Resets in 12 hours"],
      ["2026-12-22T12:20:00.000Z", "Resets in 1 hour"],
    ] as const) {
      await render({
        plan: "plus",
        loadUsage: async () => ({
          ...free,
          compile: { usedPercent: 85, period: "week", resetsAt },
        }),
      });
      await open();
      expect(
        host!.querySelector(".account-menu-meter .account-menu-note")?.textContent,
      ).toBe(note);
      act(() => root?.unmount());
    }
  });

  it("names the plan's compile period and hides what is unlimited", async () => {
    await render({
      loadUsage: async () => ({
        ...free,
        compile: {
          usedPercent: 100,
          period: "month",
          resetsAt: "2027-01-01T00:00:00.000Z",
        },
      }),
    });
    await open();
    expect(text()).toContain("Cloud compile this month");
    expect(text()).toContain("Resets on January 1");
    expect(text()).toContain("1 of 1 active review link");

    act(() => root?.unmount());
    await render({
      plan: "plus",
      loadUsage: async () => ({
        ...free,
        plan: "plus",
        compile: {
          usedPercent: 100,
          period: "week",
          resetsAt: "2026-12-28T00:00:00.000Z",
        },
        reviewLinks: { count: 4, limit: null },
      }),
    });
    await open();
    expect(text()).toContain("Cloud compile this week");
    expect(text()).toContain("Resets in 6 days");
    expect(text()).not.toContain("review link");

    act(() => root?.unmount());
    await render({
      plan: "pro",
      loadUsage: async () => ({
        ...free,
        plan: "pro",
        compile: { usedPercent: 3, period: "day", unlimited: true },
        reviewLinks: { count: 9, limit: null },
      }),
    });
    await open();
    expect(text()).not.toContain("Cloud compile");
    expect(text()).not.toContain("review link");
  });

  it("shows the month's assistant on Plus and Pro only", async () => {
    await render({ loadUsage: async () => free });
    await open();
    expect(text()).not.toContain("Assistant this month");

    act(() => root?.unmount());
    await render({
      plan: "plus",
      loadUsage: async () => ({
        ...free,
        plan: "plus",
        assistant: { usedPercent: 100, resetsAt: "2026-12-01T00:00:00.000Z" },
      }),
    });
    await open();
    expect(text()).toContain("Assistant this month");
    expect(text()).toContain("More from the first of the month");
  });

  it("offers the next plan on Free and Plus, and nothing on Pro", async () => {
    const onUpgrade = vi.fn();
    await render({ plan: "free", onUpgrade });
    await open();
    expect(item("Upgrade to Plus")).toBeTruthy();
    await act(async () => item("Upgrade to Plus")!.click());
    expect(menu()).toBeNull();
    expect(host!.querySelector("dialog")?.textContent).toContain("Get more with Plus");
    const get = [...host!.querySelectorAll("button")].find(
      (b) => b.textContent === "Get Plus",
    )!;
    await act(async () => get.click());
    expect(onUpgrade).toHaveBeenCalledWith("/account?plan=plus&interval=month#plan");
    expect(host!.querySelector("dialog")).toBeNull();

    act(() => root?.unmount());
    await render({ plan: "plus", onUpgrade });
    await open();
    expect(item("Upgrade to Pro")).toBeTruthy();

    act(() => root?.unmount());
    await render({
      plan: "plus",
      onUpgrade,
      loadUsage: async () => ({
        ...free,
        plan: "pro",
        reviewLinks: { count: 9, limit: null },
      }),
    });
    await open();
    expect(text()).not.toContain("review link");
    expect(text()).not.toContain("Upgrade");
    expect(host!.querySelector(".account-menu-plan")?.textContent).toBe("Pro");
  });

  it("has no upgrade row without a way to upgrade", async () => {
    await render({ plan: "free" });
    await open();
    expect(text()).not.toContain("Upgrade");
  });

  it("works without the usage when it can't be fetched", async () => {
    await render({
      plan: "free",
      loadUsage: async () => {
        throw new Error("offline");
      },
    });
    await open();
    expect(text()).toContain("Ada Lovelace");
    expect(host!.querySelector(".account-menu-usage")).toBeNull();
    expect(item("Manage account")).toBeTruthy();
  });

  it("runs the app's own rows, and says why one failed", async () => {
    const run = vi.fn(async () => {
      throw new Error("The server can't be reached.");
    });
    await render({
      note: "This project is only on this computer.",
      actions: [{ label: "Sync this project to your account", icon: null, run }],
    });
    await open();
    expect(text()).toContain("This project is only on this computer.");
    await act(async () => item("Sync this project to your account")!.click());
    expect(run).toHaveBeenCalledOnce();
    expect(menu()).not.toBeNull();
    expect(host!.querySelector('[role="alert"]')?.textContent).toBe(
      "The server can't be reached.",
    );
  });

  it("opens the account page and signs out", async () => {
    const props = await render({ external: true });
    await open();
    expect(item("Manage account")!.querySelector("svg + span + svg")).not.toBeNull();
    await act(async () => item("Manage account")!.click());
    expect(props.onManage).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();
    await open();
    await act(async () => item("Sign out")!.click());
    expect(props.onSignOut).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();
  });

  it("closes on Escape and on a click outside", async () => {
    await render();
    await open();
    await act(async () => {
      menu()!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
    await open();
    await act(async () => {
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    expect(menu()).toBeNull();
  });

  it("moves between the rows with the arrow keys", async () => {
    await render({ plan: "free", onUpgrade: vi.fn() });
    await open();
    const key = (k: string) =>
      act(async () => {
        menu()!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
      });
    await key("ArrowDown");
    expect(document.activeElement).toBe(item("Upgrade to Plus"));
    await key("ArrowDown");
    expect(document.activeElement).toBe(item("Manage account"));
    await key("ArrowUp");
    await key("ArrowUp");
    expect(document.activeElement).toBe(item("Sign out"));
  });

  it("shows the photo, or a person without a name", async () => {
    await render({ account: { ...ada, photo: "data:image/png;base64,AA==" } });
    expect(trigger().querySelector("img")?.getAttribute("src")).toBe(
      "data:image/png;base64,AA==",
    );
    act(() => root?.unmount());
    await render({ account: null });
    expect(trigger().querySelector("svg")).not.toBeNull();
    expect(trigger().title).toBe("Scholarkit account");
  });

  it("marks Buy credits as a link to the browser only when it is one", async () => {
    const props = {
      plan: "plus",
      external: true,
      onUpgrade: vi.fn(),
      loadUsage: async () => ({ ...free, plan: "plus", creditsForSale: true }),
    };
    await render(props);
    await open();
    expect(item("Buy credits")!.querySelectorAll("svg")).toHaveLength(2);

    act(() => root?.unmount());
    await render({ ...props, sellsInApp: true });
    await open();
    expect(item("Buy credits")!.querySelectorAll("svg")).toHaveLength(1);
  });

  it("sits in a row with the name at the foot of a list", async () => {
    await render({ place: "row" });
    expect(trigger().className).toBe("account-menu-row");
    expect(trigger().textContent).toContain("Ada Lovelace");
  });

  it("takes a page's own translator", async () => {
    const translator = {
      t: (message: string, values?: Record<string, unknown>) =>
        message === "Manage account" ? "Account beheren" : t(message, values as never),
      tn: (n: number, one: string, other: string, values?: Record<string, unknown>) =>
        (n === 1 ? one : other)
          .replace("{active}", String(values?.active))
          .replace("{count}", String(n)),
      formatNumber,
    };
    await render({ translator });
    await open();
    expect(item("Account beheren")).toBeTruthy();
  });
});

describe("AccountCard", () => {
  async function card(props: Partial<AccountMenuProps> = {}) {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const all: AccountMenuProps = {
      account: ada,
      onManage: vi.fn(),
      onSignOut: vi.fn(),
      ...props,
    };
    await act(async () => root!.render(<AccountCard {...all} />));
    return all;
  }
  const button = (label: string) =>
    [...host!.querySelectorAll<HTMLButtonElement>("button")].find(
      (b) => b.textContent?.trim() === label,
    );

  it("shows the menu's card in the page, with the usage at once", async () => {
    const loadUsage = vi.fn(async () => free);
    const props = await card({ loadUsage, onUpgrade: vi.fn() });
    expect(loadUsage).toHaveBeenCalledOnce();
    expect(host!.textContent).toContain("Ada Lovelace");
    expect(host!.textContent).toContain("42.5 KB of 100 MB");
    expect(host!.querySelector('[role="menuitem"]')).toBeNull();
    await act(async () => button("Upgrade to Plus")!.click());
    await act(async () => button("Get Plus")!.click());
    expect(props.onUpgrade).toHaveBeenCalledWith(
      "/account?plan=plus&interval=month#plan",
    );
    await act(async () => button("Manage account")!.click());
    expect(props.onManage).toHaveBeenCalledOnce();
    await act(async () => button("Sign out")!.click());
    expect(props.onSignOut).toHaveBeenCalledOnce();
  });

  it("leaves Buy credits to the phone app's own row where the app sells them", async () => {
    const onUpgrade = vi.fn();
    const loadUsage = async () => ({ ...free, plan: "plus", creditsForSale: true });
    await card({ plan: "plus", loadUsage, onUpgrade });
    expect(button("Buy credits")).toBeTruthy();

    act(() => root?.unmount());
    host!.remove();
    await card({ plan: "plus", loadUsage, onUpgrade, sellsInApp: true });
    expect(button("Upgrade to Pro")).toBeTruthy();
    expect(button("Buy credits")).toBeUndefined();
  });

  it("links to the account page to add or change the photo", async () => {
    const props = await card({});
    await act(async () => button("Add a photo")!.click());
    expect(props.onManage).toHaveBeenCalledOnce();
  });

  it("says why signing out failed", async () => {
    await card({
      onSignOut: () => Promise.reject(new Error("Offline")),
    });
    await act(async () => button("Sign out")!.click());
    expect(host!.querySelector('[role="alert"]')?.textContent).toBe("Offline");
  });
});

describe("format", () => {
  const tr = { t, formatNumber };
  it("writes bytes as the plans give them", () => {
    expect(formatBytes(0, tr)).toBe("0 B");
    expect(formatBytes(42_500, tr)).toBe("42.5 KB");
    expect(formatBytes(100_000_000, tr)).toBe("100 MB");
    expect(formatBytes(1_234_000_000, tr)).toBe("1.2 GB");
  });

  it("names the plans, old ones too", () => {
    expect(planName("free", tr)).toBe("Free");
    expect(planName("professional", tr)).toBe("Pro");
    expect(planName("ultimate", tr)).toBe("Ultimate");
  });

  it("upgrades Free to Plus and Plus to Pro", () => {
    expect(upgradeFrom("free")).toBe("plus");
    expect(upgradeFrom("plus")).toBe("pro");
    expect(upgradeFrom("pro")).toBeNull();
    expect(upgradeFrom("student")).toBeNull();
    expect(upgradeFrom(null)).toBeNull();
  });

  it("takes first and last initials", () => {
    expect(initialsOf("Anna de Vries")).toBe("AV");
    expect(initialsOf("Leon van der Grient")).toBe("LG");
    expect(initialsOf("ada")).toBe("A");
  });
});
