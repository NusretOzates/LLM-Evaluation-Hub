# LLM Evaluation Hub

A local catalog and evaluation workbench for LLM datasets, inference runs, and evaluation comparisons. The backend is written in [Blood](https://github.com/anomalyco/blood) as a single native binary backed by SQLite (via `sql.sqlite` / `bsqlite`), and serves the React workbench in `web/`.

## Setup

Install Clang and the Blood toolchain (`v0.0.20`):

```bash
curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/main/tools/install/install.sh | sh -s -- --version 0.0.20
export PATH="$HOME/.blood/bin:$PATH"
```

Fetch dependencies, check, lint, test, and build the native backend binary from the repository root:

```bash
blood pkg fetch
blood check
blood lint
blood test
blood build -o ./llm-eval-hub
```

The workbench in `web/` needs Node 22.22 or newer:

```bash
cd web && npm ci
```

## Architecture & Code Map

All backend code lives under `src/` and compiles into a single native executable (`entry: "hub.main"` in `package.blood`). Every public type, service, layer, and function carries `///` docstrings inspectable with `blood map` and `blood show`:

```text
src/
├── main.blood                  # CLI/env config, server startup, graceful shutdown, worker wiring
├── api.blood                   # hub.api: HubApp HTTP router (63 routes), CORS, JSON error contract
├── overview.blood              # hub.overview: dashboard counts, dataset activity, multi-run comparison
├── records.blood               # hub.records: ProcessedExample & conversation/tool validation
├── jsonschema.blood            # hub.jsonschema: Draft 2020-12 schema checker & validator
├── db/                         # hub.db
│   ├── actor.blood             # Single-owner Channel-backed SQLite actor (run_db_actor / DbClient)
│   ├── schema.blood            # SQLite schema v8 DDL, initialization, starter-seed copy helper
│   └── seed.blood              # Starter demo catalog (--write-seed) & Playwright E2E fixture (--e2e-seed)
├── util/                       # hub.util
│   ├── errors.blood            # Diagnostic, HubError constructors, resource ceilings
│   ├── json.blood              # JSON builders/accessors, deep equality, sorted encode, budgets
│   └── web.blood               # UUIDv4, RFC 3339 timestamps, SHA-256, URL/HF validators, query helpers
├── pyeval/                     # hub.pyeval (capability-free pure-Blood Python-subset sandbox)
│   ├── lexer.blood             # Indentation-aware tokenizer
│   ├── parser.blood            # Arena-indexed AST & recursive-descent parser
│   ├── runtime.blood           # run_entrypoint, PyVal, JSON conversion, statement execution
│   ├── eval.blood              # Expressions, f-strings, slicing, binary/comparison operators
│   └── builtins.blood          # Call dispatch, string/list/dict methods, json module, builtins
├── catalog/                    # hub.catalog
│   ├── tags.blood              # Tag forest CRUD, impact calculation, delete with promote_children
│   └── datasets.blood          # Dataset CRUD, trash/restore/purge, pagination, registration
├── imports/                    # hub.imports
│   ├── sources.blood           # SourceAdapter service, HuggingFaceSource, SyntheticE2eSource
│   ├── previews.blood          # Transient SampleCache, sample creation, processor preview
│   └── jobs.blood              # Idempotent job submission, cancel, recovery, background worker
├── inference/                  # hub.inference
│   ├── contracts.blood         # ConnectionProfile, OutputFormat, Generation, RowResult & parsers
│   ├── transport.blood         # Chat Completions request compiler, HTTP retries, response classifier
│   ├── store.blood             # Profile/output/run SQLite CRUD, preview, test, admission lock
│   └── worker.blood            # Startup recovery & background inference worker
├── evaluation/                 # hub.evaluation
│   ├── contracts.blood         # Method registry (exact_match, llm_judge), prompt rendering, scoring
│   ├── store.blood             # Definition & evaluation run CRUD, preflight, method preview/test
│   ├── summary.blood           # Scoped results pagination, grouped summaries, row evidence detail
│   └── worker.blood            # Startup recovery & background evaluation worker
└── hub_tests.blood             # Unit & integration tests (in-memory SQLite, http.Client.Stub, http.call)
```

### Exploring the codebase with Blood CLI

```bash
blood map src/catalog/               # List all symbols & signatures in a module
blood show hub.catalog.delete_tag    # View full docstring, signature, and implementation
blood show hub.db.run_db_actor       # Inspect the single-owner SQLite channel actor
```

### Concurrency & Capability Design

- **Single-owner SQLite actor (`hub.db.run_db_actor` / `hub.db.DbClient`)**: Because `bsqlite` holds an exclusive file-level writer lock per open database, one task owns `sql.sqlite.Open(catalog.sqlite)` and serves requests over a bounded `std.sync.Channel<DbReq>`, while the HTTP server and the 3 background workers (imports, inference, evaluation) share it via `DbClient(sink)`.
- **Zero-capability script sandbox (`hub.pyeval`)**: User-supplied `process`, `preprocess`, and `score` Python scripts execute in pure Blood with no `needs { ... }` host capabilities, bounded by step count (`500_000`), call depth (`100`), and JSON size limits (`1 MiB`).
- **Testable seams via `service` / `layer`**: `sql.Db`, `http.Client`, and `hub.imports.SourceAdapter` swap cleanly between live production layers and deterministic test layers (`sql.sqlite.Memory`, `http.Client.Stub`, `hub.imports.SyntheticE2eSource`).

## Run the API and workbench

Start the Blood API server:

```bash
LLM_EVAL_CATALOG=data/catalog ./llm-eval-hub --host 127.0.0.1 --port 8000
```

Useful CLI flags and environment variables:

- `--host` / `LLM_EVAL_HOST`: bind IPv4 address (default `127.0.0.1`)
- `--port` / `LLM_EVAL_PORT`: listen port (default `8000`)
- `--catalog` / `LLM_EVAL_CATALOG`: catalog directory storing `catalog.sqlite` (default `data/catalog`)
- `--seed` / `LLM_EVAL_SEED`: directory containing a starter `catalog.sqlite` to copy into an empty catalog
- `--write-seed DIR`: generate a fresh starter `catalog.sqlite` in `DIR`
- `--e2e-seed`: start with a deterministic browser-test fixture catalog and synthetic import source
- `--health URL`: probe a running server's `/health` endpoint and exit `0` on HTTP 200
- `LLM_EVAL_ORIGINS`: comma-separated CORS allowlist
- `HF_TOKEN`: optional Hugging Face token for private dataset imports

Start the React workbench:

```bash
cd web && npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173/datasets`.

## Run with Docker

```bash
docker compose up --build
```

Open `http://127.0.0.1:8080/datasets`. Set `LLM_EVAL_SEED=/opt/llm-eval/seed` to initialize an empty catalog volume with the starter datasets.
