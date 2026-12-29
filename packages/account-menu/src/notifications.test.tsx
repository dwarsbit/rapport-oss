// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationBell, whenText } from "./NotificationBell";
import {
  connectNotifications,
  currentNotifications,
  fileNotification,
  forgetNotifications,
  setOpenProject,
  setSystemNotifier,
  type NotificationInfo,
} from "./notifications";
import { TaskTray } from "./TaskTray";

let root: Root;
let page: HTMLElement;
const render = (node: ReactNode) => act(() => root.render(node));
/** The elements whose own text is exactly this. */
const texts = (text: string) =>
  [...page.querySelectorAll<HTMLElement>("*")].filter(
    (el) => el.children.length === 0 && el.textContent === text,
  );
const button = (name: string) =>
  [...page.querySelectorAll("button")].find(
    (el) => el.textContent === name || el.getAttribute("aria-label") === name,
  );
const press = async (target: string | HTMLElement) => {
  const el = typeof target === "string" ? button(target) : target;
  if (!el) throw new Error(`no button ${String(target)}`);
  await act(async () => {
    el.click();
    await Promise.resolve();
  });
};

const info = (id: string, more: Partial<NotificationInfo> = {}): NotificationInfo => ({
  id,
  group: "sharing",
  kind: "removed",
  app: "polemic",
  title: `Notification ${id}`,
  detail: "Polemic",
  quote: null,
  page: `/polemic/projects/${id}`,
  invite: null,
  read: false,
  quiet: false,
  at: "2027-01-04T09:00:00.000Z",
  ...more,
});

let answer: { notifications: NotificationInfo[]; unread: number; more: boolean };
let earlier: NotificationInfo[] = [];
const call = vi.fn((method: string, path: string, json?: object) => {
  if (method === "GET" && path.startsWith("/api/notifications?"))
    return Promise.resolve(
      path.includes("before=")
        ? { notifications: earlier, unread: answer.unread, more: false }
        : answer,
    );
  if (path.includes("/answer"))
    return (json as { accept: boolean }).accept
      ? Promise.resolve(info("invite", { invite: "accepted", read: true }))
      : Promise.reject(new Error("This invite has expired or was canceled"));
  return Promise.resolve(undefined);
});
const stops: (() => void)[] = [];
const connect = async () => {
  stops.push(connectNotifications({ call, live: false }));
  await act(async () => {});
};
/** What the server has now reaches the page, as after a signal. */
const arrive = async (next: NotificationInfo[]) => {
  answer = {
    notifications: next,
    unread: next.filter((n) => !n.read).length,
    more: false,
  };
  await act(() => vi.advanceTimersByTimeAsync(60_000));
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  vi.useFakeTimers({ now: new Date("2027-01-04T09:10:00.000Z") });
  call.mockClear();
  earlier = [];
  answer = { notifications: [], unread: 0, more: false };
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  for (const stop of stops.splice(0)) stop();
  forgetNotifications();
  vi.useRealTimers();
});

describe("the bell", () => {
  it("shows nothing until the server answered", async () => {
    await render(<NotificationBell />);
    expect(page.innerHTML).toBe("");
  });

  it("asks in the app's language, and says how many are unread", async () => {
    answer = {
      notifications: [info("a"), info("b", { read: true })],
      unread: 1,
      more: false,
    };
    await render(<NotificationBell />);
    await connect();
    expect(call).toHaveBeenCalledWith("GET", "/api/notifications?language=en");
    await press("Notifications, 1 unread");
    expect(texts("Notification a")).toHaveLength(1);
    expect(texts("10 min")).toHaveLength(2);
    expect(page.querySelectorAll("li")).toHaveLength(2);
  });

  it("opens what a notification is about, and marks it read", async () => {
    answer = { notifications: [info("a")], unread: 1, more: false };
    const openPage = vi.fn();
    await render(
      <>
        <NotificationBell />
        <TaskTray app="cursive" openPage={openPage} />
      </>,
    );
    await connect();
    await press("Notifications, 1 unread");
    await press(texts("Notification a")[0]!.closest("button")!);
    expect(openPage).toHaveBeenCalledWith("/polemic/projects/a");
    expect(call).toHaveBeenCalledWith("POST", "/api/notifications/read", {
      ids: ["a"],
    });
    expect(currentNotifications().unread).toBe(0);
    expect(button("Notifications")).toBeDefined();
  });

  it("marks everything read at once", async () => {
    answer = { notifications: [info("a"), info("b")], unread: 2, more: false };
    await render(<NotificationBell />);
    await connect();
    await press("Notifications, 2 unread");
    await press("Mark all as read");
    expect(call).toHaveBeenCalledWith("POST", "/api/notifications/read", {});
    expect(currentNotifications().notifications.every((one) => one.read)).toBe(true);
  });

  it("answers an invite in its row, and says why when it couldn't", async () => {
    answer = {
      notifications: [info("invite", { invite: "open", page: null })],
      unread: 1,
      more: false,
    };
    await render(<NotificationBell />);
    await connect();
    await press("Notifications, 1 unread");
    await press("Decline");
    expect(page.querySelector('[role="alert"]')!.textContent).toBe(
      "This invite has expired or was canceled",
    );
    await press("Accept");
    expect(call).toHaveBeenCalledWith(
      "POST",
      "/api/notifications/invite/answer?language=en",
      { accept: true },
    );
    expect(texts("Polemic · You accepted")).toHaveLength(1);
    expect(button("Accept")).toBeUndefined();
  });

  it("loads earlier ones under the list", async () => {
    answer = { notifications: [info("a")], unread: 1, more: true };
    earlier = [info("old", { read: true, at: "2026-12-01T09:00:00.000Z" })];
    await render(<NotificationBell />);
    await connect();
    await press("Notifications, 1 unread");
    await press("Show earlier");
    expect(texts("Notification old")).toHaveLength(1);
    expect(texts("Dec 1")).toHaveLength(1);
    expect(button("Show earlier")).toBeUndefined();
  });
});

describe("the card for a new notification", () => {
  it("comes up for what arrives while the app is open, not for what was there", async () => {
    answer = { notifications: [info("old")], unread: 1, more: false };
    await render(<TaskTray app="cursive" />);
    await connect();
    expect(texts("Notification old")).toHaveLength(0);
    await arrive([info("new", { quote: "Add the source." }), info("old")]);
    expect(texts("Notification new")).toHaveLength(1);
    expect(texts("“Add the source.”")).toHaveLength(1);
    // Later puts it away; it stays unread under the bell.
    await press("Later");
    expect(texts("Notification new")).toHaveLength(0);
    expect(currentNotifications().unread).toBe(2);
    await arrive([info("new"), info("old")]);
    expect(texts("Notification new")).toHaveLength(0);
  });

  it("stays away for quiet ones and for what is read elsewhere", async () => {
    await render(<TaskTray app="cursive" />);
    await connect();
    await arrive([info("news", { quiet: true }), info("seen", { read: true })]);
    expect(texts("Notification news")).toHaveLength(0);
    expect(texts("Notification seen")).toHaveLength(0);
  });

  it("stays away for the project that is open here, and files what the app finds in it", async () => {
    await render(<TaskTray app="cursive" />);
    await connect();
    // Nothing is open, so there is nowhere to file it.
    fileNotification({ kind: "calendar_changed", key: "a" });
    expect(call).not.toHaveBeenCalledWith(
      "POST",
      "/api/notifications/file",
      expect.anything(),
    );
    setOpenProject("p1");
    await arrive([info("here", { project: "p1" }), info("there", { project: "p2" })]);
    expect(texts("Notification here")).toHaveLength(0);
    expect(texts("Notification there")).toHaveLength(1);
    expect(currentNotifications().unread).toBe(2);
    fileNotification({ kind: "calendar_changed", key: "a", added: 2 });
    expect(call).toHaveBeenCalledWith("POST", "/api/notifications/file", {
      kind: "calendar_changed",
      key: "a",
      added: 2,
      project: "p1",
    });
  });

  it("has the computer say what arrives while the window is in the background", async () => {
    const show = vi.fn();
    const focus = vi.spyOn(document, "hasFocus");
    stops.push(setSystemNotifier(show));
    answer = { notifications: [info("old")], unread: 1, more: false };
    await connect();
    focus.mockReturnValue(true);
    await arrive([info("seen"), info("old")]);
    focus.mockReturnValue(false);
    await arrive([
      info("new", { detail: "Polemic · Can edit" }),
      info("news", { quiet: true }),
      info("seen"),
      info("old"),
    ]);
    await arrive([info("new"), info("seen"), info("old")]);
    // Not what was there, what came while the person looked, or what is quiet; and once.
    expect(show.mock.calls).toEqual([["Notification new", "Polemic · Can edit"]]);
    focus.mockRestore();
  });

  it("keeps an accepted invite's card, to open what was joined", async () => {
    const openPage = vi.fn();
    await render(<TaskTray app="cursive" openPage={openPage} />);
    await connect();
    await arrive([info("invite", { invite: "open", page: null })]);
    await press("Accept");
    expect(texts("Notification invite")).toHaveLength(1);
    expect(button("Accept")).toBeUndefined();
    await press("Open");
    expect(openPage).toHaveBeenCalledWith("/polemic/projects/invite");
    expect(texts("Notification invite")).toHaveLength(0);
  });

  it("opens the page and marks it read", async () => {
    const openPage = vi.fn();
    await render(<TaskTray app="cursive" openPage={openPage} />);
    await connect();
    await arrive([info("new")]);
    await press("Open");
    expect(openPage).toHaveBeenCalledWith("/polemic/projects/new");
    expect(call).toHaveBeenCalledWith("POST", "/api/notifications/read", {
      ids: ["new"],
    });
    expect(texts("Notification new")).toHaveLength(0);
  });
});

describe("whenText", () => {
  const now = new Date("2027-01-06T15:00:00").getTime();
  const at = (value: string) =>
    whenText(
      new Date(value).toISOString(),
      now,
      { t: (m, v) => m.replace("{count}", String(v?.count)) },
      "en",
    );
  it("is short", () => {
    expect(at("2027-01-06T14:59:40")).toBe("Now");
    expect(at("2027-01-06T14:50:00")).toBe("10 min");
    expect(at("2027-01-06T09:00:00")).toBe("9:00 AM");
    expect(at("2027-01-04T09:00:00")).toBe("Mon");
    expect(at("2026-11-18T09:00:00")).toBe("Nov 18");
  });
});
