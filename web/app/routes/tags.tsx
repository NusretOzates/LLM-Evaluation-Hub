import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Database,
  FolderTree,
  GitBranch,
  ListTree,
  MoreHorizontal,
  Plus,
  Search,
  Tag,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useRevalidator, useRouteLoaderData, useSearchParams } from "react-router";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { EmptyStateCard } from "~/components/workbench/empty-state";
import { PageHeader } from "~/components/workbench/page-header";
import { TagHierarchyGraph } from "~/features/tags/tag-hierarchy-graph";
import { cn } from "~/lib/utils";
import { createTags, deleteTag, flattenTags, tagForest, tagImpact, type TagNode } from "../catalog";
import type { clientLoader as rootLoader } from "../root";
import { subtreeCounts } from "../shared/catalog-view";
import { TagPicker } from "../shared/tag-picker";

export function meta() {
  return [{ title: "Tags · Eval Hub" }];
}

export default function TagsPage() {
  const catalog = useRouteLoaderData<typeof rootLoader>("root");
  const [params, setParams] = useSearchParams();
  const revalidator = useRevalidator();

  const [viewMode, setViewMode] = useState<"graph" | "list">("graph");
  const [creation, setCreation] = useState<{ name: string; parent: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletion, setDeletion] = useState<{ path: string; promote: boolean; paths: string[]; count: number } | null>(
    null,
  );

  const nodes = useMemo(() => (catalog ? flattenTags(catalog.tags) : []), [catalog]);
  const counts = useMemo(() => (catalog ? subtreeCounts(catalog.datasets) : new Map<string, number>()), [catalog]);
  const directCounts = useMemo(() => {
    const map = new Map<string, number>();
    if (!catalog) return map;
    for (const dataset of catalog.datasets) {
      for (const tag of dataset.tags) {
        map.set(tag, (map.get(tag) ?? 0) + 1);
      }
    }
    return map;
  }, [catalog]);

  if (!catalog) return null;

  const selected = params.get("selected") ?? "";
  const query = params.get("q") ?? "";
  const current = nodes.find((node) => node.path === selected);
  const direct = current ? (directCounts.get(current.path) ?? 0) : 0;
  const branchCount = current ? (counts.get(current.path) ?? 0) : 0;

  const rootBranches = Object.values(catalog.tags).sort((a, b) => a.path.localeCompare(b.path));
  const maxDepth = nodes.reduce((max, node) => Math.max(max, node.path.split("/").length), 0);
  const taggedDatasetsCount = catalog.datasets.filter((d) => d.tags.length > 0).length;

  const matchingDatasets = current
    ? catalog.datasets.filter((d) => d.tags.some((tag) => tag === current.path || tag.startsWith(`${current.path}/`)))
    : [];
  const currentChildren = current ? Object.values(current.children).sort((a, b) => a.path.localeCompare(b.path)) : [];

  function setParam(key: string, value: string, replace = false) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace });
  }

  async function create() {
    if (!creation || pending) return;
    const name = creation.name.trim();
    if (!name || name.includes("/")) {
      setError("A tag name cannot be empty or contain '/'.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await createTags(tagForest(creation.parent, name));
      await revalidator.revalidate();
      const fullPath = creation.parent ? `${creation.parent}/${name}` : name;
      const next = new URLSearchParams(params);
      next.delete("q");
      next.set("selected", fullPath);
      setParams(next);
      setCreation(null);
      toast.success(`Created tag "${fullPath}"`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create tag.");
    } finally {
      setPending(false);
    }
  }

  async function requestDelete(node: TagNode, promote: boolean) {
    setError(null);
    try {
      const impact = await tagImpact(node.path);
      setDeletion({ path: node.path, promote, paths: impact.paths, count: impact.datasetCount });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load deletion impact.");
    }
  }

  async function remove() {
    if (!deletion || pending) return;
    setPending(true);
    setError(null);
    try {
      await deleteTag(deletion.path, deletion.promote);
      await revalidator.revalidate();
      const parent = deletion.path.split("/").slice(0, -1).join("/");
      setParam("selected", parent);
      toast.success(`Deleted tag "${deletion.path}"`);
      setDeletion(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete tag.");
    } finally {
      setPending(false);
    }
  }

  const needle = query.trim().toLocaleLowerCase();
  const visible = nodes.filter(
    (node) =>
      !needle ||
      node.path.toLocaleLowerCase().includes(needle) ||
      nodes.some((child) => child.path.startsWith(`${node.path}/`) && child.path.toLocaleLowerCase().includes(needle)),
  );

  const breadcrumbs = current
    ? current.path.split("/").map((segment, index, parts) => ({
        label: segment,
        path: parts.slice(0, index + 1).join("/"),
      }))
    : [];

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        title="Tags"
        count={nodes.length}
        description="Visual taxonomy graph for organizing datasets and slicing evaluation breakdowns by tag branch."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setError(null);
              setCreation({ name: "", parent: "" });
            }}
          >
            <Plus className="size-3.5" />
            New tag
          </Button>
        }
      />

      <div className="flex-1 overflow-y-auto studio-canvas px-6 py-5">
        <div className="mx-auto max-w-[1680px] space-y-4">
          {/* Controls Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-72 max-w-full">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                <Input
                  aria-label="Search tags"
                  value={query}
                  onChange={(e) => setParam("q", e.target.value, true)}
                  placeholder="Highlight or filter tag paths..."
                  className="pl-8 h-9 text-xs bg-card"
                />
              </div>

              <div className="inline-flex items-center rounded-lg border border-border bg-card p-0.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setViewMode("graph")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                    viewMode === "graph"
                      ? "bg-primary/10 dark:bg-indigo-500/20 text-primary dark:text-indigo-300"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <GitBranch className="size-3.5" />
                  Graph
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                    viewMode === "list"
                      ? "bg-primary/10 dark:bg-indigo-500/20 text-primary dark:text-indigo-300"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <ListTree className="size-3.5" />
                  Tree List
                </button>
              </div>
            </div>

            <div className="hidden md:flex items-center gap-2 text-xs font-mono text-muted-foreground">
              <Badge variant="outline" className="bg-card font-mono text-[11px] font-normal">
                {rootBranches.length} root {rootBranches.length === 1 ? "branch" : "branches"}
              </Badge>
              <Badge variant="outline" className="bg-card font-mono text-[11px] font-normal">
                depth {maxDepth}
              </Badge>
              <Badge variant="outline" className="bg-card font-mono text-[11px] font-normal">
                {taggedDatasetsCount}/{catalog.datasets.length} datasets tagged
              </Badge>
            </div>
          </div>

          {/* Main Graph / Tree + Inspector Split */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <Card className="xl:col-span-8 gap-0 p-0 overflow-hidden flex flex-col min-h-[560px]">
              {nodes.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-8">
                  <EmptyStateCard
                    icon={FolderTree}
                    title="No tags yet"
                    description="Create top-level categories and nested sub-tags to build your taxonomy graph."
                    action={
                      <Button
                        size="sm"
                        onClick={() => {
                          setError(null);
                          setCreation({ name: "", parent: "" });
                        }}
                      >
                        <Plus className="size-3.5" />
                        New tag
                      </Button>
                    }
                  />
                </div>
              ) : viewMode === "graph" ? (
                <TagHierarchyGraph
                  forest={catalog.tags}
                  selected={selected}
                  needle={needle}
                  counts={counts}
                  directCounts={directCounts}
                  totalDatasets={catalog.datasets.length}
                  totalTags={nodes.length}
                  onSelect={(path) => setParam("selected", path)}
                  onCreate={(parent) => {
                    setError(null);
                    setCreation({ name: "", parent });
                  }}
                />
              ) : (
                <>
                  <CardHeader className="border-b border-border/80 pb-3 pt-4">
                    <CardTitle>Tag Hierarchy</CardTitle>
                    <CardDescription>
                      Compact tree view — click a node to inspect or add child sub-tags.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1 overflow-y-auto py-4">
                    {visible.length > 0 ? (
                      <TagTree
                        nodes={catalog.tags}
                        selected={selected}
                        needle={needle}
                        counts={counts}
                        onSelect={(path) => setParam("selected", path)}
                        onCreate={(parent) => {
                          setError(null);
                          setCreation({ name: "", parent });
                        }}
                      />
                    ) : (
                      <div className="py-10 text-center space-y-2">
                        <p className="text-xs text-muted-foreground">No tags match "{query}".</p>
                        <Button variant="outline" size="sm" onClick={() => setParam("q", "", true)}>
                          Clear search
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </>
              )}
            </Card>

            {/* Right Inspector Panel */}
            <Card className="xl:col-span-4 flex flex-col">
              <CardContent className="p-5 flex-1 flex flex-col">
                {current ? (
                  <div className="space-y-5 flex-1 flex flex-col">
                    {/* Breadcrumbs + Actions */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <nav
                          aria-label="Tag lineage"
                          className="flex flex-wrap items-center gap-1 text-[11px] font-mono"
                        >
                          <button
                            type="button"
                            onClick={() => setParam("selected", "")}
                            className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          >
                            All
                          </button>
                          {breadcrumbs.map((crumb, idx) => (
                            <span key={crumb.path} className="inline-flex items-center gap-1">
                              <ChevronRight className="size-3 text-muted-foreground/60" />
                              <button
                                type="button"
                                onClick={() => setParam("selected", crumb.path)}
                                className={cn(
                                  "transition-colors cursor-pointer",
                                  idx === breadcrumbs.length - 1
                                    ? "text-primary dark:text-indigo-300 font-semibold"
                                    : "text-muted-foreground hover:text-foreground",
                                )}
                              >
                                {crumb.label}
                              </button>
                            </span>
                          ))}
                        </nav>
                        <h2 className="text-lg font-semibold tracking-tight truncate">
                          {current.path.split("/").at(-1)}
                        </h2>
                        <p className="text-[11px] font-mono text-muted-foreground truncate">{current.path}</p>
                      </div>

                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="icon-sm" aria-label={`Actions for tag ${current.path}`}>
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            className="text-rose-600 dark:text-rose-400"
                            onSelect={() => void requestDelete(current, false)}
                          >
                            <Trash2 className="size-3.5" />
                            Delete tag & sub-tags
                          </DropdownMenuItem>
                          {currentChildren.length > 0 && (
                            <DropdownMenuItem onSelect={() => void requestDelete(current, true)}>
                              Delete grouping (keep sub-tags)
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    {/* Metrics */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-lg border border-border bg-muted/25 p-3">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Direct</p>
                        <p className="text-xl font-bold font-mono tabular-nums mt-1">{direct}</p>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/25 p-3">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Branch</p>
                        <p className="text-xl font-bold font-mono tabular-nums mt-1">{branchCount}</p>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/25 p-3">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Children</p>
                        <p className="text-xl font-bold font-mono tabular-nums mt-1">{currentChildren.length}</p>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() => {
                          setError(null);
                          setCreation({ name: "", parent: current.path });
                        }}
                      >
                        <Plus className="size-3.5" />
                        Add sub-tag
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/datasets?tag=${encodeURIComponent(current.path)}`}>
                          Browse datasets
                          <ArrowRight className="size-3.5" />
                        </Link>
                      </Button>
                    </div>

                    {/* Child Sub-Tags */}
                    <div className="space-y-2 pt-1 border-t border-border/70">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                          Child Sub-Tags ({currentChildren.length})
                        </p>
                      </div>
                      {currentChildren.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {currentChildren.map((child) => (
                            <button
                              key={child.path}
                              type="button"
                              onClick={() => setParam("selected", child.path)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/30 hover:bg-muted/70 px-2 py-1 text-xs font-mono transition-colors cursor-pointer"
                            >
                              <span>{child.path.split("/").at(-1)}</span>
                              <span className="text-[10px] text-muted-foreground">{counts.get(child.path) ?? 0}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Leaf tag — click <span className="font-medium text-foreground">Add sub-tag</span> or the{" "}
                          <span className="font-mono">+</span> button on the graph node to branch further.
                        </p>
                      )}
                    </div>

                    {/* Matching Datasets */}
                    <div className="space-y-2 pt-1 border-t border-border/70 flex-1">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                        Datasets in Branch ({matchingDatasets.length})
                      </p>
                      {matchingDatasets.length > 0 ? (
                        <ul className="space-y-1.5">
                          {matchingDatasets.slice(0, 6).map((dataset) => (
                            <li key={dataset.id}>
                              <Link
                                to={`/datasets/${encodeURIComponent(dataset.id)}`}
                                className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 hover:bg-muted/50 px-3 py-2 text-xs transition-colors"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <Database className="size-3.5 shrink-0 text-muted-foreground" />
                                  <span className="font-medium truncate">{dataset.name}</span>
                                </span>
                                <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                                  {dataset.rows_kept} rows
                                </span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">No datasets are tagged in this branch yet.</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5 flex-1 flex flex-col">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-primary dark:text-indigo-300">
                        <FolderTree className="size-4" />
                        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider">
                          Taxonomy Overview
                        </span>
                      </div>
                      <h2 className="text-base font-semibold">
                        {selected ? "This tag no longer exists" : "Interactive Tag Graph"}
                      </h2>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Click any node in the graph to inspect lineage, view matching datasets, collapse branches, or
                        add sub-tags inline.
                      </p>
                    </div>

                    {selected && (
                      <Button variant="outline" size="sm" className="w-fit" onClick={() => setParam("selected", "")}>
                        Clear selection
                      </Button>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-border bg-muted/25 p-3">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                          Total Tags
                        </p>
                        <p className="text-xl font-bold font-mono tabular-nums mt-1">{nodes.length}</p>
                      </div>
                      <div className="rounded-lg border border-border bg-muted/25 p-3">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                          Max Depth
                        </p>
                        <p className="text-xl font-bold font-mono tabular-nums mt-1">L{maxDepth}</p>
                      </div>
                    </div>

                    {rootBranches.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-border/70">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                          Root Branches
                        </p>
                        <div className="space-y-1.5">
                          {rootBranches.map((branch) => {
                            const subCount = Object.keys(branch.children).length;
                            return (
                              <button
                                key={branch.path}
                                type="button"
                                onClick={() => setParam("selected", branch.path)}
                                className="w-full flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 hover:bg-muted/50 px-3 py-2 text-left transition-colors cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold truncate">{branch.path}</p>
                                  <p className="text-[10px] font-mono text-muted-foreground">
                                    {subCount} direct sub-tag{subCount === 1 ? "" : "s"}
                                  </p>
                                </div>
                                <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                                  {counts.get(branch.path) ?? 0} datasets
                                </Badge>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {nodes.length === 0 && (
                      <div className="py-6 text-center space-y-2">
                        <Tag className="size-5 mx-auto text-muted-foreground/60" />
                        <p className="text-xs text-muted-foreground">Create your first root tag to start the tree.</p>
                      </div>
                    )}
                  </div>
                )}

                {error && !creation && !deletion && (
                  <p role="alert" className="mt-3 text-xs text-rose-600 dark:text-rose-400">
                    {error}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Create Tag Dialog */}
      <Dialog open={creation !== null} onOpenChange={(o) => !o && setCreation(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{creation?.parent ? "Add Sub-Tag" : "New Tag"}</DialogTitle>
            <DialogDescription>
              Parent: <code className="font-mono">{creation?.parent || "Top level"}</code>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-tag-name">Tag name</Label>
              <Input
                id="new-tag-name"
                autoFocus
                placeholder="e.g. reasoning"
                value={creation?.name ?? ""}
                onChange={(e) => setCreation((v) => v && { ...v, name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void create();
                }}
              />
              {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
            </div>

            <details className="rounded-md border border-border p-2.5 text-xs">
              <summary className="cursor-pointer font-medium select-none">Change parent tag</summary>
              <div className="pt-2">
                <TagPicker
                  tags={catalog.tags}
                  selected={creation?.parent ? [creation.parent] : []}
                  mode="parent"
                  onChange={(parent) => setCreation((v) => v && { ...v, parent })}
                />
              </div>
            </details>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setCreation(null)}>
              Cancel
            </Button>
            <Button loading={pending} onClick={() => void create()}>
              Create tag
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Tag AlertDialog */}
      <AlertDialog open={deletion !== null} onOpenChange={(o) => !o && setDeletion(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete tag "{deletion?.path}"?</AlertDialogTitle>
            <AlertDialogDescription>
              {Math.max(0, (deletion?.paths.length ?? 1) - 1)} sub-tag(s) and {deletion?.count ?? 0} dataset(s) are
              affected. Dataset snapshots remain intact.{" "}
              {deletion?.promote
                ? "Child tags will be promoted to this tag's parent."
                : "The tag and its sub-tags will be detached from datasets."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                void remove();
              }}
            >
              Delete tag
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function TagTree({
  nodes,
  selected,
  needle,
  counts,
  onSelect,
  onCreate,
  depth = 0,
}: {
  nodes: Record<string, TagNode>;
  selected: string;
  needle: string;
  counts: Map<string, number>;
  onSelect: (path: string) => void;
  onCreate: (path: string) => void;
  depth?: number;
}) {
  function matches(node: TagNode): boolean {
    return node.path.toLocaleLowerCase().includes(needle) || Object.values(node.children).some(matches);
  }
  return (
    <ul className={cn("space-y-0.5", depth > 0 && "ml-4 border-l border-border pl-2 mt-0.5")}>
      {Object.values(nodes)
        .filter(matches)
        .sort((a, b) => a.path.localeCompare(b.path))
        .map((node) => (
          <TagTreeNode
            key={node.path}
            node={node}
            selected={selected}
            needle={needle}
            counts={counts}
            onSelect={onSelect}
            onCreate={onCreate}
            depth={depth}
          />
        ))}
    </ul>
  );
}

function TagTreeNode({
  node,
  selected,
  needle,
  counts,
  onSelect,
  onCreate,
  depth,
}: {
  node: TagNode;
  selected: string;
  needle: string;
  counts: Map<string, number>;
  onSelect: (path: string) => void;
  onCreate: (path: string) => void;
  depth: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = Object.keys(node.children).length > 0;
  const open = !!needle || expanded;
  const active = selected === node.path;

  return (
    <li>
      <div
        className={cn(
          "group flex items-center gap-1 rounded-md px-1.5 py-1 text-xs transition-colors",
          active
            ? "bg-primary/10 dark:bg-indigo-500/20 text-primary dark:text-indigo-300 font-medium"
            : "hover:bg-muted/60",
        )}
      >
        {hasChildren ? (
          <button
            type="button"
            aria-label={`${open ? "Collapse" : "Expand"} ${node.path}`}
            onClick={() => setExpanded(!expanded)}
            className="flex size-5 items-center justify-center rounded hover:bg-muted text-muted-foreground cursor-pointer"
          >
            {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          </button>
        ) : (
          <span className="size-5 shrink-0" />
        )}
        <button
          type="button"
          onClick={() => onSelect(node.path)}
          className="flex-1 text-left truncate font-mono cursor-pointer"
        >
          {node.path.split("/").at(-1)}
        </button>
        <span className="font-mono text-[11px] text-muted-foreground px-1">{counts.get(node.path) ?? 0}</span>
        <button
          type="button"
          aria-label={`Add sub-tag to ${node.path}`}
          onClick={() => onCreate(node.path)}
          className="opacity-0 group-hover:opacity-100 focus:opacity-100 flex size-5 items-center justify-center rounded hover:bg-muted text-muted-foreground cursor-pointer"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      {hasChildren && open && (
        <TagTree
          nodes={node.children}
          selected={selected}
          needle={needle}
          counts={counts}
          onSelect={onSelect}
          onCreate={onCreate}
          depth={depth + 1}
        />
      )}
    </li>
  );
}
