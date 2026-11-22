import type { JsonValue } from "~/catalog-types";
import { type Evaluation, type Metric, post, request } from "~/features/evaluation/api";
import type { Run } from "~/features/inference/api";

export type ActiveJob = {
  kind: "import" | "inference" | "evaluation";
  id: string;
  name: string;
  state: string;
  completed: number;
  total: number | null;
  created_at: string;
  href: string;
};

export type OverviewData = {
  counts: {
    datasets: number;
    trash: number;
    connections: number;
    inference_runs: number;
    evaluations: number;
    definitions: number;
    imports: number;
  };
  active_jobs: ActiveJob[];
  recent_evaluations: Evaluation[];
  recent_inference_runs: Run[];
};

export type CompareRunDescriptor = {
  id: string;
  name: string;
  state: string;
  method_id: string;
  method_label: string;
  source_inference_run_id: string;
  source_run_name: string;
  source_model: string;
  created_at: string;
  datasets: { dataset_id: string; name: string; rows_kept: number; tags: string[] }[];
  metrics: Metric[];
};

export type CompareCell = {
  selected: number;
  scored: number;
  pending: number;
  failed: number;
  source_ineligible: number;
  coverage: number;
  means: Record<string, number | null>;
};

export type CompareResult = {
  runs: CompareRunDescriptor[];
  metrics: Metric[];
  shared_datasets: { dataset_id: string; name: string }[];
  all_datasets: { dataset_id: string; name: string }[];
  all_tags: string[];
  segment_keys: string[];
  groups: { key: string | null; cells: Record<string, CompareCell> }[];
};

export type CompareRowOutcome = {
  status: string;
  scores: Record<string, number> | null;
  result: JsonValue;
  evidence: JsonValue;
  error: string | null;
};

export type CompareRowsPage = {
  dataset_id: string;
  total: number;
  offset: number;
  limit: number;
  rows: {
    ordinal: number;
    source_index: number;
    segments: Record<string, string>;
    outcomes: Record<string, CompareRowOutcome>;
  }[];
};

export type DatasetActivity = {
  dataset_id: string;
  inference_runs: Run[];
  evaluations: Evaluation[];
};

export const overviewApi = {
  overview: () => request<OverviewData>("/overview"),
  compare: (payload: {
    evaluation_ids: string[];
    group_by: "overall" | "dataset" | "tag" | "segment";
    segment_key?: string | null;
    dataset_ids?: string[];
    tag_paths?: string[];
  }) => post<CompareResult>("/evaluations/compare", payload),
  compareRows: (params: {
    evaluation_ids: string[];
    dataset_id: string;
    offset?: number;
    limit?: number;
    disagreements_only?: boolean;
  }) => {
    const query = new URLSearchParams();
    for (const id of params.evaluation_ids) query.append("evaluation_ids", id);
    query.set("dataset_id", params.dataset_id);
    query.set("offset", String(params.offset ?? 0));
    query.set("limit", String(params.limit ?? 25));
    if (params.disagreements_only) query.set("disagreements_only", "true");
    return request<CompareRowsPage>(`/evaluations/compare/rows?${query}`);
  },
  datasetActivity: (datasetId: string) =>
    request<DatasetActivity>(`/dataset-ids/${encodeURIComponent(datasetId)}/activity`),
};
