import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";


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

const Root = detectOverlayWindow()
  ? React.lazy(() => import("./components/palette/StandaloneOverlayApp").then(m => ({ default: m.StandaloneOverlayApp })))
  : React.lazy(() => import("./App"));

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <React.Suspense fallback={null}><Root /></React.Suspense>
  </React.StrictMode>
);
