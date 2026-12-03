import type { IMovie } from "@/types/response";
import type { FetchMovieListParams } from "./movie";

/**
 * Personal recommendations ("Vì bạn đã xem…") built from watch history.
 *
 * VSMov has no recommendation endpoint, and list items carry no genres or
 * people, so this works in two cheap steps:
 *
 * 1. Plan a few genre and country lists from the viewer's recent titles,
 *    the latest one counting most. These are the same cached list requests
 *    for everyone who likes the same genres.
 * 2. Score every title by the lists it shows up in, then read the detail of
 *    the best few (cached for a day) to reward a shared director, actors and
 *    genres with the title the row is named after.
 *
 * Everything here is pure so it can be tested without the API.
 */

export type PlannedList = {
  params: FetchMovieListParams;
  weight: number;
};

/** Genres taken from history, at most. */
const TOP_GENRES = 3;

const PLACEHOLDER_PEOPLE = new Set(["", "đang cập nhật", "updating", "n/a"]);

/** Actor and director names worth comparing: trimmed, lowercased, no placeholders. */
export function cleanPeople(names: string[] | undefined): string[] {
  return (names ?? [])
    .map((name) => name.trim().toLowerCase())
    .filter((name) => !PLACEHOLDER_PEOPLE.has(name));
}

/**
 * Weight each genre by how recently the viewer watched it: the latest title
 * counts 1, the one before 1/2, then 1/3 and so on.
 */
export function genreWeights(recent: IMovie[]): Map<string, number> {
  const weights = new Map<string, number>();
  recent.forEach((movie, index) => {
    const weight = 1 / (index + 1);
    for (const genre of movie.category ?? []) {
      weights.set(genre.slug, (weights.get(genre.slug) ?? 0) + weight);
    }
  });
  return weights;
}

/**
 * The lists to fetch. `recent` is newest first, so `recent[0]` is the title
 * the row is named after.
 *
 * - The top genre within the seed's country (VSMov's /the-loai honours a
 *   country filter), the closest match, so it weighs most.
 * - Each of the top genres on its own.
 * - The seed's country on its own, a weaker signal.
 */
export function planLists(recent: IMovie[], limit = 24): PlannedList[] {
  const seed = recent[0];
  if (!seed) return [];

  const genres = [...genreWeights(recent).entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_GENRES);
  const country = seed.country?.[0]?.slug;
  const base = { limit, sort_field: "modified.time" as const };

  const lists: PlannedList[] = [];
  const top = genres[0];
  if (top && country) {
    lists.push({ params: { ...base, category: top[0], country }, weight: 2 });
  }
  for (const [slug, weight] of genres) {
    // Scale to 1 for the top genre so a long history doesn't inflate scores.
    lists.push({
      params: { ...base, category: slug },
      weight: weight / (top?.[1] ?? 1),
    });
  }
  if (country) {
    lists.push({ params: { ...base, country }, weight: 0.75 });
  }
  return lists;
}

export type Candidate = {
  movie: IMovie;
  score: number;
  /** First appearance across the lists, to break ties newest first. */
  order: number;
};

/**
 * Score each title by the weights of the lists it appears in, leaving out
 * anything the viewer has already watched. Best first.
 */
export function scoreCandidates(
  results: { weight: number; items: IMovie[] }[],
  watched: Set<string>,
): Candidate[] {
  const scored = new Map<string, Candidate>();
  let order = 0;
  for (const { weight, items } of results) {
    for (const movie of items) {
      if (watched.has(movie.slug)) continue;
      const entry = scored.get(movie.slug);
      if (entry) {
        entry.score += weight;
      } else {
        scored.set(movie.slug, { movie, score: weight, order: order++ });
      }
    }
  }
  return sortCandidates([...scored.values()]);
}

export function sortCandidates(candidates: Candidate[]): Candidate[] {
  return [...candidates].sort((a, b) => b.score - a.score || a.order - b.order);
}

/**
 * Extra score from the detail record: what it shares with the seed title.
 * A shared director is the strongest hint, then actors (up to three), then
 * genres beyond the one that put it in a list.
 */
export function detailBonus(seed: IMovie, detail: IMovie): number {
  const seedDirectors = new Set(cleanPeople(seed.director));
  const seedActors = new Set(cleanPeople(seed.actor));
  const seedGenres = new Set((seed.category ?? []).map((g) => g.slug));

  const directors = cleanPeople(detail.director).filter((name) =>
    seedDirectors.has(name),
  ).length;
  const actors = cleanPeople(detail.actor).filter((name) =>
    seedActors.has(name),
  ).length;
  const genres = (detail.category ?? []).filter((g) =>
    seedGenres.has(g.slug),
  ).length;

  return (
    (directors > 0 ? 2 : 0) +
    Math.min(actors, 3) * 0.75 +
    Math.max(genres - 1, 0) * 0.5
  );
}

/** The view model the client row renders. */
export type RecommendationItem = {
  slug: string;
  name: string;
  poster: string;
  year: number | null;
  /** A genre, or "Phim bộ" / "Phim lẻ". */
  label: string | null;
  rating: number | null;
  quality: string | null;
};

export function toRecommendationItem(movie: IMovie): RecommendationItem {
  const rating = movie.imdb?.vote_average || movie.tmdb?.vote_average || 0;
  const typeLabel =
    movie.tmdb?.type === "tv"
      ? "Phim bộ"
      : movie.tmdb?.type === "movie"
        ? "Phim lẻ"
        : null;
  return {
    slug: movie.slug,
    name: movie.name,
    // thumb_url is the portrait poster (see vsmov.ts).
    poster: movie.thumb_url || movie.poster_url || "",
    year: movie.year || null,
    label: movie.category?.[0]?.name || typeLabel,
    rating: rating > 0 ? rating : null,
    quality: movie.quality || null,
  };
}
