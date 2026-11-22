import { RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useRevalidator } from "react-router";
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
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { EmptyStateCard } from "~/components/workbench/empty-state";
import { PageHeader } from "~/components/workbench/page-header";
import { type Dataset, listTrash, purgeDataset, restoreDataset } from "../catalog";
import type { Route } from "./+types/trash";

export function meta() {
  return [{ title: "Trash · Eval Hub" }];
}

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  return { datasets: await listTrash(request.signal) };
}

export default function Trash({ loaderData }: Route.ComponentProps) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Dataset | null>(null);
  const revalidator = useRevalidator();

  async function run(dataset: Dataset, permanent: boolean) {
    if (pending) return;
    setPending(dataset.id);
    setErrors((current) => ({ ...current, [dataset.id]: "" }));
    try {
      if (permanent) {
        await purgeDataset(dataset.id);
        toast.success(`Permanently deleted "${dataset.name}"`);
      } else {
        await restoreDataset(dataset.id);
        toast.success(`Restored "${dataset.name}"`);
      }
      setConfirm(null);
      revalidator.revalidate();
    } catch (cause) {
      setErrors((current) => ({
        ...current,
        [dataset.id]: cause instanceof Error ? cause.message : "The action failed.",
      }));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        title="Trash"
        count={loaderData.datasets.length}
        description="Names remain reserved while datasets are in Trash. Restore or permanently delete to free a name."
      />

      <div className="flex-1 p-6 max-w-4xl w-full mx-auto">
        {loaderData.datasets.length === 0 ? (
          <EmptyStateCard
            icon={Trash2}
            title="Trash is empty"
            description="Deleted datasets will appear here until restored or purged."
          />
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dataset</TableHead>
                  <TableHead className="text-right">Rows</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loaderData.datasets.map((dataset) => (
                  <TableRow key={dataset.id}>
                    <TableCell>
                      <p className="font-semibold text-sm">{dataset.name}</p>
                      {errors[dataset.id] && confirm?.id !== dataset.id && (
                        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                          {errors[dataset.id]}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {dataset.rows_kept.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right space-x-2">
                      <Button
                        size="sm"
                        variant="outline"
                        loading={pending === dataset.id}
                        disabled={pending !== null}
                        onClick={() => void run(dataset, false)}
                      >
                        <RotateCcw className="size-3.5" />
                        Restore
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={pending !== null}
                        onClick={() => setConfirm(dataset)}
                      >
                        <Trash2 className="size-3.5" />
                        Delete permanently
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{confirm?.name}" permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.rows_kept.toLocaleString() ?? 0} rows and the stored Parquet snapshot will be permanently
              removed. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending !== null}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending !== null}
              onClick={(e) => {
                e.preventDefault();
                if (confirm) void run(confirm, true);
              }}
            >
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
