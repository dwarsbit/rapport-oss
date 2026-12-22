// Buying plans and AI credits in the phone apps, through the App Store or Google Play, as the
// stores require. The store sells; the server decides: after each purchase the app hands the
// server the store's id for it, and the server reads it again from Apple or Google
// (docs/services.md, In-app purchases). Nothing here trusts what the store sheet answered.
//
// The store side is tauri-plugin-iap (MIT): StoreKit 2 on iOS, Play Billing on Android.

import type {
  BillingResponse,
  StoreApp,
  StoreOfferResponse,
  StorePlatform,
  StorePurchaseResponse,
} from "@scholarkit/contracts";
import { AccountServer, type Transport } from "@scholarkit/editor/lib/account";
import { t } from "@scholarkit/i18n";

/** The store products an app may sell, by name: plusMonthly, credit and so on. */
export type ProductName = keyof StoreOfferResponse["products"];

/** The credit packs, of 1, 5 and 10 credits: the stores sell one product at a time. */
export const CREDIT_PACKS: ProductName[] = ["credit", "credits5", "credits10"];

/** A product's price as the store shows it, in the person's own currency. */
export interface StorePrice {
  /** "€12.00", formatted by the store. */
  label: string;
  /** The price in millionths, to work out the yearly saving; null when the store leaves it out. */
  micros: number | null;
  /** Google's offer token for a subscription's base plan. */
  offerToken?: string;
}

/** What a finished store purchase gives the server to read again. */
export interface StorePurchase {
  /** The store's product id: Apple's full id, Google's subscription or product id. */
  productId: string;
  /** Apple's transaction id, or Google's purchase token. */
  token: string;
  /** Google: waiting on a payment that isn't made yet (cash, a bank transfer). */
  pending?: boolean;
}

/** The phone's store. */
export interface PhoneStore {
  platform: StorePlatform;
  /** The prices of the app's products; those the store doesn't know are left out. */
  prices(
    products: StoreOfferResponse["products"],
  ): Promise<Partial<Record<ProductName, StorePrice>>>;
  /** Opens the store's purchase sheet. Null when the person cancelled it. */
  buy(
    productId: string,
    kind: "plan" | "credit",
    accountToken: string,
    price?: StorePrice,
  ): Promise<StorePurchase | null>;
  /** The purchases this Apple or Google account still holds, to give them to the server again. */
  restore(): Promise<StorePurchase[]>;
  /** The store's own page for the person's subscriptions. */
  manageAddress(bundleId: string, productId?: string): string;
}

/** The server's side of store purchases, signed in with the phone app's token. */
export class StoreServer extends AccountServer {
  constructor(
    send: Transport,
    readonly storeApp: StoreApp,
  ) {
    // The project app only matters for listing projects, which this client doesn't do.
    super(
      send,
      storeApp === "binder" || storeApp === "cursive" ? storeApp : "waypoint",
    );
  }

  /** GET /api/billing: the plan and who bills it. */
  billing(): Promise<BillingResponse> {
    return this.call<BillingResponse>("GET", "/api/billing");
  }

  /** GET /api/billing/store: what this app may sell, its product ids and the account's token. */
  offer(platform: StorePlatform): Promise<StoreOfferResponse> {
    return this.call<StoreOfferResponse>(
      "GET",
      `/api/billing/store?app=${this.storeApp}&platform=${platform}`,
    );
  }

  /** Hands the server a finished purchase, which it reads again from the store. */
  purchased(
    platform: StorePlatform,
    purchase: StorePurchase,
  ): Promise<StorePurchaseResponse> {
    return platform === "ios"
      ? this.call<StorePurchaseResponse>("POST", "/api/billing/apple/transaction", {
          json: { app: this.storeApp, transactionId: purchase.token },
        })
      : this.call<StorePurchaseResponse>("POST", "/api/billing/google/purchase", {
          json: {
            app: this.storeApp,
            productId: purchase.productId,
            purchaseToken: purchase.token,
          },
        });
  }
}

/** The plugin's calls, so tests can stand in for the store. */
export interface IapPlugin {
  getProducts(
    ids: string[],
    type: "subs" | "inapp",
  ): Promise<{
    products: Array<{
      productId: string;
      formattedPrice?: string;
      priceAmountMicros?: number;
      subscriptionOfferDetails?: Array<{
        offerToken: string;
        basePlanId: string;
        offerId?: string;
        pricingPhases: Array<{ formattedPrice: string; priceAmountMicros: number }>;
      }>;
    }>;
  }>;
  purchase(
    id: string,
    type: "subs" | "inapp",
    options: {
      appAccountToken?: string;
      obfuscatedAccountId?: string;
      offerToken?: string;
      oldPurchaseToken?: string;
      subscriptionReplacementMode?: number;
    },
  ): Promise<{ productId: string; purchaseToken: string; purchaseState: number }>;
  restorePurchases(type: "subs" | "inapp"): Promise<{
    purchases: Array<{
      productId: string;
      purchaseToken: string;
      purchaseState: number;
    }>;
  }>;
}

/** The plugin's answer when the person closes the store sheet. */
const CANCELLED = /cancel/i;
const PENDING = 2;
/** Google's replacement mode: the new plan starts now, with what is left of the old one credited. */
const WITH_TIME_PRORATION = 1;

/**
 * The phone's store through tauri-plugin-iap. Google sells a subscription per plan with a base
 * plan per period ("plus" with "monthly"), which the server names "plus.monthly"; Apple has one
 * product per plan and period.
 */
export function phoneStore(platform: StorePlatform, plugin: IapPlugin): PhoneStore {
  const names = (products: StoreOfferResponse["products"]) =>
    Object.entries(products) as Array<[ProductName, string]>;
  const subscriptionOf = (id: string) => id.split(".")[0]!;

  return {
    platform,
    async prices(products) {
      const found: Partial<Record<ProductName, StorePrice>> = {};
      const packs = names(products).filter(([name]) => CREDIT_PACKS.includes(name));
      const plans = names(products).filter(([name]) => !CREDIT_PACKS.includes(name));
      const subs = [
        ...new Set(
          plans.map(([, id]) => (platform === "ios" ? id : subscriptionOf(id))),
        ),
      ];
      const [bySub, credit] = await Promise.all([
        plugin.getProducts(subs, "subs"),
        plugin.getProducts(
          packs.map(([, id]) => id),
          "inapp",
        ),
      ]);
      for (const [name, id] of plans) {
        if (platform === "ios") {
          const product = bySub.products.find((one) => one.productId === id);
          if (product?.formattedPrice)
            found[name] = {
              label: product.formattedPrice,
              micros: product.priceAmountMicros ?? null,
            };
          continue;
        }
        const [sub, basePlan] = id.split(".");
        const offer = bySub.products
          .find((one) => one.productId === sub)
          ?.subscriptionOfferDetails?.find(
            (one) => one.basePlanId === basePlan && !one.offerId,
          );
        const phase = offer?.pricingPhases.at(-1);
        if (offer && phase)
          found[name] = {
            label: phase.formattedPrice,
            micros: phase.priceAmountMicros,
            offerToken: offer.offerToken,
          };
      }
      for (const [name, id] of packs) {
        const product = credit.products.find((one) => one.productId === id);
        if (product?.formattedPrice)
          found[name] = {
            label: product.formattedPrice,
            micros: product.priceAmountMicros ?? null,
          };
      }
      return found;
    },
    async buy(productId, kind, accountToken, price) {
      const type = kind === "plan" ? "subs" : "inapp";
      const id =
        platform === "android" && kind === "plan"
          ? subscriptionOf(productId)
          : productId;
      // Google sells each plan as its own subscription: moving from Plus to Pro replaces the
      // running one, or the person would pay for both. Apple does that within the group itself.
      const running =
        platform === "android" && kind === "plan"
          ? (
              await plugin.restorePurchases("subs").catch(() => ({ purchases: [] }))
            ).purchases.find((one) => one.purchaseState !== PENDING)
          : undefined;
      try {
        const bought = await plugin.purchase(
          id,
          type,
          platform === "ios"
            ? { appAccountToken: accountToken }
            : {
                obfuscatedAccountId: accountToken,
                offerToken: price?.offerToken,
                ...(running
                  ? {
                      oldPurchaseToken: running.purchaseToken,
                      subscriptionReplacementMode: WITH_TIME_PRORATION,
                    }
                  : {}),
              },
        );
        return {
          productId: bought.productId,
          token: bought.purchaseToken,
          pending: bought.purchaseState === PENDING,
        };
      } catch (error) {
        if (CANCELLED.test(String(error))) return null;
        throw new Error(
          t("The store couldn't finish the purchase. Nothing was charged."),
          {
            cause: error,
          },
        );
      }
    },
    async restore() {
      const lists = await Promise.all([
        plugin.restorePurchases("subs"),
        plugin.restorePurchases("inapp"),
      ]);
      return lists
        .flatMap((list) => list.purchases)
        .filter((one) => one.purchaseState !== PENDING)
        .map((one) => ({ productId: one.productId, token: one.purchaseToken }));
    },
    manageAddress(bundleId, productId) {
      if (platform === "ios") return "https://apps.apple.com/account/subscriptions";
      const sku = productId
        ? `sku=${encodeURIComponent(subscriptionOf(productId))}&`
        : "";
      return `https://play.google.com/store/account/subscriptions?${sku}package=${encodeURIComponent(bundleId)}`;
    },
  };
}

/** The plugin itself, loaded only in the phone app. */
export async function loadPhoneStore(platform: StorePlatform): Promise<PhoneStore> {
  const plugin = await import("@choochmeque/tauri-plugin-iap-api");
  return phoneStore(platform, plugin as unknown as IapPlugin);
}

/** The yearly saving against twelve months, rounded down to a whole percent; null if unknown. */
export function yearlySaving(monthly?: StorePrice, yearly?: StorePrice): number | null {
  if (!monthly?.micros || !yearly?.micros) return null;
  const saving = Math.floor((1 - yearly.micros / (monthly.micros * 12)) * 100);
  return saving > 0 ? saving : null;
}
