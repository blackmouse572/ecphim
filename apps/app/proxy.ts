import { authMiddleware } from "@repo/auth/proxy";
import {
  noseconeOptions,
  noseconeOptionsWithToolbar,
  securityMiddleware,
} from "@repo/security/proxy";
import type { NextProxy } from "next/server";
import { env } from "./env";

const securityHeaders = env.FLAGS_SECRET
  ? securityMiddleware(noseconeOptionsWithToolbar)
  : securityMiddleware(noseconeOptions);

// Route protection config is injected here so the shared @repo/auth package
// stays app-agnostic (apps/web has no auth routes of its own).
export default authMiddleware({
  protectedRoutes: ["/account", "/danh-sach-cua-toi", "/search", "/webhooks"],
  guestOnlyRoutes: [
    "/forgot-password",
    "/sign-in",
    "/sign-up",
    "/verify-email",
  ],
}) as unknown as NextProxy;

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
