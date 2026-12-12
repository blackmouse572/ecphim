import { beforeEach, describe, expect, test, vi } from "vitest";

const vsmovFetch = vi.fn();
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/lib/services/vsmov", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/vsmov")>()),
  vsmovFetch,
}));

const { VsmovError } = await import("@/lib/services/vsmov");
const { getMovieDetailOrNotFound, isMovieNotFound, MovieNotFoundError } =
  await import("@/lib/services/movie");

describe("missing movies", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  test("a 404 or an empty reply counts as not found, other errors don't", () => {
    expect(isMovieNotFound(new VsmovError(404, "u"))).toBe(true);
    expect(isMovieNotFound(new MovieNotFoundError("a"))).toBe(true);
    expect(isMovieNotFound(new VsmovError(500, "u"))).toBe(false);
    expect(isMovieNotFound(new Error("network"))).toBe(false);
  });

  test("shows the 404 page when the API says the movie is gone", async () => {
    vsmovFetch.mockRejectedValueOnce(new VsmovError(404, "u"));
    await expect(getMovieDetailOrNotFound("gone-404")).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  test("shows the 404 page when the reply has no movie", async () => {
    vsmovFetch.mockResolvedValueOnce({ status: false, msg: "", movie: null });
    await expect(getMovieDetailOrNotFound("gone-empty")).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  test("still throws on other API errors", async () => {
    vsmovFetch.mockRejectedValueOnce(new VsmovError(500, "u"));
    await expect(getMovieDetailOrNotFound("server-down")).rejects.toThrow(
      "VSMov API error 500",
    );
    expect(notFound).not.toHaveBeenCalled();
  });
});
