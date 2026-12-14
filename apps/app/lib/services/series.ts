import type { IMovie } from "@/types/response";
import { pickSeries, seriesQueries } from "./franchise";
import { fetchSearchMovies } from "./movie";

/** Search hits read per query; a series rarely has more parts than this. */
const SEARCH_LIMIT = 20;

/**
 * Other parts of `seed`'s series, ordered by part (see franchise.ts), minus
 * the excluded slugs. Searches are cached like any search, and a failure
 * just means no sequels.
 */
export async function fetchSeriesParts(
  seed: IMovie,
  exclude: Set<string> = new Set(),
): Promise<IMovie[]> {
  const queries = seriesQueries(seed);
  if (queries.length === 0) return [];
  const results = await Promise.all(
    queries.map(async (keyword) => {
      try {
        const list = await fetchSearchMovies(keyword, { limit: SEARCH_LIMIT });
        return list.items;
      } catch {
        return [] as IMovie[];
      }
    }),
  );
  return pickSeries(seed, results.flat(), new Set([...exclude, seed.slug]));
}
