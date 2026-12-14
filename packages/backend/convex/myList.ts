import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { viewerId } from "./lib";

/** A generous cap so one account can't grow the table without bound. */
export const MAX_SAVED = 500;

/** The slugs the viewer has saved, for the save buttons on cards. */
export const slugs = query({
  args: {},
  handler: async (ctx) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const rows = await ctx.db
      .query("savedMovies")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(MAX_SAVED);
    return rows.map((row) => row.movieSlug);
  },
});

/** The viewer's list, newest first. */
export const list = query({
  args: { limit: v.number() },
  handler: async (ctx, { limit }) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const rows = await ctx.db
      .query("savedMovies")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(Math.min(Math.max(Math.trunc(limit) || 1, 1), MAX_SAVED));
    return rows.map((row) => ({
      movieSlug: row.movieSlug,
      movieName: row.movieName,
      image: row.image,
      isSeries: row.isSeries,
      savedAt: row._creationTime,
    }));
  },
});

/** Whether the slug is saved and whether the list has room for another. */
export const status = query({
  args: { movieSlug: v.string() },
  handler: async (ctx, { movieSlug }) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const existing = await ctx.db
      .query("savedMovies")
      .withIndex("by_user_movie", (q) =>
        q.eq("userId", userId).eq("movieSlug", movieSlug),
      )
      .first();
    if (existing) {
      return { saved: true, full: false };
    }
    const rows = await ctx.db
      .query("savedMovies")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(MAX_SAVED);
    return { saved: false, full: rows.length >= MAX_SAVED };
  },
});

/**
 * Saves a title with the snapshot the server action read from VSMov. Safe to
 * call twice: mutations are serialized, so a double click can't duplicate.
 */
export const save = mutation({
  args: {
    movieSlug: v.string(),
    movieName: v.string(),
    image: v.union(v.string(), v.null()),
    isSeries: v.boolean(),
  },
  handler: async (ctx, args) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const existing = await ctx.db
      .query("savedMovies")
      .withIndex("by_user_movie", (q) =>
        q.eq("userId", userId).eq("movieSlug", args.movieSlug),
      )
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        movieName: args.movieName,
        image: args.image,
        isSeries: args.isSeries,
      });
      return { saved: true, full: false };
    }
    const rows = await ctx.db
      .query("savedMovies")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(MAX_SAVED);
    if (rows.length >= MAX_SAVED) {
      return { saved: false, full: true };
    }
    await ctx.db.insert("savedMovies", { userId, ...args });
    return { saved: true, full: false };
  },
});

export const remove = mutation({
  args: { movieSlug: v.string() },
  handler: async (ctx, { movieSlug }) => {
    const userId = await viewerId(ctx);
    if (!userId) {
      return null;
    }
    const rows = await ctx.db
      .query("savedMovies")
      .withIndex("by_user_movie", (q) =>
        q.eq("userId", userId).eq("movieSlug", movieSlug),
      )
      .collect();
    await Promise.all(rows.map((row) => ctx.db.delete(row._id)));
    return { saved: false };
  },
});
