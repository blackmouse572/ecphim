"use client";

import { useScroll } from "@repo/design-system/hooks/use-scroll";
import { Header } from "@/app/components/app-nav";

type WatchSiteNavProps = {
  readonly countries?: Array<{ name: string; slug: string }>;
};

/**
 * The site navbar on the watch page. It stays out of sight while the player
 * fills the top of the screen, and slides down over the slim back bar once the
 * page scrolls. Scrolling back to the top, or picking another episode (which
 * scrolls the player back into view), hides it again. Tabbing into it with the
 * keyboard also brings it in, so it is never a trap for hidden focus.
 */
export function WatchSiteNav({ countries }: WatchSiteNavProps) {
  // Hysteresis: in past 64px, out again under 24px, so it doesn't flicker.
  const revealed = useScroll(64, 24);

  return (
    <div
      className="-translate-y-[calc(100%+1rem)] fixed inset-x-0 top-0 z-50 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:translate-y-0 data-[revealed=true]:translate-y-0 motion-reduce:transition-none"
      data-revealed={revealed}
    >
      <Header countries={countries} />
    </div>
  );
}
