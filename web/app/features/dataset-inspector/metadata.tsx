import { FlaskConical, Play, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useFetcher } from "react-router";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { MetricScoreBar } from "~/components/workbench/metric-score-bar";
import { StatusBadge } from "~/components/workbench/status-badge";
import { type DatasetActivity as DatasetActivityData, overviewApi } from "~/lib/overview-api";
import { flattenTags } from "../../catalog";
import type { Dataset, TagNode } from "../../catalog-types";
import { formatCount } from "../../shared/format";
import { formatCreated } from "./model";

type ActionData = { error: string } | { ok: true };

export function Summary({ dataset }: { dataset: Dataset }) {
  const percent = dataset.rows_loaded === 0 ? 0 : Math.round((dataset.rows_kept / dataset.rows_loaded) * 100);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground font-mono">
      <span>
        <strong className="text-foreground">{formatCount(dataset.rows_kept)}</strong> kept
      </span>
      <span>·</span>
      <span>{formatCount(dataset.rows_dropped)} dropped</span>
      <span>·</span>
      <span>{percent}% retained</span>
    </div>
  );
}

export function TagManager({ dataset, tags }: { dataset: Dataset; tags: Record<string, TagNode> }) {
  const fetcher = useFetcher<ActionData>();
  const available = flattenTags(tags)
    .map((node) => node.path)
    .filter((path) => !dataset.tags.includes(path));
  const error = fetcher.data !== undefined && "error" in fetcher.data ? fetcher.data.error : null;
  const busy = fetcher.state !== "idle";

  return (
    <section aria-labelledby="dataset-tags" className="space-y-2.5">
      <h3 id="dataset-tags" className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Tags
      </h3>
      {dataset.tags.length === 0 ? (
        <p className="text-xs text-muted-foreground">No tags assigned.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {dataset.tags.map((path) => (
            <Badge key={path} variant="secondary" className="gap-1 font-mono text-[11px] pr-1">
              {path}
              <fetcher.Form method="post" className="inline-flex">
                <input name="path" type="hidden" value={path} />
                <button
                  aria-label={`Remove ${path}`}
                  disabled={busy}
                  name="intent"
                  type="submit"
                  value="detach"
                  className="rounded hover:bg-muted-foreground/20 p-0.5 cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              </fetcher.Form>
            </Badge>
          ))}
        </div>
      )}

      {available.length > 0 && (
        <fetcher.Form className="flex items-center gap-1.5" method="post">
          <select
            aria-label="Tag to add"
            defaultValue={available[0]}
            key={available.join("|")}
            name="path"
            className="flex-1 h-8 rounded-md border border-input bg-background px-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring/40"
          >
            {available.map((path) => (
              <option key={path} value={path}>
                {path}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-2.5"
            disabled={busy}
            name="intent"
            type="submit"
            value="attach"
          >
            <Plus className="size-3" />
            Add
          </Button>
        </fetcher.Form>
      )}
      {error && (
        <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function Details({ dataset }: { dataset: Dataset }) {
  const rows: Array<[string, string | null]> = [
    ["Source", dataset.source_type],
    ["Repository", dataset.repo_id],
    ["Config", dataset.config],
    ["Split", dataset.split],
    ["Revision", dataset.revision],
    ["Commit", dataset.resolved_sha === null ? null : dataset.resolved_sha.slice(0, 12)],
    ["Segments", dataset.segment_keys.length === 0 ? null : dataset.segment_keys.join(", ")],
    ["Processor", dataset.processor_id],
    ["Created", formatCreated(dataset.created_at)],
  ];
  return (
    <section aria-labelledby="dataset-details" className="space-y-2.5">
      <h3 id="dataset-details" className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Metadata
      </h3>
      <dl className="divide-y divide-border/70 text-xs">
        {rows
          .filter((row): row is [string, string] => row[1] !== null && row[1] !== "")
          .map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 py-1.5">
              <dt className="text-muted-foreground shrink-0">{label}</dt>
              <dd className="font-mono text-right break-all text-foreground">{value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}

export function DatasetActivity({ datasetId }: { datasetId: string }) {
  const [data, setData] = useState<DatasetActivityData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    overviewApi
      .datasetActivity(datasetId)
      .then((res) => active && setData(res))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [datasetId]);

  if (error) return <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>;
  if (!data) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <FlaskConical className="size-3.5" />
            Evaluations ({data.evaluations.length})
          </h3>
        </div>
        {data.evaluations.length === 0 ? (
          <p className="text-xs text-muted-foreground">No evaluations yet for this dataset.</p>
        ) : (
          <div className="space-y-2">
            {data.evaluations.map((ev) => {
              const firstMetric = Object.entries(ev.headline?.means ?? {})[0];
              return (
                <Link
                  key={ev.id}
                  to={`/evaluations/${encodeURIComponent(ev.id)}`}
                  className="block rounded-lg border border-border p-2.5 hover:bg-muted/50 transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{ev.settings.name}</span>
                    <StatusBadge status={ev.state} className="text-[10px]" />
                  </div>
                  <p className="text-[11px] font-mono text-muted-foreground truncate">{ev.source_model}</p>
                  {firstMetric && <MetricScoreBar label={firstMetric[0]} value={firstMetric[1]} compact />}
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Play className="size-3.5" />
          Inference Runs ({data.inference_runs.length})
        </h3>
        {data.inference_runs.length === 0 ? (
          <p className="text-xs text-muted-foreground">No inference runs yet for this dataset.</p>
        ) : (
          <div className="space-y-2">
            {data.inference_runs.map((run) => (
              <Link
                key={run.id}
                to={`/inference/${encodeURIComponent(run.id)}`}
                className="block rounded-lg border border-border p-2.5 hover:bg-muted/50 transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{run.name}</span>
                  <StatusBadge status={run.state} className="text-[10px]" />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                  <span className="truncate">{run.model}</span>
                  <span>
                    {run.completed}/{run.total}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
