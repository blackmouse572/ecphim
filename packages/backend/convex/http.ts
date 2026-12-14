import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";

const http = httpRouter();

// Better Auth's endpoints live on the Convex site URL. apps/app proxies
// /auth/* to them (see apps/app/app/auth/[...all]/route.ts), so the browser
// only ever talks to the app's own origin.
authComponent.registerRoutes(http, createAuth);

export default http;
