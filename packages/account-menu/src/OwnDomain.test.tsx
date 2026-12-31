// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OwnDomain,
  ownDomainHint,
  type OwnDomainClient,
  type OwnDomainInfo,
  type OwnDomainState,
} from "./OwnDomain";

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

const info = (over: Partial<OwnDomainInfo> = {}): OwnDomainInfo => ({
  domain: "course.example.org",
  url: "https://course.example.org/",
  status: "pending",
  records: [
    {
      type: "TXT",
      name: "_scholarkit.course.example.org",
      value: "scholarkit-verify=abc",
      found: true,
    },
    {
      type: "CNAME",
      name: "course.example.org",
      value: "k7m2q9wx.d1.scholark.it",
      found: false,
    },
  ],
  pointsTo: null,
  redirect: true,
  secure: false,
  checkedAt: new Date().toISOString(),
  nextCheckAt: null,
  liveAt: null,
  removeAt: null,
  ...over,
});

function client(start: OwnDomainState): OwnDomainClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    get: async () => start,
    connect: async (domain, redirect) => {
      calls.push(`connect ${domain} ${redirect}`);
      return { ...start, domain: info({ domain }), used: 1 };
    },
    update: async (redirect) => {
      calls.push(`update ${redirect}`);
      return start;
    },
    check: async () => {
      calls.push("check");
      return start;
    },
    remove: async () => {
      calls.push("remove");
    },
  };
}

const text = () => host!.textContent ?? "";
const button = (label: string) =>
  [...host!.querySelectorAll("button")].find((b) => b.textContent === label)!;

describe("own domain", () => {
  it("shows nothing where the server has no own domains", async () => {
    await mount(
      <OwnDomain
        client={client({ domain: null, limit: 5, used: 0, available: false })}
        kind="site"
        oldAddress="scholark.it/@sam/notes"
        openPlans={() => {}}
      />,
    );
    expect(text()).toBe("");
  });

  it("says when it couldn't load, and tries again", async () => {
    const works = client({ domain: null, limit: 5, used: 0, available: true });
    let down = true;
    await mount(
      <OwnDomain
        client={{
          ...works,
          get: () =>
            down ? Promise.reject(new TypeError("Failed to fetch")) : works.get(),
        }}
        kind="page"
        oldAddress="scholark.it/@sam"
        openPlans={() => {}}
      />,
    );
    expect(host!.querySelector('[role="alert"]')!.textContent).toBe(
      "Something went wrong. Try again.",
    );
    down = false;
    await act(async () => button("Try again").click());
    expect(button("Add a domain").disabled).toBe(false);
    expect(host!.querySelector('[role="alert"]')).toBeNull();
  });

  it("locks the part below Pro and points to the plans", async () => {
    const openPlans = vi.fn();
    await mount(
      <OwnDomain
        client={client({ domain: null, limit: 0, used: 0, available: true })}
        kind="site"
        oldAddress="scholark.it/@sam/notes"
        openPlans={openPlans}
      />,
    );
    expect(button("Add a domain").disabled).toBe(true);
    expect(text()).toContain("Pro has up to 5 own domains");
    await act(async () => button("See plans").click());
    expect(openPlans).toHaveBeenCalled();
  });

  it("says the certificate is on its way once both records are found", async () => {
    const start = info();
    const both = info({ records: start.records.map((r) => ({ ...r, found: true })) });
    for (const [domain, line] of [
      [start, "Certificate · after both records are found"],
      [both, "Certificate · we're setting it up. This can take a few minutes."],
    ] as const) {
      await mount(
        <OwnDomain
          client={client({ domain, limit: 5, used: 1, available: true })}
          kind="site"
          oldAddress="scholark.it/@sam/notes"
          openPlans={() => {}}
        />,
      );
      expect(text()).toContain(line);
      act(() => root?.unmount());
      host?.remove();
    }
  });

  it("connects a domain and shows its records and checks", async () => {
    const api = client({ domain: null, limit: 5, used: 0, available: true });
    await mount(
      <OwnDomain
        client={api}
        kind="site"
        oldAddress="scholark.it/@sam/notes"
        openPlans={() => {}}
      />,
    );
    await act(async () => button("Add a domain").click());
    const input = host!.querySelector("input")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      set.call(input, "course.example.org");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("Continue").click());
    expect(api.calls).toEqual(["connect course.example.org true"]);
    expect(text()).toContain("Connect course.example.org");
    expect(text()).toContain("_scholarkit.course.example.org");
    expect(text()).toContain("TXT record · found. The domain is yours.");
    expect(text()).toContain("CNAME record · not found yet");
    await act(async () => button("Check now").click());
    expect(api.calls).toContain("check");
  });

  it("says where a CNAME points instead", async () => {
    await mount(
      <OwnDomain
        client={client({
          domain: info({ pointsTo: "104.21.4.17" }),
          limit: 5,
          used: 1,
          available: true,
        })}
        kind="site"
        oldAddress="scholark.it/@sam/notes"
        openPlans={() => {}}
      />,
    );
    expect(text()).toContain("points to 104.21.4.17");
    expect(text()).toContain("The domain points somewhere else.");
  });

  it("shows a broken domain with the day it goes", async () => {
    await mount(
      <OwnDomain
        client={client({
          domain: info({
            status: "broken",
            liveAt: "2026-12-15T10:00:00Z",
            removeAt: "2026-12-27T10:00:00Z",
          }),
          limit: 5,
          used: 1,
          available: true,
        })}
        kind="site"
        oldAddress="scholark.it/@sam/notes"
        openPlans={() => {}}
      />,
    );
    expect(text()).toContain("Not reachable");
    expect(text()).toContain(
      "visitors go to scholark.it/@sam/notes. On Dec 27, 2026 we disconnect the domain.",
    );
  });

  it("gives the address a hint while a domain stands in for it", () => {
    expect(ownDomainHint(info({ status: "live" }))).toBe(
      "Visitors to this address go to course.example.org.",
    );
    expect(ownDomainHint(info({ status: "live", redirect: false }))).toBe(
      "The site is also at course.example.org.",
    );
    expect(ownDomainHint(info())).toBeNull();
  });
});
