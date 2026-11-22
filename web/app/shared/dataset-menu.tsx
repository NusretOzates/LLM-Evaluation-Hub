import { Eye, MoreHorizontal, Play, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useRevalidator } from "react-router";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { type Dataset, trashDataset } from "../catalog";

export function DatasetMenu({ dataset, showInspect = true }: { dataset: Dataset; showInspect?: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const navigate = useNavigate();
  const revalidator = useRevalidator();

  async function move() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await trashDataset(dataset.id);
      setOpen(false);
      toast.success(`Moved "${dataset.name}" to Trash`);
      await navigate("/datasets");
      await revalidator.revalidate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not move dataset to Trash.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${dataset.name}`}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {showInspect && (
            <DropdownMenuItem asChild>
              <Link to={`/datasets/${encodeURIComponent(dataset.id)}`}>
                <Eye className="size-3.5" />
                Inspect rows
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link to={`/inference/new?dataset=${encodeURIComponent(dataset.id)}`}>
              <Play className="size-3.5" />
              Run inference
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-rose-600 dark:text-rose-400 focus:text-rose-600"
            onSelect={() => setOpen(true)}
          >
            <Trash2 className="size-3.5" />
            Move to Trash
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move "{dataset.name}" to Trash?</AlertDialogTitle>
            <AlertDialogDescription>
              {dataset.rows_kept.toLocaleString()} rows will be moved to Trash. You can restore this dataset later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                void move();
              }}
            >
              {pending ? "Moving…" : "Move to Trash"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
