import { currentUser } from "@repo/auth/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MY_LIST_PATH } from "@/lib/constants";
import { getMyList } from "@/lib/my-list";
import { MyListGrid } from "./my-list-grid";

export const metadata: Metadata = {
  title: "Danh sách của tôi - EcPhim",
  robots: { index: false, follow: false },
};

// Per viewer, so never cached.
export const dynamic = "force-dynamic";

export default async function MyListPage() {
  // The proxy only checks for a session cookie; this is the real check.
  const user = await currentUser();
  if (!user) {
    redirect(`/sign-in?next=${encodeURIComponent(MY_LIST_PATH)}`);
  }
  const { items } = await getMyList();

  return (
    <div className="container mx-auto grid max-w-7xl gap-6 px-4 pt-8 pb-16 md:px-6 md:pt-12">
      <header className="grid gap-1.5">
        <h1 className="font-bold text-[clamp(1.75rem,3.5vw,2.5rem)] leading-tight tracking-[-0.025em]">
          Danh sách của tôi
        </h1>
        <p className="text-muted-foreground text-sm md:text-base">
          Phim bạn đã lưu để xem sau. Bấm biểu tượng dấu trang trên poster để bỏ
          phim khỏi danh sách.
        </p>
      </header>
      <MyListGrid items={items} />
    </div>
  );
}
