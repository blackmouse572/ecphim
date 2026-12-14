"use server";

import {
  currentUser,
  fetchAuthMutation,
  fetchAuthQuery,
} from "@repo/auth/server";
import { api } from "@repo/backend/convex/_generated/api";
import { getMovieDetail } from "@/lib/services/movie";
import { MAX_SLUG_LENGTH } from "@/lib/watch-progress-input";

// "Danh sách của tôi" through server actions. Like watch progress, this stays
// off /api because apps/app rewrites /api/* to VSMov. Every action reports
// `signedIn: false` for guests so the client can send them to sign in.

export type MyListItem = {
  movieSlug: string;
  movieName: string;
  /** The portrait poster as VSMov gave it; resolve it with resolveImageUrl. */
  image: string | null;
  isSeries: boolean;
  savedAt: string;
};

export type SavedSlugsResult = { signedIn: boolean; slugs: string[] };
export type MyListResult = { signedIn: boolean; items: MyListItem[] };
export type SaveResult = {
  signedIn: boolean;
  saved: boolean;
  error?: "invalid" | "full" | "not-found";
};

/** A generous cap so one account can't grow the table without bound. */
const MAX_SAVED = 500;

const isSlug = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= MAX_SLUG_LENGTH &&
  /^[a-z0-9-]+$/i.test(value);

/** The slugs the viewer has saved, for the save buttons on cards. */
export async function getSavedSlugs(): Promise<SavedSlugsResult> {
  const user = await currentUser();
  if (!user) {
    return { signedIn: false, slugs: [] };
  }
  const slugs = await fetchAuthQuery(api.myList.slugs, {});
  return slugs === null
    ? { signedIn: false, slugs: [] }
    : { signedIn: true, slugs };
}

/** The viewer's list, newest first. */
export async function getMyList(limit = MAX_SAVED): Promise<MyListResult> {
  const user = await currentUser();
  if (!user) {
    return { signedIn: false, items: [] };
  }
  const take = Math.min(Math.max(Math.trunc(limit) || 1, 1), MAX_SAVED);
  const rows = await fetchAuthQuery(api.myList.list, { limit: take });
  if (rows === null) {
    return { signedIn: false, items: [] };
  }
  return {
    signedIn: true,
    items: rows.map((row) => ({
      ...row,
      savedAt: new Date(row.savedAt).toISOString(),
    })),
  };
}

/**
 * Saves a title. The name, poster and type come from VSMov, not from the
 * client, so a forged call can't put made-up titles or images in the list.
 */
export async function saveMovie(movieSlug: string): Promise<SaveResult> {
  const user = await currentUser();
  if (!user) {
    return { signedIn: false, saved: false };
  }
  if (!isSlug(movieSlug)) {
    return { signedIn: true, saved: false, error: "invalid" };
  }

  const status = await fetchAuthQuery(api.myList.status, { movieSlug });
  if (status === null) {
    return { signedIn: false, saved: false };
  }
  if (status.saved) {
    return { signedIn: true, saved: true };
  }
  if (status.full) {
    return { signedIn: true, saved: false, error: "full" };
  }

  let movie: Awaited<ReturnType<typeof getMovieDetail>>;
  try {
    movie = await getMovieDetail(movieSlug);
  } catch {
    return { signedIn: true, saved: false, error: "not-found" };
  }
  if (!movie?.name) {
    return { signedIn: true, saved: false, error: "not-found" };
  }

  const snapshot = {
    movieName: movie.name,
    image: movie.thumb_url || movie.poster_url || null,
    isSeries: movie.type === "series" || movie.tmdb?.type === "tv",
  };

  // The mutation re-checks for a duplicate and the cap, so a double click
  // (two requests in flight) still saves once.
  const result = await fetchAuthMutation(api.myList.save, {
    movieSlug,
    ...snapshot,
  });
  if (result === null) {
    return { signedIn: false, saved: false };
  }
  return result.full
    ? { signedIn: true, saved: false, error: "full" }
    : { signedIn: true, saved: true };
}

export async function removeMovie(movieSlug: string): Promise<SaveResult> {
  const user = await currentUser();
  if (!user) {
    return { signedIn: false, saved: false };
  }
  if (!isSlug(movieSlug)) {
    return { signedIn: true, saved: false, error: "invalid" };
  }
  const result = await fetchAuthMutation(api.myList.remove, { movieSlug });
  return { signedIn: result !== null, saved: false };
}
