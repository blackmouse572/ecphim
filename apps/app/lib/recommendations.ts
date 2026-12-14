"use server";

import { currentUser } from "@repo/auth/server";
import { database } from "@repo/database";
import { mapLimit } from "@/lib/services/map-limit";
import { fetchMovieList, getMovieDetail } from "@/lib/services/movie";
import {
  detailBonus,
  planLists,
  type RecommendationItem,
  scoreCandidates,
  sortCandidates,
  toRecommendationItem,
} from "@/lib/services/recommendations";
import { fetchSeriesParts } from "@/lib/services/series";
import type { IMovie } from "@/types/response";

// "Vì bạn đã xem…" on the home page. Like "Tiếp tục xem", it loads on the
// client through this action because the home page is cached for everyone.
// Guests and viewers with no history get nothing.

export type RecommendationsResult = {
  /** The title the row is named after: the viewer's latest one. */
  seed: { slug: string; name: string } | null;
  items: RecommendationItem[];
};

const EMPTY: RecommendationsResult = { seed: null, items: [] };

/** Rows of history read, enough to know most of what the viewer has seen. */
const HISTORY_ROWS = 300;
/** Recent titles that shape the genre mix. */
const RECENT_TITLES = 5;
/** Candidates whose detail is read for the people and genre bonus. */
const ENRICH_COUNT = 16;
const DETAIL_CONCURRENCY = 6;
const MAX_ITEMS = 15;
/** Fewer than this and the row isn't worth showing. */
const MIN_ITEMS = 4;
/** Recent titles whose sequels and other parts lead the row. */
const SERIES_SEEDS = 3;

export async function getRecommendations(): Promise<RecommendationsResult> {
  const user = await currentUser();
  if (!user) return EMPTY;

  const rows = await database.watchProgress.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    select: { movieSlug: true },
    take: HISTORY_ROWS,
  });

  // Distinct titles, newest first.
  const watched = new Set<string>();
  const history: string[] = [];
  for (const { movieSlug } of rows) {
    if (watched.has(movieSlug)) continue;
    watched.add(movieSlug);
    history.push(movieSlug);
  }
  if (history.length === 0) return EMPTY;

  const recent = (
    await Promise.all(
      history
        .slice(0, RECENT_TITLES)
        .map((slug) => getMovieDetail(slug).catch(() => null)),
    )
  ).filter((movie): movie is IMovie => movie !== null);
  const seed = recent[0];
  if (!seed) return EMPTY;

  const plan = planLists(recent);
  const [seriesLists, results] = await Promise.all([
    // Other parts of what the viewer watched lately (Iron Man -> Iron Man 2,
    // 3), the latest title's first. These lead the row.
    Promise.all(
      recent
        .slice(0, SERIES_SEEDS)
        .map((movie) =>
          fetchSeriesParts(movie, watched).catch(() => [] as IMovie[]),
        ),
    ),
    Promise.all(
      plan.map(({ params, weight }) =>
        fetchMovieList(params)
          .then((list) => ({ weight, items: list.items }))
          .catch(() => ({ weight, items: [] as IMovie[] })),
      ),
    ),
  ]);
  const series: IMovie[] = [];
  const seriesSlugs = new Set<string>();
  for (const movie of seriesLists.flat()) {
    if (seriesSlugs.has(movie.slug)) continue;
    seriesSlugs.add(movie.slug);
    series.push(movie);
  }

  const candidates = scoreCandidates(
    results,
    new Set([...watched, ...seriesSlugs]),
  );
  const head = candidates.slice(0, ENRICH_COUNT);
  const details = await mapLimit(head, DETAIL_CONCURRENCY, (candidate) =>
    getMovieDetail(candidate.movie.slug).catch(() => null),
  );

  const enriched = sortCandidates(
    head.map((candidate, index) => {
      const detail = details[index];
      return detail
        ? {
            ...candidate,
            movie: detail,
            score: candidate.score + detailBonus(seed, detail),
          }
        : candidate;
    }),
  );
  const ranked = [
    ...series,
    ...[...enriched, ...candidates.slice(ENRICH_COUNT)].map((c) => c.movie),
  ].slice(0, MAX_ITEMS);

  if (ranked.length < MIN_ITEMS) return EMPTY;

  return {
    seed: { slug: seed.slug, name: seed.name },
    items: ranked.map(toRecommendationItem),
  };
}
