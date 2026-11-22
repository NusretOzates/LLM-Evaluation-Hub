import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  Database,
  FolderTree,
  GitBranch,
  Layers,
  Maximize2,
  Minus,
  Minimize2,
  Network,
  Plus,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import type { TagNode } from "../../catalog";

export type GraphOrientation = "horizontal" | "vertical";

const ROOT_ID = "__root__";

interface BranchPalette {
  stroke: string;
  strokeSoft: string;
  dot: string;
  accentBar: string;
  badgeBg: string;
  ring: string;
  glow: string;
}

const BRANCH_PALETTES: BranchPalette[] = [
  {
    stroke: "#4f46e5",
    strokeSoft: "rgba(79, 70, 229, 0.42)",
    dot: "bg-indigo-500",
    accentBar: "bg-indigo-500",
    badgeBg: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
    ring: "ring-indigo-500/45 border-indigo-500/70",
    glow: "shadow-[0_0_0_3px_rgba(79,70,229,0.16)]",
  },
  {
    stroke: "#0284c7",
    strokeSoft: "rgba(2, 132, 199, 0.42)",
    dot: "bg-sky-500",
    accentBar: "bg-sky-500",
    badgeBg: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25",
    ring: "ring-sky-500/45 border-sky-500/70",
    glow: "shadow-[0_0_0_3px_rgba(2,132,199,0.16)]",
  },
  {
    stroke: "#059669",
    strokeSoft: "rgba(5, 150, 105, 0.42)",
    dot: "bg-emerald-500",
    accentBar: "bg-emerald-500",
    badgeBg: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    ring: "ring-emerald-500/45 border-emerald-500/70",
    glow: "shadow-[0_0_0_3px_rgba(5,150,105,0.16)]",
  },
  {
    stroke: "#d97706",
    strokeSoft: "rgba(217, 119, 6, 0.42)",
    dot: "bg-amber-500",
    accentBar: "bg-amber-500",
    badgeBg: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
    ring: "ring-amber-500/45 border-amber-500/70",
    glow: "shadow-[0_0_0_3px_rgba(217,119,6,0.16)]",
  },
  {
    stroke: "#7c3aed",
    strokeSoft: "rgba(124, 58, 237, 0.42)",
    dot: "bg-violet-500",
    accentBar: "bg-violet-500",
    badgeBg: "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25",
    ring: "ring-violet-500/45 border-violet-500/70",
    glow: "shadow-[0_0_0_3px_rgba(124,58,237,0.16)]",
  },
  {
    stroke: "#e11d48",
    strokeSoft: "rgba(225, 29, 72, 0.42)",
    dot: "bg-rose-500",
    accentBar: "bg-rose-500",
    badgeBg: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
    ring: "ring-rose-500/45 border-rose-500/70",
    glow: "shadow-[0_0_0_3px_rgba(225,29,72,0.16)]",
  },
];

interface PositionedNode {
  id: string;
  label: string;
  path: string;
  isRoot: boolean;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  childCount: number;
  hiddenDescendantCount: number;
  branchCount: number;
  directCount: number;
  palette: BranchPalette;
  collapsed: boolean;
  matchesSearch: boolean;
  inSearchBranch: boolean;
}

interface PositionedEdge {
  id: string;
  from: PositionedNode;
  to: PositionedNode;
  palette: BranchPalette;
}

interface LayoutResult {
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  width: number;
  height: number;
}

const H_NODE_W = 192;
const H_NODE_H = 68;
const H_ROOT_W = 152;
const H_ROOT_H = 64;
const H_LEVEL_GAP = 56;
const H_SIBLING_GAP = 20;

const V_NODE_W = 192;
const V_NODE_H = 72;
const V_ROOT_W = 172;
const V_ROOT_H = 60;
const V_LEVEL_GAP = 64;
const V_SIBLING_GAP = 20;

const CANVAS_PAD = 32;

function countDescendants(node: TagNode): number {
  const children = Object.values(node.children);
  let total = children.length;
  for (const child of children) {
    total += countDescendants(child);
  }
  return total;
}

function nodeMatchesNeedle(node: TagNode, needle: string): boolean {
  if (!needle) return false;
  return node.path.toLocaleLowerCase().includes(needle);
}

function subtreeMatchesNeedle(node: TagNode, needle: string): boolean {
  if (!needle) return true;
  if (nodeMatchesNeedle(node, needle)) return true;
  return Object.values(node.children).some((child) => subtreeMatchesNeedle(child, needle));
}

function computeTreeLayout({
  forest,
  counts,
  directCounts,
  totalDatasets,
  collapsed,
  needle,
  orientation,
}: {
  forest: Record<string, TagNode>;
  counts: Map<string, number>;
  directCounts: Map<string, number>;
  totalDatasets: number;
  collapsed: Set<string>;
  needle: string;
  orientation: GraphOrientation;
}): LayoutResult {
  const topLevel = Object.values(forest).sort((a, b) => a.path.localeCompare(b.path));
  const rootPalette = BRANCH_PALETTES[0];

  interface InternalTree {
    id: string;
    label: string;
    path: string;
    isRoot: boolean;
    depth: number;
    width: number;
    height: number;
    childCount: number;
    hiddenDescendantCount: number;
    branchCount: number;
    directCount: number;
    palette: BranchPalette;
    isCollapsed: boolean;
    matchesSearch: boolean;
    inSearchBranch: boolean;
    children: InternalTree[];
    span: number;
    x: number;
    y: number;
  }

  const isHorizontal = orientation === "horizontal";
  const nodeW = isHorizontal ? H_NODE_W : V_NODE_W;
  const nodeH = isHorizontal ? H_NODE_H : V_NODE_H;
  const rootW = isHorizontal ? H_ROOT_W : V_ROOT_W;
  const rootH = isHorizontal ? H_ROOT_H : V_ROOT_H;
  const levelGap = isHorizontal ? H_LEVEL_GAP : V_LEVEL_GAP;
  const siblingGap = isHorizontal ? H_SIBLING_GAP : V_SIBLING_GAP;

  function buildNode(node: TagNode, depth: number, palette: BranchPalette): InternalTree {
    const sortedChildren = Object.values(node.children).sort((a, b) => a.path.localeCompare(b.path));
    const hasSearch = needle.length > 0;
    const isCollapsed = !hasSearch && collapsed.has(node.path);
    const visibleChildren = isCollapsed ? [] : sortedChildren.map((child) => buildNode(child, depth + 1, palette));

    return {
      id: node.path,
      label: node.path.split("/").at(-1) ?? node.path,
      path: node.path,
      isRoot: false,
      depth,
      width: nodeW,
      height: nodeH,
      childCount: sortedChildren.length,
      hiddenDescendantCount: isCollapsed ? countDescendants(node) : 0,
      branchCount: counts.get(node.path) ?? 0,
      directCount: directCounts.get(node.path) ?? 0,
      palette,
      isCollapsed,
      matchesSearch: nodeMatchesNeedle(node, needle),
      inSearchBranch: subtreeMatchesNeedle(node, needle),
      children: visibleChildren,
      span: 0,
      x: 0,
      y: 0,
    };
  }

  const rootChildren = topLevel.map((node, index) =>
    buildNode(node, 1, BRANCH_PALETTES[index % BRANCH_PALETTES.length]),
  );

  const rootTree: InternalTree = {
    id: ROOT_ID,
    label: "Taxonomy",
    path: "",
    isRoot: true,
    depth: 0,
    width: rootW,
    height: rootH,
    childCount: topLevel.length,
    hiddenDescendantCount: 0,
    branchCount: totalDatasets,
    directCount: totalDatasets,
    palette: rootPalette,
    isCollapsed: false,
    matchesSearch: false,
    inSearchBranch: true,
    children: rootChildren,
    span: 0,
    x: 0,
    y: 0,
  };

  function measure(tree: InternalTree): number {
    const primarySize = isHorizontal ? tree.height : tree.width;
    if (tree.children.length === 0) {
      tree.span = primarySize;
      return tree.span;
    }
    let childrenSpan = 0;
    for (let i = 0; i < tree.children.length; i++) {
      childrenSpan += measure(tree.children[i]);
      if (i > 0) childrenSpan += siblingGap;
    }
    tree.span = Math.max(primarySize, childrenSpan);
    return tree.span;
  }

  measure(rootTree);

  const levelOffsets: number[] = [CANVAS_PAD];
  function ensureLevelOffset(depth: number): number {
    while (levelOffsets.length <= depth) {
      const prevDepth = levelOffsets.length - 1;
      const prevSize = prevDepth === 0 ? (isHorizontal ? rootW : rootH) : isHorizontal ? nodeW : nodeH;
      levelOffsets.push(levelOffsets[prevDepth] + prevSize + levelGap);
    }
    return levelOffsets[depth];
  }

  function assignPositions(tree: InternalTree, spanStart: number) {
    const depthPos = ensureLevelOffset(tree.depth);
    if (isHorizontal) {
      tree.x = depthPos;
      tree.y = spanStart + (tree.span - tree.height) / 2;
    } else {
      tree.x = spanStart + (tree.span - tree.width) / 2;
      tree.y = depthPos;
    }

    if (tree.children.length === 0) return;

    const totalChildrenSpan =
      tree.children.reduce((acc, child) => acc + child.span, 0) + siblingGap * (tree.children.length - 1);
    let cursor = spanStart + (tree.span - totalChildrenSpan) / 2;
    for (const child of tree.children) {
      assignPositions(child, cursor);
      cursor += child.span + siblingGap;
    }
  }

  assignPositions(rootTree, CANVAS_PAD);

  const nodes: PositionedNode[] = [];
  const edges: PositionedEdge[] = [];
  let maxX = 0;
  let maxY = 0;

  function collect(tree: InternalTree, parentNode: PositionedNode | null) {
    const positioned: PositionedNode = {
      id: tree.id,
      label: tree.label,
      path: tree.path,
      isRoot: tree.isRoot,
      depth: tree.depth,
      x: tree.x,
      y: tree.y,
      width: tree.width,
      height: tree.height,
      childCount: tree.childCount,
      hiddenDescendantCount: tree.hiddenDescendantCount,
      branchCount: tree.branchCount,
      directCount: tree.directCount,
      palette: tree.palette,
      collapsed: tree.isCollapsed,
      matchesSearch: tree.matchesSearch,
      inSearchBranch: tree.inSearchBranch,
    };
    nodes.push(positioned);
    maxX = Math.max(maxX, positioned.x + positioned.width);
    maxY = Math.max(maxY, positioned.y + positioned.height);

    if (parentNode) {
      edges.push({
        id: `${parentNode.id}->${positioned.id}`,
        from: parentNode,
        to: positioned,
        palette: positioned.palette,
      });
    }

    for (const child of tree.children) {
      collect(child, positioned);
    }
  }

  collect(rootTree, null);

  return {
    nodes,
    edges,
    width: Math.max(520, maxX + CANVAS_PAD),
    height: Math.max(360, maxY + CANVAS_PAD),
  };
}

function edgeCurvePath(edge: PositionedEdge, orientation: GraphOrientation): string {
  if (orientation === "horizontal") {
    const x1 = edge.from.x + edge.from.width;
    const y1 = edge.from.y + edge.from.height / 2;
    const x2 = edge.to.x;
    const y2 = edge.to.y + edge.to.height / 2;
    const midX = x1 + (x2 - x1) * 0.52;
    return `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
  }
  const x1 = edge.from.x + edge.from.width / 2;
  const y1 = edge.from.y + edge.from.height;
  const x2 = edge.to.x + edge.to.width / 2;
  const y2 = edge.to.y;
  const midY = y1 + (y2 - y1) * 0.52;
  return `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
}

function getAncestorSet(path: string): Set<string> {
  const ancestors = new Set<string>([ROOT_ID]);
  if (!path) return ancestors;
  const parts = path.split("/");
  for (let i = 1; i <= parts.length; i++) {
    ancestors.add(parts.slice(0, i).join("/"));
  }
  return ancestors;
}

export function TagHierarchyGraph({
  forest,
  selected,
  needle,
  counts,
  directCounts,
  totalDatasets,
  totalTags,
  onSelect,
  onCreate,
}: {
  forest: Record<string, TagNode>;
  selected: string;
  needle: string;
  counts: Map<string, number>;
  directCounts: Map<string, number>;
  totalDatasets: number;
  totalTags: number;
  onSelect: (path: string) => void;
  onCreate: (parent: string) => void;
}) {
  const [orientation, setOrientation] = useState<GraphOrientation>("horizontal");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [hoveredPath, setHoveredPath] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragOriginRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null);

  const layout = useMemo(
    () =>
      computeTreeLayout({
        forest,
        counts,
        directCounts,
        totalDatasets,
        collapsed,
        needle,
        orientation,
      }),
    [forest, counts, directCounts, totalDatasets, collapsed, needle, orientation],
  );

  const fitToView = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    if (vw <= 0 || vh <= 0) return;

    const padding = 20;
    const scaleX = (vw - padding * 2) / layout.width;
    const scaleY = (vh - padding * 2) / layout.height;
    const rawScale = Math.min(scaleX, scaleY);
    // Keep 1:1 native pixel crispness whenever the graph fits cleanly without downscaling.
    const nextZoom = rawScale >= 0.96 ? 1 : Math.max(0.5, Number(rawScale.toFixed(2)));
    const nextPanX = Math.round((vw - layout.width * nextZoom) / 2);
    const nextPanY = Math.round((vh - layout.height * nextZoom) / 2);
    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
  }, [layout.width, layout.height]);

  useEffect(() => {
    const id = requestAnimationFrame(() => fitToView());
    return () => cancelAnimationFrame(id);
  }, [fitToView]);

  const activeFocus = hoveredPath ?? (selected || null);
  const activeAncestors = useMemo(() => (activeFocus ? getAncestorSet(activeFocus) : null), [activeFocus]);

  const isEdgeHighlighted = useCallback(
    (edge: PositionedEdge) => {
      if (!activeFocus || !activeAncestors) return false;
      // Ancestor chain up to root
      if (activeAncestors.has(edge.from.id) && activeAncestors.has(edge.to.id)) return true;
      // Descendants of the focused node
      if (
        edge.from.path === activeFocus ||
        edge.from.path.startsWith(`${activeFocus}/`) ||
        edge.to.path.startsWith(`${activeFocus}/`)
      ) {
        return true;
      }
      return false;
    },
    [activeFocus, activeAncestors],
  );

  const allParentPaths = useMemo(() => {
    const parents: string[] = [];
    function walk(nodes: Record<string, TagNode>) {
      for (const node of Object.values(nodes)) {
        if (Object.keys(node.children).length > 0) {
          parents.push(node.path);
          walk(node.children);
        }
      }
    }
    walk(forest);
    return parents;
  }, [forest]);

  function toggleCollapse(path: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("[data-graph-node]") || target.closest("[data-graph-control]")) return;
    setIsPanning(true);
    dragOriginRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragOriginRef.current) return;
    const dx = event.clientX - dragOriginRef.current.startX;
    const dy = event.clientY - dragOriginRef.current.startY;
    setPan({
      x: dragOriginRef.current.panX + dx,
      y: dragOriginRef.current.panY + dy,
    });
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragOriginRef.current) return;
    dragOriginRef.current = null;
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function adjustZoom(delta: number) {
    const viewport = viewportRef.current;
    const nextZoom = Number(Math.min(1.6, Math.max(0.45, zoom + delta)).toFixed(2));
    if (!viewport || nextZoom === zoom) {
      setZoom(nextZoom);
      return;
    }
    const cx = viewport.clientWidth / 2;
    const cy = viewport.clientHeight / 2;
    const ratio = nextZoom / zoom;
    setPan({
      x: Math.round(cx - (cx - pan.x) * ratio),
      y: Math.round(cy - (cy - pan.y) * ratio),
    });
    setZoom(nextZoom);
  }

  function handleWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    adjustZoom(event.deltaY < 0 ? 0.1 : -0.1);
  }

  const branchLegend = useMemo(
    () =>
      Object.values(forest)
        .sort((a, b) => a.path.localeCompare(b.path))
        .map((node, index) => ({
          path: node.path,
          palette: BRANCH_PALETTES[index % BRANCH_PALETTES.length],
          count: counts.get(node.path) ?? 0,
        })),
    [forest, counts],
  );

  return (
    <div className="flex flex-col h-full">
      {/* Graph Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-card/85 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => setOrientation("horizontal")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                orientation === "horizontal"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <GitBranch className="size-3.5 rotate-90" />
              Left → Right
            </button>
            <button
              type="button"
              onClick={() => setOrientation("vertical")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                orientation === "vertical"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Network className="size-3.5" />
              Top → Down
            </button>
          </div>

          {allParentPaths.length > 0 && (
            <div className="hidden sm:inline-flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={() => setCollapsed(new Set())}
                disabled={collapsed.size === 0}
              >
                <Maximize2 className="size-3" />
                Expand all
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={() => setCollapsed(new Set(allParentPaths))}
                disabled={collapsed.size === allParentPaths.length}
              >
                <Minimize2 className="size-3" />
                Collapse
              </Button>
            </div>
          )}
        </div>

        {/* Zoom & Fit Controls */}
        <div className="flex items-center gap-1" data-graph-control>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="size-7"
            aria-label="Zoom out"
            onClick={() => adjustZoom(-0.15)}
          >
            <Minus className="size-3.5" />
          </Button>
          <span className="min-w-11 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="size-7"
            aria-label="Zoom in"
            onClick={() => adjustZoom(0.15)}
          >
            <Plus className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-[11px] ml-1"
            onClick={fitToView}
            title="Fit hierarchy to canvas"
          >
            <Crosshair className="size-3" />
            Fit
          </Button>
        </div>
      </div>

      {/* Interactive Pan/Zoom Tree Canvas */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        className={cn(
          "relative flex-1 min-h-[500px] overflow-hidden studio-canvas select-none",
          isPanning ? "cursor-grabbing" : "cursor-grab",
        )}
      >
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{
            width: layout.width,
            height: layout.height,
            transform:
              zoom === 1
                ? `translate(${Math.round(pan.x)}px, ${Math.round(pan.y)}px)`
                : `translate(${Math.round(pan.x)}px, ${Math.round(pan.y)}px) scale(${zoom})`,
          }}
        >
          {/* SVG Edges Layer */}
          <svg
            aria-hidden="true"
            width={layout.width}
            height={layout.height}
            className="pointer-events-none absolute inset-0 overflow-visible"
          >
            {layout.edges.map((edge) => {
              const highlighted = isEdgeHighlighted(edge);
              const dimmed = (Boolean(activeFocus) && !highlighted) || (Boolean(needle) && !edge.to.inSearchBranch);
              const pathD = edgeCurvePath(edge, orientation);
              const targetX = orientation === "horizontal" ? edge.to.x : edge.to.x + edge.to.width / 2;
              const targetY = orientation === "horizontal" ? edge.to.y + edge.to.height / 2 : edge.to.y;

              return (
                <g key={edge.id} className="transition-opacity duration-200" style={{ opacity: dimmed ? 0.24 : 1 }}>
                  {highlighted && (
                    <path
                      d={pathD}
                      fill="none"
                      stroke={edge.palette.stroke}
                      strokeOpacity={0.22}
                      strokeWidth={7}
                      strokeLinecap="round"
                    />
                  )}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={highlighted ? edge.palette.stroke : edge.palette.strokeSoft}
                    strokeWidth={highlighted ? 2.5 : 2}
                    strokeLinecap="round"
                  />
                  {/* Terminal dot on child port */}
                  <circle
                    cx={targetX}
                    cy={targetY}
                    r={highlighted ? 4 : 3}
                    fill={highlighted ? edge.palette.stroke : "var(--card)"}
                    stroke={edge.palette.stroke}
                    strokeWidth={1.75}
                  />
                </g>
              );
            })}
          </svg>

          {/* Interactive HTML Nodes Layer */}
          {layout.nodes.map((node) => {
            const isSelected = !node.isRoot && selected === node.path;
            const isInLineage =
              activeFocus && activeAncestors
                ? activeAncestors.has(node.id) || node.path === activeFocus || node.path.startsWith(`${activeFocus}/`)
                : true;
            const isDimmed = (Boolean(needle) && !node.inSearchBranch) || (Boolean(activeFocus) && !isInLineage);

            if (node.isRoot) {
              return (
                <div
                  key={node.id}
                  data-graph-node
                  style={{
                    left: node.x,
                    top: node.y,
                    width: node.width,
                    height: node.height,
                  }}
                  className={cn(
                    "absolute rounded-xl border border-border/90 bg-card/95 backdrop-blur-xs shadow-sm transition-all duration-150",
                    "flex items-center justify-between gap-2 px-3.5",
                    !selected && "ring-2 ring-primary/35 border-primary/60",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelect("")}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer flex-1"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
                      <FolderTree className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">All Tags</p>
                      <p className="text-[10px] font-mono text-muted-foreground">
                        {totalTags} {totalTags === 1 ? "node" : "nodes"}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label="Add top-level tag"
                    title="Add top-level tag"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCreate("");
                    }}
                    className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border/80 bg-muted/50 text-muted-foreground hover:bg-primary hover:text-primary-foreground hover:border-primary transition-colors cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                  </button>

                  {/* Outgoing port dot */}
                  {node.childCount > 0 && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none absolute size-2.5 rounded-full border-2 border-primary bg-card",
                        orientation === "horizontal"
                          ? "-right-[5px] top-1/2 -translate-y-1/2"
                          : "left-1/2 -bottom-[5px] -translate-x-1/2",
                      )}
                    />
                  )}
                </div>
              );
            }

            return (
              <div
                key={node.id}
                data-graph-node
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                  opacity: isDimmed ? 0.38 : 1,
                }}
                className={cn(
                  "group absolute rounded-xl border bg-card transition-all duration-150",
                  "shadow-sm hover:shadow-md",
                  isSelected
                    ? cn("ring-2", node.palette.ring, node.palette.glow)
                    : node.matchesSearch
                      ? "border-amber-500 ring-2 ring-amber-500/35"
                      : "border-border/90 hover:border-foreground/30",
                )}
              >
                {/* Branch color accent bar */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute rounded-full",
                    node.palette.accentBar,
                    orientation === "horizontal" ? "left-1.5 top-2.5 bottom-2.5 w-1" : "top-1.5 left-3 right-3 h-1",
                  )}
                />

                {/* Main clickable node area */}
                <button
                  type="button"
                  onClick={() => onSelect(node.path)}
                  onMouseEnter={() => setHoveredPath(node.path)}
                  onMouseLeave={() => setHoveredPath((curr) => (curr === node.path ? null : curr))}
                  className={cn(
                    "w-full h-full text-left flex flex-col justify-between cursor-pointer",
                    orientation === "horizontal" ? "pl-4 pr-3 py-2.5" : "px-3 pt-3.5 pb-2.5",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-foreground truncate leading-tight" title={node.path}>
                        {node.label}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {node.depth === 1 ? "Root branch" : node.path.split("/").slice(0, -1).join(" / ")}
                      </p>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn("h-5 px-1.5 font-mono text-[11px] shrink-0 gap-1", node.palette.badgeBg)}
                      title={`${node.branchCount} datasets in this branch (${node.directCount} directly tagged)`}
                    >
                      <Database className="size-2.5" />
                      {node.branchCount}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="truncate">
                      {node.childCount > 0
                        ? `${node.childCount} sub-tag${node.childCount === 1 ? "" : "s"}`
                        : "Leaf tag"}
                    </span>
                    <span className="font-mono text-[10px] opacity-80">L{node.depth}</span>
                  </div>
                </button>

                {/* Hover / Selected quick "+ Add sub-tag" action button */}
                <button
                  type="button"
                  aria-label={`Add sub-tag to ${node.path}`}
                  title={`Add sub-tag under ${node.path}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCreate(node.path);
                  }}
                  className={cn(
                    "absolute -top-2.5 -right-2 z-20 flex size-5.5 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-xs",
                    "hover:bg-primary hover:text-primary-foreground hover:border-primary transition-all cursor-pointer",
                    isSelected
                      ? "opacity-100 scale-100"
                      : "opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 focus:opacity-100",
                  )}
                >
                  <Plus className="size-3" />
                </button>

                {/* Expand / Collapse toggle pill on outgoing side */}
                {node.childCount > 0 && (
                  <button
                    type="button"
                    aria-label={`${node.collapsed ? "Expand" : "Collapse"} ${node.path}`}
                    title={
                      node.collapsed ? `Expand ${node.hiddenDescendantCount} hidden tag(s)` : `Collapse ${node.path}`
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCollapse(node.path);
                    }}
                    className={cn(
                      "absolute z-20 flex items-center justify-center rounded-full border bg-card text-muted-foreground shadow-xs transition-colors hover:border-foreground/40 hover:text-foreground cursor-pointer",
                      node.collapsed ? "px-1.5 h-5 gap-0.5 text-[10px] font-mono font-semibold" : "size-5",
                      orientation === "horizontal"
                        ? "-right-2.5 top-1/2 -translate-y-1/2"
                        : "left-1/2 -bottom-2.5 -translate-x-1/2",
                    )}
                    style={{ borderColor: node.collapsed ? node.palette.stroke : undefined }}
                  >
                    {node.collapsed ? (
                      <span>+{node.hiddenDescendantCount}</span>
                    ) : orientation === "horizontal" ? (
                      <ChevronRight className="size-3" />
                    ) : (
                      <ChevronDown className="size-3" />
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom-left Branch Legend Overlay */}
        {branchLegend.length > 0 && (
          <div
            data-graph-control
            className="pointer-events-auto absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-1.5 rounded-lg border border-border/80 bg-card/90 backdrop-blur-xs px-2.5 py-1.5 shadow-xs max-w-[75%]"
          >
            <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-muted-foreground mr-1">
              <Layers className="size-3" />
              Branches
            </span>
            {branchLegend.map((branch) => (
              <button
                key={branch.path}
                type="button"
                onClick={() => onSelect(branch.path)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
                  selected === branch.path || selected.startsWith(`${branch.path}/`)
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                )}
              >
                <span className={cn("size-2 rounded-full", branch.palette.dot)} />
                <span>{branch.path}</span>
                <span className="font-mono text-[10px] opacity-70">{branch.count}</span>
              </button>
            ))}
          </div>
        )}

        {/* Bottom-right Interaction Hint */}
        <div className="pointer-events-none hidden md:flex absolute bottom-3 right-3 z-10 items-center gap-2 rounded-lg border border-border/70 bg-card/85 backdrop-blur-xs px-2.5 py-1 text-[10px] font-mono text-muted-foreground">
          <span>Drag to pan</span>
          <span>·</span>
          <span>Click node to inspect</span>
        </div>
      </div>
    </div>
  );
}
