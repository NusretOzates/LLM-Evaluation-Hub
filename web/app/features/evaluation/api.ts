import type * as Schema from "../../api-schema";
import type { JsonValue } from "../../catalog-types";

export type Metric = Required<Schema.Metric>;

export type Definition = Omit<Required<Schema.Definition>, "method_config" | "metrics"> & {
  method_config: Record<string, JsonValue>;
  metrics: Metric[];
};

export type SavedDefinition = Definition & {
  id: string;
  created_at?: string;
  updated_at?: string;
};

export type EvaluationHeadline = {
  selected: number;
  scored: number;
  pending: number;
  failed: number;
  source_ineligible: number;
  coverage: number;
  means: Record<string, number | null>;
};

export type Evaluation = {
  id: string;
  source_inference_run_id: string;
  source_run_name: string;
  source_model: string;
  method_label: string;
  state: string;
  created_at: string;
  updated_at?: string;
  completed: number;
  total: number;
  error: string | null;
  settings: Definition;
  segment_keys: string[];
  headline: EvaluationHeadline;
  datasets: { dataset_id: string; name: string; rows_kept: number; tags: string[] }[];
};

export type SummaryGroup = {
  name: string | null;
  selected: number;
  scored: number;
  pending: number;
  failed: number;
  source_ineligible: number;
  coverage: number;
  means: Record<string, number | null>;
};

export type Summary = {
  groups: SummaryGroup[];
  partial: boolean;
};

export type Result = {
  dataset_id: string;
  ordinal: number;
  source_index: number;
  segments: Record<string, string>;
  status: string | null;
  stage: string | null;
  result: JsonValue;
  scores: Record<string, number> | null;
  evidence: JsonValue;
  error: string | null;
  elapsed_ms: number | null;
  attempts: number | null;
  usage: JsonValue;
};

export type EvaluationMethodInfo = {
  id: string;
  version: number;
  label: string;
  default_scoring: string;
  resource: string;
};

export type RowInputDetail = {
  available: boolean;
  example: {
    conversation?: Array<Record<string, unknown>>;
    tools?: Array<Record<string, unknown>>;
    expected_output?: JsonValue;
    extras?: Record<string, JsonValue>;
    segments?: Record<string, string>;
  } | null;
  response: {
    status?: string;
    content?: string | null;
    parsed?: JsonValue;
    tool_calls?: JsonValue;
    finish_reason?: string | null;
    latency_ms?: number | null;
    usage?: JsonValue;
    error?: string | null;
    validation_errors?: string[];
  } | null;
  processed_response: JsonValue;
  preprocess_error: string | null;
};

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const detail = typeof body === "object" && body !== null && "detail" in body ? body.detail : null;
    const message =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail
              .map((item) =>
                typeof item === "object" && item !== null && "msg" in item ? String(item.msg) : "Invalid value",
              )
              .join("; ")
          : "Request failed";
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const post = <T>(path: string, body: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body) });

export const put = <T>(path: string, body: unknown) => request<T>(path, { method: "PUT", body: JSON.stringify(body) });

export const del = (path: string) => request<void>(path, { method: "DELETE" });
