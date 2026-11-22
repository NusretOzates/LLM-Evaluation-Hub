import { ArrowLeft, ArrowRight, LoaderCircle, Play, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useRouteLoaderData } from "react-router";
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
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { JsonCodeBlock } from "~/components/workbench/json-block";
import { PageHeader } from "~/components/workbench/page-header";
import { StatusBadge } from "~/components/workbench/status-badge";
import { WizardShell } from "~/components/workbench/wizard-shell";
import { cn } from "~/lib/utils";
import { CatalogError, listDatasets } from "../../catalog";
import type { clientLoader as rootLoader } from "../../root";
import { CatalogAlert } from "../../shared/feedback";
import { OutputEditor } from "../../shared/output-editor";
import { PythonEditor } from "../../shared/python-editor";
import { TagPicker, toggleTagPath } from "../../shared/tag-picker";
import { defaultOutput, type Output } from "../inference/api";
import type { Route } from "./+types/new";
import type { DatasetPreview, ImportLimits, SourceCoordinates, SourceSample } from "./contracts";
import { getImport, getImportSources, loadSourceSample, runDatasetPreview, submitImport } from "./transport";

const STEPS = ["Details", "Source & Sample", "Processor & Preview", "Review"] as const;
const RESERVED_SEGMENT_KEYS = ["source_index", "conversation", "tools", "expected_output", "extras"];
const TEMPLATE = templateFor([], ["text", "label"]);

type Draft = {
  name: string;
  tags: string[];
  source: SourceCoordinates;
  row_limit: number;
  segment_keys: string[];
  code: string;
  output_format: Output;
};

const initialDraft: Draft = {
  name: "",
  tags: [],
  source: { kind: "hf_dataset", repo_id: "", config: null, split: "train", revision: "main" },
  row_limit: 10000,
  segment_keys: [],
  code: TEMPLATE,
  output_format: defaultOutput,
};

export function meta() {
  return [{ title: "Import Dataset · Eval Hub" }];
}

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const retry = new URL(request.url).searchParams.get("retry");
  const [sources, retryJob] = await Promise.all([
    getImportSources(request.signal),
    retry === null ? Promise.resolve(null) : getImport(retry, request.signal),
  ]);
  return { retryJob, sources };
}

export default function NewDatasetImport({ loaderData }: Route.ComponentProps) {
  const catalog = useRouteLoaderData<typeof rootLoader>("root");
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [furthestStep, setFurthestStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [outputValid, setOutputValid] = useState(true);
  const [codeEdited, setCodeEdited] = useState(false);
  const [replacement, setReplacement] = useState<
    { kind: "columns"; columns: string[] } | { kind: "template"; mode: "none" | "source" | "json" } | null
  >(null);
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [sample, setSample] = useState<SourceSample | null>(null);
  const [preview, setPreview] = useState<DatasetPreview | null>(null);
  const [selectedRow, setSelectedRow] = useState(0);

  const [loadingSample, setLoadingSample] = useState(false);
  const [runningPreview, setRunningPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkingName, setCheckingName] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const nameInput = useRef<HTMLInputElement>(null);
  const sampleRequest = useRef(0);
  const previewRequest = useRef(0);
  const nameCheck = useRef<AbortController | null>(null);
  const sampleAbort = useRef<AbortController | null>(null);
  const previewAbort = useRef<AbortController | null>(null);
  const idempotencyKey = useRef<string | null>(null);
  const idempotencyPayload = useRef<string | null>(null);

  useEffect(
    () => () => {
      sampleRequest.current += 1;
      previewRequest.current += 1;
      nameCheck.current?.abort();
      sampleAbort.current?.abort();
      previewAbort.current?.abort();
    },
    [],
  );

  useEffect(() => {
    const retry = loaderData.retryJob;
    if (retry === null) return;
    setDraft({
      name: retry.name,
      tags: [...retry.spec.tags],
      source: { ...retry.spec.source },
      row_limit: retry.spec.row_limit,
      segment_keys: [...retry.spec.segment_keys],
      code: retry.spec.source_code,
      output_format: retry.spec.output_format,
    });
    setSample(null);
    setPreview(null);
    setCodeEdited(true);
    setSelectedColumns([]);
  }, [loaderData.retryJob]);

  useEffect(() => {
    setDraft((current) =>
      current.row_limit > loaderData.sources.limits.max_rows
        ? { ...current, row_limit: loaderData.sources.limits.max_rows }
        : current,
    );
  }, [loaderData.sources.limits.max_rows]);

  if (catalog === undefined) throw new CatalogError("The catalog could not be loaded.", 500);

  const limits: ImportLimits = loaderData.sources.limits;
  const sourceBytes = new TextEncoder().encode(draft.code).byteLength;
  const livePreview =
    preview?.valid && preview.id !== null && preview.rows_kept > 0 && Date.parse(preview.expires_at) > Date.now();
  const diagnosticLine = preview?.rows.find((row) => row.status === "failed")?.error?.line ?? null;

  function invalidatePreview() {
    previewRequest.current += 1;
    previewAbort.current?.abort();
    previewAbort.current = null;
    setRunningPreview(false);
    setPreview(null);
  }
  function invalidateSource() {
    sampleRequest.current += 1;
    sampleAbort.current?.abort();
    sampleAbort.current = null;
    setLoadingSample(false);
    setSample(null);
    invalidatePreview();
    setError(null);
  }
  const updateSource = (change: Partial<SourceCoordinates>) => {
    setDraft((current) => ({ ...current, source: { ...current.source, ...change } }));
    setSelectedColumns([]);
    invalidateSource();
  };
  const updateCode = (code: string) => {
    invalidatePreview();
    setDraft((current) => ({ ...current, code }));
    setCodeEdited(true);
  };
  const toggleColumn = (key: string) => {
    const selected = selectedColumns.includes(key)
      ? selectedColumns.filter((column) => column !== key)
      : [...selectedColumns, key];
    if (codeEdited) {
      setReplacement({ kind: "columns", columns: selected });
      return;
    }
    setSelectedColumns(selected);
  };

  function confirmReplacement() {
    if (!replacement) return;
    const columns = sample?.columns.map((column) => column.name) ?? [];
    if (replacement.kind === "columns") {
      setSelectedColumns(replacement.columns);
      setDraft((current) => ({ ...current, code: templateFor(replacement.columns, columns) }));
    } else {
      setDraft((current) => ({ ...current, code: templateFor(selectedColumns, columns, replacement.mode) }));
    }
    setCodeEdited(true);
    invalidatePreview();
    setReplacement(null);
  }

  async function loadSample() {
    invalidateSource();
    const requestId = sampleRequest.current;
    const controller = new AbortController();
    sampleAbort.current = controller;
    setLoadingSample(true);
    setError(null);
    try {
      const source = {
        ...draft.source,
        repo_id: draft.source.repo_id.trim(),
        config: draft.source.config?.trim() || null,
        split: draft.source.split.trim(),
        revision: draft.source.revision.trim(),
      };
      const result = await loadSourceSample(source, draft.row_limit, controller.signal);
      if (requestId !== sampleRequest.current) return;
      setDraft((current) => ({ ...current, source }));
      setSample(result);
      setSelectedRow(0);
      toast.success(`Loaded ${result.rows.length} sample rows`);
    } catch (cause) {
      if (requestId === sampleRequest.current) setError(message(cause));
    } finally {
      if (requestId === sampleRequest.current) {
        sampleAbort.current = null;
        setLoadingSample(false);
      }
    }
  }

  async function runPreview() {
    invalidatePreview();
    const requestId = previewRequest.current;
    if (!sample || Date.parse(sample.expires_at) <= Date.now()) {
      setSample(null);
      setPreview(null);
      setError("The source sample expired. Load it again before previewing.");
      return;
    }
    const controller = new AbortController();
    previewAbort.current = controller;
    setRunningPreview(true);
    setError(null);
    try {
      const result = await runDatasetPreview(sample.id, draft.code, controller.signal);
      if (requestId !== previewRequest.current) return;
      setPreview(result);
      const kept = result.rows.find((row) => row.status === "kept");
      setDraft((current) => ({ ...current, segment_keys: Object.keys(kept?.example?.segments ?? {}) }));
      setSelectedRow(0);
    } catch (cause) {
      if (requestId === previewRequest.current) {
        setError(message(cause));
        setPreview(null);
      }
    } finally {
      if (requestId === previewRequest.current) {
        previewAbort.current = null;
        setRunningPreview(false);
      }
    }
  }

  async function submit() {
    const name = draft.name.trim();
    if (!name) {
      setStep(0);
      setNameError("Enter a dataset name.");
      return;
    }
    if (!livePreview || preview?.id === null || preview === null || Date.parse(preview.expires_at) <= Date.now()) {
      setStep(2);
      setError("Run a fresh, valid preview before importing.");
      return;
    }
    if (!outputValid) return;
    const payload = JSON.stringify({
      preview_id: preview.id,
      name,
      tags: draft.tags,
      output_format: draft.output_format,
    });
    const replay = idempotencyPayload.current === payload && idempotencyKey.current !== null;
    setSubmitting(true);
    setError(null);
    try {
      if (!replay) {
        const latest = await listDatasets(null);
        if (latest.some((dataset) => dataset.name === name)) {
          setStep(0);
          setNameError("A dataset with this name already exists.");
          nameInput.current?.focus();
          return;
        }
      }
      const key = (replay ? idempotencyKey.current : null) ?? crypto.randomUUID();
      idempotencyPayload.current = payload;
      idempotencyKey.current = key;
      const job = await submitImport(preview.id, name, draft.tags, key, draft.output_format);
      toast.success(`Import job started for "${name}"`);
      navigate(`/imports/${encodeURIComponent(job.id)}`);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setSubmitting(false);
    }
  }

  async function continueStep() {
    setError(null);
    setNameError(null);
    if (step === 0) {
      const name = draft.name.trim();
      if (name === "") {
        setNameError("Enter a dataset name.");
        nameInput.current?.focus();
        return;
      }
      if (nameCheck.current !== null) return;
      const controller = new AbortController();
      nameCheck.current = controller;
      setCheckingName(true);
      try {
        const latest = await listDatasets(null, controller.signal);
        if (controller.signal.aborted || nameCheck.current !== controller) return;
        if (latest.some((dataset) => dataset.name === name)) {
          setNameError("A dataset with this name already exists.");
          nameInput.current?.focus();
          return;
        }
        setFurthestStep((current) => Math.max(current, 1));
        setStep(1);
      } catch (cause) {
        if (!controller.signal.aborted && nameCheck.current === controller) setError(message(cause));
      } finally {
        if (nameCheck.current === controller) {
          nameCheck.current = null;
          setCheckingName(false);
        }
      }
      return;
    }
    if (step === 1 && (sample === null || Date.parse(sample.expires_at) <= Date.now())) {
      setError("Load a source sample before continuing.");
      return;
    }
    if (step === 2 && !livePreview) {
      setError("Run a fresh, valid preview before continuing.");
      return;
    }
    if (step === 1 && !codeEdited) {
      const columns = sample?.columns.map((column) => column.name) ?? [];
      setDraft((current) => ({ ...current, code: templateFor(selectedColumns, columns) }));
      setCodeEdited(true);
    }
    setFurthestStep((current) => Math.max(current, Math.min(3, step + 1)));
    setStep((current) => Math.min(3, current + 1));
  }

  function applyTemplate(toolsMode: "none" | "source" | "json") {
    if (codeEdited) {
      setReplacement({ kind: "template", mode: toolsMode });
      return;
    }
    const columns = sample?.columns.map((column) => column.name) ?? [];
    setDraft((current) => ({ ...current, code: templateFor(selectedColumns, columns, toolsMode) }));
    setCodeEdited(true);
    invalidatePreview();
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        breadcrumbs={[{ label: "Datasets", to: "/datasets" }, { label: "Import dataset" }]}
        title="Import Dataset"
        description="Snapshot a Hugging Face dataset split through an isolated Python processor into Parquet."
      />

      <WizardShell
        steps={STEPS}
        currentStep={step}
        furthestStep={furthestStep}
        onStepClick={(index) => {
          if (checkingName || index > furthestStep || (index >= 2 && !sample) || (index === 3 && !livePreview)) return;
          setStep(index);
        }}
        error={error}
        maxWidth={step === 2 ? "max-w-7xl" : "max-w-4xl"}
        footer={
          <>
            <Button
              variant="outline"
              disabled={step === 0 || submitting || runningPreview || loadingSample}
              onClick={() => {
                setError(null);
                setStep((current) => current - 1);
              }}
            >
              <ArrowLeft className="size-3.5" />
              Back
            </Button>
            <div className="flex items-center gap-2">
              {step === 2 && (
                <Button
                  variant={livePreview ? "outline" : "default"}
                  loading={runningPreview}
                  disabled={sample === null || sourceBytes > limits.max_source_bytes}
                  onClick={() => void runPreview()}
                >
                  <Play className="size-3.5" />
                  Run preview
                </Button>
              )}
              {step < 3 ? (
                <Button
                  disabled={checkingName || (step === 1 && sample === null) || (step === 2 && !livePreview)}
                  onClick={() => void continueStep()}
                >
                  {step === 2 ? "Continue to review" : "Continue"}
                  <ArrowRight className="size-3.5" />
                </Button>
              ) : (
                <Button loading={submitting} disabled={!livePreview || !outputValid} onClick={() => void submit()}>
                  Import dataset
                </Button>
              )}
            </div>
          </>
        }
      >
        {step === 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Dataset Details</CardTitle>
              <CardDescription>Choose a unique catalog name and optional taxonomy tags.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-1.5 max-w-md">
                <Label htmlFor="dataset-name">Dataset name</Label>
                <Input
                  id="dataset-name"
                  ref={nameInput}
                  autoComplete="off"
                  autoFocus
                  aria-invalid={nameError ? true : undefined}
                  placeholder="turkish-support-cases"
                  value={draft.name}
                  onChange={(event) => {
                    nameCheck.current?.abort();
                    nameCheck.current = null;
                    setCheckingName(false);
                    setDraft({ ...draft, name: event.target.value });
                    setNameError(null);
                  }}
                />
                {nameError && <p className="text-xs text-rose-600 dark:text-rose-400">{nameError}</p>}
              </div>

              <div className="space-y-2 max-w-lg">
                <Label>Catalog tags (optional)</Label>
                <p className="text-xs text-muted-foreground">
                  Tags classify the whole dataset. Per-example segments are mapped in the next step.
                </p>
                <TagPicker
                  tags={catalog.tags}
                  selected={draft.tags}
                  onChange={(path) => setDraft((current) => ({ ...current, tags: toggleTagPath(current.tags, path) }))}
                />
                {draft.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {draft.tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="gap-1 font-mono text-xs">
                        {tag}
                        <button
                          type="button"
                          aria-label={`Remove ${tag}`}
                          className="hover:text-destructive cursor-pointer"
                          onClick={() => {
                            idempotencyKey.current = null;
                            setDraft({ ...draft, tags: draft.tags.filter((item) => item !== tag) });
                          }}
                        >
                          <X className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Hugging Face Source & Sample</CardTitle>
              <CardDescription>Load the first sample rows to inspect columns and pin the commit SHA.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="hf-repo">Dataset repository</Label>
                  <Input
                    id="hf-repo"
                    autoComplete="off"
                    className="font-mono text-xs"
                    placeholder="organization/dataset"
                    value={draft.source.repo_id}
                    onChange={(event) => updateSource({ repo_id: event.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="hf-split">Split</Label>
                  <Input
                    id="hf-split"
                    className="font-mono text-xs"
                    value={draft.source.split}
                    onChange={(event) => updateSource({ split: event.target.value })}
                  />
                </div>
              </div>

              <details className="rounded-lg border border-border bg-muted/20 p-3">
                <summary className="cursor-pointer text-xs font-medium select-none">
                  Advanced settings · {draft.source.config || "default config"} · @{draft.source.revision} ·{" "}
                  {draft.row_limit.toLocaleString()} max rows
                </summary>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Config (optional)</Label>
                    <Input
                      className="font-mono text-xs"
                      placeholder="default"
                      value={draft.source.config ?? ""}
                      onChange={(event) => updateSource({ config: event.target.value || null })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Revision</Label>
                    <Input
                      className="font-mono text-xs"
                      value={draft.source.revision}
                      onChange={(event) => updateSource({ revision: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Row limit (1–{limits.max_rows.toLocaleString()})</Label>
                    <Input
                      type="number"
                      min={1}
                      max={limits.max_rows}
                      className="font-mono text-xs"
                      value={draft.row_limit}
                      onChange={(event) => {
                        setDraft((current) => ({ ...current, row_limit: Number(event.target.value) }));
                        invalidateSource();
                      }}
                    />
                  </div>
                </div>
              </details>

              <Button
                variant="outline"
                disabled={
                  loadingSample ||
                  !draft.source.repo_id.trim() ||
                  !draft.source.split.trim() ||
                  !draft.source.revision.trim()
                }
                onClick={() => void loadSample()}
              >
                {loadingSample ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="size-3.5" />
                )}
                Load sample
              </Button>

              {sample && (
                <div className="space-y-4 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      Loaded <strong>{sample.rows.length}</strong> sample rows · SHA{" "}
                      <code className="font-mono text-primary">{sample.resolved_sha.slice(0, 12)}</code>
                    </span>
                    <span className="text-muted-foreground">
                      Expires {new Date(sample.expires_at).toLocaleTimeString()}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <Label>Use source columns as per-row segments</Label>
                    <div className="flex flex-wrap gap-2">
                      {sample.columns.map((col) => {
                        const valid =
                          /^[A-Za-z_][A-Za-z0-9_]*$/.test(col.name) && !RESERVED_SEGMENT_KEYS.includes(col.name);
                        const checked = selectedColumns.includes(col.name);
                        return (
                          <label
                            key={col.name}
                            className={cn(
                              "inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors",
                              valid ? "cursor-pointer hover:bg-muted/50" : "opacity-50 cursor-not-allowed",
                              checked && "border-primary bg-primary/8",
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              disabled={!valid}
                              onCheckedChange={() => toggleColumn(col.name)}
                            />
                            <code className="font-mono">{col.name}</code>
                            <span className="text-[10px] text-muted-foreground">{col.types.join(" | ")}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <SampleViewer rows={sample.rows} selected={selectedRow} select={setSelectedRow} />
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {step === 2 && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Left: Python Processor */}
            <Card className="flex flex-col">
              <CardHeader className="pb-2 flex-row items-center justify-between space-y-0 gap-2 flex-wrap">
                <div>
                  <CardTitle>Python Processor</CardTitle>
                  <CardDescription>
                    Map each source <code>row</code> dict to conversation, tools, expected_output, extras, and segments.
                  </CardDescription>
                </div>
                <Select onValueChange={(v) => applyTemplate(v as "none" | "source" | "json")}>
                  <SelectTrigger className="w-44 h-8 text-xs">
                    <SelectValue placeholder="Starter template…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No tools template</SelectItem>
                    <SelectItem value="source">Tools as list</SelectItem>
                    <SelectItem value="json">Tools as JSON text</SelectItem>
                  </SelectContent>
                </Select>
              </CardHeader>
              <CardContent className="space-y-2 flex-1">
                <div className="rounded-lg border border-border overflow-hidden">
                  <PythonEditor diagnosticLine={diagnosticLine} onChange={updateCode} value={draft.code} />
                </div>
                <p className="text-[11px] font-mono text-muted-foreground">
                  {sourceBytes.toLocaleString()} / {limits.max_source_bytes.toLocaleString()} bytes · Return{" "}
                  <code>None</code> to skip a row.
                </p>
              </CardContent>
            </Card>

            {/* Right: Raw Source vs Preview Output */}
            <Card className="flex flex-col">
              <CardContent className="p-4 flex-1">
                <Tabs defaultValue={preview ? "preview" : "source"} key={preview ? "has-preview" : "no-preview"}>
                  <TabsList>
                    <TabsTrigger value="source">Raw Sample ({sample?.rows.length ?? 0})</TabsTrigger>
                    <TabsTrigger value="preview">
                      Normalized Preview {preview ? `(${preview.rows_kept} kept)` : ""}
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="source" className="pt-2">
                    <SampleViewer rows={sample?.rows ?? []} selected={selectedRow} select={setSelectedRow} />
                  </TabsContent>

                  <TabsContent value="preview" className="pt-2 space-y-3">
                    {!preview ? (
                      <p className="text-xs text-muted-foreground py-8 text-center">
                        Click <strong>Run preview</strong> in the footer to validate your processor against the sample.
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                          <Badge variant="success">{preview.rows_kept} kept</Badge>
                          <Badge variant="muted">{preview.rows_dropped} skipped</Badge>
                          {preview.rows.filter((r) => r.status === "failed").length > 0 && (
                            <Badge variant="destructive">
                              {preview.rows.filter((r) => r.status === "failed").length} failed
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {preview.rows.map((row, idx) => (
                            <button
                              key={row.source_index}
                              type="button"
                              onClick={() => setSelectedRow(idx)}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-mono transition-colors cursor-pointer",
                                selectedRow === idx
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-border hover:bg-muted/50",
                              )}
                            >
                              <span>#{row.source_index + 1}</span>
                              <StatusBadge status={row.status} className="text-[10px] py-0 px-1.5" />
                            </button>
                          ))}
                        </div>
                        {(() => {
                          const cur = preview.rows[selectedRow];
                          if (!cur) return null;
                          if (cur.status === "failed") {
                            return (
                              <div
                                role="alert"
                                className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200"
                              >
                                {cur.error?.message}
                                {cur.error?.line ? ` (line ${cur.error.line})` : ""}
                              </div>
                            );
                          }
                          if (cur.status === "skipped") {
                            return (
                              <p className="text-xs text-muted-foreground italic">Processor returned None (skipped).</p>
                            );
                          }
                          return (
                            <JsonCodeBlock
                              title={`Normalized Row #${cur.source_index + 1}`}
                              value={cur.example}
                              maxHeight="max-h-96"
                            />
                          );
                        })()}
                      </>
                    )}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Default Model Output Format</CardTitle>
                <CardDescription>
                  Sets the default response mode when running inference on this dataset (editable anytime later).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <OutputEditor
                  value={draft.output_format}
                  onChange={(output_format) => setDraft((current) => ({ ...current, output_format }))}
                  onValidityChange={setOutputValid}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Import Summary</CardTitle>
                <CardDescription>
                  If any source row fails during the full import, nothing partial is published.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 rounded-lg border border-border bg-muted/25 p-4 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Dataset Name</dt>
                    <dd className="font-semibold mt-0.5">{draft.name.trim()}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Repository</dt>
                    <dd className="font-mono mt-0.5 truncate">{draft.source.repo_id}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Split / Revision</dt>
                    <dd className="font-mono mt-0.5">
                      {draft.source.split} @ {sample?.resolved_sha.slice(0, 10)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Segments</dt>
                    <dd className="font-mono mt-0.5">{draft.segment_keys.join(", ") || "None"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Tags</dt>
                    <dd className="font-mono mt-0.5">{draft.tags.join(", ") || "None"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Row Limit</dt>
                    <dd className="font-mono mt-0.5">{draft.row_limit.toLocaleString()}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>
          </div>
        )}
      </WizardShell>

      <AlertDialog open={replacement !== null} onOpenChange={(open) => !open && setReplacement(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace processor code?</AlertDialogTitle>
            <AlertDialogDescription>
              Applying a template or changing auto-generated segment columns replaces your current processor code and
              clears its preview.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmReplacement}>Replace code</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SampleViewer({
  rows,
  selected,
  select,
}: {
  rows: Array<Record<string, unknown>>;
  selected: number;
  select: (index: number) => void;
}) {
  if (!rows.length) return <p className="text-xs text-muted-foreground">No sample rows loaded.</p>;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5">
        {rows.map((_, idx) => (
          <Button
            key={idx}
            size="sm"
            variant={selected === idx ? "default" : "outline"}
            className="h-7 px-2.5 text-xs font-mono"
            onClick={() => select(idx)}
          >
            Row {idx + 1}
          </Button>
        ))}
      </div>
      <JsonCodeBlock title={`Source Row #${selected + 1}`} value={rows[selected]} maxHeight="max-h-80" />
    </div>
  );
}

function templateFor(keys: string[], columns: string[], toolsMode: "none" | "source" | "json" = "none") {
  const textColumn = columns.includes("text") ? "text" : (columns[0] ?? "text");
  const outputColumn = columns.includes("label") ? 'row.get("label")' : "None";
  const segments = keys
    .map(
      (key) =>
        `            ${JSON.stringify(key)}: ${columns.includes(key) ? `str(row[${JSON.stringify(key)}])` : '"REPLACE_ME"'}`,
    )
    .join(",\n");
  const toolSetup =
    toolsMode === "json"
      ? '    tools = row.get("tools", [])\n    if isinstance(tools, str):\n        tools = json.loads(tools)\n'
      : "";
  const toolValue = toolsMode === "none" ? "[]" : toolsMode === "source" ? 'row.get("tools", [])' : "tools";
  const importJson = toolsMode === "json" ? "import json\n\n" : "";
  return `${importJson}def process(row: dict) -> dict | None:\n${toolSetup}    # Return None to intentionally skip a source row.\n    return {\n        "conversation": [\n            {"role": "user", "content": row[${JSON.stringify(textColumn)}]}\n        ],\n        "tools": ${toolValue},\n        "expected_output": ${outputColumn},\n        # Additional per-example context for judge prompts (JSON-compatible values).\n        "extras": {\n            # "rubric": row.get("rubric", ""),\n        },\n        "segments": {\n${segments}${segments ? "\n" : ""}        },\n    }\n`;
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "The dataset import request failed.";
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader title="Import Dataset" />
      <div className="p-6">
        <CatalogAlert error={error} />
      </div>
    </div>
  );
}
