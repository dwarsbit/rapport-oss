import { describe, expect, it } from "vitest";
import {
  accountPage,
  dashboardPage,
  fromPhone,
  isFromPhone,
  projectPage,
  signInPage,
  unavailablePage,
  webAddress,
  webDomain,
  webOrigin,
  pageAddress,
} from "./addresses";

describe("web addresses", () => {
  it("finds the domain from any of our hosts", () => {
    expect(webDomain("https://binder.scholarkit.app/projects/a")).toEqual({
      protocol: "https:",
      domain: "scholarkit.app",
      port: "",
    });
    expect(webDomain("http://api.scholarkit.localhost:8080/")).toEqual({
      protocol: "http:",
      domain: "scholarkit.localhost",
      port: "8080",
    });
  });

  it("leaves other hosts alone", () => {
    expect(webDomain("http://localhost:1440/")).toBeNull();
    expect(webDomain("https://scholarkit.app/")).toBeNull();
    expect(webDomain("https://stats.scholarkit.app/")).toBeNull();
    expect(webDomain("tauri://localhost/")).toBeNull();
    expect(webDomain("not an address")).toBeNull();
    expect(webOrigin("account", "http://localhost:1440/")).toBeNull();
  });

  it("builds every part's address from one host", () => {
    const from = "https://polemic.scholarkit.app/projects/x";
    expect(accountPage("/account#plan", from)).toBe(
      "https://account.scholarkit.app/account#plan",
    );
    expect(dashboardPage(from)).toBe("https://app.scholarkit.app/");
    expect(projectPage("binder", "a b", from)).toBe(
      "https://binder.scholarkit.app/projects/a%20b",
    );
    expect(projectPage("waypoint", undefined, from)).toBe(
      "https://waypoint.scholarkit.app/projects",
    );
    expect(
      webAddress("api", "/api/me", "http://cursive.scholarkit.localhost:8080/"),
    ).toBe("http://api.scholarkit.localhost:8080/api/me");
  });

  it("signs in and comes back", () => {
    expect(
      signInPage(
        "https://binder.scholarkit.app/projects/a",
        "https://binder.scholarkit.app/",
      ),
    ).toBe(
      "https://account.scholarkit.app/sign-in?next=https%3A%2F%2Fbinder.scholarkit.app%2Fprojects%2Fa",
    );
  });

  it("sends a project that won't open to the account's page for it", () => {
    expect(
      unavailablePage("binder", "a b", "https://binder.scholarkit.app/projects/a%20b"),
    ).toBe("https://account.scholarkit.app/unavailable?app=binder&id=a%20b");
  });

  it("stays on the page's own origin off our hosts", () => {
    expect(accountPage("/account", "http://localhost:1440/")).toBe("/account");
    expect(signInPage(undefined, "http://localhost:1440/")).toBe("/sign-in");
  });

  it("places a page by its path", () => {
    const from = "https://cursive.scholarkit.app/projects/x";
    expect(pageAddress("/binder/projects/a?item=n.md", from)).toBe(
      "https://binder.scholarkit.app/projects/a?item=n.md",
    );
    expect(pageAddress("/cursive/projects/b?page=p.md", from)).toBe(
      "https://cursive.scholarkit.app/projects/b?page=p.md",
    );
    expect(pageAddress("/binder", from)).toBe("https://binder.scholarkit.app/");
    expect(pageAddress("/logic/", from)).toBe("https://logic.scholarkit.app/");
    expect(pageAddress("/formula/", from)).toBe("https://formula.scholarkit.app/");
    expect(pageAddress("/chart/", from)).toBe("https://chart.scholarkit.app/");
    expect(pageAddress("/molecule/", from)).toBe("https://molecule.scholarkit.app/");
    expect(pageAddress("/", "https://logic.scholarkit.app/")).toBe(
      "https://app.scholarkit.app/",
    );
    expect(pageAddress("/courses/a/students?new", from)).toBe(
      "https://app.scholarkit.app/courses/a/students?new",
    );
    expect(pageAddress("/account#plan", from)).toBe(
      "https://account.scholarkit.app/account#plan",
    );
    expect(pageAddress("/", from)).toBe("https://app.scholarkit.app/");
    expect(pageAddress("https://elsewhere.test/x", from)).toBe(
      "https://elsewhere.test/x",
    );
  });

  it("marks the account page a phone app opens", () => {
    expect(fromPhone("/account")).toBe("/account?from=phone");
    expect(fromPhone("/account?confirm=delete")).toBe(
      "/account?confirm=delete&from=phone",
    );
    expect(fromPhone("/account#teams")).toBe("/account?from=phone#teams");
    expect(fromPhone("/binder/projects/a")).toBe("/binder/projects/a");
    expect(pageAddress(fromPhone("/account"), "https://api.scholarkit.app")).toBe(
      "https://account.scholarkit.app/account?from=phone",
    );
    expect(isFromPhone({ from: "phone" })).toBe(true);
    expect(isFromPhone({})).toBe(false);
  });

  it("places a page from a desktop app's server", () => {
    expect(pageAddress("/account", "https://api.scholarkit.app")).toBe(
      "https://account.scholarkit.app/account",
    );
    // A build from before the hosts split names app.scholarkit.app.
    expect(pageAddress("/binder/projects/a", "https://app.scholarkit.app/")).toBe(
      "https://binder.scholarkit.app/projects/a",
    );
    // A server of someone's own keeps every page on itself.
    expect(pageAddress("/account", "https://writing.example.org/")).toBe(
      "https://writing.example.org/account",
    );
  });
});
