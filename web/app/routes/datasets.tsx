import { Database, Filter, Plus, Search, X } from "lucide-react";
import { Link, useRouteLoaderData, useSearchParams } from "react-router";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Progress } from "~/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { EmptyStateCard } from "~/components/workbench/empty-state";
import { PageHeader } from "~/components/workbench/page-header";
import { CatalogError, type Dataset, flattenTags } from "../catalog";
import type { clientLoader as rootLoader } from "../root";
import { filterDatasets, parseCatalogFilters } from "../shared/catalog-view";
import { DatasetMenu } from "../shared/dataset-menu";
import { CatalogAlert } from "../shared/feedback";
import { formatCount } from "../shared/format";
import { TagPicker, toggleTagPath } from "../shared/tag-picker";
import type { Route } from "./+types/datasets";

export function meta() {
  return [{ title: "Datasets · Eval Hub" }];
}

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const tag = new URL(request.url).searchParams.get("tag");
  return { tag };
}

export default function Datasets() {
  const [params, setParams] = useSearchParams();
  const catalog = useRouteLoaderData<typeof rootLoader>("root");
  if (catalog === undefined) throw new CatalogError("The catalog could not be loaded.", 500);

  const { query, tags } = parseCatalogFilters(params);
  const available = new Set(flattenTags(catalog.tags).map((node) => node.path));
  const datasets = filterDatasets(catalog.datasets, { query, tags }, available);

  function updateTags(next: string[]) {
    const updated = new URLSearchParams(params);
    updated.delete("tag");
    for (const tag of next) updated.append("tag", tag);
    setParams(updated);
  }

  function clearFilters() {
    const updated = new URLSearchParams(params);
    updated.delete("q");
    updated.delete("tag");
    setParams(updated);
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        title="Datasets"
        count={datasets.length}
        description="Immutable Parquet conversation snapshots ready for inference and evaluation."
        actions={
          <Button asChild size="sm">
            <Link to="/imports/new">
              <Plus className="size-3.5" />
              Import dataset
            </Link>
          </Button>
        }
      />

      <div className="flex-1 p-6 space-y-4 max-w-[1440px] w-full mx-auto">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-60 max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              aria-label="Search datasets"
              value={query}
              onChange={(e) => {
                const updated = new URLSearchParams(params);
                if (e.target.value) updated.set("q", e.target.value);
                else updated.delete("q");
                setParams(updated, { replace: true });
              }}
              placeholder="Search datasets, repos, segments..."
              className="pl-8 h-9 text-xs"
            />
          </div>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 gap-1.5">
                <Filter className="size-3.5" />
                Tags
                {tags.length > 0 && (
                  <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[10px] font-mono">
                    {tags.length}
                  </Badge>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-3">
              <p className="text-xs font-semibold mb-2">Filter by tags (match all)</p>
              <TagPicker
                tags={catalog.tags}
                selected={tags}
                onChange={(path) => updateTags(toggleTagPath(tags, path))}
              />
            </PopoverContent>
          </Popover>

          {(tags.length > 0 || query) && (
            <Button variant="ghost" size="sm" className="h-9 text-xs" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {tags.map((tag) => (
              <Badge
                key={tag}
                variant={available.has(tag) ? "secondary" : "destructive"}
                className="gap-1 font-mono text-[11px]"
              >
                {tag}
                <button
                  type="button"
                  aria-label={`Remove tag filter ${tag}`}
                  className="hover:opacity-70 cursor-pointer"
                  onClick={() => updateTags(tags.filter((item) => item !== tag))}
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}

        {datasets.length === 0 ? (
          catalog.datasets.length === 0 && !query && tags.length === 0 ? (
            <EmptyStateCard
              icon={Database}
              title="No datasets yet"
              description="Import a Hugging Face dataset split through a Python processor or register one from Python."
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
            <EmptyStateCard
              icon={Database}
              title="No matching datasets"
              description="Try clearing or adjusting your search query and tag filters."
              action={
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          )
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dataset</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="text-right">Rows</TableHead>
                  <TableHead className="w-32">Retention</TableHead>
                  <TableHead>Segments</TableHead>
                  <TableHead>Tags</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {datasets.map((dataset) => {
                  const percent =
                    dataset.rows_loaded === 0 ? 0 : Math.round((dataset.rows_kept / dataset.rows_loaded) * 100);
                  return (
                    <TableRow key={dataset.id}>
                      <TableCell>
                        <Link
                          to={`/datasets/${encodeURIComponent(dataset.id)}`}
                          className="font-semibold text-foreground hover:text-primary transition-colors"
                        >
                          {dataset.name}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate max-w-56">
                            {dataset.repo_id ?? dataset.source_type}
                          </p>
                          <p className="text-[11px] font-mono text-muted-foreground truncate max-w-56">
                            {sourceDetail(dataset)}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {formatCount(dataset.rows_kept)}
                      </TableCell>
                      <TableCell>
                        <div
                          className="flex items-center gap-2"
                          title={`${dataset.rows_kept} of ${dataset.rows_loaded} loaded rows kept`}
                        >
                          <Progress value={percent} className="h-1.5 flex-1" />
                          <span className="font-mono text-[11px] text-muted-foreground w-8 text-right">{percent}%</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <ChipList values={dataset.segment_keys} />
                      </TableCell>
                      <TableCell>
                        <ChipList values={dataset.tags} variant="secondary" />
                      </TableCell>
                      <TableCell className="text-right">
                        <DatasetMenu dataset={dataset} />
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
  );
}

function ChipList({ values, variant = "outline" }: { values: string[]; variant?: "outline" | "secondary" }) {
  if (!values.length) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {values.slice(0, 2).map((val) => (
        <Badge key={val} variant={variant} className="font-mono text-[10px]">
          {val}
        </Badge>
      ))}
      {values.length > 2 && (
        <Badge variant="muted" className="font-mono text-[10px]">
          +{values.length - 2}
        </Badge>
      )}
    </div>
  );
}

function sourceDetail(dataset: Dataset): string {
  const parts = [
    dataset.split === null ? null : `${dataset.split}`,
    dataset.config === null ? null : dataset.config,
    dataset.revision === null ? null : `@${dataset.revision}`,
  ].filter((part): part is string => part !== null && part !== "");
  return parts.length === 0 ? dataset.source_type : parts.join(" · ");
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader title="Datasets" />
      <div className="p-6">
        <CatalogAlert error={error} />
      </div>
    </div>
  );
}
