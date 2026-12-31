import { isShopifyConfigured, shopifyFetch, ShopifyApiError } from "./client";
import { isProductionRuntime } from "@/lib/env";
import * as mock from "./mock-data";
import { LISTING_QUERY_FILTER, isHiddenFromListings } from "@/lib/gift-builder/sets";
import { isHiddenCollection } from "./collections";
import type {
  Cart,
  CartLine,
  CartLineInput,
  Collection,
  CollectionSummary,
  FeaturedProduct,
  Money,
  Product,
  ProductVariant,
  SellingPlan,
  SellingPlanGroup,
  SellingPlanPriceAdjustment,
  ShopPolicy,
  ShopPolicies,
} from "./types";

/* ------------------------------------------------------------------ */
/* GraphQL documents                                                    */
/* ------------------------------------------------------------------ */

const PRODUCT_FRAGMENT = `#graphql
  fragment ProductFields on Product {
    id
    handle
    tags
    title
    description
    descriptionHtml
    productType
    seo { title description }
    updatedAt
    availableForSale
    images(first: 8) {
      nodes { url altText width height }
    }
    priceRange {
      minVariantPrice { amount currencyCode }
      maxVariantPrice { amount currencyCode }
    }
    requiresSellingPlan
    shortDescription: metafield(namespace: "custom", key: "short_description") { value }
    ingredients: metafield(namespace: "custom", key: "ingredients") { value }
    allergens: metafield(namespace: "custom", key: "allergens") { value }
    sellingPlanGroups(first: 5) {
      nodes {
        name
        options { name values }
        sellingPlans(first: 10) {
          nodes {
            id
            name
            description
            priceAdjustments {
              adjustmentValue {
                __typename
                ... on SellingPlanPercentagePriceAdjustment { adjustmentPercentage }
                ... on SellingPlanFixedAmountPriceAdjustment { adjustmentAmount { amount currencyCode } }
              }
            }
          }
        }
      }
    }
    variants(first: 25) {
      nodes {
        id
        title
        sku
        availableForSale
        price { amount currencyCode }
        selectedOptions { name value }
        sellingPlanAllocations(first: 10) {
          nodes {
            sellingPlan { id }
          }
        }
      }
    }
  }
`;

const CART_FRAGMENT = `#graphql
  fragment CartFields on Cart {
    id
    note
    checkoutUrl
    totalQuantity
    cost {
      subtotalAmount { amount currencyCode }
    }
    lines(first: 100) {
      nodes {
        id
        quantity
        cost {
          totalAmount { amount currencyCode }
        }
        merchandise {
          ... on ProductVariant {
            id
            title
            price { amount currencyCode }
            product {
              title
              handle
              images(first: 1) {
                nodes { url altText width height }
              }
            }
          }
        }
        sellingPlanAllocation {
          sellingPlan { name }
        }
        attributes { key value }
      }
    }
  }
`;

const PRODUCTS_QUERY = `#graphql
  ${PRODUCT_FRAGMENT}
  query Products($first: Int!, $query: String) {
    products(first: $first, query: $query) {
      nodes { ...ProductFields }
    }
  }
`;

const PRODUCT_BY_HANDLE_QUERY = `#graphql
  ${PRODUCT_FRAGMENT}
  query ProductByHandle($handle: String!) {
    product(handle: $handle) { ...ProductFields }
  }
`;

// TODO(storefront): create a collection with this handle in Shopify admin
// (or point it at whichever one should feed the homepage rail) — the
// query/normalizer below are already written and wired into
// getFeaturedProducts(), so nothing else needs to change once it exists.
const FEATURED_COLLECTION_HANDLE = "featured";

const FEATURED_PRODUCTS_QUERY = `#graphql
  query FeaturedProducts($handle: String!, $first: Int!) {
    collection(handle: $handle) {
      products(first: $first) {
        nodes {
          id
          handle
          tags
          title
          featuredImage { url altText width height }
          priceRange { minVariantPrice { amount currencyCode } }
        }
      }
    }
  }
`;

// Full product fragment (not the trimmed FeaturedProduct shape) — a
// collection page reuses /shop's grid/card components, which need the
// complete Product (variants, selling plans) for AddToCartButton.
const COLLECTION_QUERY = `#graphql
  ${PRODUCT_FRAGMENT}
  query CollectionByHandle($handle: String!, $first: Int!) {
    collection(handle: $handle) {
      handle
      title
      description
      products(first: $first) {
        nodes { ...ProductFields }
      }
    }
  }
`;

// Handle + updatedAt only — feeds generateStaticParams() and the sitemap
// (`updatedAt` becomes the sitemap's `lastmod`).
const COLLECTION_HANDLES_QUERY = `#graphql
  query CollectionHandles {
    collections(first: 100) {
      nodes { handle updatedAt }
    }
  }
`;

const CART_QUERY = `#graphql
  ${CART_FRAGMENT}
  query CartByID($cartId: ID!) {
    cart(id: $cartId) { ...CartFields }
  }
`;

const SHOP_POLICIES_QUERY = `#graphql
  query ShopPolicies {
    shop {
      privacyPolicy { title body handle }
      refundPolicy { title body handle }
      shippingPolicy { title body handle }
      termsOfService { title body handle }
    }
  }
`;

const CART_CREATE_MUTATION = `#graphql
  ${CART_FRAGMENT}
  mutation CartCreate($lines: [CartLineInput!]) {
    cartCreate(input: { lines: $lines }) {
      cart { ...CartFields }
      userErrors { field message }
    }
  }
`;

const CART_LINES_ADD_MUTATION = `#graphql
  ${CART_FRAGMENT}
  mutation CartLinesAdd($cartId: ID!, $lines: [CartLineInput!]!) {
    cartLinesAdd(cartId: $cartId, lines: $lines) {
      cart { ...CartFields }
      userErrors { field message }
    }
  }
`;

const CART_LINES_UPDATE_MUTATION = `#graphql
  ${CART_FRAGMENT}
  mutation CartLinesUpdate($cartId: ID!, $lines: [CartLineUpdateInput!]!) {
    cartLinesUpdate(cartId: $cartId, lines: $lines) {
      cart { ...CartFields }
      userErrors { field message }
    }
  }
`;

const CART_NOTE_UPDATE_MUTATION = `#graphql
  ${CART_FRAGMENT}
  mutation CartNoteUpdate($cartId: ID!, $note: String!) {
    cartNoteUpdate(cartId: $cartId, note: $note) {
      cart { ...CartFields }
      userErrors { field message }
    }
  }
`;

const CART_LINES_REMOVE_MUTATION = `#graphql
  ${CART_FRAGMENT}
  mutation CartLinesRemove($cartId: ID!, $lineIds: [ID!]!) {
    cartLinesRemove(cartId: $cartId, lineIds: $lineIds) {
      cart { ...CartFields }
      userErrors { field message }
    }
  }
`;

/* ------------------------------------------------------------------ */
/* Raw Storefront API response shapes (private to this module)          */
/* ------------------------------------------------------------------ */

interface RawImage {
  url: string;
  altText: string | null;
  width: number | null;
  height: number | null;
}

interface RawVariant {
  id: string;
  title: string;
  sku?: string | null;
  availableForSale: boolean;
  price: Money;
  selectedOptions: { name: string; value: string }[];
  sellingPlanAllocations: { nodes: { sellingPlan: { id: string } }[] };
}

/** Raw shape of `SellingPlanPriceAdjustmentValue` — a GraphQL union, so
 * only the branch matching `__typename` actually has its own field
 * populated; TypeScript can't narrow that for us the way GraphQL does; see
 * `normalizeSellingPlanPriceAdjustment` for the runtime switch. */
interface RawSellingPlanPriceAdjustmentValue {
  __typename: string;
  adjustmentPercentage?: number;
  adjustmentAmount?: Money;
}

interface RawSellingPlan {
  id: string;
  name: string;
  description: string | null;
  priceAdjustments: { adjustmentValue: RawSellingPlanPriceAdjustmentValue }[];
}

interface RawSellingPlanGroup {
  name: string;
  options: { name: string; values: string[] }[];
  sellingPlans: { nodes: RawSellingPlan[] };
}

interface RawProduct {
  id: string;
  handle: string;
  tags?: string[];
  title: string;
  description: string;
  descriptionHtml: string;
  productType?: string | null;
  seo?: { title: string | null; description: string | null } | null;
  updatedAt?: string;
  availableForSale: boolean;
  images: { nodes: RawImage[] };
  priceRange: { minVariantPrice: Money; maxVariantPrice: Money };
  requiresSellingPlan: boolean;
  ingredients?: { value: string } | null;
  allergens?: { value: string } | null;
  shortDescription?: { value: string } | null;
  sellingPlanGroups: { nodes: RawSellingPlanGroup[] };
  variants: { nodes: RawVariant[] };
}

interface RawCollection {
  handle: string;
  title: string;
  description: string;
  products: { nodes: RawProduct[] };
}

interface RawFeaturedProduct {
  id: string;
  handle: string;
  tags?: string[];
  title: string;
  featuredImage: RawImage | null;
  priceRange: { minVariantPrice: Money };
}

interface RawCartLine {
  id: string;
  quantity: number;
  cost: { totalAmount: Money };
  merchandise: {
    id: string;
    title: string;
    price: Money;
    product: { title: string; handle: string; images: { nodes: RawImage[] } };
  };
  sellingPlanAllocation: { sellingPlan: { name: string } } | null;
  attributes: Array<{ key: string; value: string | null }>;
}

interface RawCart {
  id: string;
  note: string | null;
  checkoutUrl: string;
  totalQuantity: number;
  cost: { subtotalAmount: Money };
  lines: { nodes: RawCartLine[] };
}

interface UserError {
  field: string[] | null;
  message: string;
}

interface RawShopPolicy {
  title: string;
  body: string;
  handle: string;
}

/* ------------------------------------------------------------------ */
/* Normalization                                                        */
/* ------------------------------------------------------------------ */

function normalizeImage(image: RawImage) {
  return {
    url: image.url,
    altText: image.altText,
    width: image.width ?? undefined,
    height: image.height ?? undefined,
  };
}

/** A policy the merchant never filled in comes back with an empty (or
 * whitespace-only) `body` rather than `null` — treated as "doesn't exist"
 * so the page for it can 404 instead of rendering blank. */
function normalizePolicy(policy: RawShopPolicy | null): ShopPolicy | null {
  if (!policy || !policy.body.trim()) return null;
  return { title: policy.title, bodyHtml: policy.body, handle: policy.handle };
}

function normalizeVariant(variant: RawVariant): ProductVariant {
  return {
    id: variant.id,
    title: variant.title,
    sku: variant.sku ?? null,
    availableForSale: variant.availableForSale,
    price: variant.price,
    selectedOptions: variant.selectedOptions,
    sellingPlanIds: variant.sellingPlanAllocations.nodes.map((n) => n.sellingPlan.id),
  };
}

/** `adjustmentValue` is a GraphQL union — only the branch matching
 * `__typename` actually has data, everything else on the raw shape is
 * `undefined` regardless of what TypeScript's optional-field typing
 * suggests. `null` covers both "this plan has no price adjustments at
 * all" and the union's third member (a flat new-price override), which
 * this app doesn't query for (see the PRODUCT_FRAGMENT comment) and so
 * has no representation to normalize into here. */
function normalizeSellingPlanPriceAdjustment(
  raw: RawSellingPlan["priceAdjustments"][number] | undefined
): SellingPlanPriceAdjustment {
  const value = raw?.adjustmentValue;
  if (!value) return null;
  if (value.__typename === "SellingPlanPercentagePriceAdjustment" && value.adjustmentPercentage != null) {
    return { type: "percentage", percentage: value.adjustmentPercentage };
  }
  if (value.__typename === "SellingPlanFixedAmountPriceAdjustment" && value.adjustmentAmount) {
    return { type: "fixed_amount", amount: value.adjustmentAmount };
  }
  return null;
}

function normalizeSellingPlan(plan: RawSellingPlan): SellingPlan {
  return {
    id: plan.id,
    name: plan.name,
    description: plan.description,
    // Only the first adjustment — see SellingPlanPriceAdjustment's own
    // doc comment in types.ts for why.
    priceAdjustment: normalizeSellingPlanPriceAdjustment(plan.priceAdjustments[0]),
  };
}

function normalizeSellingPlanGroup(group: RawSellingPlanGroup): SellingPlanGroup {
  return {
    name: group.name,
    options: group.options,
    sellingPlans: group.sellingPlans.nodes.map(normalizeSellingPlan),
  };
}

function normalizeProduct(product: RawProduct): Product {
  return {
    id: product.id,
    handle: product.handle,
    title: product.title,
    description: product.description,
    descriptionHtml: product.descriptionHtml,
    tags: product.tags ?? [],
    productType: product.productType ?? "",
    seo: {
      title: product.seo?.title?.trim() || null,
      description: product.seo?.description?.trim() || null,
    },
    updatedAt: product.updatedAt,
    availableForSale: product.availableForSale,
    images: product.images.nodes.map(normalizeImage),
    priceRange: {
      min: product.priceRange.minVariantPrice,
      max: product.priceRange.maxVariantPrice,
    },
    variants: product.variants.nodes.map(normalizeVariant),
    requiresSellingPlan: product.requiresSellingPlan,
    sellingPlanGroups: product.sellingPlanGroups.nodes.map(normalizeSellingPlanGroup),
    shortDescription: product.shortDescription?.value?.trim() || null,
    ingredients: product.ingredients?.value?.trim() || null,
    allergens: product.allergens?.value?.trim() || null,
  };
}

function normalizeCollection(collection: RawCollection): Collection {
  return {
    handle: collection.handle,
    title: collection.title,
    description: collection.description,
    // Same gift set exclusion as getProducts — an automated collection
    // (e.g. "all products") would otherwise pick them up.
    products: collection.products.nodes
      .filter((p) => !isHiddenFromListings(p))
      .map(normalizeProduct),
  };
}

function normalizeFeaturedProduct(product: RawFeaturedProduct): FeaturedProduct {
  return {
    id: product.id,
    handle: product.handle,
    title: product.title,
    // Storefront allows a null featuredImage (e.g. a product with no
    // media yet) — fall back to an empty, alt-less image rather than
    // throwing, same tolerance normalizeProduct's images.nodes.map gets
    // for free from an empty array.
    image: product.featuredImage
      ? normalizeImage(product.featuredImage)
      : { url: "", altText: null },
    price: product.priceRange.minVariantPrice,
  };
}

function normalizeCartLine(line: RawCartLine): CartLine {
  const image = line.merchandise.product.images.nodes[0];
  return {
    id: line.id,
    quantity: line.quantity,
    merchandiseId: line.merchandise.id,
    variantTitle: line.merchandise.title,
    price: line.merchandise.price,
    lineTotal: line.cost.totalAmount,
    product: {
      title: line.merchandise.product.title,
      handle: line.merchandise.product.handle,
      image: image ? normalizeImage(image) : null,
    },
    sellingPlanName: line.sellingPlanAllocation?.sellingPlan.name ?? null,
    attributes: (line.attributes ?? []).map((a) => ({ key: a.key, value: a.value ?? "" })),
  };
}

function normalizeCart(cart: RawCart): Cart {
  return {
    id: cart.id,
    note: cart.note ?? null,
    checkoutUrl: cart.checkoutUrl,
    totalQuantity: cart.totalQuantity,
    subtotal: cart.cost.subtotalAmount,
    lines: cart.lines.nodes.map(normalizeCartLine),
  };
}

function assertNoUserErrors(errors: UserError[] | undefined, operation: string): void {
  if (errors && errors.length > 0) {
    // Shopify's own userErrors copy (e.g. "Variant can only be purchased
    // with a selling plan.") is written to be shown to a customer as-is —
    // passed through as `userMessage` so the Server Action layer
    // (shopify/actions.ts) can surface it directly instead of genericizing it.
    const messages = errors.map((e) => e.message).join(" ");
    throw new ShopifyApiError(
      `Shopify ${operation} returned user errors: ${messages}`,
      undefined,
      messages
    );
  }
}

/* ------------------------------------------------------------------ */
/* Products                                                             */
/* ------------------------------------------------------------------ */

/**
 * Shared by every reader below whose catch block used to always fall
 * back to mock data on a real Shopify failure — see mock-data.ts's own
 * top comment for the full rule this implements. In production, this
 * rethrows instead of swallowing the error: ISR means a *revalidation*
 * failure on an already-built page keeps serving the last good static
 * output automatically (Next's own behavior, nothing this function needs
 * to do), so the rethrow only actually surfaces for a genuine first-ever
 * render failure — which is exactly when it needs to surface, rather
 * than quietly showing fake demo products to a real customer. Outside
 * production (including Vercel Preview — see isProductionRuntime),
 * mock data keeps standing in, same as always.
 *
 * `mockValue` is a thunk, not a plain value, so it's never even evaluated
 * in production, where it wouldn't be used anyway.
 */
function handleReadFailure<T>(error: unknown, context: string, mockValue: () => T): T {
  console.error(`[shopify] ${context} failed:`, error);
  if (isProductionRuntime()) throw error;
  console.error(`[shopify] ${context}: falling back to mock data (non-production).`);
  return mockValue();
}

/**
 * Same production/non-production split as `handleReadFailure` above, but
 * for the *unconfigured* case (missing env vars) rather than a request
 * that failed at runtime. Every query/mutation below checks
 * `isShopifyConfigured()` first and, if it's false, used to fall straight
 * to mock data unconditionally — including in a genuine production
 * deploy, where a misconfigured/missing env var would then silently serve
 * fake demo products (and a fake, non-functional cart) to a real
 * customer instead of failing loudly. Outside production (local dev,
 * Vercel Preview), mock data is still the right, expected behavior — it's
 * what lets the whole site (including cart) run with zero Shopify
 * credentials configured.
 */
function unconfiguredFallback<T>(mockValue: () => T): T {
  if (isProductionRuntime()) {
    throw new ShopifyApiError(
      "Shopify is not configured in production — missing NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN or NEXT_PUBLIC_SHOPIFY_STOREFRONT_PUBLIC_TOKEN."
    );
  }
  return mockValue();
}

export async function getProducts(first = 24): Promise<Product[]> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.getMockProducts());

  try {
    const data = await shopifyFetch<{ products: { nodes: RawProduct[] } }>({
      query: PRODUCTS_QUERY,
      // Hidden-tag products (gift set components) filtered server-side so
      // they don't use up `first`; isHiddenFromListings below is the
      // belt-and-braces check (and also drops the builder products).
      variables: { first, query: LISTING_QUERY_FILTER },
      revalidate: 3600,
      tags: ["products"],
    });
    // Gift set builder products are only sold through /gifts/build (see
    // lib/gift-builder/sets.ts) — keep them out of the grid, sitemap and
    // static product pages.
    return data.products.nodes
      .filter((p) => !isHiddenFromListings(p))
      .map(normalizeProduct);
  } catch (error) {
    return handleReadFailure(error, "getProducts", () => mock.getMockProducts());
  }
}

export async function getProduct(handle: string): Promise<Product | null> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.getMockProduct(handle));

  try {
    const data = await shopifyFetch<{ product: RawProduct | null }>({
      query: PRODUCT_BY_HANDLE_QUERY,
      variables: { handle },
      revalidate: 3600,
      tags: [`product:${handle}`],
    });
    // $0 gift set component products are purchasable only as part of a
    // set — never as their own product page.
    if (!data.product || isHiddenFromListings({ handle: "", tags: data.product.tags })) return null;
    return normalizeProduct(data.product);
  } catch (error) {
    return handleReadFailure(error, `getProduct(${handle})`, () => mock.getMockProduct(handle));
  }
}

/* ------------------------------------------------------------------ */
/* Collections (/collections/[handle])                                  */
/* ------------------------------------------------------------------ */

export async function getCollection(handle: string, first = 24): Promise<Collection | null> {
  if (!isShopifyConfigured()) return mock.getMockCollection(handle);

  try {
    const data = await shopifyFetch<{ collection: RawCollection | null }>({
      query: COLLECTION_QUERY,
      variables: { handle, first },
      revalidate: 3600,
      tags: ["products", `collection:${handle}`],
    });
    return data.collection ? normalizeCollection(data.collection) : null;
  } catch (error) {
    return handleReadFailure(error, `getCollection(${handle})`, () => mock.getMockCollection(handle));
  }
}

/** Every public collection — feeds generateStaticParams() and the sitemap.
 * Not filtered by product count: an empty collection still gets a static
 * page (real 404 is reserved for a handle that doesn't exist at all).
 * Admin-only collections (see lib/shopify/collections.ts) are left out. */
export async function getCollectionSummaries(): Promise<CollectionSummary[]> {
  const mockSummaries = () => mock.getMockCollectionHandles().map((handle) => ({ handle }));
  if (!isShopifyConfigured()) return mockSummaries();

  try {
    const data = await shopifyFetch<{
      collections: { nodes: { handle: string; updatedAt?: string }[] };
    }>({
      query: COLLECTION_HANDLES_QUERY,
      revalidate: 3600,
      tags: ["products"],
    });
    return data.collections.nodes.filter((n) => !isHiddenCollection(n.handle));
  } catch (error) {
    return handleReadFailure(error, "getCollectionSummaries", mockSummaries);
  }
}

export async function getCollectionHandles(): Promise<string[]> {
  return (await getCollectionSummaries()).map((c) => c.handle);
}

/* ------------------------------------------------------------------ */
/* Featured products (homepage rail)                                    */
/* ------------------------------------------------------------------ */

export async function getFeaturedProducts(first = 3): Promise<FeaturedProduct[]> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.getMockFeaturedProducts());

  try {
    const data = await shopifyFetch<{
      collection: { products: { nodes: RawFeaturedProduct[] } } | null;
    }>({
      query: FEATURED_PRODUCTS_QUERY,
      variables: { handle: FEATURED_COLLECTION_HANDLE, first },
      revalidate: 3600,
      tags: ["products", `collection:${FEATURED_COLLECTION_HANDLE}`],
    });
    const nodes = data.collection?.products.nodes ?? [];
    // Collection doesn't exist yet (or is empty) — mock fallback keeps the
    // homepage rail populated instead of silently rendering nothing. Not
    // an error path (the query succeeded; there's just no data), so this
    // one's untouched by handleReadFailure's production/non-production
    // split below — an empty "featured" collection is a legitimate
    // Shopify state, not a failure to recover from.
    const visible = nodes.filter((p) => !isHiddenFromListings(p));
    return visible.length > 0
      ? visible.map(normalizeFeaturedProduct)
      : mock.getMockFeaturedProducts();
  } catch (error) {
    return handleReadFailure(error, "getFeaturedProducts", () => mock.getMockFeaturedProducts());
  }
}

/* ------------------------------------------------------------------ */
/* Shop policies                                                         */
/* ------------------------------------------------------------------ */

/**
 * The four Shopify-hosted policies (Settings → Policies in the admin),
 * used by /privacy, /returns, /shipping, /terms. Any policy the merchant
 * hasn't filled in comes back `null` — a legitimate Shopify state (like
 * `getFeaturedProducts`'s empty-collection case above), not a failure —
 * so each page decides for itself whether to 404, independent of whether
 * this call as a whole succeeded.
 */
export async function getShopPolicies(): Promise<ShopPolicies> {
  const empty: ShopPolicies = {
    privacyPolicy: null,
    refundPolicy: null,
    shippingPolicy: null,
    termsOfService: null,
  };

  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.getMockShopPolicies());

  try {
    const data = await shopifyFetch<{
      shop: {
        privacyPolicy: RawShopPolicy | null;
        refundPolicy: RawShopPolicy | null;
        shippingPolicy: RawShopPolicy | null;
        termsOfService: RawShopPolicy | null;
      };
    }>({
      query: SHOP_POLICIES_QUERY,
      revalidate: 3600,
      tags: ["shop-policies"],
    });
    return {
      privacyPolicy: normalizePolicy(data.shop.privacyPolicy),
      refundPolicy: normalizePolicy(data.shop.refundPolicy),
      shippingPolicy: normalizePolicy(data.shop.shippingPolicy),
      termsOfService: normalizePolicy(data.shop.termsOfService),
    };
  } catch (error) {
    return handleReadFailure(error, "getShopPolicies", () => empty);
  }
}

/* ------------------------------------------------------------------ */
/* Cart                                                                  */
/* ------------------------------------------------------------------ */

export async function getCart(cartId: string): Promise<Cart | null> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.getMockCart(cartId));

  try {
    const data = await shopifyFetch<{ cart: RawCart | null }>({
      query: CART_QUERY,
      variables: { cartId },
      cache: "no-store",
    });
    return data.cart ? normalizeCart(data.cart) : null;
  } catch (error) {
    console.error("[shopify] getCart failed:", error);
    return null;
  }
}

export async function createCart(lines: CartLineInput[] = []): Promise<Cart> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.createMockCart(lines));

  const data = await shopifyFetch<{
    cartCreate: { cart: RawCart; userErrors: UserError[] };
  }>({
    query: CART_CREATE_MUTATION,
    variables: { lines },
    cache: "no-store",
  });
  assertNoUserErrors(data.cartCreate.userErrors, "createCart");
  return normalizeCart(data.cartCreate.cart);
}

export async function addLines(cartId: string, lines: CartLineInput[]): Promise<Cart> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.addMockLines(cartId, lines));

  const data = await shopifyFetch<{
    cartLinesAdd: { cart: RawCart; userErrors: UserError[] };
  }>({
    query: CART_LINES_ADD_MUTATION,
    variables: { cartId, lines },
    cache: "no-store",
  });
  assertNoUserErrors(data.cartLinesAdd.userErrors, "addLines");
  return normalizeCart(data.cartLinesAdd.cart);
}

export async function updateLine(cartId: string, lineId: string, quantity: number): Promise<Cart> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.updateMockLine(cartId, lineId, quantity));

  const data = await shopifyFetch<{
    cartLinesUpdate: { cart: RawCart; userErrors: UserError[] };
  }>({
    query: CART_LINES_UPDATE_MUTATION,
    variables: { cartId, lines: [{ id: lineId, quantity }] },
    cache: "no-store",
  });
  assertNoUserErrors(data.cartLinesUpdate.userErrors, "updateLine");
  return normalizeCart(data.cartLinesUpdate.cart);
}

/** Writes the cart note (→ order note → ShipStation "Notes from Buyer").
 * Gift messages live here — see lib/gift-builder/gift-notes.ts. */
export async function updateCartNote(cartId: string, note: string): Promise<Cart> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.updateMockNote(cartId, note));

  const data = await shopifyFetch<{
    cartNoteUpdate: { cart: RawCart; userErrors: UserError[] };
  }>({
    query: CART_NOTE_UPDATE_MUTATION,
    variables: { cartId, note },
    cache: "no-store",
  });
  assertNoUserErrors(data.cartNoteUpdate.userErrors, "updateCartNote");
  return normalizeCart(data.cartNoteUpdate.cart);
}

/** Removes several lines in ONE mutation — a gift set's parent and
 * component lines go together, never half-removed. */
export async function removeLines(cartId: string, lineIds: string[]): Promise<Cart> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.removeMockLines(cartId, lineIds));

  const data = await shopifyFetch<{
    cartLinesRemove: { cart: RawCart; userErrors: UserError[] };
  }>({
    query: CART_LINES_REMOVE_MUTATION,
    variables: { cartId, lineIds },
    cache: "no-store",
  });
  assertNoUserErrors(data.cartLinesRemove.userErrors, "removeLines");
  return normalizeCart(data.cartLinesRemove.cart);
}

export async function removeLine(cartId: string, lineId: string): Promise<Cart> {
  if (!isShopifyConfigured()) return unconfiguredFallback(() => mock.removeMockLine(cartId, lineId));

  const data = await shopifyFetch<{
    cartLinesRemove: { cart: RawCart; userErrors: UserError[] };
  }>({
    query: CART_LINES_REMOVE_MUTATION,
    variables: { cartId, lineIds: [lineId] },
    cache: "no-store",
  });
  assertNoUserErrors(data.cartLinesRemove.userErrors, "removeLine");
  return normalizeCart(data.cartLinesRemove.cart);
}
