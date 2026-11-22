import { Check, ChevronDown, ChevronUp, Copy, Wrench } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { ConversationView } from "~/components/workbench/conversation-view";
import { JsonCodeBlock } from "~/components/workbench/json-block";
import type { ExamplePage } from "../../catalog-types";
import { useShortcut } from "../../shared/browser";
import { formatCount } from "../../shared/format";
import { formatValue } from "./model";

export function RowViewer({
  go,
  page,
  selected,
}: {
  go: (row: number) => void;
  page: ExamplePage;
  selected: number | null;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [raw, setRaw] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const example = selected === null ? undefined : page.examples[selected - page.offset - 1];

  useShortcut("j", () => {
    if (selected !== null) go(selected + 1);
  });
  useShortcut("k", () => {
    if (selected !== null) go(selected - 1);
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: A row change resets scroll and transient copy feedback.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
    setCopyState("idle");
  }, [selected]);

  if (example === undefined || selected === null) {
    return (
      <section aria-label="Row" className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
        {page.total === 0 ? (
          <p>This dataset has no stored rows.</p>
        ) : (
          <p>
            This page is past the last row.{" "}
            <Link to="?offset=0" className="text-primary underline">
              Go to the first row
            </Link>
            .
          </p>
        )}
      </section>
    );
  }

  const segments = Object.entries(example.segments);
  const extras = Object.entries(example.extras);
  const tools = example.tools ?? [];

  return (
    <section aria-labelledby="row-title" className="flex flex-col flex-1 min-w-0 min-h-0 bg-background">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2.5 shrink-0 bg-card/40">
        <div className="flex items-center gap-2">
          <h2 id="row-title" tabIndex={-1} className="text-sm font-semibold">
            Example <span className="font-mono text-primary">#{formatCount(selected)}</span>
            <span className="text-muted-foreground font-normal"> of {formatCount(page.total)}</span>
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-md border border-border bg-muted/50 p-0.5">
            <button
              type="button"
              onClick={() => setRaw(false)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                !raw ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Rendered
            </button>
            <button
              type="button"
              onClick={() => setRaw(true)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                raw ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              JSON
            </button>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="h-7.5 px-2.5 text-xs"
            onClick={() => {
              void Promise.resolve()
                .then(() => navigator.clipboard.writeText(JSON.stringify(example, null, 2)))
                .then(
                  () => setCopyState("copied"),
                  () => setCopyState("failed"),
                );
            }}
          >
            {copyState === "copied" ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
            {copyState === "copied" ? "Copied" : copyState === "failed" ? "Failed" : "Copy"}
          </Button>

          <div className="flex items-center gap-1 ml-1">
            <Button
              aria-label="Previous row"
              variant="outline"
              size="icon-sm"
              className="size-7.5"
              disabled={selected <= 1}
              onClick={() => go(selected - 1)}
              title="Previous row (k)"
            >
              <ChevronUp className="size-3.5" />
            </Button>
            <Button
              aria-label="Next row"
              variant="outline"
              size="icon-sm"
              className="size-7.5"
              disabled={selected >= page.total}
              onClick={() => go(selected + 1)}
              title="Next row (j)"
            >
              <ChevronDown className="size-3.5" />
            </Button>
          </div>
        </div>
      </header>

      {segments.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 px-5 py-2 bg-muted/20 shrink-0">
          {segments.map(([key, value]) => (
            <Badge key={key} variant="outline" className="font-mono text-[11px]">
              <span className="text-muted-foreground mr-1">{key}:</span>
              {value}
            </Badge>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-5 space-y-5" ref={bodyRef}>
        {raw ? (
          <JsonCodeBlock title={`Example #${selected}`} value={example} maxHeight="max-h-none" />
        ) : (
          <>
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Conversation</h3>
              <ConversationView conversation={example.conversation} />
            </div>

            {example.expected_output !== null && example.expected_output !== undefined && (
              <section className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] p-3.5 space-y-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Expected Output
                </h3>
                {typeof example.expected_output === "string" ? (
                  <p className="text-sm whitespace-pre-wrap break-words">{example.expected_output}</p>
                ) : (
                  <pre className="text-xs font-mono whitespace-pre-wrap break-words">
                    {formatValue(example.expected_output)}
                  </pre>
                )}
              </section>
            )}

            {extras.length > 0 && (
              <section className="rounded-lg border border-border bg-card p-3.5 space-y-2.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Extras</h3>
                <dl className="space-y-2.5 text-xs">
                  {extras.map(([key, value]) => (
                    <div key={key} className="space-y-1">
                      <dt className="font-mono font-semibold text-muted-foreground">{key}</dt>
                      <dd>
                        {typeof value === "string" ? (
                          <p className="text-sm whitespace-pre-wrap break-words">{value}</p>
                        ) : (
                          <pre className="rounded bg-muted/50 p-2 font-mono text-xs whitespace-pre-wrap break-words">
                            {formatValue(value)}
                          </pre>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {tools.length > 0 && (
              <details className="rounded-lg border border-border bg-card p-3.5">
                <summary className="cursor-pointer flex items-center gap-2 text-xs font-semibold select-none">
                  <Wrench className="size-3.5 text-primary" />
                  Available Tools ({tools.length})
                </summary>
                <div className="pt-3">
                  <JsonCodeBlock value={tools} maxHeight="max-h-72" />
                </div>
              </details>
            )}
          </>
        )}
      </div>
    </section>
  );
}
