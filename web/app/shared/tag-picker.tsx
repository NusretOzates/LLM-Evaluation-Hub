import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { useId, useState } from "react";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";
import type { TagNode } from "../catalog-types";

/** Keep the most recently chosen path, removing redundant ancestors and descendants. */
export function toggleTagPath(selected: string[], path: string): string[] {
  if (selected.includes(path)) return selected.filter((item) => item !== path);
  return [...selected.filter((item) => !item.startsWith(`${path}/`) && !path.startsWith(`${item}/`)), path];
}

type Props = {
  tags: Record<string, TagNode>;
  selected: string[];
  onChange: (path: string) => void;
  mode?: "multiple" | "parent";
};

export function TagPicker({ tags, selected, onChange, mode = "multiple" }: Props) {
  const [query, setQuery] = useState("");
  const group = useId();
  const needle = query.trim().toLocaleLowerCase();

  function matches(node: TagNode): boolean {
    return node.path.toLocaleLowerCase().includes(needle) || Object.values(node.children).some(matches);
  }

  const roots = Object.values(tags).filter(matches);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
        <Input
          id={`${group}-search`}
          aria-label={mode === "parent" ? "Search parent tags" : "Search tags"}
          className="pl-8 h-8 text-xs"
          placeholder="Search tags…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="max-h-56 overflow-y-auto rounded-md border border-border bg-background/60 p-1.5 space-y-0.5">
        {mode === "parent" && (
          <label className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-muted/60 cursor-pointer">
            <input
              type="radio"
              name={group}
              checked={selected.length === 0}
              onChange={() => onChange("")}
              className="accent-primary"
            />
            <span className="font-medium">Top level</span>
            <span className="text-muted-foreground text-[11px]">No parent tag</span>
          </label>
        )}
        {roots.length ? (
          <ul aria-label={mode === "parent" ? "Parent tags" : "Available tags"} className="space-y-0.5">
            {roots
              .sort((a, b) => a.path.localeCompare(b.path))
              .map((node) => (
                <TagPickerNode
                  key={node.path}
                  node={node}
                  selected={selected}
                  onChange={onChange}
                  mode={mode}
                  group={group}
                  needle={needle}
                  matches={matches}
                />
              ))}
          </ul>
        ) : (
          <p className="py-4 text-center text-xs text-muted-foreground">
            {needle ? "No matching tags." : "No tags yet."}
          </p>
        )}
      </div>
    </div>
  );
}

function TagPickerNode({
  node,
  selected,
  onChange,
  mode,
  group,
  needle,
  matches,
}: Omit<Props, "tags"> & { node: TagNode; group: string; needle: string; matches: (node: TagNode) => boolean }) {
  const [expanded, setExpanded] = useState(true);
  const children = Object.values(node.children)
    .filter(matches)
    .sort((a, b) => a.path.localeCompare(b.path));
  const inherited = selected.some((path) => path.startsWith(`${node.path}/`));
  const isSelected = selected.includes(node.path);
  const open = needle.length > 0 || expanded;
  const name = node.path.split("/").at(-1);

  return (
    <li>
      <div
        className={cn(
          "flex items-center gap-1 rounded-md px-1.5 py-1 text-xs transition-colors",
          isSelected ? "bg-accent text-accent-foreground" : "hover:bg-muted/60",
        )}
      >
        {children.length ? (
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded hover:bg-muted text-muted-foreground cursor-pointer"
            aria-label={`${open ? "Collapse" : "Expand"} ${node.path}`}
            aria-expanded={open}
            onClick={() => setExpanded(!expanded)}
          >
            {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          </button>
        ) : (
          <span className="size-5 shrink-0" />
        )}
        <label title={node.path} className="flex flex-1 items-center gap-2 min-w-0 cursor-pointer">
          <input
            type={mode === "parent" ? "radio" : "checkbox"}
            name={mode === "parent" ? group : undefined}
            aria-label={node.path}
            checked={isSelected}
            onChange={() => onChange(node.path)}
            className="accent-primary shrink-0"
          />
          <span className="truncate font-medium">{name}</span>
          {inherited && mode !== "parent" && (
            <span className="text-[10px] text-muted-foreground ml-auto shrink-0">via child</span>
          )}
        </label>
      </div>
      {children.length > 0 && open && (
        <ul className="pl-4 border-l border-border/60 ml-3 mt-0.5 space-y-0.5">
          {children.map((child) => (
            <TagPickerNode
              key={child.path}
              node={child}
              selected={selected}
              onChange={onChange}
              mode={mode}
              group={group}
              needle={needle}
              matches={matches}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
