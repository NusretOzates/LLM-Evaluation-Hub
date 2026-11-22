import { ClipboardCheck, MoreHorizontal, PlayCircle, Plus, Search, Trash2 } from "lucide-react";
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
import { PageHeader } from "~/components/workbench/page-header";
import { StatusBadge } from "~/components/workbench/status-badge";
import { formatDate } from "~/shared/format";
import { api, type Run } from "./api";

export function meta() {
  return [{ title: "Inference Runs · Eval Hub" }];
}

export default function InferenceRunsList() {
  const navigate = useNavigate();
  const [runs, setRuns] = useState<Run[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [toDelete, setToDelete] = useState<Run | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .runs()
        .then((list) => {
          if (alive) {
            setRuns(list);
            setError("");
          }
        })
        .catch((e) => {
          if (alive) setError(e instanceof Error ? e.message : "Could not load inference runs.");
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
        run.name.toLowerCase().includes(q) ||
        run.model.toLowerCase().includes(q) ||
        run.profile_name.toLowerCase().includes(q) ||
        run.datasets.some((d) => d.name.toLowerCase().includes(q))
      );
    });
  }, [runs, search, stateFilter]);

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.deleteRun(toDelete.id);
      setRuns((prev) => prev.filter((r) => r.id !== toDelete.id));
      toast.success(`Deleted "${toDelete.name}"`);
      setToDelete(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete run.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        title="Inference Runs"
        badge={
          <Badge variant="secondary" className="font-mono">
            {filtered.length}
          </Badge>
        }
        description="Execute frozen datasets against configured model connections and retain structured outputs for evaluation."
        actions={
          <Button size="sm" asChild>
            <Link to="/inference/new">
              <Plus className="size-3.5" />
              New inference run
            </Link>
          </Button>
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
                placeholder="Search by run name, model, or dataset..."
                className="pl-9 h-8.5"
              />
            </div>
            <Select value={stateFilter} onValueChange={setStateFilter}>
              <SelectTrigger aria-label="Filter inference runs by status" className="w-40 h-8.5 text-xs">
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
          </div>

          {filtered.length === 0 ? (
            <EmptyStateCard
              icon={PlayCircle}
              title={runs.length === 0 ? "No inference runs yet" : "No matching runs"}
              description={
                runs.length === 0
                  ? "Select one or more datasets and a model connection to generate responses."
                  : "Adjust your search or status filter to see runs."
              }
              action={
                runs.length === 0 ? (
                  <Button size="sm" asChild>
                    <Link to="/inference/new">
                      <Plus className="size-3.5" />
                      New inference run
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
                    <TableHead>Run</TableHead>
                    <TableHead>Model / Connection</TableHead>
                    <TableHead>Progress</TableHead>
                    <TableHead className="text-right">Avg Latency</TableHead>
                    <TableHead className="text-right">Evaluations</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((run) => {
                    const pct = run.total > 0 ? Math.round((run.completed / run.total) * 100) : 0;
                    const terminal = ["completed", "canceled", "interrupted"].includes(run.state);
                    return (
                      <TableRow key={run.id}>
                        <TableCell>
                          <Link
                            to={`/inference/${encodeURIComponent(run.id)}`}
                            className="font-medium text-foreground hover:text-primary transition-colors block truncate max-w-[240px]"
                          >
                            {run.name}
                          </Link>
                          <p className="text-[11px] text-muted-foreground truncate max-w-[240px]">
                            {run.datasets.map((d) => d.name).join(", ")} · {formatDate(run.created_at)}
                          </p>
                        </TableCell>
                        <TableCell>
                          <span className="font-mono text-xs block truncate max-w-[180px]">{run.model || "—"}</span>
                          <span className="text-[11px] text-muted-foreground truncate block max-w-[180px]">
                            {run.profile_name}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 w-32">
                            <div className="flex items-center justify-between text-[11px] font-mono">
                              <span>
                                {run.completed}/{run.total}
                              </span>
                              {run.error_count > 0 && (
                                <span className="text-rose-600 dark:text-rose-400">{run.error_count} err</span>
                              )}
                            </div>
                            <Progress value={pct} className="h-1.5" />
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-muted-foreground">
                          {run.avg_latency_ms !== null ? `${Math.round(run.avg_latency_ms)} ms` : "—"}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          <Badge variant="outline">{run.evaluation_count}</Badge>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={run.state} />
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${run.name}`}>
                                <MoreHorizontal className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => navigate(`/inference/${encodeURIComponent(run.id)}`)}>
                                Inspect responses
                              </DropdownMenuItem>
                              {terminal && (
                                <DropdownMenuItem
                                  onSelect={() => navigate(`/evaluations/new?source=${encodeURIComponent(run.id)}`)}
                                >
                                  <ClipboardCheck className="size-3.5" />
                                  Evaluate results
                                </DropdownMenuItem>
                              )}
                              {terminal && (
                                <DropdownMenuItem variant="destructive" onSelect={() => setToDelete(run)}>
                                  <Trash2 className="size-3.5" />
                                  Delete run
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
            <AlertDialogTitle>Delete inference run?</AlertDialogTitle>
            <AlertDialogDescription>
              Permanently delete "{toDelete?.name}" and its {toDelete?.completed ?? 0} saved responses? Datasets and
              connections are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleting}
              onClick={() => void confirmDelete()}
            >
              {deleting ? "Deleting…" : "Delete run"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
