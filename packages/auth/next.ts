import "server-only";

import { handler } from "./convex";

/** Proxies /auth/* to Better Auth on the Convex site URL. */
export const authHandlers = handler;
