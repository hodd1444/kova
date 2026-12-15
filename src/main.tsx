import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import { StandaloneOverlayApp } from "./components/palette/StandaloneOverlayApp";
import "./styles/index.css";

function detectOverlayWindow(): boolean {
  if (typeof window === "undefined") return false;
  if (new URLSearchParams(window.location.search).get("window") === "overlay") {
    return true;
  }
  try {
    return getCurrentWindow().label === "overlay";
  } catch {
    return false;
  }
}

const isOverlayWindow = detectOverlayWindow();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isOverlayWindow ? <StandaloneOverlayApp /> : <App />}
  </React.StrictMode>
);
