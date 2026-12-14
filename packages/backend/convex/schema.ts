import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// App data. Better Auth's own tables (user, session, account, verification,
// jwks) live in the betterAuth component, not here. `userId` is the Better
// Auth user id, which is also the `subject` of the Convex auth identity.
export default defineSchema({
  // Cloud-synced watch progress (mirrors the localStorage record in apps/app).
  watchProgress: defineTable({
    userId: v.string(),
    movieSlug: v.string(),
    episodeSlug: v.string(),
    currentTime: v.number(),
    duration: v.number(),
    /** 0 to 100. */
    percentage: v.number(),
    /** ms since epoch. */
    updatedAt: v.number(),
  })
    .index("by_user_movie_episode", ["userId", "movieSlug", "episodeSlug"])
    .index("by_user_updated", ["userId", "updatedAt"]),

  // "Danh sách của tôi". Name, image and isSeries are snapshots taken at save
  // time so the list renders without calling VSMov. Saved time is
  // _creationTime.
  savedMovies: defineTable({
    userId: v.string(),
    movieSlug: v.string(),
    movieName: v.string(),
    image: v.union(v.string(), v.null()),
    isSeries: v.boolean(),
  })
    .index("by_user", ["userId"])
    .index("by_user_movie", ["userId", "movieSlug"])
    .index("by_user_series", ["userId", "isSeries"]),

  // New episode alerts: the episode count last seen for each followed series.
  // The first sighting is a baseline and never alerts.
  seriesFollowStates: defineTable({
    userId: v.string(),
    movieSlug: v.string(),
    episodeCount: v.number(),
    checkedAt: v.number(),
  })
    .index("by_user_movie", ["userId", "movieSlug"])
    .index("by_user_checked", ["userId", "checkedAt"]),

  // One in-app alert per new episode. readAt is set when the user opens the
  // bell list or watches that episode.
  episodeAlerts: defineTable({
    userId: v.string(),
    movieSlug: v.string(),
    movieName: v.string(),
    image: v.union(v.string(), v.null()),
    episodeSlug: v.string(),
    episodeName: v.string(),
    serverName: v.union(v.string(), v.null()),
    readAt: v.union(v.number(), v.null()),
    createdAt: v.number(),
  })
    .index("by_user_created", ["userId", "createdAt"])
    .index("by_user_read", ["userId", "readAt"])
    .index("by_user_movie_episode", ["userId", "movieSlug", "episodeSlug"]),
});
