"use client";

import {
  MediaRow,
  MediaRowItem,
} from "@repo/design-system/components/ecphim/media-row";
import { MediaMeta } from "@repo/design-system/components/ecphim/media-tile";
import { PosterCard } from "@repo/design-system/components/ecphim/poster-card";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  getRecommendations,
  type RecommendationsResult,
} from "@/lib/recommendations";
import { resolveImageUrl } from "@/lib/services/image-url";
import { SectionShell } from "./section-shell";

/**
 * "Vì bạn đã xem…": titles picked from the signed-in viewer's watch history.
 * Loads after the page because the home page itself is cached for everyone.
 * Renders nothing for guests or an empty history.
 */
export function Recommendations() {
  const [result, setResult] = useState<RecommendationsResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    getRecommendations()
      .then((next) => {
        if (!cancelled) {
          setResult(next);
        }
      })
      .catch(() => {
        // The row is optional; a failed load just leaves it out.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return result ? <RecommendationsRow {...result} /> : null;
}

/** The row itself, for recommendations already loaded. */
export function RecommendationsRow({ seed, items }: RecommendationsResult) {
  if (!seed || items.length === 0) {
    return null;
  }

  return (
    <SectionShell>
      <MediaRow
        title={
          <>
            Vì bạn đã xem{" "}
            <Link
              className="underline-offset-4 hover:underline"
              href={`/movie/${seed.slug}`}
            >
              {seed.name}
            </Link>
          </>
        }
      >
        {items.map((item) => (
          <MediaRowItem key={item.slug}>
            <PosterCard
              artwork={
                <Image
                  alt=""
                  height={264}
                  sizes="(min-width: 1024px) 176px, (min-width: 640px) 160px, 144px"
                  src={resolveImageUrl(item.poster || undefined)}
                  width={176}
                />
              }
              badge={item.quality ?? undefined}
              meta={
                <MediaMeta
                  className="text-muted-foreground"
                  items={item.label ? [item.label] : []}
                  rating={item.rating ?? undefined}
                  year={item.year ?? undefined}
                />
              }
              render={<Link href={`/movie/${item.slug}`} />}
              title={item.name}
            />
          </MediaRowItem>
        ))}
      </MediaRow>
    </SectionShell>
  );
}
