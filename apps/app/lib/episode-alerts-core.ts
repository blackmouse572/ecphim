import type { IMovie } from "@/types/response";

// Pure helpers for new episode alerts, kept apart from the server actions so
// they can be tested without a database.

export type NewEpisode = {
  episodeSlug: string;
  episodeName: string;
  serverName: string | null;
};

/** At most this many alerts per series per check, newest kept. */
export const MAX_NEW_EPISODES_PER_SERIES = 3;

/**
 * The server with the most episodes. VSMov lists one server per language
 * (Vietsub, Thuyết minh...) and the Vietsub one usually runs ahead.
 */
export function longestServer(movie: Pick<IMovie, "episodes">) {
  let best: IMovie["episodes"][number] | null = null;
  for (const server of movie.episodes ?? []) {
    if (!best || server.server_data.length > best.server_data.length) {
      best = server;
    }
  }
  return best;
}

export function episodeCount(movie: Pick<IMovie, "episodes">): number {
  return longestServer(movie)?.server_data.length ?? 0;
}

/** Series get new episodes; a single film never does. */
export function isSeries(movie: Pick<IMovie, "type" | "tmdb" | "episodes">) {
  return (
    movie.type === "series" ||
    movie.type === "tvshows" ||
    movie.tmdb?.type === "tv" ||
    episodeCount(movie) > 1
  );
}

/**
 * The episodes added since we last saw `previousCount` of them, newest last.
 * Capped so a series that catches up a whole season doesn't flood the list.
 */
export function findNewEpisodes(
  previousCount: number,
  movie: Pick<IMovie, "type" | "tmdb" | "episodes">,
  max = MAX_NEW_EPISODES_PER_SERIES,
): NewEpisode[] {
  const server = longestServer(movie);
  if (!(server && isSeries(movie))) {
    return [];
  }
  const added = server.server_data.slice(Math.max(previousCount, 0));
  return added
    .filter((episode) => episode.slug)
    .slice(-max)
    .map((episode) => ({
      episodeSlug: episode.slug,
      episodeName: episodeLabel(episode.name || episode.slug),
      serverName: server.server_name || null,
    }));
}

/** VSMov names some episodes "12" and others "Tập 12". */
export function episodeLabel(name: string): string {
  const trimmed = name.trim();
  return /^\d+$/.test(trimmed) ? `Tập ${trimmed}` : trimmed;
}

/** "/movie/x/watch?episode=tap-3&server=Vietsub" */
export function episodeWatchUrl(alert: {
  movieSlug: string;
  episodeSlug: string;
  serverName: string | null;
}) {
  const params = new URLSearchParams({ episode: alert.episodeSlug });
  if (alert.serverName) {
    params.set("server", alert.serverName);
  }
  return `/movie/${alert.movieSlug}/watch?${params.toString()}`;
}
