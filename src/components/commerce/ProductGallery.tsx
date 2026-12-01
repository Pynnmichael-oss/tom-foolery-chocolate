"use client";

import { useState } from "react";
import Image from "next/image";

type GalleryImage = {
  url: string;
  altText: string | null;
  width?: number | null;
  height?: number | null;
};

/**
 * Product photo gallery: one large image with a row of thumbnails below
 * when there's more than one. Shared by the PDP (ProductDetail) and the
 * limited-release gift pages (/gifts/[slug]).
 */
export function ProductGallery({
  images,
  title,
  className = "",
}: {
  images: GalleryImage[];
  /** Product title, used for alt text when a photo has none. */
  title: string;
  className?: string;
}) {
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const activeImage = images[activeImageIndex];

  return (
    <div className={`flex flex-col gap-fluid-sm ${className}`}>
      <div className="aspect-square overflow-hidden rounded-2xl bg-tf-black/5">
        {activeImage ? (
          <Image
            src={activeImage.url}
            alt={
              activeImage.altText ||
              (activeImageIndex === 0 ? title : `${title}, photo ${activeImageIndex + 1} of ${images.length}`)
            }
            width={activeImage.width ?? 1000}
            height={activeImage.height ?? 1000}
            className="h-full w-full object-contain"
            // Matches the gallery column's actual rendered width
            // (half the max-w-6xl grid at md+, full-bleed below it).
            // Without this, next/image has no `sizes` to size a
            // srcset against and falls back to ~1x/2x of the `width`
            // prop above — Shopify's real (large) image dimension —
            // requesting the full-resolution original even on mobile.
            sizes="(min-width: 768px) 50vw, 100vw"
            priority
          />
        ) : (
          // /70 not /40 — WCAG AA (/40 measures 2.24:1, fails)
          <div className="flex h-full w-full items-center justify-center text-fg/70">No image available</div>
        )}
      </div>

      {images.length > 1 && (
        <div className="flex flex-wrap gap-fluid-xs">
          {images.map((image, i) => (
            <button
              key={image.url + i}
              type="button"
              onClick={() => setActiveImageIndex(i)}
              aria-label={`View image ${i + 1} of ${images.length}`}
              aria-current={i === activeImageIndex}
              className={`h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-lg transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tf-cinnamon ${
                i === activeImageIndex ? "opacity-100 ring-2 ring-tf-cinnamon" : "opacity-60 hover:opacity-100"
              }`}
            >
              <Image src={image.url} alt="" width={64} height={64} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
