import { useRouteLoaderData, type ShouldRevalidateFunctionArgs } from "react-router";
import { PageHeader } from "~/components/workbench/page-header";
import { addTags, CatalogError, getDataset, listExamples, removeTags } from "../catalog";
import { DatasetInspector } from "../features/dataset-inspector/inspector";
import { PAGE_SIZE, readPosition } from "../features/dataset-inspector/model";
import type { clientLoader as rootLoader } from "../root";
import { CatalogAlert } from "../shared/feedback";
import type { Route } from "./+types/dataset";

type ActionData = { error: string } | { ok: true };

export function meta() {
  return [{ title: "Dataset · Eval Hub" }];
}

export async function clientLoader({ params, request }: Route.ClientLoaderArgs) {
  const id = params.id;
  if (id === undefined || id === "") throw new CatalogError("Dataset ID is missing.", 404);
  const { offset } = readPosition(new URL(request.url).searchParams);
  const dataset = await getDataset(id, request.signal);
  const page = await listExamples(dataset.id, offset, PAGE_SIZE, request.signal);
  return { dataset, page };
}

export function shouldRevalidate({
  currentUrl,
  defaultShouldRevalidate,
  formMethod,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod !== undefined || currentUrl.pathname !== nextUrl.pathname) return defaultShouldRevalidate;
  try {
    return readPosition(currentUrl.searchParams).offset !== readPosition(nextUrl.searchParams).offset;
  } catch {
    return defaultShouldRevalidate;
  }
}

export async function clientAction({ params, request }: Route.ClientActionArgs): Promise<ActionData> {
  const id = params.id;
  if (id === undefined || id === "") return { error: "Dataset ID is missing." };
  const form = await request.formData();
  const path = String(form.get("path") ?? "");
  const intent = String(form.get("intent") ?? "");
  if (path === "") return { error: "Choose a tag." };
  try {
    if (intent !== "attach" && intent !== "detach") return { error: "Unknown tag action." };
    const dataset = await getDataset(id, request.signal);
    if (intent === "detach") await removeTags(dataset.id, [path]);
    else await addTags(dataset.id, [path]);
  } catch (error) {
    if (error instanceof CatalogError) return { error: error.message };
    throw error;
  }
  return { ok: true };
}

export default function DatasetPage({ loaderData }: Route.ComponentProps) {
  const catalog = useRouteLoaderData<typeof rootLoader>("root");
  if (catalog === undefined) throw new CatalogError("The catalog could not be loaded.", 500);
  return (
    <DatasetInspector
      key={loaderData.dataset.id}
      dataset={loaderData.dataset}
      page={loaderData.page}
      tags={catalog.tags}
    />
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader breadcrumbs={[{ label: "Datasets", to: "/datasets" }]} title="Dataset" />
      <div className="p-6">
        <CatalogAlert error={error} />
      </div>
    </div>
  );
}
