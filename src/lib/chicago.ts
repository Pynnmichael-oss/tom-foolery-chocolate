/** The /chicago landing page and the Shopify product it features —
 * shared so the pages that link to /chicago (footer, the Malört product
 * page, /find-us) and the page itself agree on both. Plain constants, no
 * imports: client components read this too. */
export const CHICAGO_PATH = "/chicago";

/** The Malört Caramels product's Shopify handle. */
export const MALORT_HANDLE = "malort_caramel";
export const MALORT_PATH = `/shop/${MALORT_HANDLE}`;

/**
 * Press shown under "As featured in" on /chicago, by article URL. Only
 * the Chicago outlets Garrett has approved for this page: a press-sheet
 * row has to be listed here too before it shows, so a new mention on
 * /press doesn't appear here on its own.
 */
export const CHICAGO_FEATURED_PRESS_URLS = [
  "https://www.chicagotribune.com/2026/12/19/malort-caramel-tom-foolery-chocolates/",
  "https://blockclubchicago.org/2026/11/23/shop-local-2026-a-chicago-food-gift-guide/",
];

/** Fallback alt for the Malört hero photo; Shopify's image alt is the source of truth. */
export const MALORT_IMAGE_ALT =
  "Malört caramel by Tom Foolery Chocolates, one whole and one cut open to show the soft caramel center";
