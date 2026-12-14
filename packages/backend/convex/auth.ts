import { createClient, type GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { type BetterAuthOptions, betterAuth } from "better-auth/minimal";
import { components } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { query } from "./_generated/server";
import authConfig from "./auth.config";
import { sendResetPasswordEmail, sendVerificationEmail } from "./emails";

// Keep in sync with packages/auth/config.ts. apps/app rewrites /api/* to the
// movie API, so Better Auth can't use its default /api/auth base path.
export const AUTH_BASE_PATH = "/auth";
const MIN_PASSWORD_LENGTH = 8;

// The app's public URL (e.g. https://ecphim.com, or http://localhost:3000).
const siteUrl = process.env.SITE_URL;

export const authComponent = createClient<DataModel>(components.betterAuth);

const socialProviders = (): BetterAuthOptions["socialProviders"] => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret
    ? { google: { clientId, clientSecret } }
    : undefined;
};

// Typed as plain BetterAuthOptions so declaration emit (apps/app typechecks
// this file) doesn't have to serialize Better Auth's huge inferred type.
const authOptions = (ctx: GenericCtx<DataModel>): BetterAuthOptions => ({
  appName: "EcPhim",
  basePath: AUTH_BASE_PATH,
  baseURL: siteUrl,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: siteUrl ? [siteUrl] : undefined,
  database: authComponent.adapter(ctx),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendResetPasswordEmail(user.email, url);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationEmail(user.email, url);
    },
  },
  socialProviders: socialProviders(),
  plugins: [
    // Required: issues the JWTs Convex functions authenticate with.
    convex({ authConfig, options: { basePath: AUTH_BASE_PATH } }),
  ],
});

export const createAuth = (ctx: GenericCtx<DataModel>) =>
  betterAuth(authOptions(ctx));

/** The signed-in Better Auth user, or null for guests. */
export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const user = await authComponent.safeGetAuthUser(ctx);
    if (!user) {
      return null;
    }
    return {
      id: user._id as string,
      email: user.email,
      emailVerified: user.emailVerified,
      name: user.name,
      image: user.image ?? null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  },
});
