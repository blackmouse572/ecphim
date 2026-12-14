import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

// Better Auth runs inside Convex now, so its secret, Google keys and Resend
// keys are Convex deployment env vars (see packages/backend/README.md). The
// app only needs to know where the Convex deployment is.
export const keys = () =>
  createEnv({
    client: {
      NEXT_PUBLIC_APP_URL: z.string().url().optional(),
      /** https://<name>.convex.cloud: the Convex client and query API. */
      NEXT_PUBLIC_CONVEX_URL: z.string().url(),
      /** https://<name>.convex.site: HTTP actions, where Better Auth lives. */
      NEXT_PUBLIC_CONVEX_SITE_URL: z.string().url(),
    },
    runtimeEnv: {
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
      // `convex deploy --cmd` only injects NEXT_PUBLIC_CONVEX_URL, and the
      // site URL is the same deployment on .convex.site.
      NEXT_PUBLIC_CONVEX_SITE_URL:
        process.env.NEXT_PUBLIC_CONVEX_SITE_URL ||
        process.env.NEXT_PUBLIC_CONVEX_URL?.replace(
          /\.convex\.cloud\/?$/,
          ".convex.site",
        ),
    },
  });
