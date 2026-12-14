import type { QueryCtx } from "./_generated/server";

/**
 * The signed-in user's id (the Better Auth user id), or null for guests.
 * Reads the verified JWT only, so it costs no database read.
 */
export const viewerId = async (ctx: Pick<QueryCtx, "auth">) => {
  const identity = await ctx.auth.getUserIdentity();
  return identity?.subject ?? null;
};
