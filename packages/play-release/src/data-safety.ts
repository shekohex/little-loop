/**
 * Data safety as code. Google's Android Publisher API can write the whole form
 * (`applications.dataSafety`) from the CSV the Console exports, so this script fills
 * Google's own CSV template (data/data-safety/template.csv) from data/data-safety/answers.json
 * and uploads it.
 *
 *   node src/data-safety.ts                   dry run: validate, print the request, touch nothing
 *   node src/data-safety.ts --out file.csv    also write the filled CSV
 *   node src/data-safety.ts --apply           upload it (overwrites the form's current answers)
 *
 * API: https://developers.google.com/android-publisher/api-ref/rest/v3/applications/dataSafety
 * CSV format: https://support.google.com/googleplay/android-developer/answer/10787469
 * The answers are the owner's to confirm; docs/store/data-safety.md has the reasoning.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appConfig, dataDir, parseFlags, publisher, run } from "./play.ts";

interface TypeAnswer {
  readonly why: string;
  readonly purposes: readonly string[];
  /** Users can avoid it (default true: Local mode never sends it). */
  readonly optional?: boolean;
  readonly shared?: boolean;
  readonly sharedPurposes?: readonly string[];
  readonly ephemeral?: boolean;
}

interface Answers {
  readonly collectsData: boolean;
  readonly encryptedInTransit: boolean;
  /** PSL_SUPPORT_DATA_DELETION_BY_USER: DATA_DELETION_YES, _NO or _NO_AUTO_DELETED. */
  readonly dataDeletion: string;
  /** Required with DATA_DELETION_YES. */
  readonly dataDeletionUrl?: string;
  /** PSL_ACM_* ids; PSL_ACM_NONE when the app creates no accounts. */
  readonly accountCreation: readonly string[];
  /** Required (as PSL_ACCOUNT_DELETION_URL) when the app creates accounts. */
  readonly accountDeletionUrl?: string;
  readonly accountCreationOther?: string;
  /** Accounts made outside the app that can sign in (Play only accepts this with PSL_ACM_NONE). */
  readonly outsideAppAccounts?: { readonly types: readonly string[]; readonly describe?: string };
  /** Families: the collection follows the Families policy. */
  readonly compliesFamilyPolicy?: boolean;
  readonly types: Readonly<Record<string, TypeAnswer>>;
}

const purposes = new Set([
  "PSL_APP_FUNCTIONALITY",
  "PSL_ANALYTICS",
  "PSL_DEVELOPER_COMMUNICATIONS",
  "PSL_FRAUD_PREVENTION_SECURITY",
  "PSL_ADVERTISING",
  "PSL_PERSONALIZATION",
  "PSL_ACCOUNT_MANAGEMENT",
]);

/** RFC 4180, enough for Google's file: quoted fields, doubled quotes, newlines inside quotes. */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
};

export const toCsv = (rows: readonly (readonly string[])[]): string =>
  `${rows
    .map((row) =>
      row.map((f) => (/[",\n\r]/.test(f) ? `"${f.replaceAll('"', '""')}"` : f)).join(","),
    )
    .join("\n")}\n`;

const bool = (value: boolean) => (value ? "TRUE" : "FALSE");

/** The template with Google's example answers replaced by ours. */
export const fill = (template: string[][], answers: Answers): string[][] => {
  const [header, ...body] = template;
  if (!header) throw new Error("template.csv is empty");

  const known = new Set(body.filter((r) => r[0]?.startsWith("PSL_DATA_TYPES_")).map((r) => r[1]));
  for (const [id, answer] of Object.entries(answers.types)) {
    if (!known.has(id)) throw new Error(`answers.json: "${id}" is not a data type in template.csv`);
    for (const p of [...answer.purposes, ...(answer.sharedPurposes ?? [])]) {
      if (!purposes.has(p)) throw new Error(`answers.json: "${p}" (in ${id}) is not a purpose`);
    }
    if (answer.purposes.length === 0) throw new Error(`answers.json: ${id} has no purpose`);
    if (answer.shared && !answer.sharedPurposes?.length) {
      throw new Error(`answers.json: ${id} is shared but has no sharedPurposes`);
    }
  }
  const createsAccounts = !answers.accountCreation.includes("PSL_ACM_NONE");
  if (answers.accountCreation.length === 0)
    throw new Error("answers.json: accountCreation is empty");
  if (createsAccounts && !answers.accountDeletionUrl) {
    throw new Error("answers.json: an app that creates accounts needs accountDeletionUrl");
  }
  if (answers.outsideAppAccounts && createsAccounts) {
    throw new Error("answers.json: Play accepts outsideAppAccounts only with PSL_ACM_NONE");
  }
  if (answers.dataDeletion === "DATA_DELETION_YES" && !answers.dataDeletionUrl) {
    throw new Error("answers.json: DATA_DELETION_YES needs dataDeletionUrl");
  }
  const outside = answers.outsideAppAccounts;
  const declared = (id: string) => (answers.collectsData ? answers.types[id] : undefined);

  const filled = body.map((source) => {
    const [question = "", response = "", , requirement = "", label = ""] = source;
    const out = (value: string) => [question, response, value, requirement, label];

    if (question === "PSL_DATA_COLLECTION_COLLECTS_PERSONAL_DATA")
      return out(bool(answers.collectsData));
    if (question === "PSL_DATA_COLLECTION_ENCRYPTED_IN_TRANSIT") {
      return out(answers.collectsData ? bool(answers.encryptedInTransit) : "");
    }
    if (question === "PSL_SUPPORTED_ACCOUNT_CREATION_METHODS") {
      return out(answers.accountCreation.includes(response) ? "TRUE" : "");
    }
    if (question === "PSL_ACM_SPECIFY") {
      return out(
        answers.accountCreation.includes("PSL_ACM_OTHER")
          ? (answers.accountCreationOther ?? "")
          : "",
      );
    }
    if (question === "PSL_ACCOUNT_DELETION_URL") {
      return out(createsAccounts ? (answers.accountDeletionUrl ?? "") : "");
    }
    if (question === "PSL_SUPPORT_DATA_DELETION_BY_USER") {
      return out(answers.collectsData && answers.dataDeletion === response ? "TRUE" : "");
    }
    if (question === "PSL_DATA_DELETION_URL") {
      return out(
        answers.collectsData && answers.dataDeletion === "DATA_DELETION_YES"
          ? (answers.dataDeletionUrl ?? "")
          : "",
      );
    }
    if (question === "PSL_HAS_OUTSIDE_APP_ACCOUNTS") return out(bool(outside !== undefined));
    if (question === "PSL_OUTSIDE_APP_ACCOUNT_TYPES") {
      return out(outside?.types.includes(response) ? "TRUE" : "");
    }
    if (question === "PSL_OUTSIDE_APP_ACCOUNT_TYPE_SPECIFY") return out(outside?.describe ?? "");
    if (question === "PSL_DATA_COLLECTION_COMPLIES_FAMILY_POLICY") {
      return out(
        answers.compliesFamilyPolicy === undefined ? "" : bool(answers.compliesFamilyPolicy),
      );
    }
    // Optional badges we do not claim: no independent security review, no UPI badge.
    if (question === "PSL_INDEPENDENTLY_VALIDATED" || question === "PSL_UPI_BADGE_OPT_IN") {
      return out("");
    }
    if (question.startsWith("PSL_DATA_TYPES_")) return out(declared(response) ? "TRUE" : "");

    const usage = /^PSL_DATA_USAGE_RESPONSES:([A-Z_]+):([A-Z_]+)$/.exec(question);
    if (!usage)
      throw new Error(`template.csv has a question this script does not know: ${question}`);
    const answer = declared(usage[1] as string);
    if (!answer) return out("");
    const shared = answer.shared === true;
    switch (usage[2]) {
      case "PSL_DATA_USAGE_COLLECTION_AND_SHARING":
        // "Collected" is always on here; "Shared" adds the second answer.
        return out(
          response === "PSL_DATA_USAGE_ONLY_COLLECTED"
            ? shared
              ? ""
              : "TRUE"
            : shared
              ? "TRUE"
              : "",
        );
      case "PSL_DATA_USAGE_EPHEMERAL":
        return out(bool(answer.ephemeral === true));
      case "DATA_USAGE_USER_CONTROL": {
        const optional = answer.optional !== false;
        return out(
          (response === "PSL_DATA_USAGE_USER_CONTROL_OPTIONAL") === optional ? "TRUE" : "",
        );
      }
      case "DATA_USAGE_COLLECTION_PURPOSE":
        return out(answer.purposes.includes(response) ? "TRUE" : "");
      case "DATA_USAGE_SHARING_PURPOSE":
        return out(shared && answer.sharedPurposes?.includes(response) ? "TRUE" : "");
      default:
        throw new Error(`template.csv has a usage question this script does not know: ${question}`);
    }
  });
  return [header, ...filled];
};

const main = async () => {
  const flags = parseFlags(process.argv.slice(2));
  const answers: Answers = JSON.parse(
    readFileSync(resolve(dataDir, "data-safety/answers.json"), "utf8"),
  );
  const template = parseCsv(readFileSync(resolve(dataDir, "data-safety/template.csv"), "utf8"));
  const rows = fill(template, answers);
  const csv = toCsv(rows);
  const { packageName } = appConfig();
  const body = { safetyLabels: csv };

  const outAt = process.argv.indexOf("--out");
  const out = outAt >= 0 ? process.argv[outAt + 1] : undefined;
  if (out) {
    writeFileSync(out, csv);
    console.log(`Wrote ${out}`);
  }

  if (!flags.apply) {
    const set = rows
      .slice(1)
      .filter((r) => r[2] !== "" && !(r[2] === "FALSE" && r[3] === "MULTIPLE_CHOICE"));
    console.log("DRY RUN: nothing is sent. Add --apply to upload.");
    console.log(
      `POST https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${packageName}/dataSafety`,
    );
    console.log(
      `Body: {"safetyLabels": "<CSV, ${rows.length - 1} rows, ${csv.length} characters; the rows with an answer follow>"}`,
    );
    for (const [question, response, value] of set)
      console.log(`  ${value}  ${question}${response ? ` / ${response}` : ""}`);
    console.log(
      `\nFull body: re-run with --out <file> for the CSV (the body is {"safetyLabels": <that file>}).`,
    );
    return;
  }

  await publisher().applications.dataSafety({ packageName, requestBody: body });
  console.log(`Data safety form for ${packageName} uploaded (${rows.length - 1} rows).`);
};

await run(main);
