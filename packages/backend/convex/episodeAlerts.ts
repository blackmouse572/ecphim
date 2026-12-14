import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, type QueryCtx, query } from "./_generated/server";
import { viewerId } from "./lib";

// New episode alerts. The VSMov lookups happen in the Next server action
// (apps/app/lib/episode-alerts.ts), which reads `plan`, fetches the followed
// series, then hands the episode counts back to `applyCheck`.

const CHECK_INTERVAL_MS = 30 * 60 * 1000;
/** Most series checked per user, newest activity first. */
const MAX_FOLLOWED = 30;
/** Watch history older than this no longer counts as following. */
const HISTORY_DAYS = 60;
/** History rows scanned to find MAX_FOLLOWED distinct titles. */
const HISTORY_SCAN = 300;
const LIST_LIMIT = 20;
const UNREAD_SCAN = 1000;

/**
 * Whether a re-check is due, and if so which series to check and the episode
 * counts last seen for them.
 */
export const plan = query({
  args: {},
  handler: async (ctx) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const now = Date.now();
    const lastCheck = await ctx.db
      .query("seriesFollowStates")
      .withIndex("by_user_checked", (q) => q.eq("userId", userId))
      .order("desc")
      .first();
    if (lastCheck && now - lastCheck.checkedAt < CHECK_INTERVAL_MS) {
      return { due: false, follows: [] };
    }

    // My list series first, then recent history.
    const saved = await ctx.db
      .query("savedMovies")
      .withIndex("by_user_series", (q) =>
        q.eq("userId", userId).eq("isSeries", true),
      )
      .order("desc")
      .take(MAX_FOLLOWED);
    const since = now - HISTORY_DAYS * 24 * 60 * 60 * 1000;
    const watched = await ctx.db
      .query("watchProgress")
      .withIndex("by_user_updated", (q) =>
        q.eq("userId", userId).gte("updatedAt", since),
      )
      .order("desc")
      .take(HISTORY_SCAN);

    const slugs = new Set<string>();
    for (const row of [...saved, ...watched]) {
      if (slugs.size >= MAX_FOLLOWED) {
        break;
      }
      slugs.add(row.movieSlug);
    }

    const follows = await Promise.all(
      Array.from(slugs).map(async (movieSlug) => {
        const state = await ctx.db
          .query("seriesFollowStates")
          .withIndex("by_user_movie", (q) =>
            q.eq("userId", userId).eq("movieSlug", movieSlug),
          )
          .first();
        return { movieSlug, episodeCount: state?.episodeCount ?? null };
      }),
    );
    return { due: true, follows };
  },
});

const newEpisode = v.object({
  episodeSlug: v.string(),
  episodeName: v.string(),
  serverName: v.union(v.string(), v.null()),
});

/** Stores what the check found: new counts, and alerts for new episodes. */
export const applyCheck = mutation({
  args: {
    results: v.array(
      v.object({
        movieSlug: v.string(),
        movieName: v.string(),
        image: v.union(v.string(), v.null()),
        episodeCount: v.number(),
        added: v.array(newEpisode),
      }),
    ),
  },
  handler: async (ctx, { results }) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const now = Date.now();
    for (const result of results.slice(0, MAX_FOLLOWED)) {
      for (const episode of result.added) {
        // An episode that left and came back alerts only once.
        const existing = await ctx.db
          .query("episodeAlerts")
          .withIndex("by_user_movie_episode", (q) =>
            q
              .eq("userId", userId)
              .eq("movieSlug", result.movieSlug)
              .eq("episodeSlug", episode.episodeSlug),
          )
          .first();
        if (!existing) {
          await ctx.db.insert("episodeAlerts", {
            userId,
            movieSlug: result.movieSlug,
            movieName: result.movieName,
            image: result.image,
            ...episode,
            readAt: null,
            createdAt: now,
          });
        }
      }

      const state = await ctx.db
        .query("seriesFollowStates")
        .withIndex("by_user_movie", (q) =>
          q.eq("userId", userId).eq("movieSlug", result.movieSlug),
        )
        .first();
      if (state) {
        await ctx.db.patch(state._id, {
          episodeCount: result.episodeCount,
          checkedAt: now,
        });
      } else {
        await ctx.db.insert("seriesFollowStates", {
          userId,
          movieSlug: result.movieSlug,
          episodeCount: result.episodeCount,
          checkedAt: now,
        });
      }
    }
    return true;
  },
});

const unreadAlerts = (ctx: QueryCtx, userId: string) =>
  ctx.db
    .query("episodeAlerts")
    .withIndex("by_user_read", (q) => q.eq("userId", userId).eq("readAt", null))
    .take(UNREAD_SCAN);

const toItem = (row: Doc<"episodeAlerts">) => ({
  id: row._id as string,
  movieSlug: row.movieSlug,
  movieName: row.movieName,
  image: row.image,
  episodeSlug: row.episodeSlug,
  episodeName: row.episodeName,
  serverName: row.serverName,
  createdAt: row.createdAt,
  read: row.readAt !== null,
});

/**
 * The viewer's latest alerts and unread count. An alert for an episode the
 * viewer has since opened is no longer news, so it is marked read first.
 */
export const listAndMarkWatched = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const now = Date.now();
    const unread = await unreadAlerts(ctx, userId);
    let stillUnread = 0;
    for (const alert of unread) {
      const watched = await ctx.db
        .query("watchProgress")
        .withIndex("by_user_movie_episode", (q) =>
          q
            .eq("userId", userId)
            .eq("movieSlug", alert.movieSlug)
            .eq("episodeSlug", alert.episodeSlug),
        )
        .first();
      if (watched) {
        await ctx.db.patch(alert._id, { readAt: now });
      } else {
        stillUnread += 1;
      }
    }

    const rows = await ctx.db
      .query("episodeAlerts")
      .withIndex("by_user_created", (q) => q.eq("userId", userId))
      .order("desc")
      .take(LIST_LIMIT);
    // Reads in a mutation see its own writes, so these rows are up to date.
    return { unread: stillUnread, items: rows.map(toItem) };
  },
});

/** Marks every alert read, which clears the badge. */
export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const now = Date.now();
    const unread = await unreadAlerts(ctx, userId);
    await Promise.all(
      unread.map((row) => ctx.db.patch(row._id, { readAt: now })),
    );
    return true;
  },
});
