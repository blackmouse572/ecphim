import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  cleanPeople,
  detailBonus,
  planLists,
  scoreCandidates,
} from "@/lib/services/recommendations";
import type { IMovie } from "@/types/response";

const currentUser = vi.fn();
const findMany = vi.fn();
const getMovieDetail = vi.fn();
const fetchMovieList = vi.fn();
const fetchSearchMovies = vi.fn();

vi.mock("@repo/auth/server", () => ({ currentUser }));
vi.mock("@repo/database", () => ({
  database: { watchProgress: { findMany } },
}));
vi.mock("@/lib/services/movie", () => ({
  getMovieDetail,
  fetchMovieList,
  fetchSearchMovies,
}));

const { getRecommendations } = await import("@/lib/recommendations");

const movie = (slug: string, extra: Partial<IMovie> = {}): IMovie =>
  ({
    slug,
    name: `Phim ${slug}`,
    thumb_url: `https://img.example/${slug}.jpg`,
    poster_url: "",
    year: 2025,
    quality: "HD",
    imdb: { vote_average: 0 },
    tmdb: { vote_average: 0, type: "tv" },
    actor: [],
    director: [],
    category: [],
    country: [],
    ...extra,
  }) as unknown as IMovie;

const genre = (slug: string) => ({ _id: slug, id: slug, slug, name: slug });

describe("planLists", () => {
  test("weighs the latest title's genres most and adds its country", () => {
    const lists = planLists([
      movie("a", {
        category: [genre("hanh-dong"), genre("vien-tuong")],
        country: [genre("han-quoc")],
      }),
      movie("b", { category: [genre("tinh-cam"), genre("hanh-dong")] }),
    ]);

    expect(lists.map((l) => [l.params.category, l.params.country])).toEqual([
      ["hanh-dong", "han-quoc"],
      ["hanh-dong", undefined],
      ["vien-tuong", undefined],
      ["tinh-cam", undefined],
      [undefined, "han-quoc"],
    ]);
    expect(lists[0].weight).toBe(2);
    expect(lists[1].weight).toBe(1);
    expect(lists[2].weight).toBeCloseTo(1 / 1.5);
  });

  test("plans nothing without history", () => {
    expect(planLists([])).toEqual([]);
  });
});

describe("scoreCandidates", () => {
  test("adds list weights, skips watched titles and keeps ties in order", () => {
    const ranked = scoreCandidates(
      [
        { weight: 1, items: [movie("x"), movie("seen"), movie("y")] },
        { weight: 0.5, items: [movie("z"), movie("y")] },
      ],
      new Set(["seen"]),
    );
    expect(ranked.map((c) => [c.movie.slug, c.score])).toEqual([
      ["y", 1.5],
      ["x", 1],
      ["z", 0.5],
    ]);
  });
});

describe("detailBonus", () => {
  test("rewards a shared director, actors and extra genres", () => {
    const seed = movie("s", {
      director: ["Bong Joon-ho"],
      actor: ["Song Kang-ho", "Choi Woo-shik", "Đang cập nhật"],
      category: [genre("hanh-dong"), genre("hai-huoc")],
    });
    const detail = movie("d", {
      director: [" bong joon-ho"],
      actor: ["Song Kang-ho", "Đang cập nhật"],
      category: [genre("hanh-dong"), genre("hai-huoc")],
    });
    expect(detailBonus(seed, detail)).toBe(2 + 0.75 + 0.5);
    expect(detailBonus(seed, movie("none"))).toBe(0);
  });

  test("ignores placeholder names", () => {
    expect(cleanPeople(["Đang cập nhật", " ", "A"])).toEqual(["a"]);
  });
});

describe("getRecommendations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("returns nothing for guests without touching the database", async () => {
    currentUser.mockResolvedValue(null);
    expect(await getRecommendations()).toEqual({ seed: null, items: [] });
    expect(findMany).not.toHaveBeenCalled();
  });

  test("returns nothing without history", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    findMany.mockResolvedValue([]);
    expect(await getRecommendations()).toEqual({ seed: null, items: [] });
  });

  test("names the row after the latest title and leaves out watched ones", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    findMany.mockResolvedValue([
      { movieSlug: "latest" },
      { movieSlug: "latest" },
      { movieSlug: "older" },
    ]);
    const details: Record<string, IMovie> = {
      latest: movie("latest", {
        category: [genre("hanh-dong")],
        country: [genre("han-quoc")],
        director: ["D"],
      }),
      older: movie("older", { category: [genre("hanh-dong")] }),
      c5: movie("c5", { director: ["D"] }),
    };
    getMovieDetail.mockImplementation(
      async (slug: string) => details[slug] ?? movie(slug),
    );
    fetchMovieList.mockResolvedValue({
      items: ["older", "c1", "c2", "c3", "c4", "c5"].map((s) => movie(s)),
    });

    const result = await getRecommendations();

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "u1" } }),
    );
    expect(result.seed).toEqual({ slug: "latest", name: "Phim latest" });
    const slugs = result.items.map((i) => i.slug);
    expect(slugs).not.toContain("latest");
    expect(slugs).not.toContain("older");
    // Same lists for all, so the shared director lifts c5 to the top.
    expect(slugs[0]).toBe("c5");
    expect(result.items[0]).toMatchObject({
      poster: "https://img.example/c5.jpg",
      label: "Phim bộ",
      rating: null,
    });
  });

  test("hides the row when too few titles come back", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    findMany.mockResolvedValue([{ movieSlug: "a" }]);
    getMovieDetail.mockImplementation(async (slug: string) =>
      movie(slug, { category: [genre("hanh-dong")] }),
    );
    fetchMovieList.mockResolvedValue({ items: [movie("b")] });
    expect(await getRecommendations()).toEqual({ seed: null, items: [] });
  });

  test("puts the other parts of a watched series first, in order", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    findMany.mockResolvedValue([{ movieSlug: "nguoi-sat" }]);
    const ironMan = (slug: string, part: string) =>
      movie(slug, {
        name: `Người Sắt${part}`,
        origin_name: `Iron Man${part}`,
        category: [genre("hanh-dong")],
      });
    getMovieDetail.mockImplementation(async (slug: string) =>
      slug === "nguoi-sat"
        ? ironMan("nguoi-sat", "")
        : movie(slug, { category: [genre("hanh-dong")] }),
    );
    fetchSearchMovies.mockResolvedValue({
      items: [
        ironMan("nguoi-sat-3", " 3"),
        ironMan("nguoi-sat", ""),
        ironMan("nguoi-sat-2", " 2"),
      ],
    });
    fetchMovieList.mockResolvedValue({
      items: ["c1", "nguoi-sat-3", "c2", "c3"].map((s) => movie(s)),
    });

    const slugs = (await getRecommendations()).items.map((i) => i.slug);
    expect(slugs.slice(0, 2)).toEqual(["nguoi-sat-2", "nguoi-sat-3"]);
    expect(slugs).not.toContain("nguoi-sat");
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});
