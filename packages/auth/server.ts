import "server-only";

import { api } from "@repo/backend/convex/_generated/api";
import { getSessionCookie } from "better-auth/cookies";
import { headers } from "next/headers";
import { cache } from "react";
import { fetchAuthQuery } from "./convex";
import { getUserProfile } from "./typed";

export {
  fetchAuthAction,
  fetchAuthMutation,
  fetchAuthQuery,
  getToken,
} from "./convex";

/**
 * The signed-in user, or null. Requests without a session cookie skip the
 * round trip to Convex entirely.
 */
export const currentUser = cache(async () => {
  if (!getSessionCookie(await headers())) {
    return null;
  }

  try {
    return await fetchAuthQuery(api.auth.getCurrentUser, {});
  } catch (error) {
    console.error("Failed to load the current user:", error);
    return null;
  }
});

export const currentSession = cache(async () => {
  const user = await currentUser();

  return user ? { user } : null;
});

export const currentProfile = cache(async () => {
  const user = await currentUser();

  return getUserProfile(user);
});

/**
 * The current user's id. There are no organizations any more (they were never
 * used), so orgId is always null; it stays in the shape for the template
 * packages (webhooks, feature flags, collaboration) that read it.
 */
export const auth = async () => {
  const user = await currentUser();

  return { userId: user?.id ?? null, orgId: null as string | null };
};
