import { describe, expect, it, vi } from "vitest";
import { phoneStore, yearlySaving, type IapPlugin } from "./store";

const ios = {
  plusMonthly: "com.dwarsbit.waypoint.plus.monthly",
  plusYearly: "com.dwarsbit.waypoint.plus.yearly",
  plusStudentMonthly: "com.dwarsbit.waypoint.plus_student.monthly",
  plusStudentYearly: "com.dwarsbit.waypoint.plus_student.yearly",
  proMonthly: "com.dwarsbit.waypoint.pro.monthly",
  proYearly: "com.dwarsbit.waypoint.pro.yearly",
  credit: "com.dwarsbit.waypoint.ai_credit",
  credits5: "com.dwarsbit.waypoint.ai_credits_5",
  credits10: "com.dwarsbit.waypoint.ai_credits_10",
};
const android = {
  plusMonthly: "plus.monthly",
  plusYearly: "plus.yearly",
  plusStudentMonthly: "plus_student.monthly",
  plusStudentYearly: "plus_student.yearly",
  proMonthly: "pro.monthly",
  proYearly: "pro.yearly",
  credit: "ai_credit",
  credits5: "ai_credits_5",
  credits10: "ai_credits_10",
};

function plugin(overrides: Partial<IapPlugin> = {}): IapPlugin {
  return {
    getProducts: vi.fn(async (ids: string[]) => ({
      products: ids.map((productId) => ({
        productId,
        formattedPrice: productId.includes("yearly") ? "€119.00" : "€12.00",
        priceAmountMicros: productId.includes("yearly") ? 119_000_000 : 12_000_000,
        subscriptionOfferDetails: ["monthly", "yearly"].map((basePlanId) => ({
          offerToken: `${productId}-${basePlanId}`,
          basePlanId,
          pricingPhases: [
            {
              formattedPrice: basePlanId === "yearly" ? "€119.00" : "€12.00",
              priceAmountMicros: basePlanId === "yearly" ? 119_000_000 : 12_000_000,
            },
          ],
        })),
      })),
    })),
    purchase: vi.fn(async (productId: string) => ({
      productId,
      purchaseToken: "2000000123",
      purchaseState: 0,
    })),
    restorePurchases: vi.fn(async () => ({ purchases: [] })),
    ...overrides,
  };
}

describe("phoneStore", () => {
  it("reads Apple's prices per product, credit packs included", async () => {
    const store = phoneStore("ios", plugin());
    const prices = await store.prices(ios);
    expect(prices.plusYearly).toEqual({ label: "€119.00", micros: 119_000_000 });
    expect(prices.credits10?.label).toBe("€12.00");
    expect(yearlySaving(prices.plusMonthly, prices.plusYearly)).toBe(17);
  });

  it("reads Google's base plans and buys with their offer token and the account token", async () => {
    const iap = plugin();
    const store = phoneStore("android", iap);
    const prices = await store.prices(android);
    expect(prices.proYearly).toMatchObject({
      label: "€119.00",
      offerToken: "pro-yearly",
    });
    expect(iap.getProducts).toHaveBeenCalledWith(
      ["plus", "plus_student", "pro"],
      "subs",
    );
    const bought = await store.buy(
      "pro.yearly",
      "plan",
      "token-uuid",
      prices.proYearly,
    );
    expect(iap.purchase).toHaveBeenCalledWith("pro", "subs", {
      obfuscatedAccountId: "token-uuid",
      offerToken: "pro-yearly",
    });
    expect(bought).toEqual({ productId: "pro", token: "2000000123", pending: false });
  });

  it("replaces a running Google plan, so nobody pays for two", async () => {
    const iap = plugin({
      restorePurchases: vi.fn(async () => ({
        purchases: [{ productId: "plus", purchaseToken: "old", purchaseState: 0 }],
      })),
    });
    await phoneStore("android", iap).buy("pro.monthly", "plan", "t", {
      label: "",
      micros: null,
      offerToken: "o",
    });
    expect(iap.purchase).toHaveBeenCalledWith("pro", "subs", {
      obfuscatedAccountId: "t",
      offerToken: "o",
      oldPurchaseToken: "old",
      subscriptionReplacementMode: 1,
    });
  });

  it("passes Apple the account token, and reads a closed sheet as no purchase", async () => {
    const iap = plugin({
      purchase: vi.fn(async () => {
        throw "Purchase cancelled by user";
      }),
    });
    const store = phoneStore("ios", iap);
    expect(await store.buy(ios.credits5, "credit", "token-uuid")).toBeNull();
    expect(iap.purchase).toHaveBeenCalledWith(ios.credits5, "inapp", {
      appAccountToken: "token-uuid",
    });
    await expect(
      phoneStore(
        "ios",
        plugin({ purchase: vi.fn(async () => Promise.reject("Purchase failed")) }),
      ).buy(ios.credit, "credit", "t"),
    ).rejects.toThrow(/Nothing was charged/);
  });

  it("links each store's own subscriptions page", () => {
    expect(phoneStore("ios", plugin()).manageAddress("com.dwarsbit.waypoint")).toBe(
      "https://apps.apple.com/account/subscriptions",
    );
    expect(
      phoneStore("android", plugin()).manageAddress(
        "com.dwarsbit.waypoint",
        "plus.monthly",
      ),
    ).toBe(
      "https://play.google.com/store/account/subscriptions?sku=plus&package=com.dwarsbit.waypoint",
    );
  });
});
