import "server-only";

import { convexBetterAuthNextJs } from "@convex-dev/better-auth/nextjs";
import { AUTH_BASE_PATH } from "./config";
import { keys } from "./keys";

const env = keys();

/**
 * Server helpers for talking to Convex as the signed-in user. Each call trades
 * the Better Auth session cookie for a Convex JWT (cached per request), then
 * runs the function with it. Guests run with no token.
 */
type Helpers = ReturnType<typeof convexBetterAuthNextJs>;

const helpers: Helpers = convexBetterAuthNextJs({
  convexUrl: env.NEXT_PUBLIC_CONVEX_URL,
  convexSiteUrl: env.NEXT_PUBLIC_CONVEX_SITE_URL,
  basePath: AUTH_BASE_PATH,
});

export const handler: Helpers["handler"] = helpers.handler;
export const getToken: Helpers["getToken"] = helpers.getToken;
export const isAuthenticated: Helpers["isAuthenticated"] =
  helpers.isAuthenticated;
export const fetchAuthQuery: Helpers["fetchAuthQuery"] = helpers.fetchAuthQuery;
export const fetchAuthMutation: Helpers["fetchAuthMutation"] =
  helpers.fetchAuthMutation;
export const fetchAuthAction: Helpers["fetchAuthAction"] =
  helpers.fetchAuthAction;
