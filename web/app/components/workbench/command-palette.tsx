import {
  Activity,
  BookOpenCheck,
  Cable,
  ClipboardCheck,
  Database,
  FilePlus2,
  GitCompareArrows,
  LayoutDashboard,
  PlayCircle,
  Plus,
  Tags,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import type { Dataset } from "~/catalog";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "~/components/ui/command";
import { type OverviewData, overviewApi } from "~/lib/overview-api";

export function CommandPalette({
  open,
  onOpenChange,
  datasets,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  datasets: Dataset[];
}) {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<OverviewData | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    void overviewApi
      .overview()
      .then(setOverview)
      .catch(() => {});
  }, [open]);

  function go(to: string) {
    onOpenChange(false);
    navigate(to);
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Jump to pages, datasets, runs, evaluations, or actions..." />
      <CommandList>
        <CommandEmpty>No matching items found.</CommandEmpty>
        <CommandGroup heading="Quick Actions">
          <CommandItem onSelect={() => go("/evaluations/new")}>
            <Plus />
            <span>New evaluation</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/inference/new")}>
            <PlayCircle />
            <span>New inference run</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/imports/new")}>
            <FilePlus2 />
            <span>Import dataset from Hugging Face</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/compare")}>
            <GitCompareArrows />
            <span>Compare evaluation runs</span>
          </CommandItem>
        </CommandGroup>

        <CommandGroup heading="Navigation">
          <CommandItem onSelect={() => go("/")}>
            <LayoutDashboard />
            <span>Dashboard</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/evaluations")}>
            <ClipboardCheck />
            <span>Evaluations</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/inference")}>
            <PlayCircle />
            <span>Inference runs</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/definitions")}>
            <BookOpenCheck />
            <span>Definitions</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/datasets")}>
            <Database />
            <span>Datasets</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/imports")}>
            <FilePlus2 />
            <span>Imports</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/tags")}>
            <Tags />
            <span>Tags</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/connections")}>
            <Cable />
            <span>Connections</span>
          </CommandItem>
          <CommandItem onSelect={() => go("/trash")}>
            <Trash2 />
            <span>Trash</span>
          </CommandItem>
        </CommandGroup>

        {datasets.length > 0 && (
          <CommandGroup heading="Datasets">
            {datasets.slice(0, 8).map((dataset) => (
              <CommandItem key={dataset.id} onSelect={() => go(`/datasets/${encodeURIComponent(dataset.id)}`)}>
                <Database />
                <span className="truncate flex-1">{dataset.name}</span>
                <span className="text-xs font-mono text-muted-foreground">{dataset.rows_kept} rows</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {overview && overview.recent_evaluations.length > 0 && (
          <CommandGroup heading="Recent Evaluations">
            {overview.recent_evaluations.slice(0, 5).map((ev) => (
              <CommandItem key={ev.id} onSelect={() => go(`/evaluations/${encodeURIComponent(ev.id)}`)}>
                <ClipboardCheck />
                <span className="truncate flex-1">{ev.settings.name}</span>
                <span className="text-xs font-mono text-muted-foreground">{ev.source_model || ev.method_label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {overview && overview.recent_inference_runs.length > 0 && (
          <CommandGroup heading="Recent Inference Runs">
            {overview.recent_inference_runs.slice(0, 5).map((run) => (
              <CommandItem key={run.id} onSelect={() => go(`/inference/${encodeURIComponent(run.id)}`)}>
                <Activity />
                <span className="truncate flex-1">{run.name}</span>
                <span className="text-xs font-mono text-muted-foreground">{run.model}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
