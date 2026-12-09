/**
 * Creates or updates the in-app product `household_unlock`: a one-time product with one
 * "buy" purchase option (non-consumable: the app acknowledges and never consumes it),
 * titles and descriptions in ar and en-US, EGP 199.99 for Egypt, and Play's own price
 * conversion for every other region.
 *
 *   node src/iap.ts              dry run: print the requests, touch nothing
 *   node src/iap.ts --apply      do it
 *   node src/iap.ts --apply --reprice      also re-convert the other regions' prices
 *   node src/iap.ts --apply --no-activate  leave a new product as a draft
 *   node src/iap.ts --regions            diff Play's prices against the regional price table
 *   node src/iap.ts --regions --apply    write the table (see regions.ts)
 *
 * Idempotent: it reads the product first. What it enforces on an existing product is the
 * listings and the Egypt price; the other regions' prices are written once, when the
 * product is created (or with --reprice), so a price you changed by hand in Play Console
 * stays. --reprice replaces the table's prices with that conversion; run --regions again to
 * restore them. Uses the one-time products API (monetization.onetimeproducts), which replaces
 * the older inappproducts one:
 * https://developers.google.com/android-publisher/api-ref/rest/v3/monetization.onetimeproducts
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { androidpublisher_v3 as v3 } from "@googleapis/androidpublisher";
import { appConfig, dataDir, parseFlags, publisher, run } from "./play.ts";
import { applyRegions } from "./regions.ts";

interface Config {
  readonly productId: string;
  readonly purchaseOptionId: string;
  readonly basePrice: { regionCode: string; currencyCode: string; units: string; nanos: number };
  readonly listings: readonly { languageCode: string; title: string; description: string }[];
}

type Regional = v3.Schema$OneTimeProductPurchaseOptionRegionalPricingAndAvailabilityConfig;
type Money = v3.Schema$Money;

const config: Config = JSON.parse(
  readFileSync(resolve(dataDir, "products/household_unlock.json"), "utf8"),
);

/** Play's limits: title 55, description 200 characters. */
const checkListings = () => {
  for (const listing of config.listings) {
    if ([...listing.title].length > 55) throw new Error(`${listing.languageCode}: title over 55`);
    if ([...listing.description].length > 200) {
      throw new Error(`${listing.languageCode}: description over 200`);
    }
  }
};

const money = (m: Money | null | undefined) =>
  m ? `${m.currencyCode}:${m.units ?? "0"}:${m.nanos ?? 0}` : "";

const base: Money = {
  currencyCode: config.basePrice.currencyCode,
  units: config.basePrice.units,
  nanos: config.basePrice.nanos,
};

const home = (): Regional => ({
  regionCode: config.basePrice.regionCode,
  price: base,
  availability: "AVAILABLE",
});

const listings = (): v3.Schema$OneTimeProductListing[] =>
  config.listings.map(({ languageCode, title, description }) => ({
    languageCode,
    title,
    description,
  }));

const log = (title: string, value: unknown) =>
  console.log(`\n${title}\n${JSON.stringify(value, null, 2)}`);

const main = async () => {
  const flags = parseFlags(process.argv.slice(2));
  checkListings();
  const { packageName } = appConfig();
  const { productId, purchaseOptionId } = config;
  const parent = `applications/${packageName}`;

  if (flags.has("regions")) {
    if (flags.has("reprice")) throw new Error("--regions and --reprice set the same prices.");
    const { basePrice } = config;
    await applyRegions({
      packageName,
      productId,
      purchaseOptionId,
      basePrice,
      apply: flags.apply,
    });
    return;
  }

  const convertRequest = { price: base };
  const createBody = (
    converted?: v3.Schema$ConvertRegionPricesResponse,
  ): v3.Schema$OneTimeProduct => {
    const others: Regional[] = Object.entries(converted?.convertedRegionPrices ?? {})
      .filter(([region]) => region !== config.basePrice.regionCode)
      .map(([regionCode, entry]) => ({
        regionCode,
        price: entry.price,
        availability: "AVAILABLE",
      }));
    return {
      packageName,
      productId,
      listings: listings(),
      purchaseOptions: [
        {
          purchaseOptionId,
          buyOption: { legacyCompatible: true, multiQuantityEnabled: false },
          regionalPricingAndAvailabilityConfigs: [home(), ...others],
          newRegionsConfig: {
            availability: "AVAILABLE",
            usdPrice:
              converted?.convertedOtherRegionsPrice?.usdPrice ?? "(from convertRegionPrices)",
            eurPrice:
              converted?.convertedOtherRegionsPrice?.eurPrice ?? "(from convertRegionPrices)",
          } as v3.Schema$OneTimeProductPurchaseOptionNewRegionsConfig,
        },
      ],
    };
  };
  const activate = {
    requests: [{ activatePurchaseOptionRequest: { packageName, productId, purchaseOptionId } }],
  };

  if (!flags.apply) {
    console.log("DRY RUN: nothing is sent. Add --apply to do it. Requests, in order:");
    log(`1. POST ${parent}/pricing:convertRegionPrices`, convertRequest);
    console.log(`\n2. GET ${parent}/onetimeproducts/${productId}   (does it exist yet?)`);
    log(
      `3a. Not there yet: PATCH ${parent}/onetimeproducts/${productId}?allowMissing=true&regionsVersion.version=<from step 1>`,
      createBody(),
    );
    log(
      `3b. Already there: PATCH ...?updateMask=listings,purchaseOptions with the listings above and only the ${config.basePrice.regionCode} price replaced`,
      { skipped: "when the product already matches" },
    );
    if (!flags.has("no-activate")) {
      log(
        `4. POST ${parent}/oneTimeProducts/${productId}/purchaseOptions:batchUpdateStates   (only if not ACTIVE)`,
        activate,
      );
    }
    return;
  }

  const api = publisher();
  const products = api.monetization.onetimeproducts;
  let existing: v3.Schema$OneTimeProduct | null = null;
  try {
    existing = (await products.get({ packageName, productId })).data;
  } catch (error) {
    if ((error as { code?: number }).code !== 404) throw error;
  }

  let current = existing;
  if (!existing) {
    const converted = (
      await api.monetization.convertRegionPrices({ packageName, requestBody: convertRequest })
    ).data;
    console.log(
      `Creating ${productId}: ${Object.keys(converted.convertedRegionPrices ?? {}).length} regions.`,
    );
    current = (
      await products.patch({
        packageName,
        productId,
        allowMissing: true,
        updateMask: "listings,purchaseOptions",
        "regionsVersion.version": converted.regionVersion?.version ?? undefined,
        requestBody: createBody(converted),
      })
    ).data;
  } else {
    const option =
      existing.purchaseOptions?.find((o) => o.purchaseOptionId === purchaseOptionId) ??
      existing.purchaseOptions?.[0];
    if (!option) throw new Error(`${productId} exists but has no purchase option.`);
    const regions = option.regionalPricingAndAvailabilityConfigs ?? [];
    const egypt = regions.find((r) => r.regionCode === config.basePrice.regionCode);
    const listingsMatch = config.listings.every((want) => {
      const have = existing?.listings?.find((l) => l.languageCode === want.languageCode);
      return have?.title === want.title && have?.description === want.description;
    });
    const priceMatches = money(egypt?.price) === money(base) && egypt?.availability === "AVAILABLE";
    if (listingsMatch && priceMatches && !flags.has("reprice")) {
      console.log(
        `${productId} is up to date (listings and ${config.basePrice.regionCode} price).`,
      );
    } else {
      const merged = regions.filter((r) => r.regionCode !== config.basePrice.regionCode);
      let others = merged;
      if (flags.has("reprice")) {
        const converted = (
          await api.monetization.convertRegionPrices({ packageName, requestBody: convertRequest })
        ).data;
        others = Object.entries(converted.convertedRegionPrices ?? {})
          .filter(([region]) => region !== config.basePrice.regionCode)
          .map(([regionCode, entry]) => ({
            regionCode,
            price: entry.price,
            availability: "AVAILABLE",
          }));
      }
      const wanted = {
        ...existing,
        listings: listings(),
        purchaseOptions: (existing.purchaseOptions ?? []).map((o) =>
          o === option ? { ...o, regionalPricingAndAvailabilityConfigs: [home(), ...others] } : o,
        ),
      };
      console.log(`Updating ${productId}.`);
      current = (
        await products.patch({
          packageName,
          productId,
          updateMask: "listings,purchaseOptions",
          "regionsVersion.version": existing.regionsVersion?.version ?? undefined,
          requestBody: wanted,
        })
      ).data;
    }
  }

  const state = current?.purchaseOptions?.find(
    (o) => o.purchaseOptionId === purchaseOptionId,
  )?.state;
  if (flags.has("no-activate")) {
    console.log(`Purchase option ${purchaseOptionId} is ${state}; left as it is (--no-activate).`);
  } else if (state === "ACTIVE") {
    console.log(`Purchase option ${purchaseOptionId} is already ACTIVE.`);
  } else {
    await products.purchaseOptions.batchUpdateStates({
      packageName,
      productId,
      requestBody: activate,
    });
    console.log(`Purchase option ${purchaseOptionId} activated (was ${state}).`);
  }
};

await run(main);
