"use server";

import {
  currentUser,
  fetchAuthMutation,
  fetchAuthQuery,
} from "@repo/auth/server";
import { api } from "@repo/backend/convex/_generated/api";
import { parseWatchProgressInput } from "@/lib/watch-progress-input";
import type { WatchProgressUpdate } from "@/types/watch-progress";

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

  const record = await fetchAuthMutation(api.watchProgress.save, {
    movieSlug,
    episodeSlug,
    currentTime,
    duration: update.duration,
    percentage,
  });

  return record === null
    ? GUEST
    : { signedIn: true, progress: toCloud(record) };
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

  const record = await fetchAuthQuery(api.watchProgress.get, {
    movieSlug,
    episodeSlug,
  });

  return { signedIn: true, progress: record ? toCloud(record) : null };
}

function toCloud(record: {
  currentTime: number;
  duration: number;
  /** ms since epoch. */
  updatedAt: number;
}): CloudWatchProgress {
  return {
    currentTime: record.currentTime,
    duration: record.duration,
    updatedAt: new Date(record.updatedAt).toISOString(),
  };
}
