/**
 * `iap.ts --regions`: writes the price of every region in
 * data/products/household_unlock.regions.json to the "buy" purchase option. That file is the
 * source of truth; docs/pricing/regional-pricing.md says where its numbers come from.
 *
 * The price of a region is what Play is told: tax included where the file says `taxIncluded`,
 * and otherwise before any tax Play adds at checkout.
 *
 * The Publisher API publishes no price ranges, so each region carries the one from Google's
 * supported-locations page and is checked against it before anything is sent. Regions the
 * product has and the file does not are left alone, and so is `newRegionsConfig`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { androidpublisher_v3 as v3 } from "@googleapis/androidpublisher";
import { dataDir, publisher } from "./play.ts";

interface Price {
  readonly units: string;
  readonly nanos: number;
}

interface Target {
  readonly regionCode: string;
  readonly currencyCode: string;
  readonly price: Price;
  readonly egp: number;
  readonly taxIncluded: boolean;
  readonly rule: "scaled-nitro" | "mena-tier" | "kept-current" | "cap" | "google-default";
  readonly note: string;
  /** In whole units of the currency. Missing only where Play bills nothing (Russia). */
  readonly range?: { readonly min: number; readonly max: number };
}

interface Table {
  /** The `regionsVersion` the currencies and ranges were checked against. */
  readonly regionsVersion: string;
  readonly regions: readonly Target[];
}

type Regional = v3.Schema$OneTimeProductPurchaseOptionRegionalPricingAndAvailabilityConfig;

export interface Wanted {
  readonly packageName: string;
  readonly productId: string;
  readonly purchaseOptionId: string;
  readonly basePrice: { regionCode: string; currencyCode: string; units: string; nanos: number };
  readonly apply: boolean;
}

const readTable = (): Table =>
  JSON.parse(readFileSync(resolve(dataDir, "products/household_unlock.regions.json"), "utf8"));

/** Money in millionths, so prices compare as integers. */
const micros = (price: v3.Schema$Money | Price) =>
  Number(price.units ?? 0) * 1_000_000 + Math.round((price.nanos ?? 0) / 1000);

const show = (currencyCode: string, amount: number) =>
  `${currencyCode} ${(amount / 1_000_000).toLocaleString("en-US", {
    minimumFractionDigits: amount % 1_000_000 === 0 ? 0 : 2,
    maximumFractionDigits: 3,
  })}`;

/** What is wrong with the table by itself, before looking at Play. */
const tableProblems = (table: Table, basePrice: Wanted["basePrice"]): string[] => {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const { regionCode, currencyCode, price, range } of table.regions) {
    if (seen.has(regionCode)) problems.push(`${regionCode}: listed twice`);
    seen.add(regionCode);
    const amount = micros(price) / 1_000_000;
    if (!(amount > 0)) problems.push(`${regionCode}: no price`);
    if (range && (amount < range.min || amount > range.max)) {
      problems.push(
        `${regionCode}: ${currencyCode} ${amount} is outside ${range.min} to ${range.max}`,
      );
    }
  }
  const home = table.regions.find((r) => r.regionCode === basePrice.regionCode);
  if (
    !home ||
    home.currencyCode !== basePrice.currencyCode ||
    micros(home.price) !== micros(basePrice)
  ) {
    problems.push(`${basePrice.regionCode}: differs from basePrice in household_unlock.json`);
  }
  return problems;
};

const stop = (problems: readonly string[]) => {
  if (problems.length > 0) {
    throw new Error(`Nothing was sent.\n${problems.map((p) => `  ${p}`).join("\n")}`);
  }
};

export const applyRegions = async (wanted: Wanted) => {
  const { packageName, productId, purchaseOptionId, basePrice } = wanted;
  const table = readTable();
  stop(tableProblems(table, basePrice));

  const products = publisher().monetization.onetimeproducts;
  const existing = (await products.get({ packageName, productId })).data;
  const option = existing.purchaseOptions?.find((o) => o.purchaseOptionId === purchaseOptionId);
  if (!option) throw new Error(`${productId} has no ${purchaseOptionId} purchase option.`);

  const live = new Map(
    (option.regionalPricingAndAvailabilityConfigs ?? []).map((r) => [r.regionCode ?? "", r]),
  );
  const next = new Map<string, Regional>(live);
  const problems: string[] = [];
  const lines: string[] = [];
  const count = { up: 0, down: 0, added: 0, same: 0 };
  const byRule = new Map<string, number>();

  for (const target of [...table.regions].sort((a, b) =>
    a.regionCode.localeCompare(b.regionCode),
  )) {
    const { regionCode, currencyCode, price, rule, range } = target;
    const have = live.get(regionCode);
    const to = micros(price);
    if (have?.price && have.price.currencyCode !== currencyCode) {
      problems.push(
        `${regionCode}: Play sells in ${have.price.currencyCode}, the file says ${currencyCode}`,
      );
      continue;
    }
    const from = have?.price ? micros(have.price) : undefined;
    if (from === to) {
      count.same += 1;
      continue;
    }
    if (!range) problems.push(`${regionCode}: no price range to check a new price against`);
    let change = "new";
    if (from === undefined) count.added += 1;
    else {
      count[to > from ? "up" : "down"] += 1;
      change = `${to > from ? "+" : ""}${Math.round((to / from - 1) * 100)}%`;
    }
    byRule.set(rule, (byRule.get(rule) ?? 0) + 1);
    lines.push(
      [
        regionCode,
        (from === undefined ? "(none)" : show(currencyCode, from)).padStart(15),
        "->",
        show(currencyCode, to).padEnd(15),
        change.padStart(6),
        ` ${rule}`,
      ].join(" "),
    );
    next.set(regionCode, {
      regionCode,
      price: { currencyCode, units: price.units, nanos: price.nanos },
      availability: have?.availability ?? "AVAILABLE",
    });
  }
  stop(problems);

  const untouched = [...live.keys()].filter(
    (code) => !table.regions.some((r) => r.regionCode === code),
  );
  const changes = count.up + count.down + count.added;
  if (lines.length > 0) console.log(lines.join("\n"));
  console.log(
    `\n${table.regions.length} regions in the file: ${changes} to change (${count.up} up, ${count.down} down, ${count.added} new), ${count.same} already as wanted.`,
  );
  if (byRule.size > 0) {
    console.log(`By rule: ${[...byRule].map(([rule, n]) => `${rule} ${n}`).join(", ")}.`);
  }
  if (untouched.length > 0) {
    console.log(`On Play but not in the file, left alone: ${untouched.join(", ")}.`);
  }

  if (changes === 0) {
    console.log(`${productId} is up to date.`);
    return;
  }
  if (!wanted.apply) {
    console.log("DRY RUN: the product was only read. Add --apply to write these prices.");
    return;
  }

  const written = (
    await products.patch({
      packageName,
      productId,
      updateMask: "purchaseOptions",
      "regionsVersion.version": table.regionsVersion,
      requestBody: {
        ...existing,
        purchaseOptions: (existing.purchaseOptions ?? []).map((o) =>
          o === option ? { ...o, regionalPricingAndAvailabilityConfigs: [...next.values()] } : o,
        ),
      },
    })
  ).data;
  const after = new Map(
    written.purchaseOptions
      ?.find((o) => o.purchaseOptionId === purchaseOptionId)
      ?.regionalPricingAndAvailabilityConfigs?.map((r) => [r.regionCode, r.price]),
  );
  const differ = table.regions.filter((r) => {
    const price = after.get(r.regionCode);
    return !price || micros(price) !== micros(r.price);
  });
  console.log(
    differ.length === 0
      ? `Written: ${changes} regions. Play's answer matches the file.`
      : `Written, but Play's answer differs for ${differ.map((r) => r.regionCode).join(", ")}.`,
  );
};
