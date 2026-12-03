import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  episodeCount,
  episodeLabel,
  episodeWatchUrl,
  findNewEpisodes,
  isSeries,
} from "@/lib/episode-alerts-core";

const currentUser = vi.fn();
const getFreshMovieDetail = vi.fn();
const db = {
  savedMovie: { findMany: vi.fn() },
  watchProgress: { findMany: vi.fn() },
  seriesFollowState: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    upsert: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  episodeAlert: {
    findMany: vi.fn(),
    count: vi.fn(),
    createMany: vi.fn(),
    updateMany: vi.fn(),
  },
};

vi.mock("@repo/auth/server", () => ({ currentUser }));
vi.mock("@repo/database", () => ({ database: db }));
vi.mock("@/lib/services/movie", () => ({ getFreshMovieDetail }));

const { getEpisodeAlerts, markEpisodeAlertsRead } = await import(
  "@/lib/episode-alerts"
);

const episodes = (n: number, server = "Vietsub") => ({
  server_name: server,
  is_ai: false,
  server_data: Array.from({ length: n }, (_, i) => ({
    name: String(i + 1),
    slug: `tap-${i + 1}`,
    filename: "",
    link_embed: "",
    link_m3u8: "",
  })),
});

const series = (slug: string, count: number) => ({
  slug,
  name: `Phim ${slug}`,
  type: "series",
  tmdb: { type: "tv" },
  poster_url: `https://img.example/${slug}.jpg`,
  thumb_url: "",
  episodes: [episodes(count), episodes(Math.max(count - 2, 0), "Thuyết minh")],
});

describe("episode helpers", () => {
  test("counts the longest server", () => {
    expect(episodeCount(series("a", 8) as never)).toBe(8);
  });

  test("a single film is not a series", () => {
    expect(
      isSeries({
        type: "single",
        tmdb: { type: "movie" },
        episodes: [episodes(1)],
      } as never),
    ).toBe(false);
    expect(isSeries(series("a", 1) as never)).toBe(true);
  });

  test("returns only the added episodes, newest three at most", () => {
    expect(
      findNewEpisodes(6, series("a", 8) as never).map((e) => e.episodeSlug),
    ).toEqual(["tap-7", "tap-8"]);
    expect(
      findNewEpisodes(0, series("a", 10) as never).map((e) => e.episodeSlug),
    ).toEqual(["tap-8", "tap-9", "tap-10"]);
    expect(findNewEpisodes(6, series("a", 8) as never)[0]).toMatchObject({
      episodeName: "Tập 7",
      serverName: "Vietsub",
    });
  });

  test("labels and links episodes", () => {
    expect(episodeLabel("12")).toBe("Tập 12");
    expect(episodeLabel("Tập 3")).toBe("Tập 3");
    expect(
      episodeWatchUrl({
        movieSlug: "a",
        episodeSlug: "tap-2",
        serverName: "Vietsub",
      }),
    ).toBe("/movie/a/watch?episode=tap-2&server=Vietsub");
  });
});

describe("getEpisodeAlerts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.savedMovie.findMany.mockResolvedValue([]);
    db.watchProgress.findMany.mockResolvedValue([]);
    db.seriesFollowState.findFirst.mockResolvedValue(null);
    db.seriesFollowState.findMany.mockResolvedValue([]);
    db.episodeAlert.findMany.mockResolvedValue([]);
    db.episodeAlert.count.mockResolvedValue(0);
  });

  test("guests get nothing and touch no table", async () => {
    currentUser.mockResolvedValue(null);
    expect(await getEpisodeAlerts()).toEqual({
      signedIn: false,
      unread: 0,
      items: [],
    });
    expect(db.seriesFollowState.findFirst).not.toHaveBeenCalled();
    expect(await markEpisodeAlertsRead()).toEqual({ signedIn: false });
  });

  test("the first sighting of a series is a baseline, not an alert", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    db.savedMovie.findMany.mockResolvedValue([{ movieSlug: "a" }]);
    getFreshMovieDetail.mockResolvedValue(series("a", 5));

    await getEpisodeAlerts();

    expect(db.seriesFollowState.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ movieSlug: "a", episodeCount: 5 }),
      }),
    );
    expect(db.episodeAlert.createMany).not.toHaveBeenCalled();
  });

  test("a series with more episodes than last time raises alerts", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    db.watchProgress.findMany.mockImplementation(async (args) =>
      args.distinct ? [{ movieSlug: "a" }, { movieSlug: "b" }] : [],
    );
    db.seriesFollowState.findMany.mockResolvedValue([
      { id: "s-a", movieSlug: "a", episodeCount: 5 },
      { id: "s-b", movieSlug: "b", episodeCount: 3 },
    ]);
    getFreshMovieDetail.mockImplementation(async (slug: string) =>
      slug === "a" ? series("a", 7) : series("b", 3),
    );

    await getEpisodeAlerts();

    expect(db.episodeAlert.createMany).toHaveBeenCalledTimes(1);
    const { data, skipDuplicates } =
      db.episodeAlert.createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    expect(data.map((d: { episodeSlug: string }) => d.episodeSlug)).toEqual([
      "tap-6",
      "tap-7",
    ]);
    expect(data[0]).toMatchObject({
      userId: "u1",
      movieName: "Phim a",
      image: "https://img.example/a.jpg",
    });
    expect(db.seriesFollowState.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s-a" },
        data: expect.objectContaining({ episodeCount: 7 }),
      }),
    );
    // The unchanged series only gets its check time bumped.
    expect(db.seriesFollowState.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "u1", movieSlug: { in: ["b"] } },
      }),
    );
  });

  test("checks at most every half hour", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    db.seriesFollowState.findFirst.mockResolvedValue({
      checkedAt: new Date(Date.now() - 5 * 60 * 1000),
    });

    await getEpisodeAlerts();

    expect(db.savedMovie.findMany).not.toHaveBeenCalled();
    expect(getFreshMovieDetail).not.toHaveBeenCalled();
  });

  test("a VSMov failure still returns the stored alerts", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    db.savedMovie.findMany.mockResolvedValue([{ movieSlug: "a" }]);
    getFreshMovieDetail.mockRejectedValue(new Error("429"));
    db.episodeAlert.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: "n1",
        movieSlug: "a",
        movieName: "Phim a",
        image: null,
        episodeSlug: "tap-6",
        episodeName: "Tập 6",
        serverName: "Vietsub",
        createdAt: new Date("2026-12-03T07:00:00Z"),
        readAt: null,
      },
    ]);
    db.episodeAlert.count.mockResolvedValue(1);

    const result = await getEpisodeAlerts();

    expect(result.unread).toBe(1);
    expect(result.items[0]).toMatchObject({ id: "n1", read: false });
    expect(db.seriesFollowState.upsert).not.toHaveBeenCalled();
  });

  test("an alert for an episode already watched is marked read", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    db.seriesFollowState.findFirst.mockResolvedValue({ checkedAt: new Date() });
    db.episodeAlert.findMany.mockResolvedValueOnce([
      { id: "n1", movieSlug: "a", episodeSlug: "tap-6" },
      { id: "n2", movieSlug: "a", episodeSlug: "tap-7" },
    ]);
    db.watchProgress.findMany.mockResolvedValue([
      { movieSlug: "a", episodeSlug: "tap-6" },
    ]);

    await getEpisodeAlerts();

    expect(db.episodeAlert.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ["n1"] } } }),
    );
  });
});
