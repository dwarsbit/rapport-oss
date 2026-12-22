import { describe, expect, it } from "vitest";
import { storeProductIds, storeProductOf } from "../src/index.js";

describe("store products", () => {
  it("read the plan and period from the end of the id", () => {
    expect(storeProductOf("com.dwarsbit.waypoint.plus.monthly")).toEqual({
      kind: "plan",
      plan: "plus",
      student: false,
      interval: "month",
    });
    expect(storeProductOf("plus_student.yearly")).toEqual({
      kind: "plan",
      plan: "plus",
      student: true,
      interval: "year",
    });
    expect(storeProductOf("com.dwarsbit.binder.pro.yearly")).toMatchObject({
      plan: "pro",
      interval: "year",
    });
    expect(storeProductOf("com.dwarsbit.binder.ai_credit")).toEqual({
      kind: "credit",
      credits: 1,
    });
    expect(storeProductOf("ai_credit")).toEqual({ kind: "credit", credits: 1 });
    expect(storeProductOf("com.dwarsbit.binder.ai_credits_5")).toEqual({
      kind: "credit",
      credits: 5,
    });
    expect(storeProductOf("ai_credits_10")).toEqual({ kind: "credit", credits: 10 });
  });

  it("know nothing of ids we never sell", () => {
    expect(storeProductOf("com.dwarsbit.binder.ultimate.monthly")).toBeNull();
    expect(storeProductOf("plus.weekly")).toBeNull();
    expect(storeProductOf("ai_credits_3")).toBeNull();
    expect(storeProductOf("")).toBeNull();
  });

  it("are named per platform, and read back", () => {
    const ios = storeProductIds("ios", "com.dwarsbit.waypoint");
    expect(ios.plusStudentYearly).toBe("com.dwarsbit.waypoint.plus_student.yearly");
    expect(ios.credit).toBe("com.dwarsbit.waypoint.ai_credit");
    const android = storeProductIds("android", "com.dwarsbit.waypoint");
    expect(android.proMonthly).toBe("pro.monthly");
    expect(android.credit).toBe("ai_credit");
    expect(ios.credits10).toBe("com.dwarsbit.waypoint.ai_credits_10");
    for (const id of [...Object.values(ios), ...Object.values(android)])
      expect(storeProductOf(id)).not.toBeNull();
  });
});
