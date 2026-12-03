"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { getSavedSlugs, removeMovie, saveMovie } from "@/lib/my-list";

// One shared copy of the viewer's saved slugs for every save button on the
// page. It loads once per browser session (the first button to mount asks),
// and toggles update it optimistically.

type Snapshot = {
  /** null until the first load answers. */
  signedIn: boolean | null;
  slugs: ReadonlySet<string>;
  /** Slugs with a save or remove in flight. */
  pending: ReadonlySet<string>;
};

let snapshot: Snapshot = {
  signedIn: null,
  slugs: new Set(),
  pending: new Set(),
};
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const SERVER_SNAPSHOT: Snapshot = snapshot;

function setSnapshot(next: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...next };
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function load(): Promise<void> {
  if (!loading) {
    loading = getSavedSlugs()
      .then((result) => {
        setSnapshot({
          signedIn: result.signedIn,
          slugs: new Set(result.slugs),
        });
      })
      .catch(() => {
        // Try again the next time a button mounts or is pressed.
        loading = null;
      });
  }
  return loading;
}

function signInUrl() {
  const next = `${window.location.pathname}${window.location.search}`;
  return `/sign-in?${new URLSearchParams({ next }).toString()}`;
}

const errorCopy: Record<string, string> = {
  full: "Danh sách đã đầy. Hãy bỏ bớt vài phim rồi thử lại.",
  "not-found": "Không tìm thấy phim này.",
};

async function toggle(slug: string) {
  if (snapshot.pending.has(slug)) {
    return;
  }
  if (snapshot.signedIn !== true) {
    // Ask again for guests too: they may have signed in since the first load
    // without a full page load.
    loading = snapshot.signedIn === false ? null : loading;
    await load();
  }
  if (snapshot.signedIn === false) {
    window.location.assign(signInUrl());
    return;
  }

  const wasSaved = snapshot.slugs.has(slug);
  const optimistic = new Set(snapshot.slugs);
  if (wasSaved) {
    optimistic.delete(slug);
  } else {
    optimistic.add(slug);
  }
  setSnapshot({
    slugs: optimistic,
    pending: new Set(snapshot.pending).add(slug),
  });

  const settle = (saved: boolean) => {
    const slugs = new Set(snapshot.slugs);
    if (saved) {
      slugs.add(slug);
    } else {
      slugs.delete(slug);
    }
    const pending = new Set(snapshot.pending);
    pending.delete(slug);
    setSnapshot({ slugs, pending });
  };

  try {
    const result = wasSaved ? await removeMovie(slug) : await saveMovie(slug);
    if (!result.signedIn) {
      // The session ended since the list loaded.
      settle(wasSaved);
      setSnapshot({ signedIn: false });
      window.location.assign(signInUrl());
      return;
    }
    settle(result.saved);
    if (result.error) {
      toast.error(errorCopy[result.error] ?? "Không lưu được phim này.");
    } else if (result.saved) {
      toast.success("Đã thêm vào Danh sách của tôi");
    } else {
      toast("Đã bỏ khỏi Danh sách của tôi");
    }
  } catch {
    settle(wasSaved);
    toast.error("Không kết nối được. Hãy thử lại.");
  }
}

/** Whether one title is saved, and a function to save or unsave it. */
export function useSavedMovie(slug: string) {
  const state = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => SERVER_SNAPSHOT,
  );

  useEffect(() => {
    void load();
  }, []);

  const onToggle = useCallback(() => toggle(slug), [slug]);

  return {
    saved: state.slugs.has(slug),
    pending: state.pending.has(slug),
    signedIn: state.signedIn,
    toggle: onToggle,
  };
}

/** Every saved slug, for lists that should drop titles as they're removed. */
export function useSavedSlugs() {
  const state = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => SERVER_SNAPSHOT,
  );
  useEffect(() => {
    void load();
  }, []);
  return state.signedIn === null ? null : state.slugs;
}
