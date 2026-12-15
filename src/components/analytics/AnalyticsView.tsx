import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  Calendar,
  Clock,
  Flame,
  Trash2,
  Trophy,
} from "lucide-react";
import { IconChart } from "@/components/icons/FlatIcons";
import {
  formatDurationDetailed,
  formatPlaytime,
  formatRelativeTime,
  getProviderMeta,
  resolveMediaUrl,
} from "@/lib/api";
import { useGameStore } from "@/store/useGameStore";
import { openGameContextMenu } from "@/components/context/ContextMenu";

export function AnalyticsView() {
  const { analytics, sessions, refreshAnalytics, openGameDetail, deleteSession } = useGameStore(
    useShallow((s) => ({
      analytics: s.analytics,
      sessions: s.sessions,
      refreshAnalytics: s.refreshAnalytics,
      openGameDetail: s.openGameDetail,
      deleteSession: s.deleteSession,
    }))
  );
  const games = useGameStore(s => s.games).filter(g => g.category === "game");
  const [year, setYear] = useState(new Date().getFullYear());
  const [chartWindow, setChartWindow] = useState<14 | 30>(14);
  const [loadTimedOut, setLoadTimedOut] = useState(false);

  useEffect(() => {
    setLoadTimedOut(false);
    void refreshAnalytics();
    const timer = setTimeout(() => setLoadTimedOut(true), 5000);
    return () => clearTimeout(timer);
  }, [refreshAnalytics]);

  if (!analytics) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-sm text-[#8E96A4]">
        <span>{loadTimedOut ? "Could not load analytics data." : "Loading analytics..."}</span>
        {loadTimedOut && (
          <button
            type="button"
            onClick={() => {
              setLoadTimedOut(false);
              void refreshAnalytics();
            }}
            className="px-3.5 py-1.5 rounded-xl btn-ember text-xs"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  const daily = analytics.dailyActivity;
  const sum = (days: typeof daily) => days.reduce((n, d) => n + d.seconds, 0);
  const yearly = daily.filter(d => d.date.startsWith(String(year)));
  const backlog = games.filter(g => g.status === "backlog" && g.hltbMainHours);
  const genres = new Map<string, number>();
  for (const g of games) for (const genre of g.genres) {
    if (g.totalSeconds) genres.set(genre, (genres.get(genre) ?? 0) + g.totalSeconds);
  }
  const barSlice = analytics.dailyActivity.slice(-chartWindow);
  const maxBarSec = Math.max(1800, ...barSlice.map((d) => d.seconds));
  const maxTopSec = Math.max(1, ...analytics.topGames.map((g) => g.totalSeconds));
  const totalProviderSec = Math.max(
    1,
    analytics.providerBreakdown.reduce((acc, p) => acc + p.totalSeconds, 0)
  );

  return (
    <div className="h-full overflow-y-auto px-6 py-5 space-y-6 pb-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <IconChart className="w-5 h-5 text-[#F4F5F7]" />
            Playtime Analytics
          </h1>
          <p className="text-xs text-[#8B95A7] mt-0.5">
            Across all connected launchers and automatically tracked sessions
          </p>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          icon={Clock}
          label="Total Library Time"
          value={formatPlaytime(analytics.totalLibrarySeconds, true)}
          sub={`${formatPlaytime(analytics.totalTrackedSeconds, true)} tracked in Kova`}
          color="#FF5A36"
        />
        <KpiCard
          icon={Calendar}
          label="Last 7 Days"
          value={formatPlaytime(analytics.weekSeconds, true)}
          sub={`${formatPlaytime(analytics.monthSeconds, true)} in last 30 days`}
          color="#2DD4BF"
        />
        <KpiCard
          icon={Flame}
          label="Current Streak"
          value={`${analytics.currentStreakDays}d`}
          sub={`Longest streak: ${analytics.longestStreakDays} days`}
          color="#FF7152"
        />
        <KpiCard
          icon={Trophy}
          label="Logged Sessions"
          value={String(analytics.totalSessions)}
          sub={
            analytics.topGames[0]
              ? `Top: ${analytics.topGames[0].title}`
              : "Play a game to log sessions"
          }
          color="#2DD4BF"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Daily Playtime Bar Chart */}
        <div className="lg:col-span-7 p-5 rounded-2xl glass-panel space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Daily Playtime</h3>
            <div className="flex items-center p-0.5 rounded-lg bg-black/35 border border-white/[0.07] text-xs">
              {([14, 30] as const).map((w) => (
                <button
                  key={w}
                  onClick={() => setChartWindow(w)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    chartWindow === w
                      ? "bg-white/[0.12] text-white font-medium"
                      : "text-[#8B95A7] hover:text-white"
                  }`}
                >
                  {w}d
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-end gap-1.5 h-44 pt-2">
            {barSlice.map((d) => {
              const pct =
                d.seconds > 0 ? Math.max(8, Math.round((d.seconds / maxBarSec) * 100)) : 3;
              const shortLabel = d.date.slice(5);
              return (
                <div
                  key={d.date}
                  className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group"
                  title={`${d.date}: ${formatDurationDetailed(d.seconds)} (${d.sessionCount} sessions)`}
                >
                  <div
                    className="w-full rounded-t-md transition-all group-hover:brightness-125"
                    style={{
                      height: `${pct}%`,
                      background:
                        d.seconds > 0
                          ? "linear-gradient(to top, #E53E1E, #FF5A36 60%, #FF8547)"
                          : "rgba(255,255,255,0.05)",
                    }}
                  />
                  {chartWindow === 14 && (
                    <span className="text-[9.5px] text-[#6E788C] tabular-nums">{shortLabel}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Launcher Breakdown */}
        <div className="lg:col-span-5 p-5 rounded-2xl glass-panel space-y-4">
          <h3 className="text-sm font-semibold text-white">Launcher Share</h3>
          {analytics.providerBreakdown.length === 0 ? (
            <p className="text-xs text-[#6E788C]">No games indexed yet.</p>
          ) : (
            <div className="space-y-3">
              {analytics.providerBreakdown.map((p) => {
                const meta = getProviderMeta(p.provider);
                const pct = Math.round((p.totalSeconds / totalProviderSec) * 100);
                return (
                  <div key={p.provider} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 text-[#E2E8F0] font-medium">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.label}
                        <span className="text-[#6E788C] font-normal">({p.gameCount})</span>
                      </span>
                      <span className="tabular-nums text-[#CBD5E1]">
                        {formatPlaytime(p.totalSeconds, true)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(pct, p.totalSeconds > 0 ? 4 : 0)}%`,
                          backgroundColor: meta.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <section className="glass-panel rounded-2xl p-5 space-y-3 text-xs text-[#b8c2d4]">
        <h3 className="text-sm text-white font-semibold">Library insights</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {[7,30].map(n => <div key={n}>Last {n} days · {formatPlaytime(sum(daily.slice(-n)), true)} vs {formatPlaytime(sum(daily.slice(-2*n,-n)), true)} previously</div>)}
          <div>Average session · {formatDurationDetailed(Math.round(analytics.totalTrackedSeconds / Math.max(1, analytics.totalSessions)))}</div>
          <div>Completed · {Math.round(100 * games.filter(g => g.status === "completed").length / Math.max(1,games.length))}% of library</div>
          <div>Estimated backlog · {Math.round(backlog.reduce((n,g) => n + (g.hltbMainHours ?? 0),0))}h across {backlog.length} games with estimates</div>
          <div>Top genres · {[...genres].sort((a,b) => b[1]-a[1]).slice(0,3).map(([g]) => g).join(", ") || "No genre data"}</div>
        </div>
        <div className="border-t border-white/10 pt-3 flex items-center gap-3 flex-wrap">
          <strong className="text-[#2dd4bf]">Kova Wrapped</strong>
          <select aria-label="Year" className="bg-[#151922] px-2 py-1 rounded" value={year} onChange={e => setYear(Number(e.target.value))}>
            {[new Date().getFullYear(),new Date().getFullYear()-1].map(y => <option key={y}>{y}</option>)}
          </select>
          {formatPlaytime(sum(yearly), true)} · {yearly.filter(d => d.seconds).length} active days · {yearly.reduce((n,d) => n+d.sessionCount,0)} sessions · {games.flatMap(g => g.journal.completions).filter(d => d.startsWith(String(year))).length} logged completions
        </div>
      </section>
      {/* 20-Week Activity Heatmap */}
      <div className="p-5 rounded-2xl glass-panel space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Activity Heatmap (Last 20 Weeks)</h3>
          <div className="flex items-center gap-1.5 text-[10px] text-[#7D879A]">
            <span>Less</span>
            {[0.06, 0.3, 0.55, 0.8, 1].map((op, i) => (
              <span
                key={i}
                className="w-3 h-3 rounded-[3px]"
                style={{
                  backgroundColor: i === 0 ? "rgba(255,255,255,0.06)" : "#FF5A36",
                  opacity: i === 0 ? 1 : op,
                }}
              />
            ))}
            <span>More</span>
          </div>
        </div>
        <div className="grid grid-flow-col grid-rows-7 gap-1.5 overflow-x-auto pb-1">
          {analytics.dailyActivity.slice(-140).map((cell) => {
            const op =
              cell.seconds === 0
                ? 0
                : cell.seconds < 1800
                  ? 0.3
                  : cell.seconds < 5400
                    ? 0.55
                    : cell.seconds < 10800
                      ? 0.8
                      : 1;
            return (
              <div
                key={cell.date}
                title={`${cell.date}: ${
                  cell.seconds > 0
                    ? `${formatDurationDetailed(cell.seconds)} · ${cell.sessionCount} session(s)`
                    : "No activity"
                }`}
                className="w-3.5 h-3.5 rounded-[3px] transition-transform hover:scale-125"
                style={{
                  backgroundColor: op === 0 ? "rgba(255,255,255,0.05)" : "#FF5A36",
                  opacity: op === 0 ? 1 : op,
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Bottom Row: Top Games + Full Session Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Top Played Games */}
        <div className="lg:col-span-5 p-5 rounded-2xl glass-panel space-y-3.5">
          <h3 className="text-sm font-semibold text-white">Most Played Games</h3>
          {analytics.topGames.length === 0 ? (
            <p className="text-xs text-[#6E788C]">No playtime recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {analytics.topGames.map((g, idx) => {
                const pct = Math.max(6, Math.round((g.totalSeconds / maxTopSec) * 100));
                const accent = g.accentColor ?? "#FF5A36";
                const thumb = resolveMediaUrl(g.coverPath);
                return (
                  <button
                    key={g.gameId}
                    onClick={() => openGameDetail(g.gameId)}
                    onContextMenu={(e) => openGameContextMenu(e, g.gameId)}
                    className="w-full text-left group flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.04] transition-colors"
                  >
                    <span className="text-xs font-mono text-[#647087] w-4">{idx + 1}</span>
                    <div className="w-7 h-9 rounded overflow-hidden bg-white/[0.06] shrink-0">
                      {thumb && <img src={thumb} alt="" className="w-full h-full object-cover" />}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#E2E8F0] group-hover:text-white truncate">
                          {g.title}
                        </span>
                        <span className="tabular-nums text-[#CBD5E1] ml-2">
                          {formatPlaytime(g.totalSeconds, true)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: accent }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Session History */}
        <div className="lg:col-span-7 p-5 rounded-2xl glass-panel space-y-3.5">
          <h3 className="text-sm font-semibold text-white">Session History</h3>
          {sessions.length === 0 ? (
            <p className="text-xs text-[#6E788C] py-6 text-center">
              Your automatically tracked sessions will appear here as you play.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="group flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.025] hover:bg-white/[0.05] text-xs"
                >
                  <div className="min-w-0">
                    <button
                      onClick={() => openGameDetail(s.gameId)}
                      className="font-medium text-[#F4F5F7] hover:text-[#FF7152] truncate block"
                    >
                      {s.gameTitle ?? "Unknown Game"}
                    </button>
                    <div className="text-[11px] text-[#7D879A] flex items-center gap-2">
                      <span>{formatRelativeTime(s.startedAt)}</span>
                      <span>·</span>
                      <span>
                        {new Date(s.startedAt * 1000).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {s.sourceProvider && (
                        <>
                          <span>·</span>
                          <span>{getProviderMeta(s.sourceProvider).label}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="tabular-nums font-semibold text-white">
                      {formatDurationDetailed(s.durationSeconds)}
                    </span>
                    <button
                      onClick={() => void deleteSession(s.id)}
                      className="opacity-0 group-hover:opacity-100 text-[#6E788C] hover:text-rose-400 transition-opacity"
                      title="Delete session"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
}: {
  icon: typeof Clock;
  label: string;
  value: string;
  sub: string;
  color: string;
}) {
  return (
    <div className="p-4 rounded-2xl glass-panel space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs text-[#8B95A7]">{label}</span>
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center"
          style={{ backgroundColor: `${color}1F`, color }}
        >
          <Icon className="w-3.5 h-3.5" />
        </div>
      </div>
      <div className="text-2xl font-bold text-white tabular-nums">{value}</div>
      <div className="text-[11px] text-[#6E788C] truncate">{sub}</div>
    </div>
  );
}
