"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Preheader, Headline } from "@/components/ui/typography";
import { AddToCartButton } from "./AddToCartButton";
import { FindAShopNote } from "@/components/stockists/FindAShopNote";
import { PurchaseOptionsFields } from "./PurchaseOptionsFields";
import { ProductIngredients } from "./ProductIngredients";
import { ProductDescription } from "./ProductDescription";
import { ProductGallery } from "./ProductGallery";
import { formatMoney } from "@/lib/shopify/format";
import { useProductPurchaseOptions } from "@/lib/hooks/useProductPurchaseOptions";
import { trackViewItem } from "@/lib/analytics/ga";
import type { Product } from "@/lib/shopify/types";
import { CHICAGO_PATH, MALORT_HANDLE } from "@/lib/chicago";

/** Client half of the PDP: gallery, variant selection, purchase-option
 * (one-time vs. selling plan) selection, and the sticky mobile add-to-cart
 * bar. The page itself (RSC) just fetches the product. Variant/selling-
 * plan selection state lives in useProductPurchaseOptions (shared with
 * FeaturedProductPanel.tsx's single-product collection layout); the
 * selector UI itself is PurchaseOptionsFields (same share). */
export function ProductDetail({ product }: { product: Product }) {
  const options = useProductPurchaseOptions(product);
  const { selectedVariant, selectedSellingPlan, basePrice, price } = options;

  // Fires once per PDP view (the initial selected variant), not again on
  // every variant/selling-plan change the purchase-options selector makes
  // — that's a different event, not requested here. Deliberately only
  // depends on product.id: this component doesn't remount between two
  // different products' PDPs (same client-side nav, same tree position),
  // so a dependency on selectedVariant would double-fire this on the
  // reconciliation effect inside useProductPurchaseOptions that runs
  // right after mount too.
  useEffect(() => {
    if (selectedVariant) trackViewItem(product, selectedVariant);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  return (
    <main id="main-content" className="px-fluid-md py-fluid-xl">
      <div className="mx-auto grid max-w-6xl gap-fluid-xl md:grid-cols-2 md:gap-fluid-2xl">
        <ProductGallery images={product.images} title={product.title} />

        {/* Details */}
        <div className="flex flex-col gap-fluid-md pb-24 md:pb-0">
          <Preheader>Small Batch</Preheader>
          <Headline as="h1" size="md">
            {product.title}
          </Headline>
          <p className="font-sans text-lg text-fg/80">{formatMoney(price)}</p>
          <ProductDescription product={product} />
          {/* The Chicago landing page's own product; link back to it. */}
          {product.handle === MALORT_HANDLE && (
            <p className="-mt-fluid-xs font-sans text-sm text-fg/70">
              <Link
                href={CHICAGO_PATH}
                className="font-black text-fg underline decoration-tf-cinnamon decoration-2 underline-offset-4 hover:text-tf-cinnamon-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tf-cinnamon"
              >
                Part of our Chicago lineup
              </Link>{" "}
              <span aria-hidden="true">&rarr;</span>
            </p>
          )}
          {product.allergens && (
            <p className="-mt-fluid-sm font-sans text-xs text-fg/60">{product.allergens}</p>
          )}

          <PurchaseOptionsFields
            options={options}
            requiresSellingPlan={product.requiresSellingPlan}
            basePrice={basePrice}
          />

          <div className="hidden md:block">
            <AddToCartButton
              product={product}
              variant={selectedVariant}
              sellingPlan={selectedSellingPlan ? { id: selectedSellingPlan.id, name: selectedSellingPlan.name } : undefined}
              className="w-full sm:w-auto"
            />
          </div>

          <FindAShopNote />

          <ProductIngredients ingredients={product.ingredients} />
        </div>
      </div>

      {/* Sticky mobile add-to-cart bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-fluid-sm border-t border-tf-black/10 bg-bg px-fluid-md py-fluid-sm shadow-[0_-4px_16px_rgba(0,0,0,0.08)] md:hidden">
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-display text-base leading-tight text-fg">
            {product.title}
          </span>
          <span className="font-sans text-sm text-fg/70">{formatMoney(price)}</span>
        </div>
        <AddToCartButton
          product={product}
          variant={selectedVariant}
          sellingPlan={selectedSellingPlan ? { id: selectedSellingPlan.id, name: selectedSellingPlan.name } : undefined}
          className="shrink-0"
        />
      </div>
    </main>
  );
}
