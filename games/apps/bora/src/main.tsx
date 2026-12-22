import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { TopBar } from "./TopBar.tsx";
import "./styles.css";
import "@akinozgen/account/client.css";

createRoot(document.getElementById("bar")!).render(
  <StrictMode>
    <TopBar />
  </StrictMode>,
);

// The game, with Three.js, comes in a file of its own: the bar doesn't wait for it.
import("./game/main.js").catch((error: unknown) => {
  console.error(error);
  const load = document.getElementById("load");
  if (load) load.textContent = "Oyun yüklenemedi. Sayfayı yenile.";
});
