import { ArrowDownRight, ArrowUpRight, Check, Columns2, GitCompareArrows, Layers, Trophy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { Switch } from "~/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { ConversationView } from "~/components/workbench/conversation-view";
import { EmptyStateCard } from "~/components/workbench/empty-state";
import { JsonCodeBlock } from "~/components/workbench/json-block";
import { PageHeader } from "~/components/workbench/page-header";
import { StatusBadge } from "~/components/workbench/status-badge";
import { type Evaluation, type RowInputDetail, request } from "~/features/evaluation/api";
import { type CompareResult, type CompareRowsPage, overviewApi } from "~/lib/overview-api";
import { cn } from "~/lib/utils";

const CHART_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

export function meta() {
  return [{ title: "Compare · Eval Hub" }];
}

export default function ComparePage() {
  const [params, setParams] = useSearchParams();
  const [allEvaluations, setAllEvaluations] = useState<Evaluation[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const raw = params.get("ids");
    return raw ? raw.split(",").filter(Boolean) : [];
  });
  const [baselineId, setBaselineId] = useState<string>("");
  const [groupBy, setGroupBy] = useState<"overall" | "dataset" | "tag" | "segment">("overall");
  const [segmentKey, setSegmentKey] = useState<string>("");
  const [datasetScope, setDatasetScope] = useState<string>("__all__");
  const [tagScope, setTagScope] = useState<string>("__all__");
  const [activeMetric, setActiveMetric] = useState<string>("");
  const [chartType, setChartType] = useState<"bar" | "radar">("bar");
  const [result, setResult] = useState<CompareResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Row diff state
  const [diffDatasetId, setDiffDatasetId] = useState<string>("");
  const [disagreementsOnly, setDisagreementsOnly] = useState(false);
  const [diffOffset, setDiffOffset] = useState(0);
  const [diffPage, setDiffPage] = useState<CompareRowsPage | null>(null);
  const [inspectRow, setInspectRow] = useState<{
    ordinal: number;
    row: CompareRowsPage["rows"][number];
    details: Record<string, RowInputDetail | null>;
  } | null>(null);

  useEffect(() => {
    void request<Evaluation[]>("/evaluations")
      .then((list) => {
        setAllEvaluations(list);
        setSelectedIds((prev) => {
          const valid = prev.filter((id) => list.some((e) => e.id === id));
          if (valid.length >= 2) return valid;
          return list.slice(0, Math.min(3, list.length)).map((e) => e.id);
        });
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load evaluations."));
  }, []);

  useEffect(() => {
    if (selectedIds.length >= 2) {
      const next = new URLSearchParams(params);
      next.set("ids", selectedIds.join(","));
      setParams(next, { replace: true });
      if (!selectedIds.includes(baselineId)) {
        setBaselineId(selectedIds[0] ?? "");
      }
    }
  }, [selectedIds, baselineId, params, setParams]);

  useEffect(() => {
    if (selectedIds.length < 2) {
      setResult(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    void overviewApi
      .compare({
        evaluation_ids: selectedIds,
        group_by: groupBy,
        segment_key: groupBy === "segment" ? segmentKey || null : null,
        dataset_ids: datasetScope !== "__all__" ? [datasetScope] : [],
        tag_paths: tagScope !== "__all__" ? [tagScope] : [],
      })
      .then((data) => {
        if (!alive) return;
        setResult(data);
        if (data.metrics.length > 0 && !data.metrics.some((m) => m.name === activeMetric)) {
          setActiveMetric(data.metrics[0]?.name ?? "");
        }
        if (groupBy === "segment" && !segmentKey && data.segment_keys.length > 0) {
          setSegmentKey(data.segment_keys[0] ?? "");
        }
        if (data.shared_datasets.length > 0 && !data.shared_datasets.some((d) => d.dataset_id === diffDatasetId)) {
          setDiffDatasetId(data.shared_datasets[0]?.dataset_id ?? "");
        }
      })
      .catch((cause) => {
        if (alive) setError(cause instanceof Error ? cause.message : "Comparison failed.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedIds, groupBy, segmentKey, datasetScope, tagScope, activeMetric, diffDatasetId]);

  useEffect(() => {
    if (selectedIds.length < 2 || !diffDatasetId) {
      setDiffPage(null);
      return;
    }
    let alive = true;
    void overviewApi
      .compareRows({
        evaluation_ids: selectedIds,
        dataset_id: diffDatasetId,
        offset: diffOffset,
        limit: 25,
        disagreements_only: disagreementsOnly,
      })
      .then((page) => {
        if (alive) setDiffPage(page);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [selectedIds, diffDatasetId, diffOffset, disagreementsOnly]);

  function toggleSelection(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  }

  async function openRowDiff(row: CompareRowsPage["rows"][number]) {
    if (!result || !diffDatasetId) return;
    const entries = await Promise.all(
      result.runs.map(async (run) => {
        try {
          const detail = await request<RowInputDetail>(
            `/evaluations/${encodeURIComponent(run.id)}/inputs/${encodeURIComponent(diffDatasetId)}/${row.ordinal}`,
          );
          return [run.id, detail] as const;
        } catch {
          return [run.id, null] as const;
        }
      }),
    );
    setInspectRow({ ordinal: row.ordinal, row, details: Object.fromEntries(entries) });
  }

  const metricDef = useMemo(
    () => result?.metrics.find((m) => m.name === activeMetric) ?? result?.metrics[0],
    [result, activeMetric],
  );

  const chartData = useMemo(() => {
    if (!result || !metricDef) return [];
    return result.groups.map((group) => {
      const point: Record<string, string | number | null> = {
        group: group.key ?? "Unspecified",
      };
      for (const run of result.runs) {
        const val = group.cells[run.id]?.means[metricDef.name];
        point[run.id] = val === undefined || val === null ? null : Number(val.toFixed(4));
      }
      return point;
    });
  }, [result, metricDef]);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        title="Compare Evaluations"
        description="Benchmark models, prompts, and judges side-by-side across datasets, tags, segments, and individual rows."
        actions={
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm">
                <Layers className="size-3.5" />
                Selected runs ({selectedIds.length})
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-96 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Pick 2 to 6 evaluations</span>
                <span className="text-[11px] text-muted-foreground font-mono">{selectedIds.length}/6</span>
              </div>
              <div className="max-h-72 overflow-y-auto space-y-1">
                {allEvaluations.map((ev) => {
                  const checked = selectedIds.includes(ev.id);
                  return (
                    <label
                      key={ev.id}
                      className="flex items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/60 cursor-pointer"
                    >
                      <Checkbox checked={checked} onCheckedChange={() => toggleSelection(ev.id)} className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate">{ev.settings.name}</p>
                        <p className="text-[11px] font-mono text-muted-foreground truncate">
                          {ev.source_model || ev.source_run_name} · {ev.method_label}
                        </p>
                      </div>
                      <StatusBadge status={ev.state} className="text-[10px]" />
                    </label>
                  );
                })}
              </div>
            </PopoverContent>
          </Popover>
        }
      />

      <div className="flex-1 overflow-y-auto studio-canvas px-6 py-5">
        <div className="mx-auto max-w-[1680px] space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          {allEvaluations.length < 2 ? (
            <EmptyStateCard
              icon={GitCompareArrows}
              title="Need at least two evaluations to compare"
              description="Run two or more evaluations on your inference runs to unlock side-by-side leaderboards, charts, and row-level diffs."
              action={
                <Button size="sm" asChild>
                  <Link to="/evaluations/new">Create evaluation</Link>
                </Button>
              }
            />
          ) : selectedIds.length < 2 ? (
            <EmptyStateCard
              icon={GitCompareArrows}
              title="Select at least two evaluations"
              description="Use the Selected runs picker in the top-right to choose two or more evaluations to benchmark."
            />
          ) : result ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {result.runs.map((run, idx) => {
                  const isBaseline = run.id === baselineId;
                  return (
                    <Card
                      key={run.id}
                      className={cn("p-3.5 gap-2", isBaseline && "border-primary/50 bg-primary/[0.03]")}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="size-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                          />
                          <Link
                            to={`/evaluations/${encodeURIComponent(run.id)}`}
                            className="text-xs font-semibold truncate hover:text-primary"
                          >
                            {run.name}
                          </Link>
                        </div>
                        <button
                          type="button"
                          onClick={() => setBaselineId(run.id)}
                          className={cn(
                            "text-[10px] font-medium px-2 py-0.5 rounded-full border transition-colors cursor-pointer shrink-0",
                            isBaseline
                              ? "border-primary/40 bg-primary/15 text-primary"
                              : "border-border text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {isBaseline ? "Baseline" : "Set baseline"}
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground font-mono">
                        <span className="truncate">{run.source_model || run.source_run_name}</span>
                        <Badge variant="secondary" className="text-[10px]">
                          {run.method_label}
                        </Badge>
                      </div>
                    </Card>
                  );
                })}
              </div>

              <Tabs defaultValue="leaderboard" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <TabsList>
                    <TabsTrigger value="leaderboard">
                      <Trophy className="size-3.5" />
                      Leaderboard & Breakdown
                    </TabsTrigger>
                    <TabsTrigger value="rows">
                      <Columns2 className="size-3.5" />
                      Row-by-Row Diff
                    </TabsTrigger>
                  </TabsList>

                  {result.metrics.length > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Metric</span>
                      <Select value={metricDef?.name ?? ""} onValueChange={setActiveMetric}>
                        <SelectTrigger aria-label="Choose comparison metric" className="w-48 h-8 text-xs">
                          <SelectValue placeholder="Choose metric" />
                        </SelectTrigger>
                        <SelectContent>
                          {result.metrics.map((m) => (
                            <SelectItem key={m.name} value={m.name}>
                              {m.name} ({m.direction === "higher" ? "↑ higher" : "↓ lower"})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                <TabsContent value="leaderboard" className="space-y-4">
                  <Card>
                    <CardContent className="p-4 flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
                        {(["overall", "dataset", "tag", "segment"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setGroupBy(mode)}
                            className={cn(
                              "px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer",
                              groupBy === mode
                                ? "bg-background text-foreground shadow-2xs"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>

                      {groupBy === "segment" && (
                        <Select value={segmentKey} onValueChange={setSegmentKey}>
                          <SelectTrigger aria-label="Choose segment key" className="w-44 h-8 text-xs">
                            <SelectValue placeholder="Segment key" />
                          </SelectTrigger>
                          <SelectContent>
                            {result.segment_keys.length === 0 ? (
                              <SelectItem value="__none__" disabled>
                                No segments available
                              </SelectItem>
                            ) : (
                              result.segment_keys.map((key) => (
                                <SelectItem key={key} value={key}>
                                  {key}
                                </SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                      )}

                      <Select value={datasetScope} onValueChange={setDatasetScope}>
                        <SelectTrigger aria-label="Filter by dataset" className="w-48 h-8 text-xs">
                          <SelectValue placeholder="All datasets" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__all__">All datasets</SelectItem>
                          {result.all_datasets.map((d) => (
                            <SelectItem key={d.dataset_id} value={d.dataset_id}>
                              {d.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {result.all_tags.length > 0 && (
                        <Select value={tagScope} onValueChange={setTagScope}>
                          <SelectTrigger aria-label="Filter by tag" className="w-44 h-8 text-xs">
                            <SelectValue placeholder="All tags" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__all__">All tags</SelectItem>
                            {result.all_tags.map((t) => (
                              <SelectItem key={t} value={t}>
                                {t}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </CardContent>
                  </Card>

                  {metricDef && chartData.length > 0 && (
                    <Card>
                      <CardHeader className="flex-row items-center justify-between space-y-0 pb-2 gap-3 flex-wrap">
                        <div>
                          <CardTitle className="text-base">{metricDef.name} comparison</CardTitle>
                          <CardDescription>
                            {metricDef.direction === "higher" ? "Higher is better" : "Lower is better"} · Grouped by{" "}
                            {groupBy}
                          </CardDescription>
                        </div>
                        {chartData.length >= 3 && (
                          <div className="inline-flex items-center rounded-lg bg-muted p-0.5 text-xs">
                            <button
                              type="button"
                              onClick={() => setChartType("bar")}
                              className={cn(
                                "px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer",
                                chartType === "bar"
                                  ? "bg-card text-foreground shadow-2xs"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                            >
                              Grouped Bars
                            </button>
                            <button
                              type="button"
                              onClick={() => setChartType("radar")}
                              className={cn(
                                "px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer",
                                chartType === "radar"
                                  ? "bg-card text-foreground shadow-2xs"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                            >
                              Radar Profile
                            </button>
                          </div>
                        )}
                      </CardHeader>
                      <CardContent className="h-80 pt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          {chartType === "radar" && chartData.length >= 3 ? (
                            <RadarChart data={chartData} outerRadius="74%">
                              <PolarGrid stroke="var(--border)" />
                              <PolarAngleAxis
                                dataKey="group"
                                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                              />
                              <PolarRadiusAxis
                                domain={
                                  metricDef.minimum !== null && metricDef.maximum !== null
                                    ? [metricDef.minimum, metricDef.maximum]
                                    : [0, 1]
                                }
                                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                              />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: "var(--popover)",
                                  borderColor: "var(--border)",
                                  borderRadius: "10px",
                                  fontSize: "12px",
                                  color: "var(--popover-foreground)",
                                }}
                              />
                              <Legend wrapperStyle={{ fontSize: "12px" }} />
                              {result.runs.map((run, idx) => (
                                <Radar
                                  key={run.id}
                                  name={run.name}
                                  dataKey={run.id}
                                  stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                                  fill={CHART_COLORS[idx % CHART_COLORS.length]}
                                  fillOpacity={0.18}
                                  strokeWidth={2}
                                />
                              ))}
                            </RadarChart>
                          ) : (
                            <BarChart data={chartData} margin={{ top: 20, right: 16, left: 0, bottom: 8 }} barGap={6}>
                              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                              <XAxis
                                dataKey="group"
                                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                                axisLine={{ stroke: "var(--border)" }}
                                tickLine={false}
                              />
                              <YAxis
                                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                                axisLine={false}
                                tickLine={false}
                                domain={
                                  metricDef.minimum !== null && metricDef.maximum !== null
                                    ? [metricDef.minimum, metricDef.maximum]
                                    : ["auto", "auto"]
                                }
                              />
                              <Tooltip
                                cursor={{ fill: "var(--muted)", opacity: 0.3 }}
                                contentStyle={{
                                  backgroundColor: "var(--popover)",
                                  borderColor: "var(--border)",
                                  borderRadius: "10px",
                                  fontSize: "12px",
                                  color: "var(--popover-foreground)",
                                }}
                              />
                              <Legend wrapperStyle={{ fontSize: "12px" }} />
                              {result.runs.map((run, idx) => (
                                <Bar
                                  key={run.id}
                                  dataKey={run.id}
                                  name={run.name}
                                  fill={CHART_COLORS[idx % CHART_COLORS.length]}
                                  radius={[6, 6, 0, 0]}
                                  maxBarSize={44}
                                >
                                  <LabelList
                                    dataKey={run.id}
                                    position="top"
                                    formatter={(v: unknown) => (typeof v === "number" ? v.toFixed(2) : "")}
                                    style={{ fontSize: 11, fontFamily: "var(--font-mono)", fill: "var(--foreground)" }}
                                  />
                                </Bar>
                              ))}
                            </BarChart>
                          )}
                        </ResponsiveContainer>
                      </CardContent>
                    </Card>
                  )}

                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle>Score Matrix ({metricDef?.name ?? "Metrics"})</CardTitle>
                      <CardDescription>
                        Best value per row is highlighted; deltas are shown relative to the selected baseline.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="min-w-40">Group</TableHead>
                            {result.runs.map((run, idx) => (
                              <TableHead key={run.id} className="min-w-44">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className="size-2 rounded-full shrink-0"
                                    style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                                  />
                                  <span className="truncate max-w-36">{run.name}</span>
                                </div>
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {result.groups.map((group, idx) => {
                            const metricName = metricDef?.name ?? "";
                            const values = result.runs
                              .map((r) => group.cells[r.id]?.means[metricName])
                              .filter((v): v is number => typeof v === "number");
                            const best =
                              values.length > 0
                                ? metricDef?.direction === "lower"
                                  ? Math.min(...values)
                                  : Math.max(...values)
                                : null;
                            const baseVal = group.cells[baselineId]?.means[metricName] ?? null;

                            return (
                              <TableRow key={group.key ?? `missing-${idx}`}>
                                <TableCell className="font-medium">{group.key ?? "Not specified"}</TableCell>
                                {result.runs.map((run) => {
                                  const cell = group.cells[run.id];
                                  const val = cell?.means[metricName] ?? null;
                                  const isBest = best !== null && val !== null && Math.abs(val - best) < 1e-9;
                                  const delta =
                                    run.id !== baselineId && val !== null && baseVal !== null ? val - baseVal : null;
                                  const improved =
                                    delta !== null &&
                                    ((metricDef?.direction === "lower" && delta < -1e-6) ||
                                      (metricDef?.direction !== "lower" && delta > 1e-6));
                                  const regressed =
                                    delta !== null &&
                                    ((metricDef?.direction === "lower" && delta > 1e-6) ||
                                      (metricDef?.direction !== "lower" && delta < -1e-6));

                                  return (
                                    <TableCell key={run.id} className={cn(isBest && "bg-emerald-500/[0.06]")}>
                                      {cell ? (
                                        <div className="space-y-0.5">
                                          <div className="flex items-center gap-1.5 font-mono text-sm">
                                            <span
                                              className={cn(
                                                "font-semibold",
                                                isBest && "text-emerald-700 dark:text-emerald-300",
                                              )}
                                            >
                                              {val === null ? "—" : val.toFixed(3)}
                                            </span>
                                            {isBest && <Check className="size-3.5 text-emerald-500" />}
                                            {delta !== null && Math.abs(delta) >= 0.0005 && (
                                              <span
                                                className={cn(
                                                  "inline-flex items-center text-[11px] font-mono",
                                                  improved && "text-emerald-600 dark:text-emerald-400",
                                                  regressed && "text-rose-600 dark:text-rose-400",
                                                  !improved && !regressed && "text-muted-foreground",
                                                )}
                                              >
                                                {delta > 0 ? (
                                                  <ArrowUpRight className="size-3" />
                                                ) : (
                                                  <ArrowDownRight className="size-3" />
                                                )}
                                                {delta > 0 ? `+${delta.toFixed(3)}` : delta.toFixed(3)}
                                              </span>
                                            )}
                                          </div>
                                          <div className="text-[11px] text-muted-foreground font-mono">
                                            {Math.round(cell.coverage * 100)}% ({cell.scored}/{cell.selected})
                                          </div>
                                        </div>
                                      ) : (
                                        <span className="text-xs text-muted-foreground">—</span>
                                      )}
                                    </TableCell>
                                  );
                                })}
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="rows" className="space-y-4">
                  {result.shared_datasets.length === 0 ? (
                    <EmptyStateCard
                      icon={Columns2}
                      title="No shared datasets between selected runs"
                      description="Select evaluations that scored at least one dataset in common to inspect row-level diffs."
                    />
                  ) : (
                    <Card>
                      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
                        <div className="flex items-center gap-3 flex-wrap">
                          <Select
                            value={diffDatasetId}
                            onValueChange={(v) => {
                              setDiffDatasetId(v);
                              setDiffOffset(0);
                            }}
                          >
                            <SelectTrigger aria-label="Choose shared dataset for row diff" className="w-56 h-8 text-xs">
                              <SelectValue placeholder="Choose shared dataset" />
                            </SelectTrigger>
                            <SelectContent>
                              {result.shared_datasets.map((d) => (
                                <SelectItem key={d.dataset_id} value={d.dataset_id}>
                                  {d.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                            <Switch
                              checked={disagreementsOnly}
                              onCheckedChange={(v) => {
                                setDisagreementsOnly(v);
                                setDiffOffset(0);
                              }}
                            />
                            Only disagreements
                          </label>
                        </div>
                        <span className="text-xs font-mono text-muted-foreground">
                          {diffPage ? `${diffPage.total} aligned rows` : "Loading…"}
                        </span>
                      </CardHeader>
                      <CardContent className="p-0">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-20">Row</TableHead>
                              {result.runs.map((run) => (
                                <TableHead key={run.id}>{run.name}</TableHead>
                              ))}
                              <TableHead className="w-24 text-right">Inspect</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {(diffPage?.rows ?? []).map((row) => (
                              <TableRow
                                key={row.ordinal}
                                className="cursor-pointer"
                                onClick={() => void openRowDiff(row)}
                              >
                                <TableCell className="font-mono text-xs font-medium">#{row.ordinal + 1}</TableCell>
                                {result.runs.map((run) => {
                                  const out = row.outcomes[run.id];
                                  return (
                                    <TableCell key={run.id}>
                                      {out ? (
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <StatusBadge status={out.status} className="text-[10px]" />
                                          {out.scores && (
                                            <span className="font-mono text-xs">
                                              {Object.entries(out.scores)
                                                .map(([k, v]) => `${k}: ${v.toFixed(2)}`)
                                                .join(" · ")}
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-xs text-muted-foreground">—</span>
                                      )}
                                    </TableCell>
                                  );
                                })}
                                <TableCell className="text-right">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void openRowDiff(row);
                                    }}
                                  >
                                    Diff
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                        {diffPage && diffPage.total > diffPage.limit && (
                          <div className="flex items-center justify-between px-4 py-3 border-t border-border">
                            <span className="text-xs text-muted-foreground font-mono">
                              Rows {diffOffset + 1}–{Math.min(diffOffset + diffPage.rows.length, diffPage.total)} of{" "}
                              {diffPage.total}
                            </span>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={diffOffset === 0}
                                onClick={() => setDiffOffset(Math.max(0, diffOffset - 25))}
                              >
                                Previous
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={diffOffset + 25 >= diffPage.total}
                                onClick={() => setDiffOffset(diffOffset + 25)}
                              >
                                Next
                              </Button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>
              </Tabs>
            </>
          ) : loading ? (
            <div className="text-sm text-muted-foreground py-12 text-center">Computing comparison…</div>
          ) : null}
        </div>
      </div>

      <Sheet open={inspectRow !== null} onOpenChange={(open) => !open && setInspectRow(null)}>
        <SheetContent className="sm:max-w-5xl w-full">
          {inspectRow && result && (
            <>
              <SheetHeader>
                <SheetTitle>Side-by-Side Row Diff · Row #{inspectRow.ordinal + 1}</SheetTitle>
                <SheetDescription>
                  Compare model outputs, scores, and judge reasoning across {result.runs.length} evaluations.
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-6">
                {(() => {
                  const firstInput = Object.values(inspectRow.details).find((d) => d?.example)?.example;
                  return firstInput?.conversation ? (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Shared Source Input
                      </h3>
                      <ConversationView
                        compact
                        conversation={firstInput.conversation}
                        expectedOutput={firstInput.expected_output}
                        segments={firstInput.segments}
                      />
                    </div>
                  ) : null;
                })()}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {result.runs.map((run, idx) => {
                    const outcome = inspectRow.row.outcomes[run.id];
                    const detail = inspectRow.details[run.id];
                    return (
                      <Card key={run.id} className="p-4 gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="size-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                            />
                            <span className="text-xs font-semibold truncate">{run.name}</span>
                          </div>
                          <StatusBadge status={outcome?.status} />
                        </div>
                        {outcome?.scores && (
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(outcome.scores).map(([k, v]) => (
                              <Badge key={k} variant="outline" className="font-mono text-xs">
                                {k}: {v.toFixed(3)}
                              </Badge>
                            ))}
                          </div>
                        )}
                        {detail?.response?.content && (
                          <div className="space-y-1">
                            <p className="text-[11px] font-medium text-muted-foreground uppercase">Model Output</p>
                            <div className="rounded-md border border-border bg-muted/30 p-2.5 text-xs whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
                              {detail.response.content}
                            </div>
                          </div>
                        )}
                        {outcome?.result && (
                          <JsonCodeBlock title="Method Result" value={outcome.result} maxHeight="max-h-48" />
                        )}
                        {outcome?.error && <p className="text-xs text-rose-600 dark:text-rose-400">{outcome.error}</p>}
                      </Card>
                    );
                  })}
                </div>
              </SheetBody>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
