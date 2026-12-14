import { beforeEach, describe, expect, test, vi } from "vitest";
import { api, callsTo, fetchAuth, handlers, resetConvex } from "./convex-mock";

const currentUser = vi.fn();
const getMovieDetail = vi.fn();

vi.mock("@repo/auth/server", () => ({
  currentUser,
  fetchAuthQuery: fetchAuth,
  fetchAuthMutation: fetchAuth,
}));
vi.mock("@repo/backend/convex/_generated/api", () => ({ api }));
vi.mock("@/lib/services/movie", () => ({ getMovieDetail }));

const { getMyList, getSavedSlugs, removeMovie, saveMovie } = await import(
  "@/lib/my-list"
);

describe("my list actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetConvex();
    handlers.set("myList.status", () => ({ saved: false, full: false }));
    handlers.set("myList.save", () => ({ saved: true, full: false }));
    handlers.set("myList.remove", () => ({ saved: false }));
    getMovieDetail.mockResolvedValue({
      name: "Phim A",
      thumb_url: "https://img.example/a.jpg",
      poster_url: "https://img.example/a-wide.jpg",
      type: "series",
      tmdb: { type: "tv" },
    });
  });

  test("guests get nothing and never call Convex", async () => {
    currentUser.mockResolvedValue(null);
    expect(await getSavedSlugs()).toEqual({ signedIn: false, slugs: [] });
    expect(await getMyList()).toEqual({ signedIn: false, items: [] });
    expect(await saveMovie("a")).toEqual({ signedIn: false, saved: false });
    expect(await removeMovie("a")).toEqual({ signedIn: false, saved: false });
    expect(fetchAuth).not.toHaveBeenCalled();
  });

  test("saving snapshots the title from VSMov, not from the caller", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    expect(await saveMovie("phim-a")).toEqual({ signedIn: true, saved: true });
    expect(getMovieDetail).toHaveBeenCalledWith("phim-a");
    expect(callsTo("myList.save")).toEqual([
      {
        movieSlug: "phim-a",
        movieName: "Phim A",
        image: "https://img.example/a.jpg",
        isSeries: true,
      },
    ]);
  });

  test("rejects bad slugs and unknown movies", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    expect(await saveMovie("../x")).toMatchObject({ error: "invalid" });
    expect(await saveMovie("")).toMatchObject({ error: "invalid" });
    getMovieDetail.mockRejectedValueOnce(new Error("404"));
    expect(await saveMovie("missing")).toMatchObject({ error: "not-found" });
    expect(callsTo("myList.save")).toEqual([]);
  });

  test("an already saved title is a no-op, a full list refuses", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    handlers.set("myList.status", () => ({ saved: true, full: false }));
    expect(await saveMovie("phim-a")).toEqual({ signedIn: true, saved: true });
    handlers.set("myList.status", () => ({ saved: false, full: true }));
    expect(await saveMovie("phim-b")).toMatchObject({ error: "full" });
    expect(getMovieDetail).not.toHaveBeenCalled();
    expect(callsTo("myList.save")).toEqual([]);
  });

  test("a list that filled up mid-save reports full", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    handlers.set("myList.save", () => ({ saved: false, full: true }));
    expect(await saveMovie("phim-a")).toMatchObject({ error: "full" });
  });

  test("an expired Convex session reads as signed out", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    handlers.set("myList.slugs", () => null);
    expect(await getSavedSlugs()).toEqual({ signedIn: false, slugs: [] });
  });

  test("removing goes through the viewer-scoped mutation", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    expect(await removeMovie("phim-a")).toEqual({
      signedIn: true,
      saved: false,
    });
    expect(callsTo("myList.remove")).toEqual([{ movieSlug: "phim-a" }]);
  });

  test("lists newest first and clamps the limit", async () => {
    currentUser.mockResolvedValue({ id: "u1" });
    const savedAt = Date.parse("2026-12-03T07:00:00Z");
    handlers.set("myList.list", () => [
      {
        movieSlug: "phim-a",
        movieName: "Phim A",
        image: null,
        isSeries: false,
        savedAt,
      },
    ]);
    const result = await getMyList(10_000);
    expect(callsTo("myList.list")).toEqual([{ limit: 500 }]);
    expect(result.items[0]).toEqual({
      movieSlug: "phim-a",
      movieName: "Phim A",
      image: null,
      isSeries: false,
      savedAt: new Date(savedAt).toISOString(),
    });
  });
});
