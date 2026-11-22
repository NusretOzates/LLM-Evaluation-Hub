"""Overview dashboard and cross-run evaluation comparison endpoints."""

import json
import sqlite3
from collections.abc import Iterable
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field

from llm_evaluation_hub.api.evaluation_routes import scope_sql
from llm_evaluation_hub.api.inference_routes import input_errors
from llm_evaluation_hub.core.datasets.catalog.storage import catalog_connection

router = APIRouter()


class CompareEvaluationsRequest(BaseModel):
    """Compare two or more evaluation runs across a shared grouping."""

    evaluation_ids: list[str] = Field(min_length=2, max_length=10)
    group_by: Literal["overall", "dataset", "tag", "segment"] = "overall"
    segment_key: str | None = None
    dataset_ids: list[str] = Field(default_factory=list)
    tag_paths: list[str] = Field(default_factory=list)


class CompareRowsQuery(BaseModel):
    """Align row-level outcomes across multiple evaluations for one dataset."""

    evaluation_ids: list[str] = Field(min_length=2, max_length=10)
    dataset_id: str
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=25, ge=1, le=100)
    disagreements_only: bool = False


@router.get("/overview")
def overview(request: Request) -> dict[str, Any]:
    """Return catalog counts, active background work, and recent pipeline runs."""
    eval_store = request.app.state.evaluation_store
    inf_store = request.app.state.inference_store
    root = eval_store.root

    with catalog_connection(root) as db:
        counts = {
            "datasets": db.execute(
                "SELECT count(*) FROM datasets WHERE trashed_at IS NULL AND purge_pending = 0"
            ).fetchone()[0],
            "trash": db.execute(
                "SELECT count(*) FROM datasets WHERE trashed_at IS NOT NULL AND purge_pending = 0"
            ).fetchone()[0],
            "connections": db.execute("SELECT count(*) FROM inference_profiles").fetchone()[0],
            "inference_runs": db.execute("SELECT count(*) FROM inference_runs").fetchone()[0],
            "evaluations": db.execute("SELECT count(*) FROM evaluation_runs").fetchone()[0],
            "definitions": db.execute("SELECT count(*) FROM evaluation_definitions").fetchone()[0],
            "imports": db.execute("SELECT count(*) FROM import_jobs").fetchone()[0],
        }
        active_jobs: list[dict[str, Any]] = []
        for row in db.execute(
            "SELECT id, name, state, rows_loaded, created_at FROM import_jobs "
            "WHERE state IN ('queued', 'running', 'cancelling') ORDER BY created_at DESC"
        ):
            active_jobs.append(
                {
                    "kind": "import",
                    "id": row["id"],
                    "name": row["name"],
                    "state": row["state"],
                    "completed": row["rows_loaded"],
                    "total": None,
                    "created_at": row["created_at"],
                    "href": f"/imports/{row['id']}",
                }
            )
        for row in db.execute(
            "SELECT r.id, r.name, r.state, r.total, r.created_at, "
            "(SELECT count(*) FROM inference_results WHERE run_id = r.id) AS completed "
            "FROM inference_runs r WHERE r.state IN ('queued', 'running', 'canceling') "
            "ORDER BY r.created_at DESC"
        ):
            active_jobs.append(
                {
                    "kind": "inference",
                    "id": row["id"],
                    "name": row["name"],
                    "state": row["state"],
                    "completed": row["completed"],
                    "total": row["total"],
                    "created_at": row["created_at"],
                    "href": f"/inference/{row['id']}",
                }
            )
        for row in db.execute(
            "SELECT r.id, r.state, r.settings, r.total, r.created_at, "
            "(SELECT count(*) FROM evaluation_results WHERE run_id = r.id) AS completed "
            "FROM evaluation_runs r WHERE r.state IN ('queued', 'running', 'canceling') "
            "ORDER BY r.created_at DESC"
        ):
            settings = json.loads(row["settings"])
            active_jobs.append(
                {
                    "kind": "evaluation",
                    "id": row["id"],
                    "name": settings.get("name", "Evaluation"),
                    "state": row["state"],
                    "completed": row["completed"],
                    "total": row["total"],
                    "created_at": row["created_at"],
                    "href": f"/evaluations/{row['id']}",
                }
            )

    recent_evaluations = eval_store.runs()[:8]
    recent_inference_runs = [r.model_dump(mode="json") for r in inf_store.runs()[:6]]

    return {
        "counts": counts,
        "active_jobs": active_jobs,
        "recent_evaluations": recent_evaluations,
        "recent_inference_runs": recent_inference_runs,
    }


def _row_group_keys(row: sqlite3.Row, group_by: str, segment_key: str | None) -> list[str | None]:
    """Resolve comparison group key(s) for a single evaluation input/result row."""
    if group_by == "dataset":
        return [row["name"]]
    if group_by == "segment":
        return [json.loads(row["segments"]).get(segment_key)]
    if group_by == "tag":
        tags = json.loads(row["tags"])
        return sorted(
            {
                "/".join(tag.split("/")[:n])
                for tag in tags
                for n in range(1, len(tag.split("/")) + 1)
            }
        ) or [None]
    return ["Overall"]


def _aggregate_run_groups(
    rows: Iterable[sqlite3.Row],
    run: dict[str, Any],
    group_by: str,
    segment_key: str | None,
) -> dict[str | None, dict[str, Any]]:
    """Aggregate per-group coverage and metric means for one evaluation run."""
    per_run_groups: dict[str | None, dict[str, Any]] = {}
    for row in rows:
        status = row["status"] or "pending"
        parsed_scores = json.loads(row["scores"]) if status == "scored" and row["scores"] else None
        for key in _row_group_keys(row, group_by, segment_key):
            bucket = per_run_groups.setdefault(
                key,
                {
                    "selected": 0,
                    "scored": 0,
                    "pending": 0,
                    "failed": 0,
                    "source_ineligible": 0,
                    "sums": {},
                },
            )
            bucket["selected"] += 1
            bucket[status] = bucket.get(status, 0) + 1
            if parsed_scores:
                for name, value in parsed_scores.items():
                    bucket["sums"][name] = bucket["sums"].get(name, 0.0) + float(value)

    metrics = run["settings"].get("metrics", [])
    cells: dict[str | None, dict[str, Any]] = {}
    for key, bucket in per_run_groups.items():
        scored = bucket["scored"]
        selected = bucket["selected"]
        cells[key] = {
            "selected": selected,
            "scored": scored,
            "pending": bucket["pending"],
            "failed": bucket["failed"],
            "source_ineligible": bucket["source_ineligible"],
            "coverage": (scored / selected) if selected else 0.0,
            "means": {
                m["name"]: (bucket["sums"].get(m["name"], 0.0) / scored if scored else None)
                for m in metrics
            },
        }
    return cells


@router.post("/evaluations/compare")
@input_errors
def compare_evaluations(data: CompareEvaluationsRequest, request: Request) -> dict[str, Any]:
    """Aggregate and align two or more evaluations across datasets, tags, or segments."""
    store = request.app.state.evaluation_store
    seen_ids = list(dict.fromkeys(data.evaluation_ids))
    if len(seen_ids) < 2:
        raise ValueError("select at least two distinct evaluations to compare")

    runs = [store.run(eid) for eid in seen_ids]

    metrics_by_name: dict[str, dict[str, Any]] = {}
    all_datasets: dict[str, str] = {}
    dataset_run_counts: dict[str, int] = {}
    all_tags: set[str] = set()
    segment_keys: set[str] = set()

    for run in runs:
        for metric in run["settings"].get("metrics", []):
            metrics_by_name.setdefault(metric["name"], metric)
        for ds in run["datasets"]:
            all_datasets[ds["dataset_id"]] = ds["name"]
            dataset_run_counts[ds["dataset_id"]] = dataset_run_counts.get(ds["dataset_id"], 0) + 1
            for tag in ds["tags"]:
                parts = tag.split("/")
                for n in range(1, len(parts) + 1):
                    all_tags.add("/".join(parts[:n]))
        segment_keys.update(run.get("segment_keys", []))

    group_cells: dict[str | None, dict[str, dict[str, Any]]] = {}
    group_order: list[str | None] = []

    with catalog_connection(store.root) as db:
        for run in runs:
            run_id = run["id"]
            where, params = scope_sql(run_id, data.dataset_ids, data.tag_paths)
            rows = db.execute(
                "SELECT i.dataset_id, i.segments, d.name, d.tags, r.status, r.scores "
                "FROM evaluation_inputs i JOIN evaluation_run_datasets d "
                "USING(run_id, dataset_id) LEFT JOIN evaluation_results r "
                "USING(run_id, dataset_id, ordinal) WHERE " + where,
                params,
            )
            for key, cell in _aggregate_run_groups(
                rows, run, data.group_by, data.segment_key
            ).items():
                if key not in group_cells:
                    group_cells[key] = {}
                    group_order.append(key)
                group_cells[key][run_id] = cell

    def _sort_key(k: str | None) -> tuple[int, str]:
        return (1, "") if k is None else (0, k.lower())

    sorted_keys = sorted(group_order, key=_sort_key) if data.group_by != "overall" else group_order

    return {
        "runs": [
            {
                "id": r["id"],
                "name": r["settings"]["name"],
                "state": r["state"],
                "method_id": r["settings"]["method_id"],
                "method_label": r["method_label"],
                "source_inference_run_id": r["source_inference_run_id"],
                "source_run_name": r["source_run_name"],
                "source_model": r["source_model"],
                "created_at": r["created_at"],
                "datasets": r["datasets"],
                "metrics": r["settings"]["metrics"],
            }
            for r in runs
        ],
        "metrics": list(metrics_by_name.values()),
        "shared_datasets": [
            {"dataset_id": ds_id, "name": name}
            for ds_id, name in sorted(all_datasets.items(), key=lambda item: item[1].lower())
            if dataset_run_counts.get(ds_id, 0) >= 2
        ],
        "all_datasets": [
            {"dataset_id": ds_id, "name": name}
            for ds_id, name in sorted(all_datasets.items(), key=lambda item: item[1].lower())
        ],
        "all_tags": sorted(all_tags),
        "segment_keys": sorted(segment_keys),
        "groups": [{"key": key, "cells": group_cells[key]} for key in sorted_keys],
    }


@router.get("/evaluations/compare/rows")
@input_errors
def compare_rows(request: Request, query: Annotated[CompareRowsQuery, Query()]) -> dict[str, Any]:
    """Return aligned per-row evaluation outcomes across selected runs for one dataset."""
    store = request.app.state.evaluation_store
    seen_ids: list[str] = []
    for eid in query.evaluation_ids:
        if eid not in seen_ids:
            seen_ids.append(eid)
    for eid in seen_ids:
        store.run(eid)

    placeholders = ",".join("?" for _ in seen_ids)
    with catalog_connection(store.root) as db:
        rows = db.execute(
            f"SELECT i.run_id, i.ordinal, i.source_index, i.segments, "
            "r.status, r.scores, r.result, r.evidence, r.error "
            "FROM evaluation_inputs i "
            "LEFT JOIN evaluation_results r USING(run_id, dataset_id, ordinal) "
            f"WHERE i.dataset_id = ? AND i.run_id IN ({placeholders}) "
            "ORDER BY i.ordinal, i.run_id",
            [query.dataset_id, *seen_ids],
        ).fetchall()

    by_ordinal: dict[int, dict[str, Any]] = {}
    for row in rows:
        ordinal = row["ordinal"]
        entry = by_ordinal.setdefault(
            ordinal,
            {
                "ordinal": ordinal,
                "source_index": row["source_index"],
                "segments": json.loads(row["segments"]),
                "outcomes": {},
            },
        )
        entry["outcomes"][row["run_id"]] = {
            "status": row["status"] or "pending",
            "scores": json.loads(row["scores"]) if row["scores"] else None,
            "result": json.loads(row["result"]) if row["result"] else None,
            "evidence": json.loads(row["evidence"]) if row["evidence"] else None,
            "error": row["error"],
        }

    ordered = [by_ordinal[k] for k in sorted(by_ordinal)]
    if query.disagreements_only:
        filtered: list[dict[str, Any]] = []
        for item in ordered:
            outcomes = item["outcomes"]
            statuses = {o["status"] for o in outcomes.values()}
            if len(statuses) > 1:
                filtered.append(item)
                continue
            metric_values: dict[str, set[float]] = {}
            for o in outcomes.values():
                if o["scores"]:
                    for m_name, val in o["scores"].items():
                        metric_values.setdefault(m_name, set()).add(round(float(val), 6))
            if any(len(vals) > 1 for vals in metric_values.values()):
                filtered.append(item)
        ordered = filtered

    total = len(ordered)
    page = ordered[query.offset : query.offset + query.limit]
    return {
        "dataset_id": query.dataset_id,
        "total": total,
        "offset": query.offset,
        "limit": query.limit,
        "rows": page,
    }
