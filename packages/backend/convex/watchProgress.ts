import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { viewerId } from "./lib";

// Input is validated and clamped by the Next server actions in
// apps/app/lib/watch-progress-cloud.ts before it gets here; these functions
// only scope every read and write to the signed-in user.

const toCloud = (row: {
  currentTime: number;
  duration: number;
  updatedAt: number;
}) => ({
  currentTime: row.currentTime,
  duration: row.duration,
  updatedAt: row.updatedAt,
});

export const save = mutation({
  args: {
    movieSlug: v.string(),
    episodeSlug: v.string(),
    currentTime: v.number(),
    duration: v.number(),
    percentage: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const existing = await ctx.db
      .query("watchProgress")
      .withIndex("by_user_movie_episode", (q) =>
        q
          .eq("userId", userId)
          .eq("movieSlug", args.movieSlug)
          .eq("episodeSlug", args.episodeSlug),
      )
      .unique();
    const fields = {
      currentTime: args.currentTime,
      duration: args.duration,
      percentage: args.percentage,
      updatedAt: Date.now(),
    };
    if (existing) {
      await ctx.db.patch(existing._id, fields);
    } else {
      await ctx.db.insert("watchProgress", {
        userId,
        movieSlug: args.movieSlug,
        episodeSlug: args.episodeSlug,
        ...fields,
      });
    }
    return toCloud(fields);
  },
});

export const get = query({
  args: { movieSlug: v.string(), episodeSlug: v.string() },
  handler: async (ctx, args) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const row = await ctx.db
      .query("watchProgress")
      .withIndex("by_user_movie_episode", (q) =>
        q
          .eq("userId", userId)
          .eq("movieSlug", args.movieSlug)
          .eq("episodeSlug", args.episodeSlug),
      )
      .unique();
    return row ? toCloud(row) : null;
  },
});

/** The viewer's latest progress rows, newest first. */
export const recent = query({
  args: { limit: v.number() },
  handler: async (ctx, { limit }) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return [];
    }
    const rows = await ctx.db
      .query("watchProgress")
      .withIndex("by_user_updated", (q) => q.eq("userId", userId))
      .order("desc")
      .take(Math.min(Math.max(Math.trunc(limit), 1), 500));
    return rows.map((row) => ({
      movieSlug: row.movieSlug,
      episodeSlug: row.episodeSlug,
      currentTime: row.currentTime,
      duration: row.duration,
      percentage: row.percentage,
      updatedAt: row.updatedAt,
    }));
  },
});
