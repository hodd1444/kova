import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { StandaloneOverlayApp } from "./components/palette/StandaloneOverlayApp";
import "./styles/index.css";

const isOverlayWindow =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("window") === "overlay";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {isOverlayWindow ? <StandaloneOverlayApp /> : <App />}
  </React.StrictMode>
);
