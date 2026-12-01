/**
 * The gift set builder products, keyed by the `?set=` value on
 * /gifts/build. Kept in its own dependency-free module so the core
 * catalog code (lib/shopify/queries.ts) can import it without pulling in
 * the builder.
 *
 * These products are only purchasable through the builder — bought as
 * plain products they'd have no flavors/band on the order — so they're
 * kept out of the shop grid and their /shop/[handle] page redirects here.
 */
import { MISCHIEF_SOCIETY_HANDLE } from "@/lib/mischief-society/config";

export const GIFT_SETS = {
  bars: "build-your-own-bar-gift-set",
  caramels: "malort-caramel-gift-set",
} as const;

export type GiftSetKey = keyof typeof GIFT_SETS;

/** `?set=` key for a gift set product handle, or null for any other product. */
export function giftSetKeyForHandle(handle: string): GiftSetKey | null {
  const entry = Object.entries(GIFT_SETS).find(([, h]) => h === handle);
  return entry ? (entry[0] as GiftSetKey) : null;
}

/**
 * Limited releases: gift-set products sold on their own page at
 * /gifts/[slug] instead of through the /gifts/build switcher. Same
 * Shopify setup as a gift set (size × "Gift Wrap" variants, plus
 * `gift_builder.*` metafields for bands, contents, wrap and note length),
 * but the page also shows the product's photo gallery and full copy.
 *
 * Deliberately linked from nowhere (nav, footer, sitemap, shop grid): the
 * URL is shared directly. `indexable: false` also keeps it out of search
 * results; flip it to true when the release goes public.
 */
export const LIMITED_RELEASES = {
  "first-crush": {
    handle: "first-crush-bon-bon-sampler",
    preheader: "Limited Valentine's Release",
    notePlaceholder: "Be mine? (Save me one.)",
    indexable: false,
  },
} as const satisfies Record<
  string,
  { handle: string; preheader: string; notePlaceholder: string; indexable: boolean }
>;

export type LimitedReleaseSlug = keyof typeof LIMITED_RELEASES;

/** /gifts/[slug] path for a limited-release product handle, or null. */
export function limitedReleasePathForHandle(handle: string): string | null {
  const entry = Object.entries(LIMITED_RELEASES).find(([, r]) => r.handle === handle);
  return entry ? `/gifts/${entry[0]}` : null;
}

/** Tags on the $0 "(Gift Set)" component products (and anything else
 * internal). They exist only so a set's contents land on the order with
 * real SKUs, and must never show up on the site as products. */
export const GIFT_COMPONENT_TAG = "gift-component";
export const HIDDEN_PRODUCT_TAGS = [GIFT_COMPONENT_TAG, "internal"] as const;

/** Storefront `products(query:)` filter that leaves those out. */
export const LISTING_QUERY_FILTER = HIDDEN_PRODUCT_TAGS.map((t) => `-tag:${t}`).join(" ");

/** True for products that must never appear in listings, collections,
 * the sitemap or as their own product page: the gift set builder products
 * (sold only through /gifts/build), limited releases (sold only on their
 * /gifts/[slug] page) and the hidden-tag component products. */
export function isHiddenFromListings(p: { handle: string; tags?: string[] | null }): boolean {
  if (giftSetKeyForHandle(p.handle)) return true;
  // Limited releases: sold only on their own (unlinked) /gifts/[slug] page.
  if (limitedReleasePathForHandle(p.handle)) return true;
  // Sold only through /mischief-society (gift recipients and dates live
  // on that page) — never as a grid card or a plain product page.
  if (p.handle === MISCHIEF_SOCIETY_HANDLE) return true;
  const tags = (p.tags ?? []).map((t) => t.toLowerCase());
  return HIDDEN_PRODUCT_TAGS.some((t) => tags.includes(t));
}

/** Sitemap guardrail, wider than `isHiddenFromListings`: also drops sample
 * products and anything tagged for the gift builder, by tag or by product
 * type. These already 404 or redirect to /gifts/build today — this keeps
 * one out of the sitemap if it's ever published by mistake. */
const SITEMAP_EXCLUDED_TAGS = [...HIDDEN_PRODUCT_TAGS, "sample", "gift-builder"];
const SITEMAP_EXCLUDED_PRODUCT_TYPES = ["gift set component", "sample"];

export function isExcludedFromSitemap(p: {
  handle: string;
  tags?: string[] | null;
  productType?: string | null;
}): boolean {
  if (isHiddenFromListings(p)) return true;
  const tags = (p.tags ?? []).map((t) => t.toLowerCase());
  if (SITEMAP_EXCLUDED_TAGS.some((t) => tags.includes(t))) return true;
  return SITEMAP_EXCLUDED_PRODUCT_TYPES.includes((p.productType ?? "").trim().toLowerCase());
}

/** Handles of the $0 band and wrap component products. Their lines are
 * packaging, not contents: the cart drawer shows the band and wrap from
 * the set line itself instead of listing these under "Inside". */
export const PACKAGING_COMPONENT_HANDLES = ["gift-band-gift-set", "gift-wrap-gift-set"] as const;

export function isPackagingComponent(handle: string): boolean {
  return (PACKAGING_COMPONENT_HANDLES as readonly string[]).includes(handle);
}
