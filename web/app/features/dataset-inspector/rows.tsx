import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";
import type { ExamplePage } from "../../catalog-types";
import { useShortcut } from "../../shared/browser";
import { formatCount } from "../../shared/format";
import { facetValues, matches, PAGE_SIZE, preview } from "./model";

export function RowIndex({
  go,
  page,
  selected,
}: {
  go: (row: number) => void;
  page: ExamplePage;
  selected: number | null;
}) {
  const segmentId = useId();
  const valueId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [facet, setFacet] = useState<string | null>(null);

  const start = page.examples.length === 0 ? 0 : page.offset + 1;
  const end = page.offset + page.examples.length;
  const hasPrevious = page.offset > 0;
  const hasNext = page.offset + PAGE_SIZE < page.total;
  const facetKeys = [...new Set(page.examples.flatMap((example) => Object.keys(example.segments)))];
  const [facetKey, setFacetKey] = useState<string | null>(() => facetKeys[0] ?? null);
  const facets = facetValues(page.examples, facetKey);
  const items = page.examples
    .map((example, index) => ({ example, row: page.offset + index + 1 }))
    .filter(({ example }) => matches(example, query, facetKey, facet));

  useShortcut("/", () => filterRef.current?.focus());

  // biome-ignore lint/correctness/useExhaustiveDependencies: Selection and filtering change the DOM target to reveal.
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected, query, facet]);

  return (
    <section aria-labelledby="rows-heading" className="flex flex-col h-full min-h-0 border-r border-border bg-card/50">
      <div className="p-3 space-y-2.5 border-b border-border shrink-0">
        <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
          <h2 id="rows-heading" className="font-semibold uppercase tracking-wider">
            Rows
          </h2>
          <span>
            {formatCount(start)}–{formatCount(end)} / {formatCount(page.total)}
          </span>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = query.trim();
            if (/^\d+$/.test(trimmed)) {
              go(Number(trimmed));
              setQuery("");
            }
          }}
          className="relative"
        >
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <Input
            id="row-search"
            aria-label="Filter rows or go to a row number"
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter or row # (/)"
            ref={filterRef}
            value={query}
            className="pl-8 h-8 text-xs"
          />
        </form>

        {facetKeys.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5">
            <select
              id={segmentId}
              aria-label="Segment key"
              value={facetKey ?? ""}
              onChange={(event) => {
                setFacetKey(event.target.value || null);
                setFacet(null);
              }}
              className="h-7 rounded-md border border-input bg-background px-2 text-[11px] font-mono"
            >
              {facetKeys.map((key) => (
                <option key={key} value={key}>
                  {key}
                </option>
              ))}
            </select>
            <select
              id={valueId}
              aria-label="Segment value"
              value={facet === null ? "all" : `value:${facet}`}
              onChange={(event) => setFacet(event.target.value === "all" ? null : event.target.value.slice(6))}
              className="h-7 rounded-md border border-input bg-background px-2 text-[11px] font-mono"
            >
              <option value="all">All values</option>
              {facets.map((value) => (
                <option key={value} value={`value:${value}`}>
                  {value === "" ? "(empty)" : value}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <ol className="flex-1 overflow-y-auto divide-y divide-border/50" ref={listRef}>
        {items.length === 0 ? (
          <li className="px-3 py-6 text-center text-xs text-muted-foreground">No rows on this page match.</li>
        ) : (
          items.map(({ example, row }) => {
            const active = row === selected;
            return (
              <li key={row}>
                <Link
                  aria-current={active ? "true" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    go(row);
                  }}
                  preventScrollReset
                  replace
                  to={`?offset=${page.offset}&row=${row}`}
                  className={cn(
                    "block px-3 py-2.5 transition-colors",
                    active
                      ? "bg-primary/10 border-l-2 border-l-primary"
                      : "hover:bg-muted/50 border-l-2 border-l-transparent",
                  )}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className={cn("font-semibold", active ? "text-primary" : "text-foreground")}>#{row}</span>
                    <span className="truncate text-muted-foreground">
                      {Object.values(example.segments).join(" · ")}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2 leading-snug">{preview(example)}</p>
                </Link>
              </li>
            );
          })
        )}
      </ol>

      <nav
        aria-label="Row pages"
        className="flex items-center justify-between border-t border-border px-2.5 py-2 shrink-0 bg-card"
      >
        <Button variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={!hasPrevious} asChild={hasPrevious}>
          {hasPrevious ? (
            <Link to={`?offset=${Math.max(0, page.offset - PAGE_SIZE)}`}>
              <ChevronLeft className="size-3.5" />
              Prev
            </Link>
          ) : (
            <span>
              <ChevronLeft className="size-3.5" />
              Prev
            </span>
          )}
        </Button>
        <Button variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={!hasNext} asChild={hasNext}>
          {hasNext ? (
            <Link to={`?offset=${page.offset + PAGE_SIZE}`}>
              Next
              <ChevronRight className="size-3.5" />
            </Link>
          ) : (
            <span>
              Next
              <ChevronRight className="size-3.5" />
            </span>
          )}
        </Button>
      </nav>
    </section>
  );
}
