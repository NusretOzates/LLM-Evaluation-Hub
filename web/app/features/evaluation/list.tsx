import { ClipboardCheck, GitCompareArrows, MoreHorizontal, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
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
import { Card } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Input } from "~/components/ui/input";
import { Progress } from "~/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { EmptyStateCard } from "~/components/workbench/empty-state";
import { MetricScoreBar } from "~/components/workbench/metric-score-bar";
import { PageHeader } from "~/components/workbench/page-header";
import { StatusBadge } from "~/components/workbench/status-badge";
import { formatDate } from "~/shared/format";
import { del, type Evaluation, request } from "./api";

export function meta() {
  return [{ title: "Evaluations · Eval Hub" }];
}

export default function Evaluations() {
  const navigate = useNavigate();
  const [runs, setRuns] = useState<Evaluation[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [toDelete, setToDelete] = useState<Evaluation | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      request<Evaluation[]>("/evaluations")
        .then((list) => {
          if (alive) {
            setRuns(list);
            setError("");
          }
        })
        .catch((e: Error) => {
          if (alive) setError(e.message);
        });
    void load();
    const timer = setInterval(load, 3500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return runs.filter((run) => {
      if (stateFilter !== "all" && run.state !== stateFilter) return false;
      if (!q) return true;
      return (
        run.settings.name.toLowerCase().includes(q) ||
        run.source_model.toLowerCase().includes(q) ||
        run.source_run_name.toLowerCase().includes(q) ||
        run.method_label.toLowerCase().includes(q) ||
        run.datasets.some((d) => d.name.toLowerCase().includes(q))
      );
    });
  }, [runs, search, stateFilter]);

  function toggleSelect(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await del(`/evaluations/${encodeURIComponent(toDelete.id)}`);
      setRuns((prev) => prev.filter((r) => r.id !== toDelete.id));
      setSelected((prev) => prev.filter((id) => id !== toDelete.id));
      toast.success(`Deleted "${toDelete.settings.name}"`);
      setToDelete(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete evaluation.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        title="Evaluations"
        badge={
          <Badge variant="secondary" className="font-mono">
            {filtered.length}
          </Badge>
        }
        description="Score saved inference outputs with Exact Match or LLM Judges, inspect metric coverage, and compare runs."
        actions={
          <>
            {selected.length >= 2 && (
              <Button variant="outline" size="sm" onClick={() => navigate(`/compare?ids=${selected.join(",")}`)}>
                <GitCompareArrows className="size-3.5" />
                Compare selected ({selected.length})
              </Button>
            )}
            <Button size="sm" asChild>
              <Link to="/evaluations/new">
                <Plus className="size-3.5" />
                New evaluation
              </Link>
            </Button>
          </>
        }
      />

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-7xl space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-60 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, model, method, or dataset..."
                className="pl-9 h-8.5"
              />
            </div>
            <Select value={stateFilter} onValueChange={setStateFilter}>
              <SelectTrigger aria-label="Filter evaluations by status" className="w-40 h-8.5 text-xs">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="running">Running</SelectItem>
                <SelectItem value="queued">Queued</SelectItem>
                <SelectItem value="interrupted">Interrupted</SelectItem>
                <SelectItem value="canceled">Canceled</SelectItem>
              </SelectContent>
            </Select>
            {selected.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
                Clear selection ({selected.length})
              </Button>
            )}
          </div>

          {filtered.length === 0 ? (
            <EmptyStateCard
              icon={ClipboardCheck}
              title={runs.length === 0 ? "No evaluations yet" : "No matching evaluations"}
              description={
                runs.length === 0
                  ? "Evaluate a completed inference run to track scores, coverage, and row-level evidence."
                  : "Try clearing or adjusting your search filter."
              }
              action={
                runs.length === 0 ? (
                  <Button size="sm" asChild>
                    <Link to="/evaluations/new">
                      <Plus className="size-3.5" />
                      New evaluation
                    </Link>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      setStateFilter("all");
                    }}
                  >
                    Reset filters
                  </Button>
                )
              }
            />
          ) : (
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10" />
                    <TableHead>Evaluation</TableHead>
                    <TableHead>Source Model</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Headline Metrics</TableHead>
                    <TableHead>Coverage</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((run) => {
                    const checked = selected.includes(run.id);
                    const pct = run.total > 0 ? Math.round((run.completed / run.total) * 100) : 0;
                    const canDelete = ["completed", "canceled", "interrupted"].includes(run.state);
                    return (
                      <TableRow key={run.id} data-state={checked ? "selected" : undefined}>
                        <TableCell>
                          <Checkbox
                            aria-label={`Select ${run.settings.name}`}
                            checked={checked}
                            onCheckedChange={() => toggleSelect(run.id)}
                          />
                        </TableCell>
                        <TableCell>
                          <Link
                            to={`/evaluations/${encodeURIComponent(run.id)}`}
                            className="font-medium text-foreground hover:text-primary transition-colors block truncate max-w-[230px]"
                          >
                            {run.settings.name}
                          </Link>
                          <p className="text-[11px] text-muted-foreground truncate max-w-[230px]">
                            {run.datasets.map((d) => d.name).join(", ")} · {formatDate(run.created_at)}
                          </p>
                        </TableCell>
                        <TableCell>
                          <span className="font-mono text-xs text-foreground block truncate max-w-[170px]">
                            {run.source_model || "—"}
                          </span>
                          <Link
                            to={`/inference/${encodeURIComponent(run.source_inference_run_id)}`}
                            className="text-[11px] text-muted-foreground hover:text-primary truncate block max-w-[170px]"
                          >
                            {run.source_run_name}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-[11px]">
                            {run.method_label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            {run.settings.metrics.slice(0, 2).map((metric) => (
                              <MetricScoreBar
                                key={metric.name}
                                compact
                                label={metric.name}
                                value={run.headline.means[metric.name] ?? null}
                                minimum={metric.minimum}
                                maximum={metric.maximum}
                                direction={metric.direction}
                              />
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 w-28">
                            <div className="flex items-center justify-between text-[11px] font-mono">
                              <span>{Math.round(run.headline.coverage * 100)}%</span>
                              <span className="text-muted-foreground">
                                {run.headline.scored}/{run.headline.selected}
                              </span>
                            </div>
                            <Progress
                              value={run.state === "running" ? pct : run.headline.coverage * 100}
                              className="h-1.5"
                            />
                          </div>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={run.state} />
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${run.settings.name}`}>
                                <MoreHorizontal className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => navigate(`/evaluations/${encodeURIComponent(run.id)}`)}>
                                Open report
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => navigate(`/compare?ids=${encodeURIComponent(run.id)}`)}>
                                <GitCompareArrows className="size-3.5" />
                                Compare with…
                              </DropdownMenuItem>
                              {canDelete && (
                                <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(run)}>
                                  <Trash2 className="size-3.5" />
                                  Delete evaluation
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>
      </div>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete evaluation?</AlertDialogTitle>
            <AlertDialogDescription>
              Permanently delete "{toDelete?.settings.name}" and all retained evidence? Source inference runs and
              datasets remain untouched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleting}
              onClick={() => void confirmDelete()}
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
