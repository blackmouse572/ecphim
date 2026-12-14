import { beforeEach, describe, expect, test, vi } from "vitest";
import { api, callsTo, fetchAuth, handlers, resetConvex } from "./convex-mock";

const currentUser = vi.fn();
const getMovieDetail = vi.fn();
const recent = (rows: unknown[]) =>
  handlers.set("watchProgress.recent", () => rows);

vi.mock("@repo/auth/server", () => ({
  currentUser,
  fetchAuthQuery: fetchAuth,
}));
vi.mock("@repo/backend/convex/_generated/api", () => ({ api }));
vi.mock("@/lib/services/movie", () => ({ getMovieDetail }));

const { getContinueWatching } = await import("@/lib/continue-watching");

const row = (movieSlug: string, episodeSlug: string, percentage: number) => ({
  movieSlug,
  episodeSlug,
  percentage,
  updatedAt: Date.parse("2026-11-17T10:00:00Z"),
});

const movie = (slug: string) => ({
  name: `Phim ${slug}`,
  poster_url: `https://img.example/${slug}.jpg`,
  episodes: [
    {
      server_name: "Vietsub",
      server_data: [
        { slug: "tap-1", name: "Tập 1" },
        { slug: "tap-2", name: "Tập 2" },
      ],
    },
  ],
});

describe("getContinueWatching", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetConvex();
    getMovieDetail.mockImplementation(async (slug: string) => movie(slug));
  });

  test("returns nothing for guests without calling Convex", async () => {
    currentUser.mockResolvedValue(null);
    expect(await getContinueWatching()).toEqual({ signedIn: false, items: [] });
    expect(fetchAuth).not.toHaveBeenCalled();
  });

  test("keeps the newest unfinished episode per movie", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    recent([
      row("a", "tap-2", 40),
      row("a", "tap-1", 50),
      row("b", "tap-1", 95),
      row("c", "tap-1", 10),
    ]);

    const result = await getContinueWatching();

    expect(callsTo("watchProgress.recent")).toEqual([{ limit: 60 }]);
    expect(result.items.map((i) => [i.movieSlug, i.episodeSlug])).toEqual([
      ["a", "tap-2"],
      ["c", "tap-1"],
    ]);
    expect(result.items[0]).toMatchObject({
      movieName: "Phim a",
      episodeName: "Tập 2",
      serverName: "Vietsub",
      percentage: 40,
    });
  });

  test("drops movies the API can no longer find", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    recent([row("gone", "tap-1", 20), row("c", "tap-1", 10)]);
    getMovieDetail.mockImplementation(async (slug: string) => {
      if (slug === "gone") throw new Error("404");
      return movie(slug);
    });

    const result = await getContinueWatching();
    expect(result.items.map((i) => i.movieSlug)).toEqual(["c"]);
  });
});
