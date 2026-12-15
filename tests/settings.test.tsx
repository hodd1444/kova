import { expect, test } from "bun:test";
import { Window } from "happy-dom";
import { act } from "react";
import { useGameStore } from "../src/store/useGameStore";
import { SettingsView } from "../src/components/settings/SettingsView";

import { StandaloneOverlayApp } from "../src/components/palette/StandaloneOverlayApp";

async function withWindow(run) {
  const win = new Window();
  const previous = { window: globalThis.window, document: globalThis.document,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: win, document: win.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import("react-dom/client");
  const container = win.document.createElement("div");
  win.document.body.append(container);
  const root = createRoot(container);
  const original = useGameStore.getState();
  try {
    await run({ root, container, win });
  } finally {
    await act(async () => root.unmount());
    useGameStore.setState(original, true);
    await win.happyDOM.close();
    Object.assign(globalThis, previous);
  }
}

test("Settings survives loading, navigation away and reopening", () =>
  withWindow(async ({root, container}) => {
    await act(async () => root.render(<SettingsView />));
    expect(container.textContent).toContain("Loading settings");
    await act(async () => useGameStore.setState({ settings: {
      enabledProviders: ["epic"], discordRpcEnabled: true, globalHotkey: "Ctrl+Alt+Space",
      idlePauseMinutes: 5, theme: "obsidian", discordRpcGameStats: true
    } }));
    expect(container.textContent).toContain("Enable Discord Rich Presence");
    await act(async () => root.render(null));
    await act(async () => root.render(<SettingsView />));
    expect(container.textContent).toContain("Enable Discord Rich Presence");
  }));

test("overlay refreshes Discord for an active game and reports connection failures", () =>
  withWindow(async ({root, container, win}) => {
    const calls = [];
    win.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener: () => {}};
    win.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      invoke: async (cmd) => {
        calls.push(cmd);
        switch (cmd) {
          case "list_games": return [];
          case "get_active_session": return {gameTitle:"Fortnite", elapsedSeconds:100};
          case "get_settings": return {discordRpcEnabled:true};
          case "reconnect_discord_rpc": return {state:"error", detail:"Discord unavailable"};
          default: return 1;
        }
      }
    };
    await act(async () => root.render(<StandaloneOverlayApp />));
    expect(container.textContent).toContain("Fortnite");
    const button = [...container.querySelectorAll("button")].find(b => b.textContent === "Refresh Discord");
    expect(button).toBeDefined();
    await act(async () => button.click());
    expect(calls.filter(c => c === "reconnect_discord_rpc")).toHaveLength(1);
    expect(container.textContent).toContain("Discord unavailable");
  }));
