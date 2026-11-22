import { cn } from "~/lib/utils";

export function MetricScoreBar({
  label,
  value,
  minimum,
  maximum,
  direction = "higher",
  compact = false,
  className,
}: {
  label?: string;
  value: number | null;
  minimum?: number | null;
  maximum?: number | null;
  direction?: "higher" | "lower";
  compact?: boolean;
  className?: string;
}) {
  if (value === null || Number.isNaN(value)) {
    return (
      <div className={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}>
        {label && <span className="truncate">{label}</span>}
        <span className="font-mono">—</span>
      </div>
    );
  }

  const min = minimum ?? (value >= 0 && value <= 1 ? 0 : null);
  const max = maximum ?? (value >= 0 && value <= 1 ? 1 : null);
  const ratio =
    min !== null && max !== null && max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : null;
  const qualityRatio = ratio === null ? null : direction === "lower" ? 1 - ratio : ratio;

  const barColor =
    qualityRatio === null
      ? "bg-primary"
      : qualityRatio >= 0.75
        ? "bg-emerald-500"
        : qualityRatio >= 0.45
          ? "bg-amber-500"
          : "bg-rose-500";

  return (
    <div className={cn("flex items-center gap-2 min-w-0", compact ? "text-xs" : "text-sm", className)}>
      {label && <span className="text-muted-foreground truncate text-xs">{label}</span>}
      {ratio !== null && (
        <div className={cn("h-1.5 rounded-full bg-secondary overflow-hidden shrink-0", compact ? "w-14" : "w-20")}>
          <div className={cn("h-full rounded-full transition-all", barColor)} style={{ width: `${ratio * 100}%` }} />
        </div>
      )}
      <span className="font-mono tabular-nums font-medium text-foreground">
        {Number.isInteger(value) ? value.toString() : value.toFixed(3)}
      </span>
    </div>
  );
}
