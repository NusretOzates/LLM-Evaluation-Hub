"""Serve an isolated deterministic catalog for Playwright E2E and visual regression tests."""

import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

import polars as pl
import uvicorn
from test_source_adapter import TrustedSyntheticAdapter

from llm_evaluation_hub.api import create_app
from llm_evaluation_hub.core.datasets import DatasetRepository, ProcessedExample
from llm_evaluation_hub.core.datasets.catalog.storage import catalog_connection
from llm_evaluation_hub.core.datasets.sources.protocol import SourceDescriptor
from llm_evaluation_hub.evaluation.contracts import Definition, Metric
from llm_evaluation_hub.evaluation.store import EvaluationStore
from llm_evaluation_hub.inference.contracts import ConnectionProfile
from llm_evaluation_hub.inference.store import InferenceStore

FIXED_TIMESTAMP = "2026-01-15T12:00:00+00:00"


class FixtureSource:
    """Generate deterministic rows without external network access."""

    def __init__(self, count: int = 10) -> None:
        """Store how many synthetic rows this source should emit."""
        self._count = count

    def read(self, *, limit: int | None = None) -> pl.DataFrame:
        """Return synthetic rows for browser verification."""
        frame = pl.DataFrame({"index": list(range(self._count))})
        return frame if limit is None else frame.head(limit)

    def describe(self) -> SourceDescriptor:
        """Identify this source as synthetic test data."""
        return SourceDescriptor(source_type="browser-fixture")


def processor(row: dict[str, object]) -> ProcessedExample:
    """Create a deterministic conversation example with segment metadata."""
    index = int(str(row["index"]))
    return ProcessedExample(
        conversation=[
            {"role": "system", "content": "Answer concisely with the exact target value."},
            {"role": "user", "content": f"Synthetic reasoning prompt #{index + 1}"},
        ],
        expected_output=f"answer-{index + 1}",
        extras={"rubric": "Synthetic fixture"},
        segments={"difficulty": "easy" if index < 5 else "hard"},
    )


def seed_catalog(root: Path) -> None:
    """Populate a deterministic Studio dataset, tag taxonomy, inference, and evaluation fixture."""
    repo = DatasetRepository(root)
    repo.create_tag("Benchmarks")
    repo.create_tag("Reasoning", parent="Benchmarks")
    repo.create_tag("Support", parent="Benchmarks")
    repo.create_tag("Language")
    repo.create_tag("English", parent="Language")
    repo.create_tag("Turkish", parent="Language")

    reasoning = repo.register(
        "gsm-mini-reasoning",
        FixtureSource(6),
        processor,
        processor_id="tests.browser",
        segments=["difficulty"],
        tags=["Benchmarks/Reasoning", "Language/English"],
    )
    support = repo.register(
        "support-triage-mini",
        FixtureSource(4),
        processor,
        processor_id="tests.browser",
        segments=["difficulty"],
        tags=["Benchmarks/Support", "Language/English"],
    )
    trashed = repo.register(
        "archived-smoke",
        FixtureSource(2),
        processor,
        processor_id="tests.browser",
        segments=["difficulty"],
        tags=["Language/Turkish"],
    )
    repo.trash(trashed.id)

    inf_store = InferenceStore(root)
    profiles = [
        ConnectionProfile(
            id="conn-qwen",
            name="Qwen3 32B Local",
            base_url="http://127.0.0.1:8000/v1",
            model="Qwen/Qwen3-32B",
        ),
        ConnectionProfile(
            id="conn-gpt",
            name="GPT-4.1 Mini",
            base_url="https://api.openai.com/v1",
            model="gpt-4.1-mini",
        ),
        ConnectionProfile(
            id="conn-llama",
            name="Llama 3.3 70B",
            base_url="http://127.0.0.1:8001/v1",
            model="meta-llama/Llama-3.3-70B-Instruct",
        ),
    ]
    for profile in profiles:
        inf_store.save_profile(profile)

    datasets = [reasoning, support]
    runs = [
        ("run-qwen", "Qwen3-32B · Reasoning & Triage", "conn-qwen", 348.0),
        ("run-gpt", "GPT-4.1-mini · Reasoning & Triage", "conn-gpt", 521.0),
        ("run-llama", "Llama-3.3-70B · Reasoning & Triage", "conn-llama", 656.0),
    ]

    with catalog_connection(root) as db:
        db.execute("UPDATE datasets SET created_at = ?", (FIXED_TIMESTAMP,))
        for run_id, run_name, prof_id, latency in runs:
            spec = {
                "name": run_name,
                "profile_id": prof_id,
                "profile": inf_store.profile(prof_id).model_dump(mode="json"),
                "dataset_ids": [d.id for d in datasets],
            }
            db.execute(
                "INSERT INTO inference_runs VALUES (?, ?, 'completed', ?, ?, ?, ?, NULL)",
                (run_id, run_name, FIXED_TIMESTAMP, FIXED_TIMESTAMP, json.dumps(spec), 10),
            )
            for ds in datasets:
                db.execute(
                    "INSERT INTO inference_run_datasets VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (
                        run_id,
                        ds.id,
                        ds.name,
                        ds.parquet_path,
                        ds.rows_kept,
                        '{"kind":"text","schema":null,"strict":true}',
                        ds.snapshot_format_version,
                    ),
                )
                for idx in range(ds.rows_kept):
                    payload = {
                        "dataset_id": ds.id,
                        "ordinal": idx,
                        "source_index": idx,
                        "status": "ok",
                        "content": f"answer-{idx + 1}",
                        "parsed": None,
                        "tool_calls": None,
                        "raw_response": None,
                        "validation_errors": [],
                        "finish_reason": "stop",
                        "usage": {"prompt_tokens": 58, "completion_tokens": 24},
                        "latency_ms": latency,
                        "attempts": 1,
                        "error": None,
                    }
                    db.execute(
                        "INSERT INTO inference_results VALUES (?, ?, ?, ?)",
                        (run_id, ds.id, idx, json.dumps(payload)),
                    )

    eval_store = EvaluationStore(root)
    saved_definition = Definition(
        name="Rubric Judge (Accuracy + Conciseness)",
        method_id="exact_match",
        method_config={},
        scoring_source=(
            "def score(result):\n"
            '    return {"accuracy": float(result["matches"]), "conciseness": 0.85}\n'
        ),
        metrics=[
            Metric(name="accuracy", minimum=0.0, maximum=1.0, direction="higher"),
            Metric(name="conciseness", minimum=0.0, maximum=1.0, direction="higher"),
        ],
    )
    eval_store.save_definition(saved_definition)

    eval_specs = [
        ("run-qwen", "Qwen3-32B Judge Eval", 0.9, 0.91),
        ("run-llama", "Llama-3.3-70B Judge Eval", 0.8, 0.78),
        ("run-gpt", "GPT-4.1-mini Judge Eval", 0.7, 0.81),
    ]
    created_evals = []
    for run_id, eval_name, acc_target, conc_target in eval_specs:
        definition = saved_definition.model_copy(update={"name": eval_name})
        created = eval_store.create(run_id, [d.id for d in datasets], definition)
        created_evals.append((created["id"], acc_target, conc_target))

    with catalog_connection(root) as db:
        for ev_id, acc_target, conc_target in created_evals:
            row_counter = 0
            pass_count = round(acc_target * 10)
            for ds in datasets:
                for idx in range(ds.rows_kept):
                    passed = row_counter < pass_count
                    row_counter += 1
                    scores_json = json.dumps(
                        {"accuracy": 1.0 if passed else 0.0, "conciseness": conc_target}
                    )
                    db.execute(
                        (
                            "INSERT INTO evaluation_results VALUES "
                            "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                        ),
                        (
                            ev_id,
                            ds.id,
                            idx,
                            "scored",
                            "scoring",
                            json.dumps({"matches": passed}),
                            scores_json,
                            json.dumps({"candidate": f"answer-{idx + 1}"}),
                            None,
                            12.0,
                            1,
                            None,
                        ),
                    )
            db.execute(
                (
                    "UPDATE evaluation_runs "
                    "SET state='completed', created_at=?, updated_at=? WHERE id=?"
                ),
                (FIXED_TIMESTAMP, FIXED_TIMESTAMP, ev_id),
            )
        db.execute(
            "UPDATE evaluation_definitions SET created_at=?, updated_at=?",
            (FIXED_TIMESTAMP, FIXED_TIMESTAMP),
        )


def main() -> None:
    """Run a temporary catalog on the configured loopback API port."""
    with TemporaryDirectory(prefix="llm-hub-browser-") as temporary:
        root = Path(temporary)
        seed_catalog(root)
        uvicorn.run(
            create_app(root, source_adapter=TrustedSyntheticAdapter()),
            host="127.0.0.1",
            port=int(os.environ.get("WORKBENCH_TEST_API_PORT", "8000")),
        )


if __name__ == "__main__":
    main()
