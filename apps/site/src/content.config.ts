import { defineCollection } from "astro:content";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { LoaderContext } from "astro/loaders";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { parse as parseYaml } from "yaml";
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

const arMonths = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];
const enMonths = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** `2026-12-09` becomes "9 December 2026" or "9 ديسمبر 2026". Any other text is shown as typed. */
function formatDate(value: string, lang: "ar" | "en"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  const month = (lang === "ar" ? arMonths : enMonths)[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : value;
}

const escapeHtml = (v: string) =>
  v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/**
 * What each `**[FIELD]**` becomes. The owner's value goes in an isolated `<bdi>` so it
 * keeps its own direction inside Arabic text. A field the owner has not filled in is
 * never shown as a placeholder: the sentence around it is reworded or left out below.
 */
function fieldValue(name: string, lang: "ar" | "en"): string {
  const p = config.policy;
  const bdi = (v: string, dir = "") => `<bdi${dir}>${escapeHtml(v)}</bdi>`;
  // Markdown link syntax: an email written as the text of a raw `<a>` is turned into a second
  // (autolinked) anchor, which leaves the first one empty.
  const mail = (v: string) => `<bdi dir="ltr">[${v}](mailto:${v})</bdi>`;
  switch (name) {
    case "LEGAL ENTITY":
      return p.legalEntity ? bdi(p.legalEntity) : "LittleLoop";
    case "POSTAL ADDRESS":
      return bdi(p.postalAddress);
    case "EFFECTIVE DATE":
      return bdi(formatDate(p.effectiveDate, lang));
    case "PRIVACY EMAIL":
      return mail(p.privacyEmail);
    case "ORDER RECORD RETENTION":
      return bdi(p.orderRecordRetention);
    case "SUPPORT RETENTION":
      return bdi(p.supportRetention);
    case "ACCOUNT DELETION URL IF APPLICABLE":
      return bdi(p.accountDeletionUrl, ' dir="ltr"');
    default:
      return "";
  }
}

/**
 * Fills the policy's fields from the config. Where the owner has not given a value yet,
 * the clause is left out (publisher, postal address, deletion page) or worded in general
 * terms (retention periods), so the public page never shows a blank or a draft marker.
 */
function fillPlaceholders(markdown: string, lang: "ar" | "en"): string {
  const p = config.policy;
  let text = markdown;
  const drop = (pattern: RegExp) => {
    text = text.replace(pattern, "");
  };
  if (!p.legalEntity) {
    // "LittleLoop is published by <entity>, <address>." has nothing to say without the entity.
    drop(/LittleLoop is published by \*\*\[LEGAL ENTITY\]\*\*, \*\*\[POSTAL ADDRESS\]\*\*\.\s*/);
    drop(/تطبيق LittleLoop من \*\*\[LEGAL ENTITY\]\*\*، وعنواننا \*\*\[POSTAL ADDRESS\]\*\*\.\s*/);
  }
  if (!p.postalAddress) {
    drop(/, \*\*\[POSTAL ADDRESS\]\*\*/);
    drop(/، وعنواننا \*\*\[POSTAL ADDRESS\]\*\*/);
  }
  if (!p.accountDeletionUrl) {
    drop(
      /\s*See \*\*\[ACCOUNT DELETION URL IF APPLICABLE\]\*\* for the Self-hosted account deletion procedure\./,
    );
    drop(
      /\s*خطوات مسح حساب التطبيق على السيرفر الخاص موجودة على \*\*\[ACCOUNT DELETION URL IF APPLICABLE\]\*\*\./,
    );
  }
  if (!p.orderRecordRetention) {
    text = text
      .replace("for **[ORDER RECORD RETENTION]**", "for as long as those purposes need")
      .replace("لمدة **[ORDER RECORD RETENTION]**", "للمدة اللي الأغراض دي محتاجاها");
  }
  if (!p.supportRetention) {
    text = text
      .replace("for **[SUPPORT RETENTION]**", "for as long as we need it to help you")
      .replace("لمدة **[SUPPORT RETENTION]**", "للمدة اللي محتاجينها عشان نساعدك");
  }
  return text.replace(/\*\*\[([A-Z ]+)\]\*\*/g, (whole, name: string) => {
    const value = fieldValue(name, lang);
    return value ? (name === "PRIVACY EMAIL" ? value : `<strong>${value}</strong>`) : whole;
  });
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
          const text = fillPlaceholders(body.trim().replace(/^### /gm, "## "), lang);
          const data = await parseData({ id: lang, data: { lang } });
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
    schema: z.object({ lang: z.enum(["ar", "en"]) }),
  },
});

const localized = z.object({ ar: z.string(), en: z.string() });

/**
 * A YAML file that is a list, one collection entry per item. Entries get an `id` of their own
 * (an `id` field, or their position) so the owner never has to number them.
 */
function yamlList(file: string) {
  return {
    name: `yaml-${file}`,
    load: async ({ store, parseData, generateDigest, watcher }: LoaderContext) => {
      const source = fileURLToPath(new URL(file, import.meta.url));
      const read = async () => {
        const parsed: unknown = parseYaml(await readFile(source, "utf8"));
        const items = Array.isArray(parsed) ? parsed : [];
        store.clear();
        for (const [i, item] of items.entries()) {
          const raw = item as Record<string, unknown>;
          const id = String(raw.id ?? raw.store ?? i + 1);
          const data = await parseData({ id, data: { ...raw, order: i } });
          store.set({ id, data, digest: generateDigest(data) });
        }
      };
      await read();
      watcher?.add(source);
      watcher?.on("change", (changed) => {
        if (changed === source) void read();
      });
    },
  };
}

/** The roadmap: one list in `src/content/roadmap/roadmap.yaml`. See the comments at its top. */
const roadmap = defineCollection({
  loader: yamlList("content/roadmap/roadmap.yaml"),
  schema: z.object({
    id: z.string().optional(),
    /** Position in the file, so the page keeps the order the owner wrote. */
    order: z.number(),
    status: z.enum(["now", "next", "later", "done"]),
    date: z.coerce.date().optional(),
    title: localized,
    text: localized,
  }),
});

/** One Markdown file per release in `src/content/changelog/`. */
const changelog = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/changelog" }),
  schema: z.object({
    version: z.string(),
    date: z.coerce.date(),
    label: localized.optional(),
    highlights: z.object({ ar: z.array(z.string()), en: z.array(z.string()) }),
    notes: localized.optional(),
  }),
});

export const collections = { guides, policy, roadmap, changelog };
