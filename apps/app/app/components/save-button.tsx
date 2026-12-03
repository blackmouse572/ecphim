"use client";

import { BookmarkSimpleIcon, CheckIcon } from "@phosphor-icons/react";
import { Button } from "@repo/design-system/components/base/button";
import { cn } from "@repo/design-system/lib/utils";
import { useSavedMovie } from "@/lib/use-my-list";

type SaveButtonProps = {
  movieSlug: string;
  movieName: string;
  /**
   * `card` is a small icon button laid over a poster. `hero` is a labelled
   * button for the movie page next to "Xem ngay".
   */
  appearance?: "card" | "hero";
  className?: string;
};

/**
 * Adds a title to "Danh sách của tôi" or takes it off. Guests are sent to
 * sign in and come back to the same page.
 */
export function SaveButton({
  movieSlug,
  movieName,
  appearance = "card",
  className,
}: SaveButtonProps) {
  const { saved, pending, toggle } = useSavedMovie(movieSlug);
  const label = saved
    ? `Bỏ ${movieName} khỏi Danh sách của tôi`
    : `Thêm ${movieName} vào Danh sách của tôi`;

  if (appearance === "hero") {
    return (
      <Button
        aria-pressed={saved}
        className={className}
        data-saved={saved}
        disabled={pending}
        onClick={() => void toggle()}
        size="lg"
        title={label}
        variant="secondary"
      >
        {saved ? (
          <CheckIcon data-icon="inline-start" weight="bold" />
        ) : (
          <BookmarkSimpleIcon data-icon="inline-start" />
        )}
        {saved ? "Đã lưu" : "Lưu phim"}
      </Button>
    );
  }

  return (
    <Button
      aria-label={label}
      aria-pressed={saved}
      className={cn(
        "squircle rounded-(--radius-squircle-sm) text-white",
        className,
      )}
      data-saved={saved}
      disabled={pending}
      onClick={() => void toggle()}
      size="icon-sm"
      title={label}
      variant="overlay"
    >
      <BookmarkSimpleIcon weight={saved ? "fill" : "bold"} />
    </Button>
  );
}
