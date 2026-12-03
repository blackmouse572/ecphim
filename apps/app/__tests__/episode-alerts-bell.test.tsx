import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const getEpisodeAlerts = vi.fn();
const markEpisodeAlertsRead = vi.fn(async () => ({ signedIn: true }));
vi.mock("@/lib/episode-alerts", () => ({
  getEpisodeAlerts,
  markEpisodeAlertsRead,
}));

const { EpisodeAlertsBell, timeAgo } = await import(
  "../app/components/app-nav/episode-alerts-bell"
);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const item = {
  id: "n1",
  movieSlug: "a",
  movieName: "Phim A",
  image: null,
  episodeSlug: "tap-6",
  episodeName: "Tập 6",
  serverName: "Vietsub",
  createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  read: false,
};

test("guests see no bell", async () => {
  getEpisodeAlerts.mockResolvedValue({ signedIn: false, unread: 0, items: [] });
  const { container } = render(<EpisodeAlertsBell />);
  await vi.waitFor(() => expect(getEpisodeAlerts).toHaveBeenCalled());
  expect(container.innerHTML).toBe("");
});

test("the badge counts unread alerts and clears on open", async () => {
  getEpisodeAlerts.mockResolvedValue({
    signedIn: true,
    unread: 1,
    items: [item],
  });
  render(<EpisodeAlertsBell />);
  const bell = await screen.findByRole("button", {
    name: "Thông báo tập mới, 1 chưa xem",
  });
  fireEvent.click(bell);
  const link = await screen.findByRole("link", { name: /Phim A/ });
  expect(link.getAttribute("href")).toBe(
    "/movie/a/watch?episode=tap-6&server=Vietsub",
  );
  expect(link.textContent).toContain("Mới");
  expect(markEpisodeAlertsRead).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole("button", { name: "Thông báo tập mới" }),
  ).toBeTruthy();
});

test("an empty list explains how to follow a series", async () => {
  getEpisodeAlerts.mockResolvedValue({ signedIn: true, unread: 0, items: [] });
  render(<EpisodeAlertsBell />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Thông báo tập mới" }),
  );
  expect(await screen.findByText(/Chưa có tập mới/)).toBeTruthy();
  expect(markEpisodeAlertsRead).not.toHaveBeenCalled();
});

test("times read as Vietnamese relative time", () => {
  const now = Date.parse("2026-12-03T10:00:00Z");
  expect(timeAgo("2026-12-03T09:59:30Z", now)).toBe("Vừa xong");
  expect(timeAgo("2026-12-03T08:00:00Z", now)).toMatch(/2 giờ trước/);
});
