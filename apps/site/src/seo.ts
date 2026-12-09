/** schema.org structured data for the Home page: Organization, WebSite, MobileApplication and FAQPage. */
import { config, playPath } from "./config.ts";
import { type Locale, ui } from "./i18n/ui.ts";
import { absoluteUrl, pagePath } from "./i18n/utils.ts";

type JsonLd = Record<string, unknown>;

const lang: Record<Locale, string> = { ar: "ar-EG", en: "en" };

const organizationId = () => absoluteUrl("/#organization");

export function organization(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": organizationId(),
    name: "LittleLoop",
    url: absoluteUrl("/"),
    logo: absoluteUrl("/app-icon-512.png"),
    email: config.contactEmail,
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: config.supportEmail,
        availableLanguage: ["ar", "en"],
      },
    ],
    ...(config.repoUrl ? { sameAs: [config.repoUrl] } : {}),
  };
}

export function webSite(locale: Locale): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": absoluteUrl(`${pagePath(locale, "home")}#website`),
    name: "LittleLoop",
    url: absoluteUrl(pagePath(locale, "home")),
    inLanguage: lang[locale],
    description: ui[locale].siteDescription,
    publisher: { "@id": organizationId() },
  };
}

export function mobileApplication(locale: Locale, screenshots: string[]): JsonLd {
  const t = ui[locale];
  return {
    "@context": "https://schema.org",
    "@type": "MobileApplication",
    "@id": absoluteUrl(`${pagePath(locale, "home")}#app`),
    name: "LittleLoop",
    url: absoluteUrl(pagePath(locale, "home")),
    description: t.home.description,
    applicationCategory: "EntertainmentApplication",
    operatingSystem: "ANDROID",
    inLanguage: ["ar-EG", "en"],
    // The only link to the store is the site's own redirect.
    installUrl: absoluteUrl(playPath),
    image: absoluteUrl("/app-icon-512.png"),
    screenshot: screenshots,
    featureList: t.home.features,
    offers: {
      "@type": "Offer",
      price: config.priceValue.amount,
      priceCurrency: config.priceValue.currency,
    },
    publisher: { "@id": organizationId() },
  };
}

export function faqPage(locale: Locale): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": absoluteUrl(`${pagePath(locale, "home")}#faq`),
    inLanguage: lang[locale],
    mainEntity: ui[locale].home.faq.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}
