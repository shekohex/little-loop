/** Atom feed of the changelog, one per language. Written by hand: no dependency for a small XML file. */
import { getCollection } from "astro:content";
import { config } from "./config.ts";
import { extra } from "./i18n/extra.ts";
import { type Locale, ui } from "./i18n/ui.ts";
import { absoluteUrl, pagePath } from "./i18n/utils.ts";

const xml = (v: string) =>
  v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export async function changelogFeed(locale: Locale): Promise<Response> {
  const t = extra[locale].changelog;
  const releases = (await getCollection("changelog"))
    .map((e) => e.data)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
  const page = absoluteUrl(pagePath(locale, "changelog"));
  const self = `${page}feed.xml`;
  const updated = (releases[0]?.date ?? new Date()).toISOString();
  const entries = releases
    .map((r) => {
      const items = r.highlights[locale].map((h) => `<li>${xml(h)}</li>`).join("");
      const notes = r.notes ? `<p>${xml(r.notes[locale])}</p>` : "";
      const label = r.label ? ` (${xml(r.label[locale])})` : "";
      return `  <entry>
    <id>${xml(`${page}#v${r.version}`)}</id>
    <title>${xml(`${ui[locale].name} ${r.version}`)}${label}</title>
    <link rel="alternate" type="text/html" href="${xml(`${page}#v-${r.version}`)}"/>
    <updated>${r.date.toISOString()}</updated>
    <content type="html">${xml(`<ul>${items}</ul>${notes}`)}</content>
  </entry>`;
    })
    .join("\n");
  const body = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${ui[locale].htmlLang}">
  <id>${xml(self)}</id>
  <title>${xml(t.feedTitle)}</title>
  <subtitle>${xml(t.description)}</subtitle>
  <link rel="self" type="application/atom+xml" href="${xml(self)}"/>
  <link rel="alternate" type="text/html" href="${xml(page)}"/>
  <updated>${updated}</updated>
  <author><name>LittleLoop</name><uri>${xml(absoluteUrl("/"))}</uri><email>${xml(config.contactEmail)}</email></author>
${entries}
</feed>
`;
  return new Response(body, { headers: { "Content-Type": "application/atom+xml; charset=utf-8" } });
}
