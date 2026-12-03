"use server";

import { currentUser } from "@repo/auth/server";
import { database } from "@repo/database";
import { episodeCount, findNewEpisodes } from "@/lib/episode-alerts-core";
import { getFreshMovieDetail } from "@/lib/services/movie";

// New episode alerts. A user follows a series by saving it to My list or by
// watching any episode of it. There is no cron: the bell in the header asks
// for its alerts after the page loads, and that call re-checks the followed
// series at most once every CHECK_INTERVAL_MS. Server actions, not an /api
// route, because apps/app rewrites /api/* to VSMov.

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

const CHECK_INTERVAL_MS = 30 * 60 * 1000;
/** Most series checked per user, newest activity first. */
const MAX_FOLLOWED = 30;
/** Watch history older than this no longer counts as following. */
const HISTORY_DAYS = 60;
const LIST_LIMIT = 20;
/** Detail requests in flight at once, to stay under VSMov's rate limit. */
const CONCURRENCY = 5;

const GUEST: EpisodeAlertsResult = { signedIn: false, unread: 0, items: [] };

export async function getEpisodeAlerts(): Promise<EpisodeAlertsResult> {
  const user = await currentUser();
  if (!user) {
    return GUEST;
  }

  try {
    await refreshEpisodeAlerts(user.id);
  } catch (error) {
    // Alerts already stored still show; the next load tries again.
    console.error("Failed to check for new episodes:", error);
  }
  await markWatchedAlertsRead(user.id);

  const [rows, unread] = await Promise.all([
    database.episodeAlert.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: LIST_LIMIT,
    }),
    database.episodeAlert.count({
      where: { userId: user.id, readAt: null },
    }),
  ]);

  return {
    signedIn: true,
    unread,
    items: rows.map((row) => ({
      id: row.id,
      movieSlug: row.movieSlug,
      movieName: row.movieName,
      image: row.image,
      episodeSlug: row.episodeSlug,
      episodeName: row.episodeName,
      serverName: row.serverName,
      createdAt: row.createdAt.toISOString(),
      read: row.readAt !== null,
    })),
  };
}

/** Marks every alert read, which clears the badge. */
export async function markEpisodeAlertsRead(): Promise<{ signedIn: boolean }> {
  const user = await currentUser();
  if (!user) {
    return { signedIn: false };
  }
  await database.episodeAlert.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  return { signedIn: true };
}

/** Series the user follows: My list series first, then recent history. */
async function followedSlugs(userId: string): Promise<string[]> {
  const since = new Date(Date.now() - HISTORY_DAYS * 24 * 60 * 60 * 1000);
  const [saved, watched] = await Promise.all([
    database.savedMovie.findMany({
      where: { userId, isSeries: true },
      orderBy: { createdAt: "desc" },
      take: MAX_FOLLOWED,
      select: { movieSlug: true },
    }),
    database.watchProgress.findMany({
      where: { userId, updatedAt: { gte: since } },
      orderBy: { updatedAt: "desc" },
      distinct: ["movieSlug"],
      take: MAX_FOLLOWED,
      select: { movieSlug: true },
    }),
  ]);
  const slugs = new Set<string>();
  for (const row of [...saved, ...watched]) {
    slugs.add(row.movieSlug);
  }
  return Array.from(slugs).slice(0, MAX_FOLLOWED);
}

async function refreshEpisodeAlerts(userId: string, now = new Date()) {
  const lastCheck = await database.seriesFollowState.findFirst({
    where: { userId },
    orderBy: { checkedAt: "desc" },
    select: { checkedAt: true },
  });
  if (
    lastCheck &&
    now.getTime() - lastCheck.checkedAt.getTime() < CHECK_INTERVAL_MS
  ) {
    return;
  }

  const slugs = await followedSlugs(userId);
  if (slugs.length === 0) {
    return;
  }

  const states = await database.seriesFollowState.findMany({
    where: { userId, movieSlug: { in: slugs } },
  });
  const known = new Map(states.map((state) => [state.movieSlug, state]));

  const checked: string[] = [];
  for (let i = 0; i < slugs.length; i += CONCURRENCY) {
    const batch = slugs.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (movieSlug) => {
        let movie: Awaited<ReturnType<typeof getFreshMovieDetail>>;
        try {
          movie = await getFreshMovieDetail(movieSlug);
        } catch {
          // Gone from VSMov or rate limited: try again next time.
          return;
        }
        const count = episodeCount(movie);
        const state = known.get(movieSlug);

        if (!state) {
          // First sighting is the baseline, so following a series with 20
          // episodes out doesn't raise 20 alerts.
          await database.seriesFollowState.upsert({
            where: { userId_movieSlug: { userId, movieSlug } },
            create: { userId, movieSlug, episodeCount: count, checkedAt: now },
            update: { episodeCount: count, checkedAt: now },
          });
          return;
        }

        if (count === state.episodeCount) {
          checked.push(movieSlug);
          return;
        }

        const added =
          count > state.episodeCount
            ? findNewEpisodes(state.episodeCount, movie)
            : [];
        if (added.length > 0) {
          await database.episodeAlert.createMany({
            data: added.map((episode) => ({
              userId,
              movieSlug,
              movieName: movie.name,
              image: movie.poster_url || movie.thumb_url || null,
              episodeSlug: episode.episodeSlug,
              episodeName: episode.episodeName,
              serverName: episode.serverName,
              createdAt: now,
            })),
            // An episode that left and came back alerts only once.
            skipDuplicates: true,
          });
        }
        await database.seriesFollowState.update({
          where: { id: state.id },
          data: { episodeCount: count, checkedAt: now },
        });
      }),
    );
  }

  if (checked.length > 0) {
    await database.seriesFollowState.updateMany({
      where: { userId, movieSlug: { in: checked } },
      data: { checkedAt: now },
    });
  }
}

/** An alert for an episode the user has since opened is no longer news. */
async function markWatchedAlertsRead(userId: string) {
  const unread = await database.episodeAlert.findMany({
    where: { userId, readAt: null },
    select: { id: true, movieSlug: true, episodeSlug: true },
    take: 100,
  });
  if (unread.length === 0) {
    return;
  }
  const watched = await database.watchProgress.findMany({
    where: {
      userId,
      OR: unread.map(({ movieSlug, episodeSlug }) => ({
        movieSlug,
        episodeSlug,
      })),
    },
    select: { movieSlug: true, episodeSlug: true },
  });
  if (watched.length === 0) {
    return;
  }
  const seen = new Set(watched.map((w) => `${w.movieSlug}/${w.episodeSlug}`));
  const ids = unread
    .filter((alert) => seen.has(`${alert.movieSlug}/${alert.episodeSlug}`))
    .map((alert) => alert.id);
  if (ids.length > 0) {
    await database.episodeAlert.updateMany({
      where: { id: { in: ids } },
      data: { readAt: new Date() },
    });
  }
}
