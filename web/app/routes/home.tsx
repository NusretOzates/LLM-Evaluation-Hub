import {
  Activity,
  ArrowRight,
  Cable,
  ChevronRight,
  Clock,
  Cpu,
  Database,
  FlaskConical,
  GitCompareArrows,
  Play,
  Plus,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Skeleton } from "~/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { EmptyStateCard } from "~/components/workbench/empty-state";
import { MetricScoreBar } from "~/components/workbench/metric-score-bar";
import { PageHeader } from "~/components/workbench/page-header";
import { StatusBadge } from "~/components/workbench/status-badge";
import { type OverviewData, overviewApi } from "~/lib/overview-api";
import { cn } from "~/lib/utils";

const SERIES_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

export function meta() {
  return [{ title: "Dashboard · Eval Hub Studio" }];
}

export default function Dashboard() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedMetric, setSelectedMetric] = useState<string>("__all__");

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const next = await overviewApi.overview();
        if (!active) return;
        setData(next);
        setError(null);
        const interval = next.active_jobs.length > 0 ? 2500 : 12000;
        timer = setTimeout(() => void load(), interval);
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load overview.");
          timer = setTimeout(() => void load(), 8000);
        }
      }
    };
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  const recentEvals = data?.recent_evaluations ?? [];
  const recentRuns = data?.recent_inference_runs ?? [];

  const allMetricNames = useMemo(() => {
    const names = new Set<string>();
    for (const ev of recentEvals) {
      for (const m of ev.settings.metrics) names.add(m.name);
    }
    return [...names];
  }, [recentEvals]);

  const primaryMetric =
    selectedMetric !== "__all__" && allMetricNames.includes(selectedMetric)
      ? selectedMetric
      : (allMetricNames[0] ?? null);

  const rankedEvals = useMemo(() => {
    if (!primaryMetric) return [];
    return recentEvals
      .map((ev) => ({
        ev,
        score: ev.headline.means[primaryMetric] ?? null,
      }))
      .filter((item): item is { ev: (typeof recentEvals)[number]; score: number } => item.score !== null)
      .sort((a, b) => b.score - a.score);
  }, [recentEvals, primaryMetric]);

  const avgPrimaryScore = useMemo(() => {
    if (!rankedEvals.length) return null;
    return rankedEvals.reduce((sum, item) => sum + item.score, 0) / rankedEvals.length;
  }, [rankedEvals]);

  const chartMetrics = selectedMetric === "__all__" ? allMetricNames.slice(0, 3) : [selectedMetric];

  const leaderboardChartData = useMemo(
    () =>
      recentEvals.slice(0, 6).map((ev) => {
        const label = ev.source_model ? (ev.source_model.split("/").at(-1) ?? ev.settings.name) : ev.settings.name;
        const point: Record<string, string | number | null> = {
          id: ev.id,
          label: label.length > 22 ? `${label.slice(0, 21)}…` : label,
          fullName: ev.settings.name,
        };
        for (const m of chartMetrics) {
          const val = ev.headline.means[m];
          point[m] = typeof val === "number" ? Number(val.toFixed(3)) : null;
        }
        return point;
      }),
    [recentEvals, chartMetrics],
  );

  const latencyChartData = useMemo(
    () =>
      recentRuns
        .filter((r) => r.avg_latency_ms !== null)
        .slice(0, 5)
        .map((r) => ({
          name: (r.model.split("/").at(-1) || r.name).slice(0, 20),
          latency: Math.round(r.avg_latency_ms ?? 0),
          tokens: r.total_prompt_tokens + r.total_completion_tokens,
        })),
    [recentRuns],
  );

  const totalTokens = useMemo(
    () => recentRuns.reduce((sum, r) => sum + r.total_prompt_tokens + r.total_completion_tokens, 0),
    [recentRuns],
  );
  const avgRunLatency = useMemo(() => {
    const lats = recentRuns.map((r) => r.avg_latency_ms).filter((v): v is number => v !== null);
    if (!lats.length) return null;
    return Math.round(lats.reduce((a, b) => a + b, 0) / lats.length);
  }, [recentRuns]);

  const compareIds = recentEvals
    .slice(0, 3)
    .map((e) => e.id)
    .join(",");

  const pipelineStages = data
    ? [
        {
          step: "01",
          label: "Curate Datasets",
          value: data.counts.datasets,
          sub: `${data.counts.imports} import jobs · ${data.counts.trash} in trash`,
          to: "/datasets",
          ctaTo: "/imports/new",
          ctaLabel: "Import",
          icon: Database,
          accent: "from-sky-500 to-cyan-500",
          ring: "hover:border-sky-500/45",
          iconBg: "bg-sky-500/12 text-sky-600 dark:text-sky-400",
        },
        {
          step: "02",
          label: "Model Connections",
          value: data.counts.connections,
          sub: "OpenAI-compatible endpoints",
          to: "/connections",
          ctaTo: "/connections",
          ctaLabel: "Manage",
          icon: Cable,
          accent: "from-violet-500 to-purple-500",
          ring: "hover:border-violet-500/45",
          iconBg: "bg-violet-500/12 text-violet-600 dark:text-violet-400",
        },
        {
          step: "03",
          label: "Inference Runs",
          value: data.counts.inference_runs,
          sub:
            avgRunLatency !== null
              ? `Avg ${avgRunLatency}ms · ${totalTokens.toLocaleString()} tok`
              : "Frozen prompts & responses",
          to: "/inference",
          ctaTo: "/inference/new",
          ctaLabel: "Run",
          icon: Play,
          accent: "from-amber-500 to-orange-500",
          ring: "hover:border-amber-500/45",
          iconBg: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
        },
        {
          step: "04",
          label: "Evaluations",
          value: data.counts.evaluations,
          sub:
            rankedEvals[0] && primaryMetric
              ? `Top ${primaryMetric}: ${rankedEvals[0].score.toFixed(3)}`
              : `${data.counts.definitions} saved definitions`,
          to: "/evaluations",
          ctaTo: "/evaluations/new",
          ctaLabel: "Evaluate",
          icon: FlaskConical,
          accent: "from-indigo-500 to-primary",
          ring: "hover:border-primary/50",
          iconBg: "bg-primary/12 text-primary",
        },
      ]
    : [];

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        title="Analytics Studio"
        badge={
          rankedEvals[0] && primaryMetric ? (
            <Badge variant="success" className="gap-1 font-mono text-[11px]">
              <Sparkles className="size-3" />
              Leader: {rankedEvals[0].ev.source_model.split("/").at(-1) || rankedEvals[0].ev.settings.name} (
              {rankedEvals[0].score.toFixed(3)})
            </Badge>
          ) : undefined
        }
        description="End-to-end LLM evaluation workbench — monitor pipeline stages, benchmark model leaderboards, and audit row-level evidence."
        actions={
          <>
            {recentEvals.length >= 2 && (
              <Button variant="outline" size="sm" asChild>
                <Link to={`/compare?ids=${encodeURIComponent(compareIds)}`}>
                  <GitCompareArrows className="size-3.5" />
                  Compare models
                </Link>
              </Button>
            )}
            <Button variant="outline" size="sm" asChild>
              <Link to="/inference/new">
                <Play className="size-3.5" />
                New inference
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/evaluations/new">
                <Plus className="size-3.5" />
                New evaluation
              </Link>
            </Button>
          </>
        }
      />

      <div className="flex-1 overflow-y-auto studio-canvas px-6 py-5">
        <div className="mx-auto max-w-[1680px] space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          {/* Active background work banner */}
          {data && data.active_jobs.length > 0 && (
            <Card className="border-sky-500/35 bg-sky-500/[0.06]">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Activity className="size-4 text-sky-500 animate-pulse" />
                    <CardTitle>Active Pipeline Jobs ({data.active_jobs.length})</CardTitle>
                  </div>
                  <Badge variant="info">Live</Badge>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.active_jobs.map((job) => {
                  const pct =
                    job.total && job.total > 0 ? Math.min(100, Math.round((job.completed / job.total) * 100)) : null;
                  return (
                    <Link
                      key={`${job.kind}-${job.id}`}
                      to={job.href}
                      className="rounded-lg border border-border bg-card p-3 hover:border-primary/40 transition-colors space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate">{job.name}</span>
                        <StatusBadge status={job.state} />
                      </div>
                      {pct !== null ? (
                        <div className="space-y-1">
                          <Progress value={pct} aria-label={`${job.name} progress`} className="h-1.5" />
                          <div className="flex justify-between text-[11px] font-mono text-muted-foreground">
                            <span className="capitalize">{job.kind}</span>
                            <span>
                              {job.completed}/{job.total} ({pct}%)
                            </span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] font-mono text-muted-foreground capitalize">
                          {job.kind} · {job.completed} processed
                        </p>
                      )}
                    </Link>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {/* 4-Stage Pipeline Strip */}
          {!data ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-32 rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
              {pipelineStages.map((stage, idx) => {
                const Icon = stage.icon;
                return (
                  <div key={stage.step} className="relative">
                    <Card className={cn("overflow-hidden transition-all gap-0 p-0 h-full", stage.ring)}>
                      <div className={cn("h-1 w-full bg-gradient-to-r", stage.accent)} />
                      <div className="p-4 flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-2">
                          <Link to={stage.to} className="flex items-center gap-2.5 min-w-0 group">
                            <span
                              className={cn(
                                "flex size-9 shrink-0 items-center justify-center rounded-lg",
                                stage.iconBg,
                              )}
                            >
                              <Icon className="size-4" />
                            </span>
                            <div className="min-w-0">
                              <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                                Stage {stage.step}
                              </span>
                              <p className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                                {stage.label}
                              </p>
                            </div>
                          </Link>
                          <Button asChild size="sm" variant="ghost" className="h-7 px-2 text-[11px] shrink-0">
                            <Link to={stage.ctaTo}>
                              {stage.ctaLabel}
                              <ChevronRight className="size-3" />
                            </Link>
                          </Button>
                        </div>

                        <Link to={stage.to} className="flex items-baseline justify-between gap-2">
                          <span className="text-3xl font-bold font-mono tabular-nums tracking-tight text-foreground">
                            {stage.value}
                          </span>
                          <span className="text-[11px] font-mono text-muted-foreground truncate">{stage.sub}</span>
                        </Link>
                      </div>
                    </Card>
                    {idx < 3 && (
                      <span
                        aria-hidden="true"
                        className="hidden xl:flex pointer-events-none absolute -right-2.5 translate-x-1/2 top-1/2 -translate-y-1/2 z-10 size-5 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-xs"
                      >
                        <ChevronRight className="size-3" />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Hero Analytics Row: Leaderboard Chart + Ranked Podium */}
          {data && recentEvals.length > 0 && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <Card className="xl:col-span-7">
                <CardHeader className="flex-row items-center justify-between space-y-0 pb-2 gap-3 flex-wrap">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Zap className="size-4 text-primary" />
                      Model Benchmark Comparison
                    </CardTitle>
                    <CardDescription>
                      Headline scores across recent evaluations — hover bars for exact values or open Compare for
                      segment breakdowns.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    {allMetricNames.length > 1 && (
                      <Select value={selectedMetric} onValueChange={setSelectedMetric}>
                        <SelectTrigger aria-label="Filter benchmark metrics" className="w-40 h-8 text-xs">
                          <SelectValue placeholder="All metrics" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__all__">All metrics ({allMetricNames.length})</SelectItem>
                          {allMetricNames.map((name) => (
                            <SelectItem key={name} value={name}>
                              {name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    {recentEvals.length >= 2 && (
                      <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                        <Link to={`/compare?ids=${encodeURIComponent(compareIds)}`}>
                          Full compare
                          <ArrowRight className="size-3.5" />
                        </Link>
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="h-72 pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={leaderboardChartData}
                      margin={{ top: 20, right: 16, left: 0, bottom: 8 }}
                      barGap={6}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                        axisLine={{ stroke: "var(--border)" }}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 1]}
                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                        axisLine={false}
                        tickLine={false}
                        width={40}
                      />
                      <Tooltip
                        cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                        contentStyle={{
                          background: "var(--popover)",
                          border: "1px solid var(--border)",
                          borderRadius: 10,
                          fontSize: 12,
                          boxShadow: "0 10px 25px -8px rgba(0,0,0,0.35)",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
                      {chartMetrics.map((metricName, idx) => (
                        <Bar
                          key={metricName}
                          dataKey={metricName}
                          name={metricName}
                          fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={44}
                        >
                          <LabelList
                            dataKey={metricName}
                            position="top"
                            formatter={(v: unknown) => (typeof v === "number" ? v.toFixed(2) : "")}
                            style={{ fontSize: 11, fontFamily: "var(--font-mono)", fill: "var(--foreground)" }}
                          />
                        </Bar>
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card className="xl:col-span-5">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Trophy className="size-4 text-amber-500" />
                        Leaderboard · {primaryMetric ?? "Metrics"}
                      </CardTitle>
                      <CardDescription>Ranked by headline score across recent evaluations.</CardDescription>
                    </div>
                    {avgPrimaryScore !== null && (
                      <Badge variant="outline" className="font-mono text-[11px]">
                        Mean {avgPrimaryScore.toFixed(3)}
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {rankedEvals.slice(0, 4).map(({ ev, score }, rank) => {
                    const delta = avgPrimaryScore !== null ? score - avgPrimaryScore : 0;
                    const rankBadgeClass =
                      rank === 0
                        ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35"
                        : rank === 1
                          ? "bg-slate-400/15 text-slate-700 dark:text-slate-300 border-slate-400/35"
                          : rank === 2
                            ? "bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/35"
                            : "bg-muted text-muted-foreground border-border";
                    return (
                      <Link
                        key={ev.id}
                        to={`/evaluations/${encodeURIComponent(ev.id)}`}
                        className={cn(
                          "block rounded-xl border p-3.5 transition-all hover:border-primary/50 hover:bg-muted/35",
                          rank === 0 ? "border-primary/35 bg-primary/[0.04]" : "border-border bg-card",
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={cn(
                                "flex size-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold",
                                rankBadgeClass,
                              )}
                            >
                              #{rank + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-foreground truncate">{ev.settings.name}</p>
                              <p className="text-[11px] font-mono text-muted-foreground truncate">
                                {ev.source_model || ev.source_run_name}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p className="text-lg font-bold font-mono tabular-nums text-foreground leading-none">
                              {score.toFixed(3)}
                            </p>
                            <p
                              className={cn(
                                "text-[10px] font-mono mt-1",
                                delta > 0.0005
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : delta < -0.0005
                                    ? "text-rose-700 dark:text-rose-400"
                                    : "text-muted-foreground",
                              )}
                            >
                              {Math.abs(delta) < 0.0005 ? "±0.000" : `${delta > 0 ? "+" : ""}${delta.toFixed(3)}`} vs
                              avg
                            </p>
                          </div>
                        </div>

                        <div className="mt-2.5 flex items-center gap-3">
                          <div className="flex-1">
                            <MetricScoreBar value={score} minimum={0} maximum={1} compact />
                          </div>
                          <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                            {Math.round(ev.headline.coverage * 100)}% cov
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Lower Studio Row: Recent Evaluations Table + Inference Latency & Runs */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <Card className="xl:col-span-7">
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <div>
                  <CardTitle>Recent Evaluations</CardTitle>
                  <CardDescription>All headline metrics, scoring coverage, and audit links.</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/evaluations">
                    View all
                    <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="px-0 pb-2">
                {!data ? (
                  <div className="px-5 space-y-2 pb-4">
                    <Skeleton className="h-10" />
                    <Skeleton className="h-10" />
                  </div>
                ) : recentEvals.length === 0 ? (
                  <div className="px-5 pb-4">
                    <EmptyStateCard
                      icon={FlaskConical}
                      title="No evaluations yet"
                      description="Score an inference run with Exact Match or an LLM Judge rubric to populate the leaderboard."
                      action={
                        <Button size="sm" asChild>
                          <Link to="/evaluations/new">Create evaluation</Link>
                        </Button>
                      }
                    />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Evaluation</TableHead>
                        <TableHead>Model / Method</TableHead>
                        <TableHead>Metrics</TableHead>
                        <TableHead>Coverage</TableHead>
                        <TableHead className="text-right">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recentEvals.map((ev) => (
                        <TableRow key={ev.id}>
                          <TableCell>
                            <Link
                              to={`/evaluations/${encodeURIComponent(ev.id)}`}
                              className="font-semibold text-foreground hover:text-primary transition-colors block truncate max-w-52"
                            >
                              {ev.settings.name}
                            </Link>
                            <span className="text-[11px] text-muted-foreground font-mono">
                              {new Date(ev.created_at).toLocaleDateString()}
                            </span>
                          </TableCell>
                          <TableCell>
                            <p className="text-xs font-mono text-foreground truncate max-w-44">
                              {ev.source_model || ev.source_run_name}
                            </p>
                            <Badge variant="outline" className="mt-0.5 text-[10px]">
                              {ev.method_label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1.5">
                              {ev.settings.metrics.slice(0, 2).map((m) => {
                                const val = ev.headline.means[m.name] ?? null;
                                const tone =
                                  val === null
                                    ? "muted"
                                    : val >= 0.85
                                      ? "success"
                                      : val >= 0.6
                                        ? "warning"
                                        : "destructive";
                                return (
                                  <Badge key={m.name} variant={tone} className="font-mono text-[11px] tabular-nums">
                                    {m.name}: {val === null ? "—" : val.toFixed(3)}
                                  </Badge>
                                );
                              })}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground whitespace-nowrap">
                            {Math.round(ev.headline.coverage * 100)}% ({ev.headline.scored}/{ev.headline.selected})
                          </TableCell>
                          <TableCell className="text-right">
                            <StatusBadge status={ev.state} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card className="xl:col-span-5">
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Cpu className="size-4 text-sky-500" />
                    Inference Telemetry & Runs
                  </CardTitle>
                  <CardDescription>Average latency (ms), token volume, and linked evaluations.</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/inference">
                    All runs
                    <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                {latencyChartData.length > 0 && (
                  <div className="rounded-lg border border-border/80 bg-muted/25 p-3">
                    <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5 mb-2">
                      <Clock className="size-3.5" />
                      Mean Request Latency (ms)
                    </p>
                    <div className="h-36">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={latencyChartData}
                          layout="vertical"
                          margin={{ top: 2, right: 36, left: 4, bottom: 2 }}
                        >
                          <XAxis type="number" hide />
                          <YAxis
                            type="category"
                            dataKey="name"
                            width={108}
                            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            formatter={(val: unknown) => [`${val} ms`, "Avg latency"]}
                            contentStyle={{
                              background: "var(--popover)",
                              border: "1px solid var(--border)",
                              borderRadius: 8,
                              fontSize: 12,
                            }}
                          />
                          <Bar dataKey="latency" radius={[0, 5, 5, 0]} barSize={16}>
                            {latencyChartData.map((_, i) => (
                              <Cell key={i} fill={SERIES_COLORS[(i + 1) % SERIES_COLORS.length]} />
                            ))}
                            <LabelList
                              dataKey="latency"
                              position="right"
                              formatter={(v: unknown) => `${v}ms`}
                              style={{ fontSize: 11, fontFamily: "var(--font-mono)", fill: "var(--muted-foreground)" }}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {!data ? (
                  <div className="space-y-2">
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                  </div>
                ) : recentRuns.length === 0 ? (
                  <EmptyStateCard
                    icon={Play}
                    title="No inference runs"
                    description="Execute a model connection across one or more datasets."
                    action={
                      <Button size="sm" asChild>
                        <Link to="/inference/new">New run</Link>
                      </Button>
                    }
                  />
                ) : (
                  <div className="space-y-2">
                    {recentRuns.slice(0, 4).map((run) => {
                      const pct = run.total > 0 ? Math.round((run.completed / run.total) * 100) : 0;
                      const tok = run.total_prompt_tokens + run.total_completion_tokens;
                      return (
                        <Link
                          key={run.id}
                          to={`/inference/${encodeURIComponent(run.id)}`}
                          className="block rounded-xl border border-border p-3 hover:border-primary/45 hover:bg-muted/35 transition-all space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-foreground truncate">{run.name}</p>
                              <p className="text-[11px] font-mono text-muted-foreground truncate">
                                {run.model || run.profile_name}
                              </p>
                            </div>
                            <StatusBadge status={run.state} />
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                            <span>
                              {run.completed}/{run.total} rows
                              {run.avg_latency_ms !== null ? ` · ${Math.round(run.avg_latency_ms)}ms` : ""}
                              {tok > 0 ? ` · ${tok.toLocaleString()} tok` : ""}
                            </span>
                            <span className="text-primary font-medium">
                              {run.evaluation_count} eval{run.evaluation_count === 1 ? "" : "s"}
                            </span>
                          </div>
                          <Progress value={pct} aria-label={`${run.name} completion`} className="h-1" />
                        </Link>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
