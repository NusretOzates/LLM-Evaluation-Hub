import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  PauseCircle,
  Play,
  Settings2,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { Skeleton } from "~/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { ConversationView } from "~/components/workbench/conversation-view";
import { JsonCodeBlock } from "~/components/workbench/json-block";
import { MetricScoreBar } from "~/components/workbench/metric-score-bar";
import { PageHeader } from "~/components/workbench/page-header";
import { StatusBadge } from "~/components/workbench/status-badge";
import { cn } from "~/lib/utils";
import { useShortcut } from "~/shared/browser";
import { del, type Evaluation, post, type Result, type RowInputDetail, request, type Summary } from "./api";

export function meta() {
  return [{ title: "Evaluation Report · Eval Hub" }];
}

export default function EvaluationDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();

  const [run, setRun] = useState<Evaluation | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [rows, setRows] = useState<Result[]>([]);
  const [rowTotal, setRowTotal] = useState(0);

  const [group, setGroup] = useState<"overall" | "dataset" | "segment" | "tag">("overall");
  const [segment, setSegment] = useState("");
  const [datasetScope, setDatasetScope] = useState("__all__");
  const [tagScope, setTagScope] = useState("__all__");
  const [status, setStatus] = useState("all");
  const [offset, setOffset] = useState(0);

  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [inspectIdx, setInspectIdx] = useState<number | null>(null);
  const [inspectInput, setInspectInput] = useState<RowInputDetail | null>(null);
  const [loadingInspect, setLoadingInspect] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const scope = new URLSearchParams();
        if (datasetScope !== "__all__") scope.append("dataset_ids", datasetScope);
        if (tagScope !== "__all__") scope.append("tag_paths", tagScope);

        const summaryQuery = new URLSearchParams(scope);
        summaryQuery.set("group_by", group);
        if (group === "segment" && segment) summaryQuery.set("segment_key", segment);

        const rowQuery = new URLSearchParams(scope);
        rowQuery.set("offset", String(offset));
        rowQuery.set("limit", "25");
        if (status !== "all") rowQuery.set("status", status);

        const [r, s, p] = await Promise.all([
          request<Evaluation>(`/evaluations/${encodeURIComponent(id)}`),
          request<Summary>(`/evaluations/${encodeURIComponent(id)}/summary?${summaryQuery}`),
          request<{ results: Result[]; total: number }>(`/evaluations/${encodeURIComponent(id)}/results?${rowQuery}`),
        ]);
        if (!alive) return;
        setRun(r);
        setSummary(s);
        setRows(p.results);
        setRowTotal(p.total);
        if (group === "segment" && !segment && r.segment_keys.length > 0) {
          setSegment(r.segment_keys[0] ?? "");
        }
        setError("");
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [id, group, segment, offset, datasetScope, tagScope, status]);

  const openRowEvidence = useCallback(
    async (index: number) => {
      const target = rows[index];
      if (!target) return;
      setInspectIdx(index);
      setLoadingInspect(true);
      try {
        const detail = await request<RowInputDetail>(
          `/evaluations/${encodeURIComponent(id)}/inputs/${encodeURIComponent(target.dataset_id)}/${target.ordinal}`,
        );
        setInspectInput(detail);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not load row evidence.");
      } finally {
        setLoadingInspect(false);
      }
    },
    [id, rows],
  );

  useShortcut("j", () => {
    if (inspectIdx !== null && inspectIdx < rows.length - 1) void openRowEvidence(inspectIdx + 1);
  });
  useShortcut("k", () => {
    if (inspectIdx !== null && inspectIdx > 0) void openRowEvidence(inspectIdx - 1);
  });

  async function action(kind: "cancel" | "resume" | "delete") {
    try {
      if (kind === "delete") {
        await del(`/evaluations/${encodeURIComponent(id)}`);
        toast.success("Evaluation deleted");
        navigate("/evaluations");
      } else {
        await post(`/evaluations/${encodeURIComponent(id)}/${kind}`, {});
        toast.success(kind === "cancel" ? "Cancellation requested" : "Evaluation resumed");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  const allTags = useMemo(() => {
    if (!run) return [];
    return Array.from(
      new Set(
        run.datasets.flatMap((d) =>
          d.tags.flatMap((tag) => tag.split("/").map((_, i, parts) => parts.slice(0, i + 1).join("/"))),
        ),
      ),
    ).sort();
  }, [run]);

  const primaryMetric = run?.settings.metrics[0];
  const chartData = useMemo(() => {
    if (!summary || !primaryMetric) return [];
    return summary.groups.map((g) => ({
      name: g.name ?? "Not specified",
      score: g.means[primaryMetric.name] ?? 0,
      coverage: Math.round(g.coverage * 100),
    }));
  }, [summary, primaryMetric]);

  const inspectedOutcome = inspectIdx !== null ? (rows[inspectIdx] ?? null) : null;
  const inspectedDatasetName = inspectedOutcome
    ? run?.datasets.find((d) => d.dataset_id === inspectedOutcome.dataset_id)?.name
    : "";

  if (!run && !error) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-4 gap-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const isRunning = run ? ["queued", "running", "canceling"].includes(run.state) : false;
  const canDelete = run ? ["completed", "canceled", "interrupted"].includes(run.state) : false;
  const pct = run && run.total > 0 ? Math.round((run.completed / run.total) * 100) : 0;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        breadcrumbs={[{ label: "Evaluations", to: "/evaluations" }, { label: run?.settings.name ?? "Report" }]}
        title={run?.settings.name ?? "Evaluation"}
        badge={
          run && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <StatusBadge status={run.state} />
              <Badge variant="secondary">{run.method_label}</Badge>
              {run.source_model && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  {run.source_model}
                </Badge>
              )}
            </div>
          )
        }
        description={
          run && (
            <span>
              Source run:{" "}
              <Link
                to={`/inference/${encodeURIComponent(run.source_inference_run_id)}`}
                className="text-foreground hover:text-primary underline-offset-2 hover:underline"
              >
                {run.source_run_name}
              </Link>{" "}
              · {run.datasets.length} dataset{run.datasets.length === 1 ? "" : "s"} ·{" "}
              {new Date(run.created_at).toLocaleString()}
            </span>
          )
        }
        actions={
          run && (
            <>
              <Button variant="outline" size="sm" onClick={() => setShowSettings(true)}>
                <Settings2 className="size-3.5" />
                Settings
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link to={`/compare?ids=${encodeURIComponent(run.id)}`}>
                  <GitCompareArrows className="size-3.5" />
                  Compare
                </Link>
              </Button>
              {["queued", "running", "interrupted"].includes(run.state) && (
                <Button variant="outline" size="sm" onClick={() => void action("cancel")}>
                  <PauseCircle className="size-3.5" />
                  Cancel
                </Button>
              )}
              {run.state === "interrupted" && (
                <Button size="sm" onClick={() => void action("resume")}>
                  <Play className="size-3.5" />
                  Resume
                </Button>
              )}
              {canDelete && (
                <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="size-3.5" />
                  Delete
                </Button>
              )}
            </>
          )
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

          {run && (
            <>
              {(isRunning || run.error) && (
                <Card className={cn(run.error ? "border-rose-500/40" : "border-sky-500/35 bg-sky-500/[0.04]")}>
                  <CardContent className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">
                        {run.completed} / {run.total} rows processed ({pct}%)
                      </span>
                      <span className="text-muted-foreground">
                        {summary?.partial ? "Showing partial results" : "Finished"}
                      </span>
                    </div>
                    <Progress value={pct} className="h-2" />
                    {run.error && <p className="text-xs text-rose-600 dark:text-rose-400">{run.error}</p>}
                  </CardContent>
                </Card>
              )}

              {/* KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {run.settings.metrics.slice(0, 2).map((metric, idx) => {
                  const mean = run.headline.means[metric.name] ?? null;
                  const topBar = idx === 0 ? "from-indigo-500 to-primary" : "from-sky-500 to-cyan-500";
                  return (
                    <Card key={metric.name} className="overflow-hidden p-0 gap-0">
                      <div className={cn("h-1 w-full bg-gradient-to-r", topBar)} />
                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            {metric.name}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {metric.direction === "higher" ? "Higher ↑" : "Lower ↓"}
                          </Badge>
                        </div>
                        <p className="text-3xl font-bold font-mono tabular-nums tracking-tight">
                          {mean === null ? "—" : mean.toFixed(3)}
                        </p>
                        <MetricScoreBar
                          value={mean}
                          minimum={metric.minimum}
                          maximum={metric.maximum}
                          direction={metric.direction}
                        />
                      </div>
                    </Card>
                  );
                })}
                <Card className="overflow-hidden p-0 gap-0">
                  <div className="h-1 w-full bg-gradient-to-r from-emerald-500 to-teal-500" />
                  <div className="p-4 space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Score Coverage
                    </span>
                    <p className="text-3xl font-bold font-mono tabular-nums tracking-tight">
                      {Math.round(run.headline.coverage * 100)}%
                    </p>
                    <p className="text-xs text-muted-foreground font-mono">
                      {run.headline.scored} scored / {run.headline.selected} selected
                    </p>
                  </div>
                </Card>
                <Card className="overflow-hidden p-0 gap-0">
                  <div className="h-1 w-full bg-gradient-to-r from-amber-500 to-rose-500" />
                  <div className="p-4 space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Issues & Pending
                    </span>
                    <div className="flex items-baseline gap-3 font-mono">
                      <span
                        className={cn(
                          "text-3xl font-bold tabular-nums",
                          run.headline.failed > 0 && "text-rose-600 dark:text-rose-400",
                        )}
                      >
                        {run.headline.failed}
                      </span>
                      <span className="text-xs text-muted-foreground">failed</span>
                    </div>
                    <p className="text-xs text-muted-foreground font-mono">
                      {run.headline.source_ineligible} ineligible · {run.headline.pending} pending
                    </p>
                  </div>
                </Card>
              </div>

              {/* Scope & Grouping Toolbar */}
              <Card>
                <CardContent className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
                      {(["overall", "dataset", "segment", "tag"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setGroup(mode)}
                          className={cn(
                            "px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer",
                            group === mode
                              ? "bg-background text-foreground shadow-2xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>

                    {group === "segment" && (
                      <Select value={segment} onValueChange={setSegment}>
                        <SelectTrigger className="w-44 h-8 text-xs">
                          <SelectValue placeholder="Choose segment key" />
                        </SelectTrigger>
                        <SelectContent>
                          {run.segment_keys.length === 0 ? (
                            <SelectItem value="__none__" disabled>
                              No segments in dataset
                            </SelectItem>
                          ) : (
                            run.segment_keys.map((key) => (
                              <SelectItem key={key} value={key}>
                                {key}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={datasetScope}
                      onValueChange={(v) => {
                        setDatasetScope(v);
                        setOffset(0);
                      }}
                    >
                      <SelectTrigger className="w-48 h-8 text-xs">
                        <SelectValue placeholder="All datasets" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__all__">All datasets</SelectItem>
                        {run.datasets.map((d) => (
                          <SelectItem key={d.dataset_id} value={d.dataset_id}>
                            {d.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {allTags.length > 0 && (
                      <Select
                        value={tagScope}
                        onValueChange={(v) => {
                          setTagScope(v);
                          setOffset(0);
                        }}
                      >
                        <SelectTrigger className="w-44 h-8 text-xs">
                          <SelectValue placeholder="All tags" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__all__">All tags</SelectItem>
                          {allTags.map((tag) => (
                            <SelectItem key={tag} value={tag}>
                              {tag}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Chart when grouped across multiple buckets */}
              {primaryMetric && chartData.length > 1 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle>
                      {primaryMetric.name} by {group}
                    </CardTitle>
                    <CardDescription>Mean score across each {group} bucket in the active scope.</CardDescription>
                  </CardHeader>
                  <CardContent className="h-56 pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                        <XAxis
                          dataKey="name"
                          tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                          axisLine={{ stroke: "var(--border)" }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "var(--popover)",
                            borderColor: "var(--border)",
                            borderRadius: "8px",
                            fontSize: "12px",
                          }}
                        />
                        <Bar
                          dataKey="score"
                          name={primaryMetric.name}
                          fill="var(--chart-1)"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={48}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              {/* Scores & Coverage Breakdown Table */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle>Scores & Coverage Breakdown</CardTitle>
                  <CardDescription>
                    Means aggregate scored rows only; coverage is scored rows divided by selected rows.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="capitalize">{group}</TableHead>
                        {run.settings.metrics.map((m) => (
                          <TableHead key={m.name}>{m.name}</TableHead>
                        ))}
                        <TableHead>Coverage</TableHead>
                        <TableHead className="text-right">Failed</TableHead>
                        <TableHead className="text-right">Ineligible</TableHead>
                        <TableHead className="text-right">Pending</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(summary?.groups ?? []).map((g, i) => (
                        <TableRow key={g.name ?? `missing-${i}`}>
                          <TableCell className="font-medium">{g.name ?? "Not specified"}</TableCell>
                          {run.settings.metrics.map((m) => (
                            <TableCell key={m.name}>
                              <MetricScoreBar
                                compact
                                value={g.means[m.name] ?? null}
                                minimum={m.minimum}
                                maximum={m.maximum}
                                direction={m.direction}
                              />
                            </TableCell>
                          ))}
                          <TableCell className="font-mono text-xs">
                            {Math.round(g.coverage * 100)}%{" "}
                            <span className="text-muted-foreground">
                              ({g.scored}/{g.selected})
                            </span>
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-mono text-xs",
                              g.failed > 0 && "text-rose-600 dark:text-rose-400 font-semibold",
                            )}
                          >
                            {g.failed}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            {g.source_ineligible}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            {g.pending}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              {/* Row Results Table */}
              <Card>
                <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
                  <div>
                    <CardTitle>Evaluated Rows ({rowTotal})</CardTitle>
                    <CardDescription>Click any row to open the side-by-side Evidence Inspector.</CardDescription>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
                    {(
                      [
                        ["all", "All"],
                        ["scored", "Scored"],
                        ["failed", "Failed"],
                        ["source_ineligible", "Ineligible"],
                        ["pending", "Pending"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setStatus(key);
                          setOffset(0);
                        }}
                        className={cn(
                          "px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer",
                          status === key
                            ? "bg-background text-foreground shadow-2xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Dataset</TableHead>
                        <TableHead className="w-20">Row</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Scores</TableHead>
                        <TableHead>Error / Note</TableHead>
                        <TableHead className="w-24 text-right">Evidence</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((row, index) => {
                        const dsName =
                          run.datasets.find((d) => d.dataset_id === row.dataset_id)?.name ?? row.dataset_id;
                        return (
                          <TableRow
                            key={`${row.dataset_id}-${row.ordinal}`}
                            className="cursor-pointer"
                            onClick={() => void openRowEvidence(index)}
                          >
                            <TableCell className="font-medium text-xs">{dsName}</TableCell>
                            <TableCell className="font-mono text-xs">#{row.ordinal + 1}</TableCell>
                            <TableCell>
                              <StatusBadge status={row.status ?? "pending"} />
                            </TableCell>
                            <TableCell>
                              {row.scores ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {Object.entries(row.scores).map(([name, val]) => {
                                    const tone = val >= 0.85 ? "success" : val >= 0.5 ? "warning" : "destructive";
                                    return (
                                      <Badge key={name} variant={tone} className="font-mono text-[11px] tabular-nums">
                                        {name}: {val.toFixed(3)}
                                      </Badge>
                                    );
                                  })}
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-rose-600 dark:text-rose-400 max-w-xs truncate">
                              {row.error ?? ""}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void openRowEvidence(index);
                                }}
                              >
                                Inspect
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {rowTotal > 25 && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border">
                      <span className="text-xs text-muted-foreground font-mono">
                        Rows {offset + 1}–{Math.min(offset + rows.length, rowTotal)} of {rowTotal}
                      </span>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={offset === 0}
                          onClick={() => setOffset(Math.max(0, offset - 25))}
                        >
                          Previous
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={offset + 25 >= rowTotal}
                          onClick={() => setOffset(offset + 25)}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>

      {/* Row Evidence Side-by-Side Sheet */}
      <Sheet open={inspectIdx !== null} onOpenChange={(open) => !open && setInspectIdx(null)}>
        <SheetContent className="sm:max-w-5xl w-full">
          {inspectedOutcome && (
            <>
              <SheetHeader>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="space-y-0.5">
                    <SheetTitle className="flex items-center gap-2">
                      <span>
                        {inspectedDatasetName} · Row #{inspectedOutcome.ordinal + 1}
                      </span>
                      <StatusBadge status={inspectedOutcome.status ?? "pending"} />
                    </SheetTitle>
                    <SheetDescription>
                      Source index {inspectedOutcome.source_index} · Use <kbd className="font-mono">j</kbd> /{" "}
                      <kbd className="font-mono">k</kbd> to step through rows
                    </SheetDescription>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="icon-sm"
                      variant="outline"
                      disabled={inspectIdx === 0 || loadingInspect}
                      onClick={() => inspectIdx !== null && void openRowEvidence(inspectIdx - 1)}
                      aria-label="Previous row"
                    >
                      <ChevronLeft className="size-4" />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="outline"
                      disabled={inspectIdx === null || inspectIdx >= rows.length - 1 || loadingInspect}
                      onClick={() => inspectIdx !== null && void openRowEvidence(inspectIdx + 1)}
                      aria-label="Next row"
                    >
                      <ChevronRight className="size-4" />
                    </Button>
                  </div>
                </div>
              </SheetHeader>

              <SheetBody>
                {loadingInspect ? (
                  <div className="space-y-4">
                    <Skeleton className="h-32 w-full" />
                    <Skeleton className="h-48 w-full" />
                  </div>
                ) : (
                  <Tabs defaultValue="rendered" className="space-y-4">
                    <TabsList>
                      <TabsTrigger value="rendered">Side-by-Side Evidence</TabsTrigger>
                      <TabsTrigger value="raw">Raw JSON</TabsTrigger>
                    </TabsList>

                    <TabsContent value="rendered">
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Left Column: Input Conversation & Reference */}
                        <div className="space-y-3">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Input & Reference
                          </h3>
                          {inspectInput && !inspectInput.available && (
                            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                              <AlertTriangle className="size-4 shrink-0" />
                              Original source dataset or inference response was purged. Retained evidence is shown on
                              the right.
                            </div>
                          )}
                          {inspectInput?.example?.conversation ? (
                            <ConversationView
                              compact
                              conversation={inspectInput.example.conversation}
                              expectedOutput={inspectInput.example.expected_output}
                              extras={inspectInput.example.extras}
                              segments={inspectInput.example.segments}
                              tools={inspectInput.example.tools}
                            />
                          ) : (
                            <p className="text-xs text-muted-foreground italic">Source conversation unavailable.</p>
                          )}
                        </div>

                        {/* Right Column: Candidate, Judge Verdict & Scores */}
                        <div className="space-y-4">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Model Output & Evaluation Verdict
                          </h3>

                          {inspectedOutcome.scores && (
                            <Card className="p-3.5 gap-2 border-primary/30 bg-primary/[0.03]">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                                Scores
                              </span>
                              <div className="grid grid-cols-2 gap-3">
                                {Object.entries(inspectedOutcome.scores).map(([k, v]) => {
                                  const m = run?.settings.metrics.find((item) => item.name === k);
                                  return (
                                    <MetricScoreBar
                                      key={k}
                                      label={k}
                                      value={v}
                                      minimum={m?.minimum}
                                      maximum={m?.maximum}
                                      direction={m?.direction}
                                    />
                                  );
                                })}
                              </div>
                            </Card>
                          )}

                          {inspectedOutcome.error && (
                            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                              <strong>Evaluation error ({inspectedOutcome.stage ?? "stage"}):</strong>{" "}
                              {inspectedOutcome.error}
                            </div>
                          )}

                          {inspectInput?.response && (
                            <Card className="p-3.5 gap-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  Model Response
                                </span>
                                <StatusBadge status={inspectInput.response.status} className="text-[10px]" />
                              </div>
                              {inspectInput.response.content ? (
                                <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                                  {inspectInput.response.content}
                                </p>
                              ) : (
                                <p className="text-xs italic text-muted-foreground">No text content</p>
                              )}
                              {inspectInput.response.parsed !== null && inspectInput.response.parsed !== undefined && (
                                <JsonCodeBlock
                                  title="Parsed JSON"
                                  value={inspectInput.response.parsed}
                                  maxHeight="max-h-48"
                                />
                              )}
                            </Card>
                          )}

                          {inspectInput?.preprocess_error ? (
                            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                              <strong>Preprocess error:</strong> {inspectInput.preprocess_error}
                            </div>
                          ) : inspectInput?.processed_response !== undefined &&
                            inspectInput.processed_response !== null &&
                            inspectInput.processed_response !== inspectInput.response?.content ? (
                            <JsonCodeBlock
                              title="Preprocessed Candidate"
                              value={inspectInput.processed_response}
                              maxHeight="max-h-40"
                            />
                          ) : null}

                          {inspectedOutcome.result &&
                          typeof inspectedOutcome.result === "object" &&
                          !Array.isArray(inspectedOutcome.result) ? (
                            <Card className="p-3.5 gap-2.5">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Method Judgment
                              </span>
                              <dl className="space-y-2">
                                {Object.entries(inspectedOutcome.result).map(([key, val]) => (
                                  <div key={key} className="space-y-0.5">
                                    <dt className="text-[11px] font-mono text-muted-foreground">{key}</dt>
                                    <dd className="text-sm text-foreground">
                                      {typeof val === "boolean" ? (
                                        <Badge variant={val ? "success" : "destructive"}>{String(val)}</Badge>
                                      ) : typeof val === "string" ? (
                                        <p className="whitespace-pre-wrap break-words leading-relaxed">{val}</p>
                                      ) : (
                                        <pre className="text-xs font-mono bg-muted/40 p-2 rounded">
                                          {JSON.stringify(val, null, 2)}
                                        </pre>
                                      )}
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                            </Card>
                          ) : null}
                        </div>
                      </div>
                    </TabsContent>

                    <TabsContent value="raw" className="space-y-4">
                      <JsonCodeBlock title="Evaluation Outcome" value={inspectedOutcome} maxHeight="max-h-96" />
                      {inspectInput && (
                        <JsonCodeBlock title="Source Input & Response" value={inspectInput} maxHeight="max-h-96" />
                      )}
                    </TabsContent>
                  </Tabs>
                )}
              </SheetBody>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Frozen Settings Sheet */}
      <Sheet open={showSettings} onOpenChange={setShowSettings}>
        <SheetContent className="sm:max-w-2xl w-full">
          <SheetHeader>
            <SheetTitle>Frozen Evaluation Settings</SheetTitle>
            <SheetDescription>Immutable configuration snapshotted when this evaluation was created.</SheetDescription>
          </SheetHeader>
          <SheetBody>
            {run && <JsonCodeBlock title="Settings" value={run.settings} maxHeight="max-h-[75vh]" />}
          </SheetBody>
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete evaluation?</AlertDialogTitle>
            <AlertDialogDescription>
              Permanently delete this evaluation and its retained evidence? The source inference run and datasets are
              kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void action("delete")}
            >
              Delete evaluation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
