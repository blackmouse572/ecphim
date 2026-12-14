import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  episodeCount,
  episodeLabel,
  episodeWatchUrl,
  findNewEpisodes,
  isSeries,
} from "@/lib/episode-alerts-core";

import { api, callsTo, fetchAuth, handlers, resetConvex } from "./convex-mock";

const currentUser = vi.fn();
const getFreshMovieDetail = vi.fn();

vi.mock("@repo/auth/server", () => ({
  currentUser,
  fetchAuthQuery: fetchAuth,
  fetchAuthMutation: fetchAuth,
}));
vi.mock("@repo/backend/convex/_generated/api", () => ({ api }));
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

type Follow = { movieSlug: string; episodeCount: number | null };
const plan = (follows: Follow[] | null) =>
  handlers.set("episodeAlerts.plan", () =>
    follows === null ? { due: false, follows: [] } : { due: true, follows },
  );

describe("getEpisodeAlerts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetConvex();
    plan([]);
    handlers.set("episodeAlerts.applyCheck", () => true);
    handlers.set("episodeAlerts.listAndMarkWatched", () => ({
      unread: 0,
      items: [],
    }));
    handlers.set("episodeAlerts.markAllRead", () => true);
  });

  test("guests get nothing and never call Convex", async () => {
    currentUser.mockResolvedValue(null);
    expect(await getEpisodeAlerts()).toEqual({
      signedIn: false,
      unread: 0,
      items: [],
    });
    expect(await markEpisodeAlertsRead()).toEqual({ signedIn: false });
    expect(fetchAuth).not.toHaveBeenCalled();
  });

  test("the first sighting of a series is a baseline, not an alert", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    plan([{ movieSlug: "a", episodeCount: null }]);
    getFreshMovieDetail.mockResolvedValue(series("a", 5));

    await getEpisodeAlerts();

    expect(callsTo("episodeAlerts.applyCheck")).toEqual([
      {
        results: [
          expect.objectContaining({
            movieSlug: "a",
            episodeCount: 5,
            added: [],
          }),
        ],
      },
    ]);
  });

  test("a series with more episodes than last time raises alerts", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    plan([
      { movieSlug: "a", episodeCount: 5 },
      { movieSlug: "b", episodeCount: 3 },
    ]);
    getFreshMovieDetail.mockImplementation(async (slug: string) =>
      slug === "a" ? series("a", 7) : series("b", 3),
    );

    await getEpisodeAlerts();

    const [{ results }] = callsTo("episodeAlerts.applyCheck") as [
      { results: { movieSlug: string; added: { episodeSlug: string }[] }[] },
    ];
    const a = results.find((r) => r.movieSlug === "a");
    expect(a).toMatchObject({
      movieName: "Phim a",
      image: "https://img.example/a.jpg",
      episodeCount: 7,
    });
    expect(a?.added.map((e) => e.episodeSlug)).toEqual(["tap-6", "tap-7"]);
    expect(a?.added[0]).toMatchObject({
      episodeName: "Tập 6",
      serverName: "Vietsub",
    });
    // The unchanged series is stored too, which bumps its check time.
    expect(results.find((r) => r.movieSlug === "b")).toMatchObject({
      episodeCount: 3,
      added: [],
    });
  });

  test("skips VSMov when a check isn't due", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    plan(null);

    await getEpisodeAlerts();

    expect(getFreshMovieDetail).not.toHaveBeenCalled();
    expect(callsTo("episodeAlerts.applyCheck")).toEqual([]);
  });

  test("a VSMov failure still returns the stored alerts", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    plan([{ movieSlug: "a", episodeCount: 5 }]);
    getFreshMovieDetail.mockRejectedValue(new Error("429"));
    const createdAt = Date.parse("2026-12-03T07:00:00Z");
    handlers.set("episodeAlerts.listAndMarkWatched", () => ({
      unread: 1,
      items: [
        {
          id: "n1",
          movieSlug: "a",
          movieName: "Phim a",
          image: null,
          episodeSlug: "tap-6",
          episodeName: "Tập 6",
          serverName: "Vietsub",
          createdAt,
          read: false,
        },
      ],
    }));

    const result = await getEpisodeAlerts();

    expect(result.unread).toBe(1);
    expect(result.items[0]).toMatchObject({
      id: "n1",
      read: false,
      createdAt: new Date(createdAt).toISOString(),
    });
    expect(callsTo("episodeAlerts.applyCheck")).toEqual([]);
  });

  test("a Convex error while checking still returns the stored alerts", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    handlers.set("episodeAlerts.plan", () => {
      throw new Error("boom");
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await getEpisodeAlerts()).toEqual({
      signedIn: true,
      unread: 0,
      items: [],
    });
  });

  test("marking all read goes through Convex", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    expect(await markEpisodeAlertsRead()).toEqual({ signedIn: true });
    expect(callsTo("episodeAlerts.markAllRead")).toEqual([{}]);
  });
});
