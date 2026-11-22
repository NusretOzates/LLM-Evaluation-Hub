import { Database, RotateCcw, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useRevalidator, useRouteLoaderData } from "react-router";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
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
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { PageHeader } from "~/components/workbench/page-header";
import { StatusBadge } from "~/components/workbench/status-badge";
import type { clientLoader as rootLoader } from "../../root";
import { CatalogAlert } from "../../shared/feedback";
import type { Route } from "./+types/detail";
import type { ImportJob } from "./contracts";
import { cancelImport, getImport } from "./transport";

export function meta() {
  return [{ title: "Import Job · Eval Hub" }];
}

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
  if (!params.id) throw new Error("Import id is missing.");
  return { job: await getImport(params.id, request.signal) };
}

export default function ImportDetail({ loaderData }: Route.ComponentProps) {
  const [job, setJob] = useState(loaderData.job);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [catalogCheckedFor, setCatalogCheckedFor] = useState<string | null>(null);
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();

  useEffect(() => {
    if (job.state !== "succeeded") return;
    let active = true;
    void revalidate().then(() => {
      if (active) setCatalogCheckedFor(job.id);
    });
    return () => {
      active = false;
    };
  }, [job.id, job.state, revalidate]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const next = await getImport(job.id);
        if (!active) return;
        setJob(next);
        setError(null);
        if (isActive(next.state)) timer = setTimeout(() => void refresh(), 1200);
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not refresh job state.");
          timer = setTimeout(() => void refresh(), 3000);
        }
      }
    };
    if (isActive(job.state)) timer = setTimeout(() => void refresh(), 900);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [job.id, job.state]);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      setJob(await cancelImport(job.id));
      setConfirmCancel(false);
      toast.info("Import cancellation requested");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Cancellation could not be confirmed.");
    } finally {
      setBusy(false);
    }
  }

  const retryable = ["failed", "cancelled", "interrupted"].includes(job.state);
  const catalog = useRouteLoaderData<typeof rootLoader>("root");
  const datasetId =
    job.dataset_id && catalog?.datasets.some((dataset) => dataset.id === job.dataset_id) ? job.dataset_id : null;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        breadcrumbs={[{ label: "Imports", to: "/imports" }, { label: job.name }]}
        title={job.name}
        description={job.phase}
        badge={<StatusBadge status={job.state} />}
        actions={
          <div className="flex items-center gap-2">
            {isActive(job.state) && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || job.state === "cancelling"}
                onClick={() => setConfirmCancel(true)}
              >
                <Square className="size-3.5" />
                {job.state === "cancelling" ? "Cancelling…" : "Cancel import"}
              </Button>
            )}
            {retryable && (
              <Button asChild variant="outline" size="sm">
                <Link to={`/imports/new?retry=${encodeURIComponent(job.id)}`}>
                  <RotateCcw className="size-3.5" />
                  Retry import
                </Link>
              </Button>
            )}
            {job.state === "succeeded" && datasetId && (
              <Button size="sm" onClick={() => navigate(`/datasets/${encodeURIComponent(datasetId)}`)}>
                <Database className="size-3.5" />
                Open dataset
              </Button>
            )}
          </div>
        }
      />

      <div className="flex-1 p-6 space-y-5 max-w-4xl w-full mx-auto">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {job.error && (
          <Alert variant="destructive">
            <AlertTitle>{job.error.category}</AlertTitle>
            <AlertDescription className="space-y-1">
              <p>{job.error.message}</p>
              {job.error.source_index !== null && (
                <p className="font-mono text-xs">
                  Source row {job.error.source_index + 1}
                  {job.error.line ? ` · line ${job.error.line}` : ""}
                </p>
              )}
            </AlertDescription>
          </Alert>
        )}

        {job.state === "succeeded" && catalogCheckedFor === job.id && !datasetId && (
          <Alert>
            <AlertDescription>This dataset is in Trash or has been permanently deleted.</AlertDescription>
          </Alert>
        )}

        <div className="grid grid-cols-3 gap-3">
          <Card className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Rows Loaded</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{job.rows_loaded.toLocaleString()}</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Rows Kept</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
              {job.rows_kept.toLocaleString()}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Rows Skipped</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{job.rows_dropped.toLocaleString()}</p>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Import Specification</CardTitle>
            <CardDescription>Frozen coordinates, tags, and processor snapshot.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Repository</dt>
                <dd className="font-mono mt-0.5">{job.spec.source.repo_id}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Config / Split</dt>
                <dd className="font-mono mt-0.5">
                  {job.spec.source.config ?? "default"} / {job.spec.source.split}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Resolved SHA</dt>
                <dd className="font-mono mt-0.5 break-all">{job.spec.resolved_sha}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Started</dt>
                <dd className="font-mono mt-0.5">{new Date(job.created_at).toLocaleString()}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Segments</dt>
                <dd className="font-mono mt-0.5">{job.spec.segment_keys.join(", ") || "None"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Tags</dt>
                <dd className="font-mono mt-0.5">{job.spec.tags.join(", ") || "None"}</dd>
              </div>
            </dl>

            <details className="rounded-lg border border-border bg-muted/20 p-3">
              <summary className="cursor-pointer text-xs font-medium select-none">Processor Source Code</summary>
              <pre className="mt-2.5 overflow-x-auto rounded bg-background p-3 font-mono text-xs leading-relaxed">
                {job.spec.source_code}
              </pre>
            </details>
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this import?</AlertDialogTitle>
            <AlertDialogDescription>
              The job will stop cleanly and will not publish a partial dataset.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep running</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                void cancel();
              }}
            >
              Request cancellation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function isActive(state: ImportJob["state"]) {
  return state === "queued" || state === "running" || state === "cancelling";
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader breadcrumbs={[{ label: "Imports", to: "/imports" }]} title="Import Job" />
      <div className="p-6">
        <CatalogAlert error={error} />
      </div>
    </div>
  );
}
