import { afterEach, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { useGameStore, selectFilteredGames } from "../src/store/useGameStore";
import { GameJournal } from "../src/components/detail/GameJournal";
import { Collections } from "../src/components/library/Collections";

const initial = useGameStore.getInitialState();
afterEach(() => useGameStore.setState(initial, true));

test("smart collections respect search, source and clear filters", () => {
  const games = ["One","Two","Three"].map((title,i) => ({
    title, sortTitle:title, category:"game", status:"backlog", genres:[], tags:[],
    hltbMainHours:i === 2 ? 11 : 4, sources:[{provider:i === 1 ? "gog" : "steam"}]
  }));
  useGameStore.setState({games, rule:"weekend", searchQuery:"one", sourceFilter:"steam"});
  expect(selectFilteredGames(useGameStore.getState())).toEqual([games[0]]);
  useGameStore.getState().clearAllFilters();
  expect(selectFilteredGames(useGameStore.getState())).toHaveLength(3);
});

test("saved filters UI renders without WebView storage", () => {
  const view = renderToStaticMarkup(<Collections/>);
  expect(view).toContain("Possible duplicates");
  expect(view).toContain("Save filters");
});

test("journal renders completions and escapes private notes", () => {
  const game = { journal:{ rating:3, review:"<test>", milestones:[], sessionNotes:{}, completions:["2026-03-01"] } };
  const view = renderToStaticMarkup(<GameJournal game={game} sessions={[]}/>);
  expect(view).toContain("2026-03-01");
  expect(view).toContain("&lt;test&gt;");
});
