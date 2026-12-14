import type { IMovie } from "@/types/response";

/**
 * Other parts of the same series ("Người Sắt" -> "Người Sắt 2", "Người Sắt 3";
 * "Squid Game - Season 1" -> "Season 2", "Season 3").
 *
 * VSMov has no franchise or collection data, but its search matches titles
 * and its items carry both the Vietnamese and the original name. So we strip
 * the part marker from the title ("2", "III", "Phần 2", "Season 2",
 * "Chapter 2"), search for what is left, and keep the hits whose own title
 * comes down to the same thing.
 *
 * Matching on the whole title is strict on purpose: "Squid Game: The
 * Challenge" is not "Squid Game", and "The Dark Knight Rises" is not paired
 * with "The Dark Knight". Missing a sequel is better than a wrong one.
 */

const ROMAN: Record<string, number> = {
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
};

/** A bare trailing number above this is part of the title ("Blade Runner 2049"). */
const MAX_PART = 30;

const MARKER_WORDS =
  "phần|phan|season|mùa|mua|part|chapter|chương|tập|vol\\.?|volume";

// "… - Phần 2", "…: Season 2", "… (Part 2)", "… Chapter 2"
const WORD_MARKER = new RegExp(
  `[\\s:–—-]*\\(?\\s*(?:${MARKER_WORDS})\\s+(\\d+|[ivx]+)\\s*\\)?$`,
  "iu",
);
// "… 2", "… III", "… (2)" (a lone V or X is left alone, see below)
const BARE_MARKER = /[\s:–—-]+\(?(\d+|[ivx]+)\)?$/iu;
const YEAR_SUFFIX = /\s*\((?:19|20)\d{2}\)$/u;

function toPart(token: string): number | null {
  const lower = token.toLowerCase();
  if (/^\d+$/.test(lower)) {
    const n = Number(lower);
    return n >= 1 && n <= MAX_PART ? n : null;
  }
  return ROMAN[lower] ?? null;
}

function tidy(title: string): string {
  return title
    .normalize("NFC")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export type ParsedTitle = {
  /** The title without its part marker, lowercased. */
  base: string;
  /** The part the marker names, or null when the title has none. */
  part: number | null;
};

export function parseTitle(title: string): ParsedTitle {
  let rest = tidy(title).replace(YEAR_SUFFIX, "");

  const word = rest.match(WORD_MARKER);
  if (word && word.index !== undefined) {
    const part = toPart(word[1] ?? "");
    if (part !== null) {
      rest = rest.slice(0, word.index);
      return { base: cleanBase(rest), part };
    }
  }

  const bare = rest.match(BARE_MARKER);
  if (bare && bare.index !== undefined && bare.index > 0) {
    const token = bare[1] ?? "";
    // A lone "V" or "X" ends too many real titles ("Malcolm X").
    const part = /^[ivx]$/i.test(token) ? null : toPart(token);
    if (part !== null) {
      return { base: cleanBase(rest.slice(0, bare.index)), part };
    }
  }

  return { base: cleanBase(rest), part: null };
}

function cleanBase(base: string): string {
  return base.replace(/[\s:–—-]+$/u, "").trim();
}

/** The searchable bases of a title: its Vietnamese and original names. */
function bases(movie: IMovie): string[] {
  return [movie.name, movie.origin_name]
    .filter((title): title is string => Boolean(title?.trim()))
    .map((title) => parseTitle(title).base)
    .filter((base) => base.length >= 2);
}

/** Which part a title is: its marker, else its TMDB season, else 1. */
export function partOf(movie: IMovie): number {
  for (const title of [movie.name, movie.origin_name]) {
    if (!title) continue;
    const { part } = parseTitle(title);
    if (part !== null) return part;
  }
  const season = movie.tmdb?.type === "tv" ? movie.tmdb.season : 0;
  return season && season > 0 ? season : 1;
}

/** Whether two titles are parts of the same series. */
export function isSameSeries(seed: IMovie, other: IMovie): boolean {
  if (seed.slug === other.slug) return false;

  // Seasons of one show share a TMDB id.
  if (
    seed.tmdb?.type === "tv" &&
    other.tmdb?.type === "tv" &&
    seed.tmdb.id &&
    seed.tmdb.id === other.tmdb.id
  ) {
    return true;
  }

  const seedBases = new Set(bases(seed));
  return bases(other).some((base) => seedBases.has(base));
}

/** What to search for: each distinct base of the seed's titles. */
export function seriesQueries(seed: IMovie): string[] {
  return [...new Set(bases(seed))];
}

/**
 * Keep the hits from the same series, drop the excluded slugs and order them
 * by part: the parts after the seed first (next one first), then the earlier
 * ones in order. Ties go to the older release.
 */
export function pickSeries(
  seed: IMovie,
  hits: IMovie[],
  exclude: Set<string> = new Set(),
): IMovie[] {
  const seen = new Set<string>();
  const parts: { movie: IMovie; part: number }[] = [];
  for (const hit of hits) {
    if (seen.has(hit.slug) || exclude.has(hit.slug)) continue;
    seen.add(hit.slug);
    if (!isSameSeries(seed, hit)) continue;
    parts.push({ movie: hit, part: partOf(hit) });
  }

  const seedPart = partOf(seed);
  const rank = (part: number) => (part > seedPart ? 0 : 1);
  return parts
    .sort(
      (a, b) =>
        rank(a.part) - rank(b.part) ||
        a.part - b.part ||
        (a.movie.year || 0) - (b.movie.year || 0),
    )
    .map(({ movie }) => movie);
}
