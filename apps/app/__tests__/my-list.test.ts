import { beforeEach, describe, expect, test, vi } from "vitest";

const currentUser = vi.fn();
const savedMovie = {
  findMany: vi.fn(),
  findUnique: vi.fn(),
  count: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
};
const getMovieDetail = vi.fn();

vi.mock("@repo/auth/server", () => ({ currentUser }));
vi.mock("@repo/database", () => ({ database: { savedMovie } }));
vi.mock("@/lib/services/movie", () => ({ getMovieDetail }));

const { getMyList, getSavedSlugs, removeMovie, saveMovie } = await import(
  "@/lib/my-list"
);

describe("my list actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savedMovie.findUnique.mockResolvedValue(null);
    savedMovie.count.mockResolvedValue(0);
    getMovieDetail.mockResolvedValue({
      name: "Phim A",
      thumb_url: "https://img.example/a.jpg",
      poster_url: "https://img.example/a-wide.jpg",
      type: "series",
      tmdb: { type: "tv" },
    });
  });

  test("guests get nothing and never touch the database", async () => {
    currentUser.mockResolvedValue(null);
    expect(await getSavedSlugs()).toEqual({ signedIn: false, slugs: [] });
    expect(await getMyList()).toEqual({ signedIn: false, items: [] });
    expect(await saveMovie("a")).toEqual({ signedIn: false, saved: false });
    expect(await removeMovie("a")).toEqual({ signedIn: false, saved: false });
    expect(savedMovie.findMany).not.toHaveBeenCalled();
    expect(savedMovie.upsert).not.toHaveBeenCalled();
    expect(savedMovie.deleteMany).not.toHaveBeenCalled();
  });

  test("saving snapshots the title from VSMov, not from the caller", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    expect(await saveMovie("phim-a")).toEqual({ signedIn: true, saved: true });
    expect(getMovieDetail).toHaveBeenCalledWith("phim-a");
    expect(savedMovie.upsert).toHaveBeenCalledWith({
      where: { userId_movieSlug: { userId: "u1", movieSlug: "phim-a" } },
      create: {
        userId: "u1",
        movieSlug: "phim-a",
        movieName: "Phim A",
        image: "https://img.example/a.jpg",
        isSeries: true,
      },
      update: {
        movieName: "Phim A",
        image: "https://img.example/a.jpg",
        isSeries: true,
      },
    });
  });

  test("rejects bad slugs and unknown movies", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    expect(await saveMovie("../x")).toMatchObject({ error: "invalid" });
    expect(await saveMovie("")).toMatchObject({ error: "invalid" });
    getMovieDetail.mockRejectedValueOnce(new Error("404"));
    expect(await saveMovie("missing")).toMatchObject({ error: "not-found" });
    expect(savedMovie.upsert).not.toHaveBeenCalled();
  });

  test("an already saved title is a no-op, a full list refuses", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    savedMovie.findUnique.mockResolvedValueOnce({ id: "s1" });
    expect(await saveMovie("phim-a")).toEqual({ signedIn: true, saved: true });
    savedMovie.count.mockResolvedValueOnce(500);
    expect(await saveMovie("phim-b")).toMatchObject({ error: "full" });
    expect(getMovieDetail).not.toHaveBeenCalled();
  });

  test("removing only deletes the viewer's own row", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    expect(await removeMovie("phim-a")).toEqual({
      signedIn: true,
      saved: false,
    });
    expect(savedMovie.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", movieSlug: "phim-a" },
    });
  });

  test("lists newest first and clamps the limit", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    const createdAt = new Date("2026-12-03T07:00:00Z");
    savedMovie.findMany.mockResolvedValue([
      {
        movieSlug: "phim-a",
        movieName: "Phim A",
        image: null,
        isSeries: false,
        createdAt,
      },
    ]);
    const result = await getMyList(10_000);
    expect(savedMovie.findMany).toHaveBeenCalledWith({
      where: { userId: "u1" },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    expect(result.items[0]).toEqual({
      movieSlug: "phim-a",
      movieName: "Phim A",
      image: null,
      isSeries: false,
      savedAt: createdAt.toISOString(),
    });
  });
});
