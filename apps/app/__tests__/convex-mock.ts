import { vi } from "vitest";

// Stand-ins for the Convex calls the server actions make. `api.x.y` is just
// the string "x.y", and fetchAuthQuery/fetchAuthMutation dispatch to whatever
// handler a test registers for that name.

type Handler = (args: Record<string, unknown>) => unknown;

export const api = new Proxy(
  {},
  {
    get: (_, module) =>
      new Proxy({}, { get: (__, fn) => `${String(module)}.${String(fn)}` }),
  },
) as Record<string, Record<string, string>>;

export const handlers = new Map<string, Handler>();

export const fetchAuth = vi.fn(
  async (ref: string, args: Record<string, unknown>) => {
    const handler = handlers.get(ref);
    if (!handler) {
      throw new Error(`No Convex handler mocked for ${ref}`);
    }
    return handler(args);
  },
);

/** The args of every call made to `ref`. */
export const callsTo = (ref: string) =>
  fetchAuth.mock.calls.filter(([name]) => name === ref).map(([, args]) => args);

export const resetConvex = () => {
  handlers.clear();
  fetchAuth.mockClear();
};
