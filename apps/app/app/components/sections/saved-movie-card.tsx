"use client";

import { MediaMeta } from "@repo/design-system/components/ecphim/media-tile";
import { PosterCard } from "@repo/design-system/components/ecphim/poster-card";
import Image from "next/image";
import Link from "next/link";
import type { MyListItem } from "@/lib/my-list";
import { resolveImageUrl } from "@/lib/services/image-url";
import { SaveButton } from "../save-button";

/**
 * A saved title, drawn from the snapshot stored with it (no VSMov call). The
 * same shape as MovieCard, with the save button always showing so it is
 * obvious how to take a title off the list.
 */
export function SavedMovieCard({ item }: { item: MyListItem }) {
  return (
    <div className="relative min-w-0">
      <PosterCard
        artwork={
          <Image
            alt=""
            height={264}
            sizes="(min-width: 1024px) 176px, (min-width: 640px) 160px, 144px"
            src={resolveImageUrl(item.image ?? undefined)}
            width={176}
          />
        }
        meta={
          <MediaMeta
            className="text-muted-foreground"
            items={[item.isSeries ? "Phim bộ" : "Phim lẻ"]}
          />
        }
        render={<Link href={`/movie/${item.movieSlug}`} />}
        title={item.movieName}
      />
      <SaveButton
        className="absolute top-2 right-2"
        movieName={item.movieName}
        movieSlug={item.movieSlug}
      />
    </div>
  );
}
