"use client";

import { BellIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@repo/design-system/components/base/button";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@repo/design-system/components/base/popover";
import { cn } from "@repo/design-system/lib/utils";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type EpisodeAlertItem,
  type EpisodeAlertsResult,
  getEpisodeAlerts,
  markEpisodeAlertsRead,
} from "@/lib/episode-alerts";
import { episodeWatchUrl } from "@/lib/episode-alerts-core";
import { resolveImageUrl } from "@/lib/services/image-url";

/** Re-ask when the tab comes back after this long. */
const REFRESH_AFTER_MS = 5 * 60 * 1000;

const relativeTime = new Intl.RelativeTimeFormat("vi", { numeric: "auto" });

export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) {
      return relativeTime.format(Math.round(seconds / size), unit);
    }
  }
  return "Vừa xong";
}

/**
 * The header bell: new episodes of the series the viewer follows (saved to
 * My list or watched). Loads after the page, like "Tiếp tục xem", and renders
 * nothing for guests. Opening it clears the badge.
 */
export function EpisodeAlertsBell() {
  const [result, setResult] = useState<EpisodeAlertsResult | null>(null);
  const loadedAt = useRef(0);

  const load = useCallback(() => {
    loadedAt.current = Date.now();
    getEpisodeAlerts()
      .then(setResult)
      .catch(() => {
        // The bell is optional; a failed load leaves it as it was.
      });
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - loadedAt.current > REFRESH_AFTER_MS
      ) {
        load();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  if (!result?.signedIn) {
    return null;
  }

  return (
    <EpisodeAlertsPopover
      items={result.items}
      onOpen={() => {
        if (result.unread === 0) {
          return;
        }
        // Clear the badge now; the rows keep their "new" mark until the
        // popover closes so the viewer can still see which ones are new.
        setResult({ ...result, unread: 0 });
        markEpisodeAlertsRead().catch(() => undefined);
      }}
      onClose={() =>
        setResult((current) =>
          current
            ? {
                ...current,
                items: current.items.map((item) => ({ ...item, read: true })),
              }
            : current,
        )
      }
      unread={result.unread}
    />
  );
}

export function EpisodeAlertsPopover({
  items,
  unread,
  onOpen,
  onClose,
}: {
  items: EpisodeAlertItem[];
  unread: number;
  onOpen?: () => void;
  onClose?: () => void;
}) {
  const label =
    unread > 0 ? `Thông báo tập mới, ${unread} chưa xem` : "Thông báo tập mới";

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) {
          onOpen?.();
        } else {
          onClose?.();
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            aria-label={label}
            className="relative size-9 rounded-(--radius-squircle-sm) text-muted-foreground hover:text-foreground"
            size="icon-lg"
            variant="ghost"
          />
        }
      >
        <BellIcon aria-hidden className="size-4.5" weight="bold" />
        {unread > 0 ? (
          <span
            aria-hidden
            className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-semibold text-[0.625rem] text-primary-foreground tabular-nums leading-none ring-2 ring-background"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex h-11 items-center px-4">
          <PopoverTitle>Tập mới</PopoverTitle>
        </div>
        {items.length === 0 ? (
          <p className="px-4 pb-4 text-muted-foreground text-sm">
            Chưa có tập mới. Lưu phim bộ vào danh sách hoặc xem một tập, chúng
            tôi sẽ báo khi có tập tiếp theo.
          </p>
        ) : (
          <ul className="max-h-[min(24rem,var(--available-height))] overflow-y-auto overscroll-contain px-1.5 pb-1.5">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  className="squircle flex items-center gap-3 rounded-(--radius-squircle-sm) p-2 outline-none transition-colors duration-100 hover:bg-foreground/5 focus-visible:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50"
                  href={episodeWatchUrl(item)}
                >
                  <Image
                    alt=""
                    className="squircle aspect-video w-20 shrink-0 rounded-[0.625rem] bg-muted object-cover"
                    height={45}
                    src={resolveImageUrl(item.image ?? undefined)}
                    width={80}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-sm">
                      {item.movieName}
                    </span>
                    <span className="block truncate text-muted-foreground text-xs">
                      {item.episodeName} đã ra · {timeAgo(item.createdAt)}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      item.read ? "bg-transparent" : "bg-primary",
                    )}
                  />
                  {item.read ? null : <span className="sr-only">Mới</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
