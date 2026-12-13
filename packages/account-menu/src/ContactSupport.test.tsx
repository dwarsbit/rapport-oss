// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountMenu } from "./AccountMenu";
import {
  ContactSupportDialog,
  detailsLine,
  HelpMenu,
  SupportProvider,
  systemDetails,
  type ContactSupportProps,
} from "./ContactSupport";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
});

async function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
}

const props = (over: Partial<ContactSupportProps> = {}): ContactSupportProps => ({
  app: "cursive",
  account: { email: "sam@uni.nl" },
  plan: "plus",
  details: {
    version: "0.12.0",
    platform: "web",
    browser: "Firefox 147",
    os: "macOS 15.2",
  },
  send: vi.fn(async () => {}),
  onClose: vi.fn(),
  ...over,
});

const text = () => host!.textContent ?? "";
const button = (label: string) =>
  [...host!.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  )!;
const type = (element: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(element) as object,
      "value",
    )!.set!;
    setter.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = () =>
  act(async () => {
    host!
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });

describe("detailsLine", () => {
  it("says the app, where it runs, the system and, signed in, the plan and account", () => {
    const p = props();
    expect(detailsLine(p.app, p.details, p.account, p.plan)).toBe(
      "Cursive 0.12.0 · browser: Firefox 147 · macOS 15.2 · Plus plan · account sam@uni.nl",
    );
    expect(
      detailsLine(
        "binder",
        { version: "0.12.0", platform: "desktop", os: "Windows 11" },
        null,
        null,
      ),
    ).toBe("Binder 0.12.0 · desktop app · Windows 11");
  });
});

describe("systemDetails", () => {
  it("reads the system and browser from the user agent", () => {
    expect(
      systemDetails(
        "0.12.0",
        "web",
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:147.0) Gecko/20100101 Firefox/147.0",
      ),
    ).toEqual({
      version: "0.12.0",
      platform: "web",
      os: "macOS",
      browser: "Firefox 147",
    });
    expect(
      systemDetails(
        "0.12.0",
        "web",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      ),
    ).toEqual({
      version: "0.12.0",
      platform: "web",
      os: "Windows",
      browser: "Edge 131",
    });
    expect(
      systemDetails(
        "0.12.0",
        "web",
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
      ).browser,
    ).toBe("Safari 18");
    // The desktop app's window is a browser engine too; it says nothing about it.
    expect(
      systemDetails(
        "0.12.0",
        "desktop",
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15",
      ),
    ).toEqual({ version: "0.12.0", platform: "desktop", os: "Linux" });
  });
});

describe("ContactSupportDialog", () => {
  it("sends the message with the details, and says a copy went out", async () => {
    const p = props();
    await mount(<ContactSupportDialog {...p} />);
    expect(host!.querySelector('input[type="email"]')).toBeNull();
    expect(text()).toContain("We reply to sam@uni.nl.");
    await type(host!.querySelector("textarea")!, "  The PDF doesn't update.  ");
    await submit();
    expect(p.send).toHaveBeenCalledWith({
      topic: "question",
      message: "The PDF doesn't update.",
      app: "cursive",
      details: p.details,
    });
    expect(text()).toContain("Message sent");
    expect(text()).toContain("We've emailed a copy to sam@uni.nl.");
  });

  it("asks for an address when nobody is signed in, and can leave the details out", async () => {
    const p = props({ account: null, plan: null });
    await mount(<ContactSupportDialog {...p} />);
    await type(host!.querySelector('input[type="email"]')!, "alan@example.com");
    await type(host!.querySelector("textarea")!, "Hello");
    await act(async () =>
      host!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click(),
    );
    expect(text()).not.toContain("Cursive 0.12.0");
    await submit();
    expect(p.send).toHaveBeenCalledWith(
      expect.objectContaining({ email: "alan@example.com", details: null }),
    );
    expect(text()).toContain("We'll reply to alan@example.com.");
  });

  it("keeps the message and shows why it couldn't be sent", async () => {
    const p = props({
      send: vi.fn(async () => {
        throw new Error("You've sent several messages in the last hour.");
      }),
    });
    await mount(<ContactSupportDialog {...p} />);
    await type(host!.querySelector("textarea")!, "Hello");
    await submit();
    expect(host!.querySelector('[role="alert"]')?.textContent).toContain(
      "several messages",
    );
    expect(host!.querySelector("textarea")!.value).toBe("Hello");
  });
});

describe("HelpMenu and the account menu", () => {
  it("open Contact support from the provider", async () => {
    const openLink = vi.fn();
    const setup = props();
    await mount(
      <SupportProvider
        app={setup.app}
        account={setup.account}
        plan={setup.plan}
        details={setup.details}
        send={setup.send}
      >
        <HelpMenu
          guide={{
            label: "Cursive on scholarkit.app",
            url: "https://scholarkit.app/cursive",
          }}
          openLink={openLink}
        />
        <AccountMenu
          account={{ name: "Sam Rivera", email: "sam@uni.nl" }}
          onManage={() => {}}
          onSignOut={() => {}}
        />
      </SupportProvider>,
    );
    await act(async () => button("Help").click());
    const guide = host!.querySelector<HTMLAnchorElement>(".help-menu-pop a")!;
    await act(async () => guide.click());
    expect(openLink).toHaveBeenCalledWith("https://scholarkit.app/cursive");

    await act(async () => button("Help").click());
    await act(async () => button("Contact support…").click());
    expect(host!.querySelector("dialog")).not.toBeNull();
    await act(async () => button("Cancel").click());
    expect(host!.querySelector("dialog")).toBeNull();

    await act(async () =>
      host!.querySelector<HTMLButtonElement>(".account-menu-trigger")!.click(),
    );
    await act(async () => button("Contact support…").click());
    expect(host!.querySelector("dialog")).not.toBeNull();
  });

  it("leave the row out of the account menu without a provider", async () => {
    await mount(
      <AccountMenu
        account={{ name: "Sam Rivera", email: "sam@uni.nl" }}
        onManage={() => {}}
        onSignOut={() => {}}
      />,
    );
    await act(async () =>
      host!.querySelector<HTMLButtonElement>(".account-menu-trigger")!.click(),
    );
    expect(text()).toContain("Manage account");
    expect(text()).not.toContain("Contact support");
  });
});
