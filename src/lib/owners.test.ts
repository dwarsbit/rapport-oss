import { describe, expect, it } from "vitest";
import { claimed, isOthers, loadOwners, owned, saveOwners } from "./owners";

const storage = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
};

describe("the account each recording on the phone was made with", () => {
  it("is kept on the phone", () => {
    const phone = storage();
    expect(loadOwners(phone)).toEqual({});
    saveOwners({ "local-1": "ada" }, phone);
    expect(loadOwners(phone)).toEqual({ "local-1": "ada" });
  });

  it("reads nothing from what it can't read", () => {
    const phone = storage();
    phone.setItem("rapport.owners", "[1]");
    expect(loadOwners(phone)).toEqual({});
    phone.setItem("rapport.owners", "{");
    expect(loadOwners(phone)).toEqual({});
    phone.setItem("rapport.owners", '{"local-1":"ada","local-2":3}');
    expect(loadOwners(phone)).toEqual({ "local-1": "ada" });
  });

  it("gives a recording with no account to the one signed in", () => {
    const owners = claimed({}, ["local-1", "local-2"], "ada");
    expect(owners).toEqual({ "local-1": "ada", "local-2": "ada" });
    // Another account signs in: what was there stays with the first.
    const later = claimed(owners, ["local-1", "local-2", "local-3"], "ben");
    expect(later).toEqual({ "local-1": "ada", "local-2": "ada", "local-3": "ben" });
    expect(isOthers(later, "local-1", "ben")).toBe(true);
    expect(isOthers(later, "local-3", "ben")).toBe(false);
    expect(isOthers(later, "local-1", "ada")).toBe(false);
    // One that isn't known yet isn't held back.
    expect(isOthers(later, "local-9", "ben")).toBe(false);
  });

  it("forgets a recording that left the phone, and changes nothing otherwise", () => {
    const owners = { "local-1": "ada", "local-2": "ada" };
    expect(claimed(owners, ["local-2", "local-1"], "ben")).toBe(owners);
    expect(claimed(owners, ["local-2"], "ben")).toEqual({ "local-2": "ada" });
  });

  it("hands a recording to the account that sends it as its own", () => {
    const owners = { "local-1": "ada" };
    expect(owned(owners, "local-1", "ada")).toBe(owners);
    const taken = owned(owners, "local-1", "ben");
    expect(taken).toEqual({ "local-1": "ben" });
    expect(isOthers(taken, "local-1", "ben")).toBe(false);
  });
});
