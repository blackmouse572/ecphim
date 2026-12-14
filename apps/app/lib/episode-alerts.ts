"use server";

import {
  currentUser,
  fetchAuthMutation,
  fetchAuthQuery,
} from "@repo/auth/server";
import { api } from "@repo/backend/convex/_generated/api";
import { episodeCount, findNewEpisodes } from "@/lib/episode-alerts-core";
import { mapLimit } from "@/lib/services/map-limit";
import { getFreshMovieDetail } from "@/lib/services/movie";

// New episode alerts. A user follows a series by saving it to My list or by
// watching any episode of it. There is no cron: the bell in the header asks
// for its alerts after the page loads, and that call re-checks the followed
// series at most once every 30 minutes (packages/backend/convex/
// episodeAlerts.ts decides when, and which series). Server actions, not an
// /api route, because apps/app rewrites /api/* to VSMov.

export type EpisodeAlertItem = {
  id: string;
  movieSlug: string;
  movieName: string;
  image: string | null;
  episodeSlug: string;
  episodeName: string;
  serverName: string | null;
  createdAt: string;
  read: boolean;
};

export type EpisodeAlertsResult = {
  signedIn: boolean;
  unread: number;
  items: EpisodeAlertItem[];
};

/** Detail requests in flight at once, to stay under VSMov's rate limit. */
const CONCURRENCY = 5;

const GUEST: EpisodeAlertsResult = { signedIn: false, unread: 0, items: [] };

export async function getEpisodeAlerts(): Promise<EpisodeAlertsResult> {
  const user = await currentUser();
  if (!user) {
    return GUEST;
  }

  try {
    await refreshEpisodeAlerts();
  } catch (error) {
    // Alerts already stored still show; the next load tries again.
    console.error("Failed to check for new episodes:", error);
  }

  // Also marks alerts for episodes the viewer has since opened as read.
  const result = await fetchAuthMutation(
    api.episodeAlerts.listAndMarkWatched,
    {},
  );
  if (result === null) {
    return GUEST;
  }

  return {
    signedIn: true,
    unread: result.unread,
    items: result.items.map((item) => ({
      ...item,
      createdAt: new Date(item.createdAt).toISOString(),
    })),
  };
}

/** Marks every alert read, which clears the badge. */
export async function markEpisodeAlertsRead(): Promise<{ signedIn: boolean }> {
  const user = await currentUser();
  if (!user) {
    return { signedIn: false };
  }
  const result = await fetchAuthMutation(api.episodeAlerts.markAllRead, {});
  return { signedIn: result !== null };
}

async function refreshEpisodeAlerts() {
  const plan = await fetchAuthQuery(api.episodeAlerts.plan, {});
  if (!plan?.due || plan.follows.length === 0) {
    return;
  }

  const results = await mapLimit(plan.follows, CONCURRENCY, async (follow) => {
    let movie: Awaited<ReturnType<typeof getFreshMovieDetail>>;
    try {
      movie = await getFreshMovieDetail(follow.movieSlug);
    } catch {
      // Gone from VSMov or rate limited: try again next time.
      return null;
    }
    const count = episodeCount(movie);
    // The first sighting (no count yet) is the baseline, so following a
    // series with 20 episodes out doesn't raise 20 alerts.
    const added =
      follow.episodeCount !== null && count > follow.episodeCount
        ? findNewEpisodes(follow.episodeCount, movie)
        : [];
    return {
      movieSlug: follow.movieSlug,
      movieName: movie.name,
      image: movie.poster_url || movie.thumb_url || null,
      episodeCount: count,
      added: added.map((episode) => ({
        episodeSlug: episode.episodeSlug,
        episodeName: episode.episodeName,
        serverName: episode.serverName ?? null,
      })),
    };
  });

  const checked = results.filter(
    (result): result is NonNullable<typeof result> => result !== null,
  );
  if (checked.length > 0) {
    await fetchAuthMutation(api.episodeAlerts.applyCheck, { results: checked });
  }
}
