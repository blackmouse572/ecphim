import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("@/lib/recommendations", () => ({ getRecommendations: vi.fn() }));

const { RecommendationsRow } = await import(
  "@/app/components/sections/recommendations"
);

afterEach(cleanup);

const item = (slug: string) => ({
  slug,
  name: `Phim ${slug}`,
  poster: `https://img.example/${slug}.jpg`,
  year: 2025,
  label: "Hành động",
  rating: 8.1,
  quality: "HD",
});

test("names the row after the seed title and links every poster", () => {
  render(
    <RecommendationsRow
      items={[item("a"), item("b")]}
      seed={{ slug: "seed", name: "Ký Sinh Trùng" }}
    />,
  );

  const row = screen.getByRole("region", {
    name: /Vì bạn đã xem Ký Sinh Trùng/,
  });
  expect(
    within(row)
      .getByRole("link", { name: "Ký Sinh Trùng" })
      .getAttribute("href"),
  ).toBe("/movie/seed");
  expect(
    within(row)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href")),
  ).toEqual(["/movie/seed", "/movie/a", "/movie/b"]);
});

test("renders nothing without a seed or items", () => {
  const { container } = render(<RecommendationsRow items={[]} seed={null} />);
  expect(container.innerHTML).toBe("");
});
