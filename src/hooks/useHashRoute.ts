import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

export type Route = "landing" | "studio";

type DocumentWithViewTransition = Document & {
  startViewTransition?: (update: () => void) => unknown;
};

function readRoute(): Route {
  if (typeof window === "undefined") return "landing";
  return window.location.hash.replace(/^#/, "").startsWith("/studio") ? "studio" : "landing";
}

/**
 * Tiny hash router. `#/studio` opens the studio; every other hash (including
 * section anchors such as `#how`) stays on the landing page.
 *
 * When the browser supports View Transitions, moving between the landing page
 * and the studio crossfades. Reduced-motion users switch instantly.
 */
export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(readRoute);
  const routeRef = useRef(route);

  useEffect(() => {
    const onHashChange = () => {
      const next = readRoute();
      if (next === routeRef.current) return;

      const apply = () => {
        routeRef.current = next;
        setRoute(next);
      };
      const doc = document as DocumentWithViewTransition;
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      if (!reduceMotion && typeof doc.startViewTransition === "function") {
        doc.startViewTransition(() => {
          flushSync(apply);
        });
      } else {
        apply();
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    if (route === "studio") window.scrollTo({ top: 0, behavior: "auto" });
  }, [route]);

  return route;
}
