import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Cpu,
  PauseCircle,
  Play,
  Settings2,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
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
import { formatCount } from "~/shared/format";
import { api, type Result, type Run } from "./api";

export function meta() {
  return [{ title: "Inference Run · Eval Hub" }];
}

export default function InferenceRunDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();

  const [run, setRun] = useState<Run | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [inspectIdx, setInspectIdx] = useState<number | null>(null);
  const [sourceInput, setSourceInput] = useState<Awaited<ReturnType<typeof api.input>> | null>(null);
  const [inputUnavailable, setInputUnavailable] = useState(false);
  const [loadingInput, setLoadingInput] = useState(false);

  useEffect(() => {
    void revision;
    let alive = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const [r, page] = await Promise.all([api.run(id), api.results(id, offset, filter, 25)]);
        if (alive) {
          setRun(r);
          setResults(page.results);
          setTotalResults(page.total);
          setError("");
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Could not load inference run.");
      } finally {
        pending = false;
      }
    }
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [id, offset, filter, revision]);

  const openInspector = useCallback(
    async (index: number) => {
      const row = results[index];
      if (!row) return;
      setInspectIdx(index);
      setSourceInput(null);
      setInputUnavailable(false);
      setLoadingInput(true);
      try {
        const data = await api.input(id, row.dataset_id, row.ordinal);
        setSourceInput(data);
      } catch {
        setInputUnavailable(true);
      } finally {
        setLoadingInput(false);
      }
    },
    [id, results],
  );

  useShortcut("j", () => {
    if (inspectIdx !== null && inspectIdx < results.length - 1) void openInspector(inspectIdx + 1);
  });
  useShortcut("k", () => {
    if (inspectIdx !== null && inspectIdx > 0) void openInspector(inspectIdx - 1);
  });

  async function action(kind: "cancel" | "resume") {
    try {
      await api.action(id, kind);
      setRevision((v) => v + 1);
      toast.success(kind === "cancel" ? "Cancellation requested" : "Run resumed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed.");
    }
  }

  async function deleteRun() {
    setDeleting(true);
    try {
      await api.deleteRun(id);
      toast.success("Inference run deleted");
      navigate("/inference", { replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete run.");
      setDeleting(false);
    }
  }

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

  const terminal = run ? ["completed", "canceled", "interrupted"].includes(run.state) : false;
  const pct = run && run.total > 0 ? Math.round((run.completed / run.total) * 100) : 0;
  const inspectedRow = inspectIdx !== null ? (results[inspectIdx] ?? null) : null;
  const inspectedDataset = inspectedRow ? run?.datasets.find((d) => d.id === inspectedRow.dataset_id) : null;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        breadcrumbs={[{ label: "Inference Runs", to: "/inference" }, { label: run?.name ?? "Run" }]}
        title={run?.name ?? "Inference run"}
        badge={
          run && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <StatusBadge status={run.state} />
              {run.model && (
                <Badge variant="outline" className="font-mono text-[11px]">
                  {run.model}
                </Badge>
              )}
            </div>
          )
        }
        description={
          run &&
          `${run.profile_name} · Created ${new Date(run.created_at).toLocaleString()} · ${run.datasets.length} dataset${run.datasets.length === 1 ? "" : "s"}`
        }
        actions={
          run && (
            <>
              <Button variant="outline" size="sm" onClick={() => setShowSettings(true)}>
                <Settings2 className="size-3.5" />
                Settings
              </Button>
              {["queued", "running", "interrupted"].includes(run.state) && (
                <Button variant="outline" size="sm" onClick={() => void action("cancel")}>
                  <PauseCircle className="size-3.5" />
                  Cancel
                </Button>
              )}
              {run.state === "interrupted" && (
                <Button variant="outline" size="sm" onClick={() => void action("resume")}>
                  <Play className="size-3.5" />
                  Resume
                </Button>
              )}
              {terminal && (
                <Button size="sm" asChild>
                  <Link to={`/evaluations/new?source=${encodeURIComponent(run.id)}`}>
                    <ClipboardCheck className="size-3.5" />
                    Evaluate results
                  </Link>
                </Button>
              )}
              {terminal && (
                <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="size-3.5" />
                  Delete
                </Button>
              )}
            </>
          )
        }
      />

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-7xl space-y-5">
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
              {run.error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200"
                >
                  {run.error}
                </div>
              )}

              {/* KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="p-4 gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Completion</span>
                  <div className="flex items-baseline justify-between font-mono">
                    <span className="text-2xl font-semibold tabular-nums">{pct}%</span>
                    <span className="text-xs text-muted-foreground">
                      {run.completed}/{run.total}
                    </span>
                  </div>
                  <Progress value={pct} className="h-1.5" />
                </Card>
                <Card className="p-4 gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Success / Errors</span>
                  <div className="flex items-baseline gap-2.5 font-mono">
                    <span className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
                      {run.completed - run.error_count}
                    </span>
                    <span className="text-xs text-muted-foreground">ok</span>
                    <span
                      className={cn("text-lg font-semibold", run.error_count > 0 && "text-rose-600 dark:text-rose-400")}
                    >
                      {run.error_count}
                    </span>
                    <span className="text-xs text-muted-foreground">errors</span>
                  </div>
                </Card>
                <Card className="p-4 gap-2">
                  <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                    <Clock3 className="size-3.5" /> Avg Latency
                  </span>
                  <p className="text-2xl font-semibold font-mono tabular-nums">
                    {run.avg_latency_ms !== null ? `${Math.round(run.avg_latency_ms)} ms` : "—"}
                  </p>
                </Card>
                <Card className="p-4 gap-2">
                  <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                    <Cpu className="size-3.5" /> Total Tokens
                  </span>
                  <p className="text-2xl font-semibold font-mono tabular-nums">
                    {formatCount(run.total_prompt_tokens + run.total_completion_tokens)}
                  </p>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    {formatCount(run.total_prompt_tokens)} in · {formatCount(run.total_completion_tokens)} out
                  </p>
                </Card>
              </div>

              {/* Datasets & Linked Evaluations */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle>Frozen Datasets ({run.datasets.length})</CardTitle>
                    <CardDescription>Dataset snapshots and output modes locked at run creation.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {run.datasets.map((ds) => (
                      <div
                        key={ds.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/50 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold truncate">{ds.name}</span>
                            <Badge variant="outline" className="text-[10px] font-mono">
                              {ds.output.kind}
                            </Badge>
                          </div>
                          {!ds.input_available && (
                            <p className="text-[11px] text-amber-600 dark:text-amber-400">Source snapshot purged</p>
                          )}
                        </div>
                        <div className="text-right font-mono text-xs shrink-0">
                          <span>
                            {ds.completed}/{ds.rows}
                          </span>
                          {ds.errors > 0 && (
                            <span className="ml-2 text-rose-600 dark:text-rose-400">{ds.errors} err</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                    <div>
                      <CardTitle>Linked Evaluations ({run.linked_evaluations.length})</CardTitle>
                      <CardDescription>Evaluations scored against this inference run.</CardDescription>
                    </div>
                    {terminal && (
                      <Button size="sm" variant="outline" asChild>
                        <Link to={`/evaluations/new?source=${encodeURIComponent(run.id)}`}>New evaluation</Link>
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {run.linked_evaluations.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-4 text-center">
                        No evaluations have scored this run yet.
                      </p>
                    ) : (
                      run.linked_evaluations.map((ev) => {
                        const firstEntry = Object.entries(ev.means)[0];
                        return (
                          <Link
                            key={ev.id}
                            to={`/evaluations/${encodeURIComponent(ev.id)}`}
                            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/50 px-3 py-2 hover:border-primary/40 transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{ev.name}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {ev.method_label} · {Math.round(ev.coverage * 100)}% coverage
                              </p>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              {firstEntry && <MetricScoreBar compact label={firstEntry[0]} value={firstEntry[1]} />}
                              <StatusBadge status={ev.state} className="text-[10px]" />
                            </div>
                          </Link>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Responses Table */}
              <Card>
                <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
                  <div>
                    <CardTitle>Responses ({totalResults})</CardTitle>
                    <CardDescription>
                      Click any row to inspect the source conversation beside model output.
                    </CardDescription>
                  </div>
                  <Select
                    value={filter}
                    onValueChange={(v) => {
                      setOffset(0);
                      setFilter(v);
                    }}
                  >
                    <SelectTrigger className="w-56 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All responses</SelectItem>
                      <SelectItem value="errors">Errors & validation issues only</SelectItem>
                      {run.datasets.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          Dataset: {d.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Dataset</TableHead>
                        <TableHead className="w-20">Row</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Response Preview</TableHead>
                        <TableHead className="text-right">Latency</TableHead>
                        <TableHead className="w-24 text-right">Inspect</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {results.map((row, index) => {
                        const ds = run.datasets.find((d) => d.id === row.dataset_id);
                        const previewText =
                          row.error ??
                          row.validation_errors[0] ??
                          row.content?.replace(/\s+/g, " ").slice(0, 140) ??
                          (row.tool_calls ? "Tool call response" : "No content");
                        return (
                          <TableRow
                            key={`${row.dataset_id}:${row.ordinal}`}
                            className="cursor-pointer"
                            onClick={() => void openInspector(index)}
                          >
                            <TableCell className="text-xs font-medium">{ds?.name ?? row.dataset_id}</TableCell>
                            <TableCell className="font-mono text-xs">#{row.ordinal + 1}</TableCell>
                            <TableCell>
                              <StatusBadge status={row.status} />
                            </TableCell>
                            <TableCell
                              className={cn(
                                "text-xs max-w-md truncate",
                                row.error || row.validation_errors.length > 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-muted-foreground",
                              )}
                            >
                              {previewText}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs text-muted-foreground">
                              {row.latency_ms !== null ? `${Math.round(row.latency_ms)} ms` : "—"}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void openInspector(index);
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
                  {totalResults > 25 && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border">
                      <span className="text-xs text-muted-foreground font-mono">
                        Rows {offset + 1}–{Math.min(offset + results.length, totalResults)} of {totalResults}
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
                          disabled={offset + results.length >= totalResults}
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

      {/* Response Inspector Side-by-Side Sheet */}
      <Sheet open={inspectIdx !== null} onOpenChange={(open) => !open && setInspectIdx(null)}>
        <SheetContent className="sm:max-w-5xl w-full">
          {inspectedRow && (
            <>
              <SheetHeader>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="space-y-0.5">
                    <SheetTitle className="flex items-center gap-2">
                      <span>
                        {inspectedDataset?.name ?? inspectedRow.dataset_id} · Row #{inspectedRow.ordinal + 1}
                      </span>
                      <StatusBadge status={inspectedRow.status} />
                    </SheetTitle>
                    <SheetDescription>
                      {inspectedRow.latency_ms !== null ? `${Math.round(inspectedRow.latency_ms)} ms` : "No timing"} ·{" "}
                      {inspectedRow.attempts} attempt{inspectedRow.attempts === 1 ? "" : "s"} · Finish:{" "}
                      {inspectedRow.finish_reason ?? "—"}
                    </SheetDescription>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="icon-sm"
                      variant="outline"
                      disabled={inspectIdx === 0 || loadingInput}
                      onClick={() => inspectIdx !== null && void openInspector(inspectIdx - 1)}
                      aria-label="Previous response"
                    >
                      <ChevronLeft className="size-4" />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="outline"
                      disabled={inspectIdx === null || inspectIdx >= results.length - 1 || loadingInput}
                      onClick={() => inspectIdx !== null && void openInspector(inspectIdx + 1)}
                      aria-label="Next response"
                    >
                      <ChevronRight className="size-4" />
                    </Button>
                  </div>
                </div>
              </SheetHeader>

              <SheetBody>
                <Tabs defaultValue="rendered" className="space-y-4">
                  <TabsList>
                    <TabsTrigger value="rendered">Conversation & Response</TabsTrigger>
                    <TabsTrigger value="raw">Raw Payload</TabsTrigger>
                  </TabsList>

                  <TabsContent value="rendered">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <div className="space-y-3">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Source Input
                        </h3>
                        {loadingInput ? (
                          <Skeleton className="h-40 w-full" />
                        ) : inputUnavailable ? (
                          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
                            <AlertTriangle className="size-4 shrink-0" />
                            Source input unavailable (the dataset snapshot may have been purged).
                          </div>
                        ) : sourceInput ? (
                          <ConversationView
                            compact
                            conversation={sourceInput.example.conversation}
                            expectedOutput={sourceInput.example.expected_output}
                            extras={sourceInput.example.extras}
                            segments={sourceInput.example.segments}
                            tools={sourceInput.example.tools}
                          />
                        ) : null}
                      </div>

                      <div className="space-y-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Model Response
                        </h3>
                        {inspectedRow.error && (
                          <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                            {inspectedRow.error}
                          </div>
                        )}
                        {inspectedRow.validation_errors.length > 0 && (
                          <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 space-y-1 text-xs text-rose-700 dark:text-rose-300">
                            <p className="font-semibold">Schema / JSON validation errors:</p>
                            {inspectedRow.validation_errors.map((err) => (
                              <p key={err}>{err}</p>
                            ))}
                          </div>
                        )}
                        <Card className="p-3.5 gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Content
                          </span>
                          {inspectedRow.content ? (
                            <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                              {inspectedRow.content}
                            </p>
                          ) : (
                            <p className="text-xs italic text-muted-foreground">No content</p>
                          )}
                        </Card>
                        {inspectedRow.parsed !== null && (
                          <JsonCodeBlock title="Parsed JSON Output" value={inspectedRow.parsed} maxHeight="max-h-56" />
                        )}
                        {inspectedRow.tool_calls !== null && (
                          <JsonCodeBlock title="Tool Calls" value={inspectedRow.tool_calls} maxHeight="max-h-48" />
                        )}
                        {inspectedRow.usage !== null && (
                          <JsonCodeBlock title="Token Usage" value={inspectedRow.usage} maxHeight="max-h-36" />
                        )}
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="raw">
                    <JsonCodeBlock title="Raw Response" value={inspectedRow.raw_response} maxHeight="max-h-[70vh]" />
                  </TabsContent>
                </Tabs>
              </SheetBody>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Frozen Settings Sheet */}
      <Sheet open={showSettings} onOpenChange={setShowSettings}>
        <SheetContent className="sm:max-w-2xl w-full">
          <SheetHeader>
            <SheetTitle>Frozen Inference Settings</SheetTitle>
            <SheetDescription>
              Exact profile, generation parameters, and output formats locked for this run.
            </SheetDescription>
          </SheetHeader>
          <SheetBody>
            {run && (
              <JsonCodeBlock
                title="Run Specification"
                value={{ spec: run.spec, datasets: run.datasets }}
                maxHeight="max-h-[75vh]"
              />
            )}
          </SheetBody>
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete inference run?</AlertDialogTitle>
            <AlertDialogDescription>
              Permanently delete "{run?.name}" and its {run?.completed ?? 0} saved results? This cannot be undone.
              Datasets and connections are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleting}
              onClick={() => void deleteRun()}
            >
              {deleting ? "Deleting…" : "Delete run"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
