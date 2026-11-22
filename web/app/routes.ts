import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("compare", "features/compare/compare-page.tsx"),
  route("evaluations", "features/evaluation/list.tsx"),
  route("evaluations/new", "features/evaluation/new.tsx"),
  route("evaluations/:id", "features/evaluation/detail.tsx"),
  route("definitions", "features/evaluation/definitions.tsx"),
  route("inference", "features/inference/runs-list.tsx"),
  route("inference/new", "features/inference/run-new.tsx"),
  route("inference/:id", "features/inference/run-detail.tsx"),
  route("datasets", "routes/datasets.tsx"),
  route("datasets/:id", "routes/dataset.tsx"),
  route("imports", "features/dataset-imports/list.tsx"),
  route("imports/new", "features/dataset-imports/new.tsx"),
  route("imports/:id", "features/dataset-imports/detail.tsx"),
  route("tags", "routes/tags.tsx"),
  route("connections", "features/inference/connections.tsx"),
  route("trash", "routes/trash.tsx"),
] satisfies RouteConfig;
