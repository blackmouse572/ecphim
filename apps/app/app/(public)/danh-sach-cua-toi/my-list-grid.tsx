"use client";

import { BookmarkSimpleIcon } from "@phosphor-icons/react";
import { Button } from "@repo/design-system/components/base/button";
import {
  MediaRow,
  MediaRowItem,
} from "@repo/design-system/components/ecphim/media-row";
import Link from "next/link";
import type { MyListItem } from "@/lib/my-list";
import { useSavedSlugs } from "@/lib/use-my-list";
import { SavedMovieCard } from "../../components/sections/saved-movie-card";

/** The saved titles as a grid. A title taken off the list leaves at once. */
export function MyListGrid({ items }: { items: MyListItem[] }) {
  const saved = useSavedSlugs();
  const visible = saved
    ? items.filter((item) => saved.has(item.movieSlug))
    : items;

  if (visible.length === 0) {
    return (
      <div className="squircle surface grid justify-items-center gap-3 rounded-(--radius-squircle-lg) bg-muted/40 px-6 py-14 text-center">
        <BookmarkSimpleIcon className="size-8 text-muted-foreground" />
        <div className="grid gap-1">
          <p className="font-semibold">Chưa có phim nào</p>
          <p className="max-w-[42ch] text-muted-foreground text-sm">
            Bấm “Lưu phim” trên trang phim, hoặc biểu tượng dấu trang trên
            poster, để thêm phim vào đây.
          </p>
        </div>
        <Button nativeButton={false} render={<Link href="/discover" />}>
          Khám phá phim
        </Button>
      </div>
    );
  }

  return (
    <MediaRow layout="grid">
      {visible.map((item) => (
        <MediaRowItem key={item.movieSlug}>
          <SavedMovieCard item={item} />
        </MediaRowItem>
      ))}
    </MediaRow>
  );
}
