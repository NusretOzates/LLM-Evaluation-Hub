"""Focused tests for v7 schema, /overview, /evaluations/compare, and dataset activity."""

import json
from pathlib import Path
from typing import Any

import polars as pl
from fastapi.testclient import TestClient

from llm_evaluation_hub.api.app import create_app
from llm_evaluation_hub.core.datasets.catalog import DatasetRepository
from llm_evaluation_hub.core.datasets.catalog.storage import catalog_connection
from llm_evaluation_hub.core.datasets.records import ProcessedExample
from llm_evaluation_hub.core.datasets.sources import SourceDescriptor
from llm_evaluation_hub.evaluation.contracts import Definition, Metric
from llm_evaluation_hub.evaluation.store import EvaluationStore
from llm_evaluation_hub.inference.contracts import ConnectionProfile
from llm_evaluation_hub.inference.store import InferenceStore, now


class _Source:
    def read(self, *, limit: int | None = None) -> pl.DataFrame:
        frame = pl.DataFrame({"i": [0, 1, 2, 3]})
        return frame if limit is None else frame.head(limit)

    def describe(self) -> SourceDescriptor:
        return SourceDescriptor(source_type="test")


def _seed_two_evaluations(root: Path) -> tuple[Any, str, str]:
    repo = DatasetRepository(root)
    repo.create_tag("bench")
    repo.create_tag("math", parent="bench")
    dataset = repo.register(
        "mini-math",
        _Source(),
        lambda row: ProcessedExample(
            conversation=[{"role": "user", "content": f"Compute {row['i']}"}],
            expected_output=str(row["i"]),
            segments={"difficulty": "easy" if int(str(row["i"])) < 2 else "hard"},
        ),
        processor_id="test",
        segments=["difficulty"],
        tags=["bench/math"],
    )

    inf_store = InferenceStore(root)
    inf_store.save_profile(
        ConnectionProfile(
            id="prof-a",
            name="Local Model A",
            base_url="http://localhost:8000/v1",
            model="qwen3-8b",
        )
    )
    inf_store.save_profile(
        ConnectionProfile(
            id="prof-b",
            name="Local Model B",
            base_url="http://localhost:8000/v1",
            model="llama-3.1-8b",
        )
    )

    stamp = now()
    with catalog_connection(root) as db:
        for run_id, run_name, prof_id, answers in [
            ("run-a", "Qwen Baseline", "prof-a", ["0", "1", "2", "wrong"]),
            ("run-b", "Llama Baseline", "prof-b", ["0", "wrong", "2", "3"]),
        ]:
            spec = {
                "name": run_name,
                "profile_id": prof_id,
                "profile": inf_store.profile(prof_id).model_dump(mode="json"),
                "dataset_ids": [dataset.id],
            }
            db.execute(
                "INSERT INTO inference_runs VALUES (?, ?, 'completed', ?, ?, ?, 4, NULL)",
                (run_id, run_name, stamp, stamp, json.dumps(spec)),
            )
            db.execute(
                "INSERT INTO inference_run_datasets VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    run_id,
                    dataset.id,
                    dataset.name,
                    dataset.parquet_path,
                    4,
                    '{"kind":"text","schema":null,"strict":true}',
                    dataset.snapshot_format_version,
                ),
            )
            for idx, ans in enumerate(answers):
                payload = {
                    "dataset_id": dataset.id,
                    "ordinal": idx,
                    "source_index": idx,
                    "status": "ok",
                    "content": ans,
                    "parsed": None,
                    "tool_calls": None,
                    "validation_errors": [],
                    "finish_reason": "stop",
                    "usage": {"prompt_tokens": 10, "completion_tokens": 5},
                    "latency_ms": 100.0 + idx * 10,
                    "attempts": 1,
                    "error": None,
                    "raw_response": None,
                }
                db.execute(
                    "INSERT INTO inference_results VALUES (?, ?, ?, ?)",
                    (run_id, dataset.id, idx, json.dumps(payload)),
                )

    eval_store = EvaluationStore(root)
    definition = Definition(
        name="Exact Match",
        method_id="exact_match",
        method_config={},
        scoring_source='def score(result):\n    return {"accuracy": int(result["matches"])}',
        metrics=[Metric(name="accuracy", minimum=0.0, maximum=1.0, direction="higher")],
    )
    ev_a = eval_store.create("run-a", [dataset.id], definition)
    ev_b = eval_store.create("run-b", [dataset.id], definition)

    with catalog_connection(root) as db:
        for ev_id, matches in [(ev_a["id"], [1, 1, 1, 0]), (ev_b["id"], [1, 0, 1, 1])]:
            for idx, m in enumerate(matches):
                db.execute(
                    "INSERT INTO evaluation_results VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        ev_id,
                        dataset.id,
                        idx,
                        "scored",
                        "scoring",
                        json.dumps({"matches": bool(m)}),
                        json.dumps({"accuracy": float(m)}),
                        json.dumps({"candidate": str(idx)}),
                        None,
                        5.0,
                        1,
                        None,
                    ),
                )
            db.execute(
                "UPDATE evaluation_runs SET state='completed', updated_at=? WHERE id=?",
                (stamp, ev_id),
            )

    return dataset, ev_a["id"], ev_b["id"]


def test_enriched_inference_evaluation_overview_compare_and_activity(tmp_path: Path) -> None:
    dataset, ev_a_id, ev_b_id = _seed_two_evaluations(tmp_path)
    app = create_app(tmp_path)

    with TestClient(app) as client:
        # 1. Enriched inference runs
        run_resp = client.get("/inference/runs/run-a")
        assert run_resp.status_code == 200
        run_data = run_resp.json()
        assert run_data["name"] == "Qwen Baseline"
        assert run_data["profile_name"] == "Local Model A"
        assert run_data["model"] == "qwen3-8b"
        assert run_data["total_prompt_tokens"] == 40
        assert run_data["total_completion_tokens"] == 20
        assert run_data["avg_latency_ms"] == 115.0
        assert run_data["evaluation_count"] == 1
        assert len(run_data["linked_evaluations"]) == 1
        assert run_data["linked_evaluations"][0]["means"]["accuracy"] == 0.75

        # 2. Enriched evaluation list & detail
        evals_resp = client.get("/evaluations")
        assert evals_resp.status_code == 200
        evals = {e["id"]: e for e in evals_resp.json()}
        assert evals[ev_a_id]["source_run_name"] == "Qwen Baseline"
        assert evals[ev_a_id]["source_model"] == "qwen3-8b"
        assert evals[ev_a_id]["segment_keys"] == ["difficulty"]
        assert evals[ev_a_id]["headline"]["means"]["accuracy"] == 0.75
        assert evals[ev_a_id]["headline"]["coverage"] == 1.0

        # 3. Overview endpoint
        ov_resp = client.get("/overview")
        assert ov_resp.status_code == 200
        ov = ov_resp.json()
        assert ov["counts"]["datasets"] == 1
        assert ov["counts"]["connections"] == 2
        assert ov["counts"]["inference_runs"] == 2
        assert ov["counts"]["evaluations"] == 2
        assert len(ov["recent_evaluations"]) == 2
        assert len(ov["recent_inference_runs"]) == 2

        # 4. Cross-run compare (overall & by segment)
        cmp_resp = client.post(
            "/evaluations/compare",
            json={
                "evaluation_ids": [ev_a_id, ev_b_id],
                "group_by": "segment",
                "segment_key": "difficulty",
            },
        )
        assert cmp_resp.status_code == 200
        cmp_data = cmp_resp.json()
        assert cmp_data["segment_keys"] == ["difficulty"]
        groups = {g["key"]: g["cells"] for g in cmp_data["groups"]}
        assert groups["easy"][ev_a_id]["means"]["accuracy"] == 1.0
        assert groups["easy"][ev_b_id]["means"]["accuracy"] == 0.5
        assert groups["hard"][ev_a_id]["means"]["accuracy"] == 0.5
        assert groups["hard"][ev_b_id]["means"]["accuracy"] == 1.0

        # 5. Cross-run row diff (disagreements only -> rows 1 and 3)
        rows_resp = client.get(
            "/evaluations/compare/rows",
            params={
                "evaluation_ids": [ev_a_id, ev_b_id],
                "dataset_id": dataset.id,
                "disagreements_only": "true",
            },
        )
        assert rows_resp.status_code == 200
        diff_rows = rows_resp.json()
        assert diff_rows["total"] == 2
        assert [r["ordinal"] for r in diff_rows["rows"]] == [1, 3]

        # 6. Dataset activity endpoint
        act_resp = client.get(f"/dataset-ids/{dataset.id}/activity")
        assert act_resp.status_code == 200
        act = act_resp.json()
        assert act["dataset_id"] == dataset.id
        assert len(act["inference_runs"]) == 2
        assert len(act["evaluations"]) == 2
