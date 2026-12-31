// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OwnDomain,
  ownDomainHint,
  ownDomainStatus,
  recordHost,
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
  zone: "example.org",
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

  it("says the certificate is being made once both records are found", async () => {
    const start = info();
    const both = info({ records: start.records.map((r) => ({ ...r, found: true })) });
    for (const [domain, chip, line] of [
      [start, "1 of 2 records found", "CertificateAfter both records are found"],
      [both, "Making the certificate", "CertificateMaking it…"],
      // Live before its certificate: still a list of steps, not the card of a working domain.
      [
        { ...both, status: "live", liveAt: new Date().toISOString() },
        "Making the certificate",
        "CertificateMaking it…",
      ],
    ] as const) {
      await mount(
        <OwnDomain
          client={client({ domain, limit: 5, used: 1, available: true })}
          kind="site"
          oldAddress="scholark.it/@sam/notes"
          openPlans={() => {}}
        />,
      );
      expect(host!.querySelector(".own-domain-chip")!.textContent).toBe(chip);
      expect(text()).toContain(line);
      expect(button("Check now")).toBeDefined();
      act(() => root?.unmount());
      host?.remove();
    }
  });

  it("shows a live domain with its certificate as a card", async () => {
    await mount(
      <OwnDomain
        client={client({
          domain: info({
            status: "live",
            secure: true,
            liveAt: "2026-12-15T10:00:00Z",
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
    expect(text()).toContain("Live");
    expect(text()).toContain(
      "Connected Dec 15, 2026. The certificate renews by itself.",
    );
    expect(host!.querySelector(".own-domain-rows")).toBeNull();
  });

  it("connects a domain and shows its records as rows", async () => {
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
    expect(host!.querySelector(".own-domain-name")!.textContent).toBe(
      "course.example.org",
    );
    const heads = [...host!.querySelectorAll("button.own-domain-row-head")];
    // The CNAME first, open because it isn't found; the found TXT record is closed.
    expect(heads.map((head) => head.textContent)).toEqual([
      "CNAME recordNot found yet",
      "TXT recordFound",
    ]);
    expect(heads.map((head) => head.getAttribute("aria-expanded"))).toEqual([
      "true",
      "false",
    ]);
    expect(text()).toContain("k7m2q9wx.d1.scholark.it");
    expect(text()).not.toContain("scholarkit-verify=abc");
    await act(async () => (heads[1] as HTMLButtonElement).click());
    expect(text()).toContain("scholarkit-verify=abc");
    await act(async () => button("Check now").click());
    expect(api.calls).toContain("check");
  });

  it("shows and copies a record's name without the owner's domain", async () => {
    const copied: string[] = [];
    vi.stubGlobal("navigator", {
      clipboard: { writeText: async (value: string) => void copied.push(value) },
    });
    await mount(
      <OwnDomain
        client={client({ domain: info(), limit: 5, used: 1, available: true })}
        kind="site"
        oldAddress="scholark.it/@sam/notes"
        openPlans={() => {}}
      />,
    );
    const name = host!.querySelector<HTMLButtonElement>("button.own-domain-field")!;
    expect(name.textContent).toBe("course.example.org");
    expect(name.querySelector("i")!.textContent).toBe(".example.org");
    await act(async () => name.click());
    expect(copied).toEqual(["course"]);
    vi.unstubAllGlobals();
  });

  it("gives a record's name as providers ask for it", () => {
    expect(recordHost("_scholarkit.course.example.org", "example.org")).toEqual({
      host: "_scholarkit.course",
      rest: ".example.org",
    });
    expect(recordHost("example.org", "example.org")).toEqual({ host: "@", rest: "" });
    expect(recordHost("_scholarkit.example.org", "example.org")).toEqual({
      host: "_scholarkit",
      rest: ".example.org",
    });
    // A server from before the field: the whole name.
    expect(recordHost("course.example.org", undefined)).toEqual({
      host: "course.example.org",
      rest: "",
    });
    // Never part of a label: notexample.org doesn't end in .example.org.
    expect(recordHost("notexample.org", "example.org")).toEqual({
      host: "notexample.org",
      rest: "",
    });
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
    expect(host!.querySelector(".own-domain-chip")!.textContent).toBe("Needs a change");
    expect(text()).toContain("Points to 104.21.4.17");
    expect(text()).toContain("The domain points somewhere else.");
  });

  it("says where a domain stands in a few words", () => {
    const none = info({ records: info().records.map((r) => ({ ...r, found: false })) });
    const both = info({ records: info().records.map((r) => ({ ...r, found: true })) });
    expect(ownDomainStatus(none)).toMatchObject({
      tone: "wait",
      label: "Waiting for records",
      text: "Checked just now",
    });
    expect(ownDomainStatus(info())?.label).toBe("1 of 2 records found");
    expect(ownDomainStatus(info({ pointsTo: "104.21.4.17" }))).toMatchObject({
      tone: "bad",
      label: "Needs a change",
    });
    expect(ownDomainStatus(both)?.label).toBe("Making the certificate");
    expect(ownDomainStatus({ ...both, status: "live" })?.label).toBe(
      "Making the certificate",
    );
    expect(ownDomainStatus({ ...both, status: "live", secure: true })).toBeNull();
    expect(ownDomainStatus(info({ status: "broken" }))).toMatchObject({
      tone: "bad",
      label: "Not reachable",
    });
    expect(ownDomainStatus(info({ status: "parked" }))?.tone).toBe("off");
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
