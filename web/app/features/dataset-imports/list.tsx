import { Clock3, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useRevalidator } from "react-router";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { EmptyStateCard } from "~/components/workbench/empty-state";
import { PageHeader } from "~/components/workbench/page-header";
import { StatusBadge } from "~/components/workbench/status-badge";
import { CatalogAlert } from "../../shared/feedback";
import type { Route } from "./+types/list";
import { listImports } from "./transport";

export function meta() {
  return [{ title: "Imports · Eval Hub" }];
}

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  return { jobs: await listImports(request.signal) };
}

export default function ImportList({ loaderData }: Route.ComponentProps) {
  const [jobs, setJobs] = useState(loaderData.jobs);
  const [error, setError] = useState<string | null>(null);
  const { revalidate } = useRevalidator();

  const completedImports = jobs
    .filter((job) => job.state === "succeeded")
    .map((job) => job.id)
    .join(",");

  useEffect(() => {
    if (completedImports) void revalidate();
  }, [completedImports, revalidate]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const next = await listImports();
        if (active) {
          setJobs(next);
          setError(null);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not refresh imports.");
      }
      if (active) timer = setTimeout(() => void refresh(), 4000);
    };
    timer = setTimeout(() => void refresh(), 1500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        title="Dataset Imports"
        count={jobs.length}
        description="History and live status of Hugging Face dataset import jobs."
        actions={
          <Button asChild size="sm">
            <Link to="/imports/new">
              <Plus className="size-3.5" />
              Import dataset
            </Link>
          </Button>
        }
      />

      <div className="flex-1 p-6 space-y-4 max-w-[1360px] w-full mx-auto">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {jobs.length === 0 ? (
          <EmptyStateCard
            icon={Clock3}
            title="No import jobs"
            description="Submitted dataset imports will appear here with row-level progress."
            action={
              <Button asChild size="sm">
                <Link to="/imports/new">
                  <Plus className="size-3.5" />
                  Import dataset
                </Link>
              </Button>
            }
          />
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dataset</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Phase</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead className="text-right">Updated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jobs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell>
                      <Link
                        to={`/imports/${encodeURIComponent(job.id)}`}
                        className="font-semibold text-foreground hover:text-primary transition-colors"
                      >
                        {job.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={job.state} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{job.phase}</TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {job.rows_loaded.toLocaleString()} loaded ·{" "}
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {job.rows_kept.toLocaleString()} kept
                      </span>{" "}
                      · {job.rows_dropped.toLocaleString()} skipped
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-muted-foreground">
                      {new Date(job.updated_at).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader title="Dataset Imports" />
      <div className="p-6">
        <CatalogAlert error={error} />
      </div>
    </div>
  );
}
