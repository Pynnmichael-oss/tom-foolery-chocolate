/**
 * Gift set builder config (/gifts/build), read from Shopify so bands,
 * flavors and the note length can change in admin without a deploy:
 *
 *   gift_builder.bands            list.metaobject_reference → `gift_band`
 *                                 metaobjects (name, category, image), in
 *                                 display order
 *   gift_builder.flavors          list.product_reference (bar sets only;
 *                                 empty = fixed-flavor set, no flavor step)
 *   gift_builder.note_max_length  number_integer
 *
 * Box size and gift wrap are product *variants* (first option = size,
 * second = "Gift Wrap": "No Wrap" / "Gift Wrapped"), so Shopify sets the
 * price, including the +$1 for wrap.
 *
 * Same unconfigured/failure rules as lib/shopify/queries.ts: mock config
 * outside production, rethrow in production.
 */
import { isShopifyConfigured, shopifyFetch } from "@/lib/shopify/client";
import { isProductionRuntime } from "@/lib/env";
import { MOCK_GIFT_COMPONENT_PRODUCTS, MOCK_GIFT_SET_PRODUCTS, MOCK_PRODUCTS } from "@/lib/shopify/mock-data";
import type { Money } from "@/lib/shopify/types";
import { GIFT_COMPONENT_TAG, GIFT_SETS } from "./sets";

const GIFT_BUILDER_PRODUCT_QUERY = `#graphql
  query GiftBuilderProduct($handle: String!) {
    product(handle: $handle) {
      id
      title
      handle
      description
      descriptionHtml
      seo { title description }
      featuredImage { url altText width height }
      # Full gallery, for limited-release pages (/gifts/[slug]).
      images(first: 20) { nodes { url altText width height } }
      options { name optionValues { name } }
      variants(first: 20) {
        nodes {
          id
          title
          availableForSale
          price { amount currencyCode }
          selectedOptions { name value }
        }
      }
      bands: metafield(namespace: "gift_builder", key: "bands") {
        references(first: 50) {
          nodes {
            ... on Metaobject {
              id
              handle
              name: field(key: "name") { value }
              category: field(key: "category") { value }
              # $0 "Gift Band (Gift Set)" variant (BAND-XMAS, …) added with the set
              # so the band prints on the packing slip by name and SKU.
              variant: field(key: "variant") {
                reference { ... on ProductVariant { id sku availableForSale product { tags } } }
              }
              image: field(key: "image") {
                reference {
                  ... on MediaImage {
                    # Originals are ~1263×1505 PNGs — ask the CDN for a card-sized copy.
                    image { url(transform: { maxWidth: 600 }) altText width height }
                  }
                }
              }
            }
          }
        }
      }
      noteMax: metafield(namespace: "gift_builder", key: "note_max_length") { value }
      # $0 "Gift Wrap (Gift Set)" (SKU WRAP), added when wrap is chosen. The
      # $1 stays on the set's "Gift Wrapped" variant.
      wrapComponent: metafield(namespace: "gift_builder", key: "wrap_component") {
        reference { ... on ProductVariant { id sku availableForSale product { tags } } }
      }
      heroCtaLabel: metafield(namespace: "gift_builder", key: "hero_cta_label") { value }
      heroCtaOccasion: metafield(namespace: "gift_builder", key: "hero_cta_occasion") { value }
      flavors: metafield(namespace: "gift_builder", key: "flavors") {
        value
        references(first: 20) {
          nodes {
            ... on Product {
              id
              title
              handle
              tags
              description
              featuredImage { url altText width height }
              variants(first: 1) { nodes { id sku availableForSale } }
              # The regular product this component stands for: fallback
              # description and photo when the component has none.
              source: metafield(namespace: "gift_builder", key: "flavor_source") {
                reference { ... on Product { description featuredImage { url altText width height } } }
              }
            }
          }
        }
      }
      contents: metafield(namespace: "gift_builder", key: "contents") {
        value
        references(first: 10) {
          nodes {
            ... on ProductVariant { id sku title availableForSale product { title tags } }
          }
        }
      }
    }
  }
`;

export { GIFT_SETS, type GiftSetKey } from "./sets";

export const GIFT_WRAP_OPTION = "Gift Wrap";

type Image = { url: string; altText: string | null; width: number | null; height: number | null };

export type GiftBuilderVariant = {
  id: string;
  title: string;
  availableForSale: boolean;
  price: Money;
  selectedOptions: { name: string; value: string }[];
};

export type GiftBand = {
  id: string;
  handle: string;
  name: string;
  category: string;
  image: Image | null;
  /** The $0 "Gift Band (Gift Set)" variant added with the set, or null if
   * the band entry has none (or it isn't a visible gift component) — the
   * band then still reaches the order as the set line's Band property. */
  variantId: string | null;
  sku: string | null;
};

/** A pickable flavor = a $0 "(Gift Set)" component product. */
export type GiftBuilderFlavor = {
  id: string;
  /** e.g. "Coffee & Cookies Bar (Gift Set)" — show via shortFlavorName(). */
  title: string;
  handle: string;
  featuredImage: Image | null;
  /** Shopper-facing description: the "(Gift Set)" product's own
   * description, else the first sentence of the regular bar's (linked via
   * `gift_builder.flavor_source`). See flavorDescription(). */
  description: string | null;
  /** The $0 component variant added to the cart for each bar of this flavor. */
  variantId: string;
  sku: string | null;
  availableForSale: boolean;
};

/** Fixed contents of a set (e.g. "Malört Caramels (Gift Set) / 4 Count", SKU F002). */
export type GiftBuilderComponent = {
  variantId: string;
  sku: string | null;
  /** Variant title, e.g. "4 Count". */
  title: string;
  productTitle: string;
  availableForSale: boolean;
  /** Leading number of the variant title, matched against the set size ("4 Caramels"). */
  count: number;
};

export type GiftBuilderConfig = {
  productId: string;
  title: string;
  handle: string;
  description: string;
  /** Rich-text description from the Shopify admin (see ProductDescription). */
  descriptionHtml: string;
  /** Shopify "Search engine listing" fields; null when left blank. */
  seo: { title: string | null; description: string | null };
  image: Image | null;
  /** Every product photo, in admin order. */
  images: Image[];
  /** First option = size ("Box Size" / "Count"); second = "Gift Wrap". */
  sizeOptionName: string;
  sizes: string[];
  wrapOptionName: string;
  variants: GiftBuilderVariant[];
  /** Bands in display order. */
  bands: GiftBand[];
  /** Occasion categories, in the order they first appear in `bands`. */
  bandCategories: string[];
  noteMaxLength: number;
  /** Flavors to pick from. Empty for fixed-content sets (e.g. Malört caramels). */
  flavors: GiftBuilderFlavor[];
  /** Fixed contents by size. Empty for pick-your-flavors sets. */
  fixedContents: GiftBuilderComponent[];
  /** $0 gift wrap component variant added when wrap is chosen, so wrapping
   * prints as its own line. Null if not set up. */
  wrapComponentId: string | null;
  /** Homepage hero button for this set, controlled from Shopify admin
   * (`gift_builder.hero_cta_label` / `hero_cta_occasion` product
   * metafields). `null` = no button — clear the label to turn it off. */
  heroCta: { label: string; occasion: string | null } | null;
};

type RawBand = {
  id?: string;
  handle?: string;
  name?: { value: string | null } | null;
  category?: { value: string | null } | null;
  image?: { reference: { image?: Image } | null } | null;
  variant?: { reference: RawComponentVariant | null } | null;
};

type RawComponentVariant = {
  id?: string;
  sku?: string | null;
  availableForSale?: boolean;
  product?: { tags: string[] };
};

type RawFlavor =
  | {
      id: string;
      title: string;
      handle: string;
      tags: string[];
      description: string;
      featuredImage: Image | null;
      variants: { nodes: { id: string; sku: string | null; availableForSale: boolean }[] };
      source: { reference: { description?: string; featuredImage?: Image | null } | null } | null;
    }
  | Record<string, never>;

type RawComponent = {
  id?: string;
  sku?: string | null;
  title?: string;
  availableForSale?: boolean;
  product?: { title: string; tags: string[] };
};

type RawProduct = {
  id: string;
  title: string;
  handle: string;
  description: string;
  descriptionHtml: string;
  seo: { title: string | null; description: string | null } | null;
  featuredImage: Image | null;
  images: { nodes: Image[] } | null;
  options: { name: string; optionValues: { name: string }[] }[];
  variants: { nodes: GiftBuilderVariant[] };
  bands: { references: { nodes: RawBand[] } | null } | null;
  noteMax: { value: string } | null;
  heroCtaLabel: { value: string } | null;
  heroCtaOccasion: { value: string } | null;
  flavors: { value: string; references: { nodes: RawFlavor[] } | null } | null;
  contents: { value: string; references: { nodes: RawComponent[] } | null } | null;
  wrapComponent: { reference: RawComponentVariant | null } | null;
};

const DEFAULT_NOTE_MAX = 150;

/** How many entries a list metafield holds, visible or not —
 * `references.nodes` silently omits anything the Storefront can't see
 * (Draft / unpublished), so count from the raw JSON list instead. */
function listedCount(field: { value: string } | null): number {
  try {
    const ids: unknown = JSON.parse(field?.value ?? "[]");
    return Array.isArray(ids) ? ids.length : 0;
  } catch {
    return 0;
  }
}

/** The first sentence of a product description, for the flavor cards:
 * the regular bar descriptions go on with shopping copy ("Grab a single
 * bar or stock up with a 3-pack.") that doesn't fit inside a gift set. */
export function firstSentence(text: string | null | undefined): string | null {
  const t = text?.replace(/\s+/g, " ").trim();
  if (!t) return null;
  const m = t.match(/^.+?[.!?](?=\s|$)/);
  return (m ? m[0] : t).trim();
}

/** The flavor card's description: the "(Gift Set)" product's own
 * description, edited in Shopify admin. Falls back to the first sentence
 * of the regular bar's description while the component's is empty or
 * still the internal setup note ("Gift set component. …"), so a new flavor
 * never shows that note to shoppers. */
function flavorDescription(own: string | undefined, regular: string | undefined): string | null {
  const text = own?.replace(/\s+/g, " ").trim();
  if (text && !/^gift set component\b/i.test(text)) return text;
  return firstSentence(regular);
}

/** A component variant's id/SKU if it's a visible gift-component variant. */
function usableComponent(v: RawComponentVariant | null | undefined): { variantId: string | null; sku: string | null } {
  return v?.id && isGiftComponent(v.product?.tags) ? { variantId: v.id, sku: v.sku ?? null } : { variantId: null, sku: null };
}

/** Only $0 component products may go into a set as contents. Anything
 * else listed in `flavors` / `contents` (e.g. the regular, priced bar
 * product) is ignored, so a mis-set metafield can't add a real-priced
 * line or a SKU-less set to the cart. */
const isGiftComponent = (tags: string[] | undefined) =>
  (tags ?? []).some((t) => t.toLowerCase() === GIFT_COMPONENT_TAG);

function toGiftBuilderConfig(p: RawProduct): GiftBuilderConfig | null {
  const sizeOpt = p.options.find((o) => o.name !== GIFT_WRAP_OPTION) ?? p.options[0];
  const bands: GiftBand[] = (p.bands?.references?.nodes ?? [])
    .filter((n) => n.id && n.name?.value)
    .map((n) => ({
      id: n.id!,
      handle: n.handle ?? "",
      name: n.name!.value!,
      category: n.category?.value?.trim() || "Other",
      image: n.image?.reference?.image ?? null,
      ...usableComponent(n.variant?.reference),
    }));
  const bandsMissingVariant = bands.filter((b) => !b.variantId).map((b) => b.name);
  if (bandsMissingVariant.length) {
    console.warn(
      `[gift-builder] ${p.handle}: no visible "Gift Band (Gift Set)" variant for ${bandsMissingVariant.join(", ")} — these bands won't get their own SKU line.`
    );
  }
  const wrap = usableComponent(p.wrapComponent?.reference);

  const flavors: GiftBuilderFlavor[] = (p.flavors?.references?.nodes ?? [])
    .filter((n): n is Exclude<RawFlavor, Record<string, never>> => "id" in n && n.variants.nodes.length > 0)
    .filter((n) => isGiftComponent(n.tags))
    .map((n) => ({
      id: n.id,
      title: n.title,
      handle: n.handle,
      // A component added without a photo borrows its regular bar's — the
      // Wild Cherry component was once published with none.
      featuredImage: n.featuredImage ?? n.source?.reference?.featuredImage ?? null,
      description: flavorDescription(n.description, n.source?.reference?.description),
      variantId: n.variants.nodes[0].id,
      sku: n.variants.nodes[0].sku,
      availableForSale: n.variants.nodes[0].availableForSale,
    }));

  const fixedContents: GiftBuilderComponent[] = (p.contents?.references?.nodes ?? [])
    .filter((n) => n.id && isGiftComponent(n.product?.tags))
    .map((n) => ({
      variantId: n.id!,
      sku: n.sku ?? null,
      title: n.title ?? "",
      productTitle: n.product?.title ?? "",
      availableForSale: n.availableForSale ?? true,
      count: parseInt(n.title ?? "", 10) || 0,
    }));

  // Every set must put its contents on the order as real-SKU lines (they
  // feed inventory and reporting). If the metafields list contents but
  // none are usable (Draft/unpublished, or not tagged gift-component), or
  // list none at all, take the builder offline — the page 404s and its
  // links hide — rather than sell sets with no SKUs on the order.
  const problem =
    listedCount(p.flavors) > 0 && flavors.length === 0
      ? "gift_builder.flavors lists products, but none are visible gift-component products"
      : listedCount(p.contents) > 0 && fixedContents.length === 0
        ? "gift_builder.contents lists variants, but none are visible gift-component variants"
        : flavors.length === 0 && fixedContents.length === 0
          ? "neither gift_builder.flavors nor gift_builder.contents is set"
          : null;
  if (problem) {
    console.error(
      `[gift-builder] ${p.handle}: ${problem} (they must be Active, published to the Headless channel and tagged "${GIFT_COMPONENT_TAG}"). Builder disabled until fixed.`
    );
    return null;
  }

  return {
    productId: p.id,
    title: p.title,
    handle: p.handle,
    description: p.description,
    descriptionHtml: p.descriptionHtml ?? "",
    seo: { title: p.seo?.title || null, description: p.seo?.description || null },
    image: p.featuredImage,
    images: p.images?.nodes ?? (p.featuredImage ? [p.featuredImage] : []),
    sizeOptionName: sizeOpt?.name ?? "",
    sizes: sizeOpt?.optionValues.map((v) => v.name) ?? [],
    wrapOptionName: GIFT_WRAP_OPTION,
    variants: p.variants.nodes,
    bands,
    bandCategories: [...new Set(bands.map((b) => b.category))],
    noteMaxLength: (p.noteMax && parseInt(p.noteMax.value, 10)) || DEFAULT_NOTE_MAX,
    heroCta: p.heroCtaLabel?.value.trim()
      ? { label: p.heroCtaLabel.value.trim(), occasion: p.heroCtaOccasion?.value.trim() || null }
      : null,
    flavors,
    fixedContents,
    wrapComponentId: wrap.variantId,
  };
}

/**
 * Builder config for one gift set product, or `null` if the product
 * doesn't exist on the Storefront (not created yet, still Draft, or not
 * published to the Headless channel) — the page 404s in that case.
 */
export async function getGiftBuilderConfig(handle: string): Promise<GiftBuilderConfig | null> {
  if (!isShopifyConfigured()) {
    if (isProductionRuntime()) {
      throw new Error("Shopify is not configured in production — can't load the gift builder.");
    }
    return getMockGiftBuilderConfig(handle);
  }

  try {
    const data = await shopifyFetch<{ product: RawProduct | null }>({
      query: GIFT_BUILDER_PRODUCT_QUERY,
      variables: { handle },
      // Short window: band designs and flavors get edited in admin and
      // should show up without a deploy. "products" matches the tag the
      // rest of the catalog uses for on-demand revalidation.
      revalidate: 300,
      tags: ["products", `gift-builder:${handle}`],
    });
    return data.product ? toGiftBuilderConfig(data.product) : null;
  } catch (error) {
    console.error(`[gift-builder] getGiftBuilderConfig(${handle}) failed:`, error);
    if (isProductionRuntime()) throw error;
    return getMockGiftBuilderConfig(handle);
  }
}

/* ------------------------------------------------------------------ */
/* Mock config — local dev / Preview without Shopify credentials        */
/* ------------------------------------------------------------------ */

const MOCK_BANDS: Array<[string, string]> = [
  ["Black & White Bow", "Any Occasion"],
  ["Merry Christmas", "Holiday"],
  ["Season's Treatings", "Holiday"],
  ["Have Your Cake", "Birthday"],
  ["Thanks a Bunch", "Thank You"],
];

/** Limited releases carry their own seasonal bands, plus the evergreen
 * Black & White Bow; their page shows them all without an occasion step. */
const MOCK_SEASONAL_BANDS: Record<string, Array<[string, string]>> = {
  "first-crush-bon-bon-sampler": [
    ["Black & White Bow", "Any Occasion"],
    ["Be Mine", "Valentine's"],
    ["Crushing On You", "Valentine's"],
    ["Sweet on You", "Valentine's"],
  ],
};

/** Mock fixed-content component product for each fixed-content set. */
const MOCK_FIXED_CONTENTS: Record<string, string> = {
  [GIFT_SETS.caramels]: "malort-caramels-gift-set",
  "first-crush-bon-bon-sampler": "first-crush-bon-bons-gift-set",
};

function mockBandComponent(name: string): { variantId: string | null; sku: string | null } {
  const v = MOCK_GIFT_COMPONENT_PRODUCTS.find((c) => c.handle === "gift-band-gift-set")?.variants.find(
    (x) => x.title === name
  );
  return v ? { variantId: v.id, sku: (v as { sku?: string }).sku ?? null } : { variantId: null, sku: null };
}

function getMockGiftBuilderConfig(handle: string): GiftBuilderConfig | null {
  const product = MOCK_GIFT_SET_PRODUCTS.find((p) => p.handle === handle);
  if (!product) return null;
  const sizeOptionName = product.variants[0].selectedOptions[0].name;
  const bands: GiftBand[] = (MOCK_SEASONAL_BANDS[handle] ?? MOCK_BANDS).map(([name, category], i) => ({
    id: `gid://mock/Metaobject/${i + 1}`,
    handle: name.toLowerCase().replace(/[^a-z]+/g, "-"),
    name,
    category,
    // One band left without an image on purpose, to exercise the
    // placeholder card the real store shows until a photo is uploaded.
    image:
      i === 0
        ? null
        : {
            url: `https://placehold.co/800x600/25382A/E8BC5C.png?text=${encodeURIComponent(name)}`,
            altText: `${name} band`,
            width: 800,
            height: 600,
          },
    ...mockBandComponent(name),
  }));
  return {
    productId: product.id,
    title: product.title,
    handle: product.handle,
    description: product.description,
    descriptionHtml: product.descriptionHtml,
    seo: { title: null, description: null },
    image: product.images[0] ? { ...product.images[0], width: 1000, height: 1000 } : null,
    images: product.images.map((img) => ({ ...img, width: img.width ?? 1000, height: img.height ?? 1000 })),
    sizeOptionName,
    sizes: [...new Set(product.variants.map((v) => v.selectedOptions[0].value))],
    wrapOptionName: GIFT_WRAP_OPTION,
    variants: product.variants,
    bands,
    bandCategories: [...new Set(bands.map((b) => b.category))],
    noteMaxLength: DEFAULT_NOTE_MAX,
    heroCta: handle === GIFT_SETS.bars ? { label: "Get in on the good stuff", occasion: "Holiday" } : null,
    flavors:
      handle === GIFT_SETS.bars
        ? MOCK_GIFT_COMPONENT_PRODUCTS.filter((p) => p.title.endsWith("Bar (Gift Set)")).map((p) => ({
            id: p.id,
            title: p.title,
            handle: p.handle,
            featuredImage: p.images[0]
              ? { url: p.images[0].url, altText: p.images[0].altText, width: 1000, height: 1000 }
              : null,
            description:
              MOCK_PRODUCTS.find((bar) => `${bar.title} Bar (Gift Set)` === p.title)?.description ?? null,
            variantId: p.variants[0].id,
            sku: (p.variants[0] as { sku?: string }).sku ?? null,
            availableForSale: true,
          }))
        : [],
    wrapComponentId: MOCK_GIFT_COMPONENT_PRODUCTS.find((c) => c.handle === "gift-wrap-gift-set")?.variants[0].id ?? null,
    fixedContents: (() => {
      const component = MOCK_GIFT_COMPONENT_PRODUCTS.find((p) => p.handle === MOCK_FIXED_CONTENTS[handle]);
      return (component?.variants ?? []).map((v) => ({
        variantId: v.id,
        sku: (v as { sku?: string }).sku ?? null,
        title: v.title,
        productTitle: component!.title,
        availableForSale: true,
        count: parseInt(v.title, 10) || 0,
      }));
    })(),
  };
}
