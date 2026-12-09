import { defineCollection } from "astro:content";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { config } from "./config.ts";

/** Self-hosting and LAN remote guides: one Markdown file per page and language. */
const guides = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/guides" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    lang: z.enum(["ar", "en"]),
    page: z.enum(["self-hosting", "lan-remote"]),
  }),
});

const policySource = fileURLToPath(
  new URL("../../../docs/store/privacy-policy.md", import.meta.url),
);

/** The policy's headings, in each language. The source file is the one place the text lives. */
const policySections = [
  { lang: "en", start: "## English", end: "## عربي مصري" },
  { lang: "ar", start: "## عربي مصري", end: "## Internal legal review before publishing" },
] as const;

const fields: Record<string, { value: string; label: string }> = {
  "LEGAL ENTITY": { value: config.policy.legalEntity, label: "legal entity" },
  "POSTAL ADDRESS": { value: config.policy.postalAddress, label: "postal address" },
  "EFFECTIVE DATE": { value: config.policy.effectiveDate, label: "effective date" },
  "PRIVACY EMAIL": { value: config.policy.privacyEmail, label: "privacy email" },
  "ORDER RECORD RETENTION": { value: config.policy.orderRecordRetention, label: "order retention" },
  "SUPPORT RETENTION": { value: config.policy.supportRetention, label: "support retention" },
  "ACCOUNT DELETION URL IF APPLICABLE": {
    value: config.policy.accountDeletionUrl,
    label: "account deletion URL",
  },
};

/**
 * Turns each `**[FIELD]**` into the owner's value when the config has one, and
 * otherwise into a visible, marked placeholder. Returns how many stayed open.
 */
function fillPlaceholders(markdown: string): { text: string; open: number } {
  let open = 0;
  const text = markdown.replace(/\*\*\[([A-Z ]+)\]\*\*/g, (whole, name: string) => {
    const field = fields[name];
    if (!field) return whole;
    if (field.value) return `<strong>${field.value}</strong>`;
    open += 1;
    return `<mark class="placeholder" dir="ltr" data-field="${field.label}">[${name}]</mark>`;
  });
  return { text, open };
}

/** The privacy policy, read straight from docs/store/privacy-policy.md at build time. */
const policy = defineCollection({
  loader: {
    name: "privacy-policy",
    load: async ({ store, renderMarkdown, watcher, generateDigest, parseData }) => {
      const read = async () => {
        const source = await readFile(policySource, "utf8");
        store.clear();
        for (const { lang, start, end } of policySections) {
          const from = source.indexOf(`\n${start}\n`);
          const to = source.indexOf(`\n${end}\n`);
          if (from < 0) throw new Error(`privacy-policy.md has no "${start}" section`);
          // The English section ends at the Arabic one; the Arabic one at the internal notes.
          const body = source.slice(from + start.length + 2, to < 0 ? undefined : to);
          const { text, open } = fillPlaceholders(body.trim().replace(/^### /gm, "## "));
          const data = await parseData({ id: lang, data: { lang, open } });
          store.set({
            id: lang,
            data,
            body: text,
            digest: generateDigest(text),
            rendered: await renderMarkdown(text),
          });
        }
      };
      await read();
      watcher?.add(policySource);
      watcher?.on("change", (file) => {
        if (file === policySource) void read();
      });
    },
    schema: z.object({ lang: z.enum(["ar", "en"]), open: z.number() }),
  },
});

export const collections = { guides, policy };
