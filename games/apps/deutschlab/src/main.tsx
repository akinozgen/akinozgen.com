import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useGame } from "./game.ts";
import { sectionOf } from "./sections.ts";
import { followThemeColor } from "./ThemeToggle.tsx";
import { TopBar } from "./TopBar.tsx";
import "./frame.css";
import "@akinozgen/account/client.css";

function App(): React.ReactElement {
  const { ref, src, route, go } = useGame();
  return (
    <div className="app">
      <TopBar section={sectionOf(route)} go={go} />
      <main className="stage">
        <iframe ref={ref} className="game" src={src} title="deutschlab" allow="autoplay" />
      </main>
      <footer className="credits">
        <a href="/games/">akinozgen.com/games</a>
        <span>
          Kelime listesi{" "}
          <a href="https://en.wiktionary.org/" rel="noopener">
            Wiktionary
          </a>{" "}
          verisinden düzenlendi,{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.tr" rel="noopener license">
            CC BY-SA 4.0
          </a>
        </span>
        <span>
          Yazı tipi: Sofia Sans,{" "}
          <a href={`${import.meta.env.BASE_URL}oyun/fonts/OFL.txt`} rel="license">
            OFL
          </a>
        </span>
      </footer>
    </div>
  );
}

followThemeColor();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
