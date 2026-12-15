import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { followThemeColor } from "./ThemeToggle.tsx";
import "./frame.css";
import "./styles.css";
import "@akinozgen/account/client.css";

followThemeColor();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
