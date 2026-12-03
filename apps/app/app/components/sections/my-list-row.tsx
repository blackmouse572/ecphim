"use client";

import {
  MediaRow,
  MediaRowItem,
  mediaRowActionClassName,
} from "@repo/design-system/components/ecphim/media-row";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MY_LIST_PATH } from "@/lib/constants";
import { getMyList, type MyListItem } from "@/lib/my-list";
import { useSavedSlugs } from "@/lib/use-my-list";
import { SavedMovieCard } from "./saved-movie-card";
import { SectionShell } from "./section-shell";

const ROW_SIZE = 20;

/**
 * "Danh sách của tôi" on the home page: the signed-in viewer's saved titles,
 * newest first. It loads after the page (the home page is cached for
 * everyone) and renders nothing for guests or an empty list. A title taken
 * off the list anywhere on the page leaves the row straight away.
 */
export function MyListRow() {
  const [items, setItems] = useState<MyListItem[]>([]);
  const saved = useSavedSlugs();

  useEffect(() => {
    let cancelled = false;
    getMyList(ROW_SIZE)
      .then((result) => {
        if (!cancelled) {
          setItems(result.items);
        }
      })
      .catch(() => {
        // The row is optional; a failed load just leaves it out.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = saved
    ? items.filter((item) => saved.has(item.movieSlug))
    : items;
  if (visible.length === 0) {
    return null;
  }

  return (
    <SectionShell>
      <MediaRow
        action={
          <Link className={mediaRowActionClassName} href={MY_LIST_PATH}>
            Xem tất cả
          </Link>
        }
        title="Danh sách của tôi"
      >
        {visible.map((item) => (
          <MediaRowItem key={item.movieSlug}>
            <SavedMovieCard item={item} />
          </MediaRowItem>
        ))}
      </MediaRow>
    </SectionShell>
  );
}
