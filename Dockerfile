FROM ubuntu:24.04 AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    clang \
    curl \
    git \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/main/tools/install/install.sh | sh -s -- --version 0.0.20
ENV PATH="/root/.blood/bin:$PATH"

WORKDIR /build

COPY package.blood package.lock ./
RUN blood pkg fetch

COPY src ./src
RUN blood build -o /app/llm-eval-hub
RUN /app/llm-eval-hub --write-seed /opt/llm-eval/seed

FROM ubuntu:24.04

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV LLM_EVAL_CATALOG=/var/lib/llm-eval/catalog

WORKDIR /app

COPY --from=builder /app/llm-eval-hub /app/llm-eval-hub
COPY --from=builder /opt/llm-eval/seed /opt/llm-eval/seed

EXPOSE 8000

CMD ["/app/llm-eval-hub", "--host", "0.0.0.0", "--port", "8000"]
