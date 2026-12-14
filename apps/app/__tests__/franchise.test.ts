import { describe, expect, test } from "vitest";
import {
  isSameSeries,
  parseTitle,
  partOf,
  pickSeries,
  seriesQueries,
} from "@/lib/services/franchise";
import type { IMovie } from "@/types/response";

const movie = (
  slug: string,
  name: string,
  origin_name = "",
  extra: Partial<IMovie> = {},
): IMovie =>
  ({
    slug,
    name,
    origin_name,
    year: 2010,
    tmdb: { type: "movie", id: slug, season: 0 },
    ...extra,
  }) as unknown as IMovie;

describe("parseTitle", () => {
  test.each([
    ["Iron Man", "iron man", null],
    ["Iron Man 2", "iron man", 2],
    ["Người Sắt 3", "người sắt", 3],
    ["Trò chơi con mực - Phần 2", "trò chơi con mực", 2],
    ["Squid Game - Season 3", "squid game", 3],
    ["John Wick: Chapter 2", "john wick", 2],
    ["Rocky III", "rocky", 3],
    ["Blade Runner 2049", "blade runner 2049", null],
    ["Malcolm X", "malcolm x", null],
    ["Dune: Part Two", "dune: part two", null],
    ["Dune (Part 2)", "dune", 2],
    ["Iron Man (2008)", "iron man", null],
    ["Squid Game: The Challenge - Season 2", "squid game: the challenge", 2],
  ])("%s", (title, base, part) => {
    expect(parseTitle(title)).toEqual({ base, part });
  });
});

const ironMan = movie("nguoi-sat", "Người Sắt", "Iron Man", { year: 2008 });
const ironMan2 = movie("nguoi-sat-2", "Người Sắt 2", "Iron Man 2", {
  year: 2010,
});
const ironMan3 = movie("nguoi-sat-3", "Người Sắt 3", "Iron Man 3", {
  year: 2013,
});

test("searches for each title without its part marker", () => {
  expect(seriesQueries(ironMan2)).toEqual(["người sắt", "iron man"]);
});

test("Iron Man suggests Iron Man 2 then 3, and nothing else", () => {
  const hits = [
    ironMan3,
    movie("iron-man-hulk", "Người Sắt & Hulk", "Iron Man & Hulk"),
    ironMan,
    ironMan2,
  ];
  expect(
    pickSeries(ironMan, hits, new Set(["nguoi-sat"])).map((m) => m.slug),
  ).toEqual(["nguoi-sat-2", "nguoi-sat-3"]);
});

test("later parts come first, then earlier ones; watched parts are dropped", () => {
  const four = movie("nguoi-sat-4", "Người Sắt 4", "Iron Man 4");
  expect(
    pickSeries(ironMan3, [ironMan, ironMan2, four, ironMan3]).map(
      (m) => m.slug,
    ),
  ).toEqual(["nguoi-sat-4", "nguoi-sat", "nguoi-sat-2"]);
  expect(
    pickSeries(ironMan3, [ironMan, ironMan2], new Set(["nguoi-sat"])).map(
      (m) => m.slug,
    ),
  ).toEqual(["nguoi-sat-2"]);
});

test("seasons of a show match, spin-offs with another name don't", () => {
  const s1 = movie(
    "tccm-1",
    "Trò chơi con mực - Phần 1",
    "Squid Game - Season 1",
    {
      tmdb: { type: "tv", id: "93405", season: 1 } as IMovie["tmdb"],
    },
  );
  const s2 = movie(
    "tccm-2",
    "Trò chơi con mực - Phần 2",
    "Squid Game - Season 2",
    {
      tmdb: { type: "tv", id: "93405", season: 2 } as IMovie["tmdb"],
    },
  );
  const challenge = movie(
    "thu-thach-1",
    "Thử thách Trò chơi con mực - Phần 1",
    "Squid Game: The Challenge - Season 1",
    { tmdb: { type: "tv", id: "225634", season: 1 } as IMovie["tmdb"] },
  );
  expect(isSameSeries(s1, s2)).toBe(true);
  expect(isSameSeries(s1, challenge)).toBe(false);
  expect(partOf(s2)).toBe(2);
});

test("seasons with unmarked titles still match by TMDB id", () => {
  const a = movie("a", "Show", "", {
    tmdb: { type: "tv", id: "1", season: 1 } as IMovie["tmdb"],
  });
  const b = movie("b", "Show Returns", "", {
    tmdb: { type: "tv", id: "1", season: 2 } as IMovie["tmdb"],
  });
  expect(isSameSeries(a, b)).toBe(true);
  expect(partOf(b)).toBe(2);
});
