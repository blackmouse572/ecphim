"use client";

import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { buttonStyles } from "@repo/design-system/components/variants/buttonVariants";
import { cn } from "@repo/design-system/lib/utils";
import type * as React from "react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

type MediaRowProps = Omit<React.ComponentProps<"section">, "title"> & {
  title?: React.ReactNode;
  /** Shown at the end of the header, usually a "Xem tất cả" link. */
  action?: React.ReactNode;
  /**
   * `row` scrolls sideways with snap points and soft fades at the edges, with
   * prev/next buttons in the header on pointer devices. `grid` wraps into
   * columns (for browse pages).
   */
  layout?: "row" | "grid";
};

/**
 * A titled list of posters. The items render on the server, so every one is a
 * crawlable link in the HTML. The only client code is the prev/next buttons:
 * touch, trackpads and shift + wheel scroll the list natively, but a plain
 * mouse wheel can't, so without the buttons most of a row is out of reach.
 */
function MediaRow({
  className,
  title,
  action,
  layout = "row",
  children,
  ...props
}: MediaRowProps) {
  const headingId = useId();
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const isRow = layout === "row";
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }
    // A pixel of slack, because fractional widths never quite reach the end.
    const max = list.scrollWidth - list.clientWidth - 1;
    setEdges({ start: list.scrollLeft <= 1, end: list.scrollLeft >= max });
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!(isRow && list)) {
      return;
    }
    measure();
    list.addEventListener("scroll", measure, { passive: true });
    // Items load late (images, client rows) and the window resizes.
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    observer?.observe(list);
    return () => {
      list.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [isRow, measure]);

  const page = (direction: -1 | 1) => {
    const list = listRef.current;
    if (!list) {
      return;
    }
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // Most of a screen, so the last item seen stays in view as a landmark.
    list.scrollBy({
      left: direction * list.clientWidth * 0.85,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  const controls = isRow ? (
    <div className="hidden shrink-0 items-center gap-1.5 md:flex">
      <button
        aria-controls={listId}
        aria-label="Xem trước"
        className={buttonStyles({ intent: "outline", size: "sq-sm" })}
        disabled={edges.start}
        onClick={() => page(-1)}
        type="button"
      >
        <CaretLeft data-slot="icon" weight="bold" />
      </button>
      <button
        aria-controls={listId}
        aria-label="Xem tiếp"
        className={buttonStyles({ intent: "outline", size: "sq-sm" })}
        disabled={edges.end}
        onClick={() => page(1)}
        type="button"
      >
        <CaretRight data-slot="icon" weight="bold" />
      </button>
    </div>
  ) : null;

  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      className={cn("grid min-w-0 gap-3.5", className)}
      data-slot="media-row"
      {...props}
    >
      {title || action || controls ? (
        <div className="flex items-center justify-between gap-3">
          {title ? (
            <h2
              className="min-w-0 font-semibold text-lg tracking-[-0.015em] md:text-xl"
              id={headingId}
            >
              {title}
            </h2>
          ) : (
            <span />
          )}
          {action || controls ? (
            <div className="flex shrink-0 items-center gap-4">
              {action}
              {controls}
            </div>
          ) : null}
        </div>
      ) : null}
      <ul
        className={cn(
          // `relative` keeps absolutely placed children (like sr-only text)
          // inside the scroller. Without it they escape to the page and widen
          // it, so phones zoom the whole page out.
          "group/row relative",
          layout === "row"
            ? "-mx-4 md:-mx-6 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-2.5rem),transparent)] [scrollbar-width:none] md:scroll-px-6 md:gap-4 md:px-6 [&::-webkit-scrollbar]:hidden"
            : "grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4 md:gap-x-4 lg:grid-cols-6",
        )}
        data-layout={layout}
        id={listId}
        ref={listRef}
      >
        {children}
      </ul>
    </section>
  );
}

/**
 * One item in a MediaRow. In a `row`, `poster` items fit a 2:3 PosterCard and
 * `wide` items fit a 16:9 still or a tile.
 */
function MediaRowItem({
  className,
  size = "poster",
  ...props
}: React.ComponentProps<"li"> & { size?: "poster" | "wide" }) {
  return (
    <li
      className={cn(
        "min-w-0 list-none group-data-[layout=row]/row:shrink-0 group-data-[layout=row]/row:snap-start",
        size === "wide"
          ? "group-data-[layout=row]/row:w-64 sm:group-data-[layout=row]/row:w-72 lg:group-data-[layout=row]/row:w-80"
          : "group-data-[layout=row]/row:w-36 sm:group-data-[layout=row]/row:w-40 lg:group-data-[layout=row]/row:w-44",
        className,
      )}
      data-slot="media-row-item"
      {...props}
    />
  );
}

/** The look of the "Xem tất cả" link in a MediaRow header (put it on next/link). */
const mediaRowActionClassName =
  "rounded-md font-medium text-muted-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";

export { MediaRow, MediaRowItem, mediaRowActionClassName };
