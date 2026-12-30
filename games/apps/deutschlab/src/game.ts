import { useCallback, useEffect, useRef, useState } from "react";
import { routeOf } from "./sections.ts";

/**
 * The game's build, next to this page: same origin, so it keeps its save in
 * this site's storage. The folder, not its index.html: the site answers
 * that with a redirect to the folder.
 */
export const GAME_SRC = `${import.meta.env.BASE_URL}oyun/?cerceve=1`;

/**
 * The frame's hold on the game in the iframe. Same origin, so no messages:
 * the frame reads the game's location and writes its hash directly.
 *
 * The page's own address follows the game's route (replaceState, no history
 * entry of its own), so a reload or a shared link opens the same place;
 * the iframe's hash changes are the history entries, and the browser's back
 * walks them.
 */
export function useGame(): {
  ref: React.RefObject<HTMLIFrameElement | null>;
  src: string;
  route: string;
  go: (path: string) => void;
} {
  const ref = useRef<HTMLIFrameElement>(null);
  // Fixed at the first render: a later change of the page's hash comes from the game.
  const [src] = useState(() => GAME_SRC + (location.hash.length > 1 ? location.hash : "#/"));
  const [route, setRoute] = useState(() => routeOf(location.hash));

  useEffect(() => {
    const frame = ref.current!;
    let off = (): void => {};
    const attach = (): void => {
      off();
      const view = frame.contentWindow;
      // Before the game arrives the iframe holds an empty page, with no route to follow.
      if (!view || view.location.protocol === "about:") return;
      const changed = (): void => {
        const next = routeOf(view.location.hash);
        setRoute(next);
        const hash = next === "/" ? "" : `#${next}`;
        if (location.hash !== hash) history.replaceState(history.state, "", location.pathname + location.search + hash);
      };
      view.addEventListener("hashchange", changed);
      off = () => view.removeEventListener("hashchange", changed);
      changed();
    };
    // The game reloads itself (a restored backup, say): each load is a new window to listen to.
    frame.addEventListener("load", attach);
    if (frame.contentDocument?.readyState === "complete") attach();
    return () => {
      frame.removeEventListener("load", attach);
      off();
    };
  }, []);

  const go = useCallback((path: string) => {
    const frame = ref.current;
    const view = frame?.contentWindow;
    if (!frame || !view) return;
    if (routeOf(view.location.hash) !== path) view.location.hash = path;
    frame.focus({ preventScroll: true });
  }, []);

  return { ref, src, route, go };
}
