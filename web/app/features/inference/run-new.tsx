import { ArrowLeft, ArrowRight, Cable, Play, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useRouteLoaderData, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { Textarea } from "~/components/ui/textarea";
import { JsonCodeBlock } from "~/components/workbench/json-block";
import { PageHeader } from "~/components/workbench/page-header";
import { WizardShell } from "~/components/workbench/wizard-shell";
import { cn } from "~/lib/utils";
import { flattenTags } from "../../catalog";
import type { JsonValue } from "../../catalog-types";
import type { clientLoader as rootLoader } from "../../root";
import { OutputEditor } from "../../shared/output-editor";
import {
  api,
  defaultGeneration,
  defaultOutput,
  type Generation,
  type Output,
  type Profile,
  type Run,
  type RunSpec,
} from "./api";
import { message } from "./connections";

const STEPS = ["Datasets & Name", "Connection & Settings", "Preview & Launch"] as const;

export function meta() {
  return [{ title: "New Inference Run · Eval Hub" }];
}

export default function NewInferenceRun() {
  const catalog = useRouteLoaderData<typeof rootLoader>("root");
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dsSearch, setDsSearch] = useState("");
  const [advanced, setAdvanced] = useState("{}");
  const [preview, setPreview] = useState<JsonValue>(null);
  const [test, setTest] = useState<JsonValue>(null);
  const [ordinal, setOrdinal] = useState(0);
  const [exampleDataset, setExampleDataset] = useState("");
  const [defaults, setDefaults] = useState<Record<string, Output>>({});
  const [invalidOutputs, setInvalidOutputs] = useState<string[]>([]);

  const preDataset = params.get("dataset");
  const [spec, setSpec] = useState<RunSpec>({
    name: "",
    dataset_ids: preDataset ? [preDataset] : [],
    tags: [],
    profile_id: "",
    generation: defaultGeneration,
    output_overrides: {},
    concurrency: 4,
    rpm: 60,
    timeout_seconds: 120,
    retries: 2,
  });

  useEffect(() => {
    Promise.all([api.profiles(), api.runs()])
      .then(([p, r]) => {
        setProfiles(p);
        setRuns(r);
        if (p.length === 1 && !spec.profile_id) {
          setSpec((cur) => ({ ...cur, profile_id: p[0]?.id ?? "" }));
        }
      })
      .catch((e) => setError(message(e)));
  }, [spec.profile_id]);

  const allDatasets = catalog?.datasets ?? [];
  const selected = useMemo(
    () =>
      allDatasets.filter(
        (d) =>
          spec.dataset_ids.includes(d.id) ||
          spec.tags.some((tag) => d.tags.some((path) => path === tag || path.startsWith(`${tag}/`))),
      ),
    [allDatasets, spec.dataset_ids, spec.tags],
  );

  const filteredDatasets = useMemo(() => {
    const q = dsSearch.trim().toLowerCase();
    if (!q) return allDatasets;
    return allDatasets.filter(
      (d) => d.name.toLowerCase().includes(q) || d.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [allDatasets, dsSearch]);

  if (!catalog) return <div className="p-6 text-sm text-muted-foreground">Catalog unavailable.</div>;

  const profile = profiles.find((p) => p.id === spec.profile_id);
  const testId = exampleDataset || selected[0]?.id || "";
  const totalRows = selected.reduce((sum, d) => sum + d.rows_kept, 0);
  const activeRun = runs.some((r) => r.state === "running");

  function generation(change: Partial<Generation>) {
    setSpec({ ...spec, generation: { ...spec.generation, ...change } });
  }

  async function continueToSettings() {
    try {
      const pairs = await Promise.all(selected.map(async (d) => [d.id, await api.output(d.id)] as const));
      setDefaults(Object.fromEntries(pairs));
      setStep(1);
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }

  function parseAdvanced() {
    const parsed: unknown = JSON.parse(advanced);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("Advanced parameters must be a JSON object.");
    return parsed as Record<string, JsonValue>;
  }

  function effectiveSpec(): RunSpec {
    return { ...spec, generation: { ...spec.generation, advanced: parseAdvanced() } };
  }

  async function showExample(testRequest: boolean) {
    setError("");
    setBusy(true);
    try {
      const s = effectiveSpec();
      const body = {
        profile_id: s.profile_id,
        dataset_id: testId,
        ordinal,
        generation: s.generation,
        timeout_seconds: s.timeout_seconds,
        retries: s.retries,
        rpm: s.rpm,
        output: s.output_overrides[testId] ?? defaults[testId] ?? defaultOutput,
      };
      if (testRequest) setTest(await api.test(body));
      else setPreview(await api.preview(body));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    setBusy(true);
    setError("");
    try {
      const run = await api.create(effectiveSpec());
      toast.success(`Inference run "${run.name}" queued`);
      navigate(`/inference/${encodeURIComponent(run.id)}`);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        breadcrumbs={[{ label: "Inference Runs", to: "/inference" }, { label: "New run" }]}
        title="New Inference Run"
        description="Freeze dataset snapshots, choose a model connection, configure generation and output overrides, and launch."
      />

      <WizardShell
        steps={STEPS}
        currentStep={step}
        onStepClick={(i) => i <= step && setStep(i)}
        error={error}
        footer={
          <>
            <Button variant="outline" disabled={step === 0 || busy} onClick={() => setStep(step - 1)}>
              <ArrowLeft className="size-3.5" />
              Back
            </Button>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-muted-foreground">
                {selected.length} dataset{selected.length === 1 ? "" : "s"} · {totalRows.toLocaleString()} rows
              </span>
              {step === 0 && (
                <Button disabled={selected.length === 0} onClick={() => void continueToSettings()}>
                  Continue
                  <ArrowRight className="size-3.5" />
                </Button>
              )}
              {step === 1 && (
                <Button
                  disabled={!spec.profile_id || invalidOutputs.some((id) => !!spec.output_overrides[id])}
                  onClick={() => {
                    try {
                      parseAdvanced();
                      setError("");
                      setStep(2);
                    } catch (e) {
                      setError(message(e));
                    }
                  }}
                >
                  Review
                  <ArrowRight className="size-3.5" />
                </Button>
              )}
              {step === 2 && (
                <Button loading={busy} onClick={() => void create()}>
                  <Play className="size-3.5" />
                  Create run
                </Button>
              )}
            </div>
          </>
        }
      >
        {step === 0 && (
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Run Identity</CardTitle>
                <CardDescription>
                  Give this run a recognizable name (optional; defaults to model + dataset).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Input
                  value={spec.name}
                  onChange={(e) => setSpec({ ...spec, name: e.target.value })}
                  placeholder="e.g. Qwen3-8B temp=0.2 baseline"
                  className="max-w-md"
                />
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card className="lg:col-span-2">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <CardTitle>Datasets</CardTitle>
                      <CardDescription>Select datasets directly.</CardDescription>
                    </div>
                    <div className="relative w-56">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                      <Input
                        value={dsSearch}
                        onChange={(e) => setDsSearch(e.target.value)}
                        placeholder="Filter datasets..."
                        className="pl-8 h-8 text-xs"
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="max-h-80 overflow-y-auto space-y-1.5">
                  {filteredDatasets.map((d) => {
                    const checked = spec.dataset_ids.includes(d.id);
                    const viaTag = !checked && selected.some((s) => s.id === d.id);
                    return (
                      <label
                        key={d.id}
                        className={cn(
                          "flex items-center justify-between gap-3 rounded-lg border px-3 py-2 cursor-pointer transition-colors",
                          checked || viaTag ? "border-primary/40 bg-primary/[0.04]" : "border-border hover:bg-muted/40",
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(val) =>
                              setSpec({
                                ...spec,
                                dataset_ids: val
                                  ? [...spec.dataset_ids, d.id]
                                  : spec.dataset_ids.filter((id) => id !== d.id),
                              })
                            }
                          />
                          <span className="text-xs font-medium truncate">{d.name}</span>
                          {viaTag && (
                            <Badge variant="secondary" className="text-[10px]">
                              via tag
                            </Badge>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground shrink-0">{d.rows_kept} rows</span>
                      </label>
                    );
                  })}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle>Or Include by Tag</CardTitle>
                  <CardDescription>Includes all datasets under a tag branch.</CardDescription>
                </CardHeader>
                <CardContent className="max-h-80 overflow-y-auto space-y-1.5">
                  {flattenTags(catalog.tags).length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">No tags created yet.</p>
                  ) : (
                    flattenTags(catalog.tags).map((tag) => (
                      <label
                        key={tag.path}
                        className="flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted/50 cursor-pointer text-xs"
                      >
                        <Checkbox
                          checked={spec.tags.includes(tag.path)}
                          onCheckedChange={(val) =>
                            setSpec({
                              ...spec,
                              tags: val ? [...spec.tags, tag.path] : spec.tags.filter((x) => x !== tag.path),
                            })
                          }
                        />
                        <span className="font-mono truncate">{tag.path}</span>
                      </label>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Model Connection</CardTitle>
                <CardDescription>Pick the saved endpoint profile to serve this run.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {profiles.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No connections configured yet.{" "}
                    <Link to="/connections" className="text-primary underline">
                      Create a connection
                    </Link>{" "}
                    first.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {profiles.map((p) => {
                      const active = spec.profile_id === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            setSpec({
                              ...spec,
                              profile_id: p.id,
                              generation: { ...spec.generation, effort: null, thinking: null },
                            })
                          }
                          className={cn(
                            "flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors cursor-pointer",
                            active
                              ? "border-primary bg-primary/[0.05] ring-1 ring-primary/30"
                              : "border-border hover:bg-muted/40",
                          )}
                        >
                          <Cable className="size-4 text-primary shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{p.name}</p>
                            <p className="text-[11px] font-mono text-muted-foreground truncate">{p.model}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle>Generation Controls</CardTitle>
                  <CardDescription>Leave blank to use server defaults.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        ["max_tokens", "Max tokens"],
                        ["temperature", "Temperature"],
                        ["top_p", "Top-p"],
                        ["seed", "Seed"],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key} className="space-y-1">
                        <Label className="text-[11px]">{label}</Label>
                        <Input
                          type="number"
                          step={key === "temperature" || key === "top_p" ? "any" : "1"}
                          value={spec.generation[key] ?? ""}
                          onChange={(e) => generation({ [key]: e.target.value === "" ? null : Number(e.target.value) })}
                          placeholder="Default"
                        />
                      </div>
                    ))}
                  </div>

                  {profile?.reasoning_mode === "effort" && (
                    <div className="space-y-1 max-w-xs">
                      <Label className="text-[11px]">Reasoning effort</Label>
                      <Select
                        value={spec.generation.effort ?? "__default__"}
                        onValueChange={(v) => generation({ effort: v === "__default__" ? null : v })}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__default__">Server default</SelectItem>
                          {profile.effort_levels.map((v) => (
                            <SelectItem key={v} value={v}>
                              {v}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {profile?.reasoning_mode === "thinking" && (
                    <div className="space-y-1 max-w-xs">
                      <Label className="text-[11px]">Thinking mode</Label>
                      <Select
                        value={spec.generation.thinking === null ? "__default__" : String(spec.generation.thinking)}
                        onValueChange={(v) => generation({ thinking: v === "__default__" ? null : v === "true" })}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__default__">Server default</SelectItem>
                          <SelectItem value="true">On</SelectItem>
                          <SelectItem value="false">Off</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <details className="pt-1">
                    <summary className="cursor-pointer text-xs font-medium text-muted-foreground select-none">
                      Advanced JSON request parameters
                    </summary>
                    <Textarea
                      className="mt-2 font-mono text-xs min-h-24"
                      value={advanced}
                      onChange={(e) => setAdvanced(e.target.value)}
                    />
                  </details>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle>Execution Limits</CardTitle>
                  <CardDescription>Shared across all datasets in this run.</CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ["concurrency", "Concurrency"],
                      ["rpm", "Requests / min"],
                      ["timeout_seconds", "Timeout (s)"],
                      ["retries", "Retries"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="space-y-1">
                      <Label className="text-[11px]">{label}</Label>
                      <Input
                        type="number"
                        min={key === "retries" ? 0 : 1}
                        value={spec[key]}
                        onChange={(e) => setSpec({ ...spec, [key]: Number(e.target.value) })}
                      />
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Per-Dataset Output Overrides</CardTitle>
                <CardDescription>
                  Optionally override the saved dataset default output format for this run only.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {selected.map((d) => {
                  const hasOverride = !!spec.output_overrides[d.id];
                  return (
                    <details key={d.id} className="rounded-lg border border-border px-3.5 py-2.5">
                      <summary className="cursor-pointer flex items-center justify-between gap-2 text-xs font-medium select-none">
                        <span>{d.name}</span>
                        <Badge variant={hasOverride ? "default" : "secondary"} className="text-[10px]">
                          {hasOverride ? "Run override" : `Default (${defaults[d.id]?.kind ?? "text"})`}
                        </Badge>
                      </summary>
                      <div className="pt-3 space-y-3">
                        <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                          <Checkbox
                            checked={hasOverride}
                            onCheckedChange={(checked) => {
                              const overrides = { ...spec.output_overrides };
                              if (checked) overrides[d.id] = defaults[d.id] ?? defaultOutput;
                              else delete overrides[d.id];
                              setSpec({ ...spec, output_overrides: overrides });
                            }}
                          />
                          Override output format for this run
                        </label>
                        {spec.output_overrides[d.id] && (
                          <OutputEditor
                            onValidityChange={(valid) =>
                              setInvalidOutputs((items) =>
                                valid
                                  ? items.filter((id) => id !== d.id)
                                  : items.includes(d.id)
                                    ? items
                                    : [...items, d.id],
                              )
                            }
                            value={spec.output_overrides[d.id]}
                            onChange={(output) =>
                              setSpec({ ...spec, output_overrides: { ...spec.output_overrides, [d.id]: output } })
                            }
                          />
                        )}
                      </div>
                    </details>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Frozen Run Summary</CardTitle>
                <CardDescription>
                  Dataset identities, connection settings, and output formats are frozen at creation.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-lg border border-border bg-muted/25 p-3.5 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Connection</dt>
                    <dd className="font-semibold mt-0.5 truncate">{profile?.name}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Model</dt>
                    <dd className="font-mono mt-0.5 truncate">{profile?.model}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Datasets / Rows</dt>
                    <dd className="font-mono mt-0.5">
                      {selected.length} · {totalRows.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Limits</dt>
                    <dd className="font-mono mt-0.5">
                      {spec.concurrency} conc · {spec.rpm} rpm
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Compiled Request Preview & Live Test</CardTitle>
                <CardDescription>
                  Inspect the credential-free compiled payload or send one live test request.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1 w-56">
                    <Label className="text-[11px]">Dataset</Label>
                    <Select value={testId} onValueChange={setExampleDataset}>
                      <SelectTrigger className="h-8.5 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {selected.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1 w-32">
                    <Label className="text-[11px]">Row ordinal</Label>
                    <Input
                      type="number"
                      min={0}
                      className="h-8.5 font-mono text-xs"
                      value={ordinal}
                      onChange={(e) => setOrdinal(Number(e.target.value))}
                    />
                  </div>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void showExample(false)}>
                    Preview request
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || activeRun}
                    onClick={() => void showExample(true)}
                  >
                    Test example
                  </Button>
                </div>

                {activeRun && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    Live tests are unavailable while another inference run is actively running.
                  </p>
                )}

                {(preview !== null || test !== null) && (
                  <Tabs defaultValue={test !== null ? "test" : "preview"}>
                    <TabsList>
                      {preview !== null && <TabsTrigger value="preview">Compiled Request</TabsTrigger>}
                      {test !== null && <TabsTrigger value="test">Live Test Response</TabsTrigger>}
                    </TabsList>
                    {preview !== null && (
                      <TabsContent value="preview">
                        <JsonCodeBlock title="Effective Request" value={preview} maxHeight="max-h-96" />
                      </TabsContent>
                    )}
                    {test !== null && (
                      <TabsContent value="test">
                        <JsonCodeBlock title="Test Response" value={test} maxHeight="max-h-96" />
                      </TabsContent>
                    )}
                  </Tabs>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </WizardShell>
    </div>
  );
}
