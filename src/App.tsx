import { useEffect } from "react";
import { Landing } from "./components/Landing";
import { Studio } from "./components/Studio";
import { useHashRoute } from "./hooks/useHashRoute";

const TITLES = {
  landing: "Cometflow Dubbing Studio — Dub any video in a new voice, free",
  studio: "Dubbing Studio — Cometflow",
} as const;

export default function App() {
  const route = useHashRoute();

  useEffect(() => {
    document.title = TITLES[route];
  }, [route]);

  return (
    <div className="route-frame" key={route}>
      {route === "studio" ? <Studio /> : <Landing />}
    </div>
  );
}
