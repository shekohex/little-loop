/** schema.org structured data for the Home page: Organization, WebSite, MobileApplication and FAQPage. */
import { config, playPath } from "./config.ts";
import { extra } from "./i18n/extra.ts";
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

/** The free tier: installing costs nothing. */
function freeOffer(locale: Locale): JsonLd {
  return {
    "@type": "Offer",
    name: extra[locale].pricing.freeOfferName,
    price: "0",
    priceCurrency: config.priceValue.currency,
    availability: "https://schema.org/InStock",
    url: absoluteUrl(playPath),
  };
}

/** The one-time household unlock, in-app on Google Play. Shared by the app and the Pricing page's Product. */
function unlockOffer(locale: Locale): JsonLd {
  return {
    "@type": "Offer",
    name: extra[locale].pricing.productName,
    price: config.priceValue.amount,
    priceCurrency: config.priceValue.currency,
    availability: "https://schema.org/InStock",
    url: absoluteUrl(playPath),
  };
}

/** Only real data: the Google Play rating, when the owner has put one in ratings.yaml. */
export type PlayRating = { score: number; count: number } | undefined;

export function mobileApplication(
  locale: Locale,
  screenshots: string[],
  playRating?: PlayRating,
): JsonLd {
  const rating = playRating
    ? {
        "@type": "AggregateRating",
        ratingValue: playRating.score,
        ratingCount: playRating.count,
        bestRating: 5,
        worstRating: 1,
      }
    : undefined;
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
    // Free to install, with one in-app purchase: the same two offers the Pricing page describes.
    offers: [freeOffer(locale), unlockOffer(locale)],
    ...(rating ? { aggregateRating: rating } : {}),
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

/**
 * The unlock as a Product, tied to the MobileApplication by `isRelatedTo` so the two
 * descriptions of the same price cannot disagree (both read `unlockOffer`).
 */
export function unlockProduct(locale: Locale): JsonLd {
  const t = extra[locale].pricing;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": absoluteUrl(`${pagePath(locale, "pricing")}#unlock`),
    name: t.productName,
    description: t.productDescription,
    image: absoluteUrl("/app-icon-512.png"),
    brand: { "@type": "Brand", name: "LittleLoop" },
    category: "Mobile app in-app purchase",
    isRelatedTo: { "@id": absoluteUrl(`${pagePath(locale, "home")}#app`) },
    offers: unlockOffer(locale),
  };
}

export function pricingFaqPage(locale: Locale): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": absoluteUrl(`${pagePath(locale, "pricing")}#faq`),
    inLanguage: lang[locale],
    mainEntity: extra[locale].pricing.faq.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}

/** A page's place in the site, for search results. `trail` is [path, name] pairs after Home. */
export function breadcrumbs(locale: Locale, trail: [string, string][]): JsonLd {
  const items: [string, string][] = [[pagePath(locale, "home"), ui[locale].nav.home], ...trail];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map(([path, name], i) => ({
      "@type": "ListItem",
      position: i + 1,
      name,
      item: absoluteUrl(path),
    })),
  };
}
