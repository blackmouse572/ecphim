"use client";

import { ArrowCounterClockwiseIcon, PlayIcon } from "@phosphor-icons/react";
import { Button } from "@repo/design-system/components/base/button";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getResumeEpisode } from "@/lib/watch-progress";
import { getCloudResumeEpisode } from "@/lib/watch-progress-cloud";
import type { IMovie } from "@/types/response";
import type { WatchProgress } from "@/types/watch-progress";

type Resume = {
  href: string;
  episodeSlug: string;
  /** "Tập 5" for series, the resume time for a single film, or null. */
  detail: string | null;
};

const watchHref = (slug: string, episode: string, server: string) =>
  `/movie/${slug}/watch?episode=${encodeURIComponent(episode)}&server=${encodeURIComponent(server)}`;

const episodeLabel = (name: string) =>
  /^\d+$/.test(name) ? `Tập ${name}` : name;

function formatTime(seconds: number) {
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

type ResumePoint = Pick<
  WatchProgress,
  "episodeSlug" | "currentTime" | "lastWatched"
>;

/** The more recent of two resume points. */
function newest(a: ResumePoint | null, b: ResumePoint | null) {
  if (!(a && b)) return a ?? b;
  return Date.parse(b.lastWatched) > Date.parse(a.lastWatched) ? b : a;
}

/** The resume point as a link, if its episode is still listed. */
function toResume(movie: IMovie, progress: ResumePoint | null): Resume | null {
  if (!progress) return null;
  const server = movie.episodes?.find((s) =>
    s.server_data.some((ep) => ep.slug === progress.episodeSlug),
  );
  const episode = server?.server_data.find(
    (ep) => ep.slug === progress.episodeSlug,
  );
  if (!(server && episode)) return null;

  const isSeries = movie.episodes.some((s) => s.server_data.length > 1);
  let detail: string | null = null;
  if (isSeries) {
    detail = episodeLabel(episode.name);
  } else if (progress.currentTime >= 10) {
    detail = `từ ${formatTime(progress.currentTime)}`;
  }
  return {
    href: watchHref(movie.slug, episode.slug, server.server_name),
    episodeSlug: episode.slug,
    detail,
  };
}

/**
 * The hero's watch button. With saved progress for this title, "Tiếp tục xem"
 * becomes the primary action. This device's progress shows right after mount;
 * for signed-in viewers the account's progress is then fetched, so it works
 * across devices, and the more recent of the two wins. For a
 * series resumed past the first episode, "Xem từ tập đầu" stays as a secondary
 * button. A single film has no "from the start" button, because the player
 * restores the saved position anyway.
 */
export function WatchActions({ movie }: { movie: IMovie }) {
  const [resume, setResume] = useState<Resume | null>(null);

  useEffect(() => {
    let cancelled = false;
    const local = getResumeEpisode(movie.slug);
    setResume(toResume(movie, local));

    getCloudResumeEpisode(movie.slug)
      .then((result) => {
        if (cancelled || !result.resume) return;
        const cloud: ResumePoint = {
          episodeSlug: result.resume.episodeSlug,
          currentTime: result.resume.currentTime,
          lastWatched: result.resume.updatedAt,
        };
        setResume(toResume(movie, newest(local, cloud)));
      })
      .catch(() => {
        // Cloud is optional; this device's progress still applies.
      });

    return () => {
      cancelled = true;
    };
  }, [movie]);

  const firstServer = movie.episodes?.find((s) => s.server_data.length > 0);
  const firstEpisode = firstServer?.server_data[0];
  const startHref =
    firstServer && firstEpisode
      ? watchHref(movie.slug, firstEpisode.slug, firstServer.server_name)
      : `/movie/${movie.slug}/watch`;
  const isSeries =
    Boolean(firstEpisode) &&
    movie.episodes.some((s) => s.server_data.length > 1);
  const startLabel =
    isSeries && firstEpisode
      ? `Xem ${episodeLabel(firstEpisode.name).replace(/^Tập/, "tập")}`
      : "Xem ngay";

  if (!resume) {
    return (
      <Button nativeButton={false} render={<Link href={startHref} />} size="lg">
        <PlayIcon data-icon="inline-start" weight="fill" />
        {startLabel}
      </Button>
    );
  }

  const showStartOver = isSeries && resume.episodeSlug !== firstEpisode?.slug;

  return (
    <>
      <Button
        nativeButton={false}
        render={<Link href={resume.href} />}
        size="lg"
      >
        <PlayIcon data-icon="inline-start" weight="fill" />
        Tiếp tục xem
        {resume.detail ? (
          <span className="font-normal opacity-80">· {resume.detail}</span>
        ) : null}
      </Button>
      {showStartOver ? (
        <Button
          nativeButton={false}
          render={<Link href={startHref} />}
          size="lg"
          variant="secondary"
        >
          <ArrowCounterClockwiseIcon data-icon="inline-start" />
          Xem từ tập đầu
        </Button>
      ) : null}
    </>
  );
}
