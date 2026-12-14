# @repo/backend (Convex)

EcPhim's database and auth. App data (watch progress, My list, episode
alerts) lives in the tables in `convex/schema.ts`. Accounts, sessions and
passwords live in the [Better Auth component](https://labs.convex.dev/better-auth),
configured in `convex/auth.ts`.

The Next app never talks to Convex from the browser. Server actions call
`fetchAuthQuery` / `fetchAuthMutation` from `@repo/auth/server`, which trade the
Better Auth session cookie for a Convex JWT. Every function scopes its reads
and writes to that JWT's user (`viewerId` in `convex/lib.ts`) and returns
`null` for guests. `apps/app/app/auth/[...all]` proxies `/auth/*` to the
Convex site URL, so cookies stay on the app's own domain.

## Local development

```sh
cd packages/backend
npx convex dev            # first run: log in, create the project
```

`convex dev` writes `CONVEX_DEPLOYMENT` and `CONVEX_URL` to
`packages/backend/.env.local`. Copy the URLs into `apps/app/.env.local`:

```sh
NEXT_PUBLIC_CONVEX_URL=https://<name>.convex.cloud
NEXT_PUBLIC_CONVEX_SITE_URL=https://<name>.convex.site
```

Set the auth env vars on the Convex deployment (once per deployment):

```sh
npx convex env set SITE_URL http://localhost:3000
npx convex env set BETTER_AUTH_SECRET "$(openssl rand -base64 32)"
npx convex env set RESEND_TOKEN re_...
npx convex env set RESEND_FROM "EcPhim <no-reply@your-domain>"
# Optional Google sign-in. Redirect URI: <SITE_URL>/auth/callback/google
npx convex env set GOOGLE_CLIENT_ID ...
npx convex env set GOOGLE_CLIENT_SECRET ...
```

Keep `convex dev` running while you work: it pushes functions and regenerates
`convex/_generated` (commit those files).

## Production (Vercel)

1. In the Convex dashboard, create a production deploy key and add it to the
   Vercel `app` project as `CONVEX_DEPLOY_KEY` (Production).
2. Set the production Convex env vars above, with `SITE_URL` as the real site
   URL (e.g. `npx convex env set --prod SITE_URL https://ecphim.com`).
3. `apps/app/vercel.json` builds with
   `npx convex deploy --cmd 'pnpm build'`, which pushes the functions and
   injects `NEXT_PUBLIC_CONVEX_URL` into the Next build.

For Preview builds, add a preview deploy key as `CONVEX_DEPLOY_KEY` (Preview)
and set `SITE_URL` etc. as the project's default env vars for preview
deployments in the Convex dashboard.
