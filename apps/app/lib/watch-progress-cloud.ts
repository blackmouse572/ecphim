"use server";

import { currentUser } from "@repo/auth/server";
import { database } from "@repo/database";
import { parseWatchProgressInput } from "@/lib/watch-progress-input";
import type { WatchProgressUpdate } from "@/types/watch-progress";
import { WATCH_PROGRESS_CONFIG } from "@/types/watch-progress";

// Cloud-synced watch progress via server actions. We deliberately avoid an
// /api route because apps/app rewrites /api/* to the VSMov proxy. Every action
// reports `signedIn: false` for guests so the client can stop calling them for
// the rest of the page session instead of paying an auth round-trip each time.

export type CloudWatchProgress = {
  currentTime: number;
  duration: number;
  updatedAt: string;
};

export type CloudWatchProgressResult = {
  signedIn: boolean;
  progress: CloudWatchProgress | null;
};

const GUEST: CloudWatchProgressResult = { signedIn: false, progress: null };

const computePercentage = (currentTime: number, duration: number) =>
  duration > 0 ? Math.min(Math.max((currentTime / duration) * 100, 0), 100) : 0;

export async function saveWatchProgressToCloud(
  movieSlug: string,
  episodeSlug: string,
  update: WatchProgressUpdate,
): Promise<CloudWatchProgressResult> {
  const user = await currentUser();
  if (!user) {
    return GUEST;
  }
  // Server action arguments come straight from the client: clamp, then
  // range-check them.
  const currentTime = Math.min(update.currentTime, update.duration);
  const input = parseWatchProgressInput({
    movieSlug,
    episodeSlug,
    currentTime,
    duration: update.duration,
  });
  if (!input || currentTime <= 0) {
    return { signedIn: true, progress: null };
  }

  const percentage = computePercentage(currentTime, update.duration);

  const record = await database.watchProgress.upsert({
    where: {
      userId_movieSlug_episodeSlug: {
        userId: user.id,
        movieSlug,
        episodeSlug,
      },
    },
    create: {
      userId: user.id,
      movieSlug,
      episodeSlug,
      currentTime,
      duration: update.duration,
      percentage,
    },
    update: {
      currentTime,
      duration: update.duration,
      percentage,
    },
  });

  return { signedIn: true, progress: toCloud(record) };
}

export async function getCloudWatchProgress(
  movieSlug: string,
  episodeSlug: string,
): Promise<CloudWatchProgressResult> {
  const user = await currentUser();
  if (!user) {
    return GUEST;
  }
  if (!(movieSlug && episodeSlug)) {
    return { signedIn: true, progress: null };
  }

  const record = await database.watchProgress.findUnique({
    where: {
      userId_movieSlug_episodeSlug: {
        userId: user.id,
        movieSlug,
        episodeSlug,
      },
    },
  });

  return { signedIn: true, progress: record ? toCloud(record) : null };
}

export type CloudResumeResult = {
  signedIn: boolean;
  resume: (CloudWatchProgress & { episodeSlug: string }) | null;
};

/**
 * The episode a signed-in viewer last left unfinished for a movie, so the
 * details page can offer "Tiếp tục xem" on any device.
 */
export async function getCloudResumeEpisode(
  movieSlug: string,
): Promise<CloudResumeResult> {
  const user = await currentUser();
  if (!user) {
    return { signedIn: false, resume: null };
  }
  if (!movieSlug) {
    return { signedIn: true, resume: null };
  }

  const record = await database.watchProgress.findFirst({
    where: {
      userId: user.id,
      movieSlug,
      percentage: { lt: WATCH_PROGRESS_CONFIG.WATCHED_THRESHOLD * 100 },
    },
    orderBy: { updatedAt: "desc" },
  });

  return {
    signedIn: true,
    resume: record
      ? { ...toCloud(record), episodeSlug: record.episodeSlug }
      : null,
  };
}

function toCloud(record: {
  currentTime: number;
  duration: number;
  updatedAt: Date;
}): CloudWatchProgress {
  return {
    currentTime: record.currentTime,
    duration: record.duration,
    updatedAt: record.updatedAt.toISOString(),
  };
}
