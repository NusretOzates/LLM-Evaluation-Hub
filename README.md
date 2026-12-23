# LLM Evaluation Hub

A local catalog and evaluation workbench for LLM datasets, inference runs, and evaluation comparisons. The backend is written in [Blood](https://github.com/anomalyco/blood) as a single native binary backed by SQLite (via `sql.sqlite` / `bsqlite`), and serves the React workbench in `web/`.

## Setup

Install Clang and the Blood toolchain (`v0.0.20`):

```bash
curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/main/tools/install/install.sh | sh -s -- --version 0.0.20
export PATH="$HOME/.blood/bin:$PATH"
```

Fetch dependencies, check, test, and build the native backend binary from the repository root:

```bash
blood pkg fetch
blood check
blood test
blood build -o ./llm-eval-hub
```

The workbench in `web/` needs Node 22.22 or newer:

```bash
cd web && npm ci
```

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
