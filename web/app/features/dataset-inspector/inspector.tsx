import { List, PanelRight, Play, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Separator } from "~/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "~/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { PageHeader } from "~/components/workbench/page-header";
import type { Dataset, ExamplePage, TagNode } from "../../catalog-types";
import { useShortcut, useStoredFlag } from "../../shared/browser";
import { DatasetMenu } from "../../shared/dataset-menu";
import { OutputEditor } from "../../shared/output-editor";
import { api, defaultOutput, type Output } from "../inference/api";
import { DatasetActivity, Details, Summary, TagManager } from "./metadata";
import { PAGE_SIZE, selectedRow } from "./model";
import { RowIndex } from "./rows";
import { RowViewer } from "./viewer";

export function DatasetInspector({
  dataset,
  page,
  tags,
}: {
  dataset: Dataset;
  page: ExamplePage;
  tags: Record<string, TagNode>;
}) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [showDetails, setShowDetails] = useStoredFlag("dataset-aside", true);
  const [showIndex, setShowIndex] = useStoredFlag("dataset-index", true);
  const [mobileSheet, setMobileSheet] = useState<"rows" | "details" | null>(null);

  // Output format dialog state
  const [outputOpen, setOutputOpen] = useState(false);
  const [output, setOutput] = useState<Output>(defaultOutput);
  const [outputValid, setOutputValid] = useState(true);
  const [savingOutput, setSavingOutput] = useState(false);
  const [outputError, setOutputError] = useState<string | null>(null);

  useEffect(() => {
    if (!outputOpen) return;
    setOutputError(null);
    api
      .output(dataset.id)
      .then(setOutput)
      .catch((e: Error) => setOutputError(e.message));
  }, [dataset.id, outputOpen]);

  const selected = selectedRow(page, params.get("row"));

  useShortcut("]", () => setShowDetails((value) => !value));
  useShortcut("\\", () => setShowIndex((value) => !value));

  function go(row: number) {
    if (row < 1 || row > page.total) return;
    const offset = Math.floor((row - 1) / PAGE_SIZE) * PAGE_SIZE;
    navigate(`?offset=${offset}&row=${row}`, { replace: true, preventScrollReset: true });
    setMobileSheet(null);
  }

  async function saveOutput() {
    setSavingOutput(true);
    setOutputError(null);
    try {
      setOutput(await api.saveOutput(dataset.id, output));
      setOutputOpen(false);
      toast.success("Default output format saved");
    } catch (e) {
      setOutputError(e instanceof Error ? e.message : "Could not save output format.");
    } finally {
      setSavingOutput(false);
    }
  }

  const asideBody = (
    <Tabs defaultValue="details" className="flex flex-col flex-1 min-h-0">
      <div className="px-3.5 pt-3 shrink-0">
        <TabsList className="w-full">
          <TabsTrigger value="details" className="flex-1 text-xs">
            Details
          </TabsTrigger>
          <TabsTrigger value="activity" className="flex-1 text-xs">
            Activity
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="details" className="flex-1 overflow-y-auto px-3.5 pb-4 space-y-5 mt-3">
        <TagManager dataset={dataset} tags={tags} />
        <Separator />
        <Details dataset={dataset} />
      </TabsContent>
      <TabsContent value="activity" className="flex-1 overflow-y-auto px-3.5 pb-4 mt-3">
        <DatasetActivity datasetId={dataset.id} />
      </TabsContent>
    </Tabs>
  );

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        breadcrumbs={[{ label: "Datasets", to: "/datasets" }, { label: dataset.name }]}
        title={dataset.name}
        actions={
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="hidden xl:block mr-2">
              <Summary dataset={dataset} />
            </div>
            <Button variant="outline" size="sm" onClick={() => setOutputOpen(true)}>
              <SlidersHorizontal className="size-3.5" />
              Output format
            </Button>
            <Button asChild size="sm">
              <Link to={`/inference/new?dataset=${encodeURIComponent(dataset.id)}`}>
                <Play className="size-3.5" />
                Run inference
              </Link>
            </Button>
            <DatasetMenu dataset={dataset} showInspect={false} />
            <Button
              variant={showIndex ? "secondary" : "ghost"}
              size="icon-sm"
              aria-label="Toggle row list"
              title="Toggle row list (\)"
              className="hidden md:inline-flex"
              onClick={() => setShowIndex((v) => !v)}
            >
              <List className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Open row list"
              className="md:hidden"
              onClick={() => setMobileSheet("rows")}
            >
              <List className="size-4" />
            </Button>
            <Button
              variant={showDetails ? "secondary" : "ghost"}
              size="icon-sm"
              aria-label="Toggle dataset details"
              title="Toggle details & activity (])"
              className="hidden lg:inline-flex"
              onClick={() => setShowDetails((v) => !v)}
            >
              <PanelRight className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Open dataset details"
              className="lg:hidden"
              onClick={() => setMobileSheet("details")}
            >
              <PanelRight className="size-4" />
            </Button>
          </div>
        }
      />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {showIndex && (
          <div className="hidden md:flex w-72 shrink-0 flex-col min-h-0">
            <RowIndex key={`${dataset.id}:${page.offset}`} go={go} page={page} selected={selected} />
          </div>
        )}

        <RowViewer go={go} page={page} selected={selected} />

        {showDetails && (
          <aside
            aria-label="Dataset details"
            className="hidden lg:flex w-80 shrink-0 flex-col min-h-0 border-l border-border bg-card/50"
          >
            {asideBody}
          </aside>
        )}
      </div>

      {/* Mobile sheets */}
      <Sheet open={mobileSheet === "rows"} onOpenChange={(o) => !o && setMobileSheet(null)}>
        <SheetContent side="left" className="p-0 w-80">
          <SheetHeader className="sr-only">
            <SheetTitle>Rows</SheetTitle>
          </SheetHeader>
          <RowIndex key={`${dataset.id}:${page.offset}`} go={go} page={page} selected={selected} />
        </SheetContent>
      </Sheet>

      <Sheet open={mobileSheet === "details"} onOpenChange={(o) => !o && setMobileSheet(null)}>
        <SheetContent side="right" className="p-0 w-80">
          <SheetHeader className="px-4 py-3 border-b border-border">
            <SheetTitle>Dataset Details & Activity</SheetTitle>
          </SheetHeader>
          {asideBody}
        </SheetContent>
      </Sheet>

      {/* Inline Output Format Dialog */}
      <Dialog open={outputOpen} onOpenChange={setOutputOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Default Output Format</DialogTitle>
            <DialogDescription>
              Used as the default structured output schema when running inference on <strong>{dataset.name}</strong>.
            </DialogDescription>
          </DialogHeader>
          {outputError && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {outputError}
            </p>
          )}
          <OutputEditor value={output} onChange={setOutput} onValidityChange={setOutputValid} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOutputOpen(false)}>
              Cancel
            </Button>
            <Button loading={savingOutput} disabled={!outputValid} onClick={() => void saveOutput()}>
              Save output format
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
