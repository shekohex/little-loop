/**
 * Hermes has no `Intl.PluralRules`, which every counted message needs: without
 * it the screen that says "2 videos" ends the app. Only our two languages.
 */
import "@formatjs/intl-locale/polyfill-force.js";
import "@formatjs/intl-pluralrules/polyfill-force.js";
import "@formatjs/intl-pluralrules/locale-data/ar.js";
import "@formatjs/intl-pluralrules/locale-data/en.js";
