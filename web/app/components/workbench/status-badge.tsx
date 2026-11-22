import { AlertTriangle, CheckCircle2, Clock3, LoaderCircle, PauseCircle, Slash, XCircle } from "lucide-react";
import { Badge, type BadgeProps } from "~/components/ui/badge";
import { cn } from "~/lib/utils";

type StatusVisual = {
  label: string;
  variant: BadgeProps["variant"];
  icon: typeof CheckCircle2;
  spin?: boolean;
};

const MAP: Record<string, StatusVisual> = {
  completed: { label: "Completed", variant: "success", icon: CheckCircle2 },
  succeeded: { label: "Succeeded", variant: "success", icon: CheckCircle2 },
  scored: { label: "Scored", variant: "success", icon: CheckCircle2 },
  ok: { label: "OK", variant: "success", icon: CheckCircle2 },
  kept: { label: "Kept", variant: "success", icon: CheckCircle2 },

  running: { label: "Running", variant: "info", icon: LoaderCircle, spin: true },
  queued: { label: "Queued", variant: "warning", icon: Clock3 },
  pending: { label: "Pending", variant: "muted", icon: Clock3 },
  canceling: { label: "Canceling", variant: "warning", icon: LoaderCircle, spin: true },
  cancelling: { label: "Canceling", variant: "warning", icon: LoaderCircle, spin: true },

  interrupted: { label: "Interrupted", variant: "warning", icon: PauseCircle },
  canceled: { label: "Canceled", variant: "muted", icon: Slash },
  cancelled: { label: "Canceled", variant: "muted", icon: Slash },
  skipped: { label: "Skipped", variant: "muted", icon: Slash },
  source_ineligible: { label: "Ineligible", variant: "warning", icon: AlertTriangle },

  failed: { label: "Failed", variant: "destructive", icon: XCircle },
  error: { label: "Error", variant: "destructive", icon: XCircle },
  refusal: { label: "Refusal", variant: "warning", icon: AlertTriangle },
  truncated: { label: "Truncated", variant: "warning", icon: AlertTriangle },
  malformed_json: { label: "Malformed JSON", variant: "destructive", icon: XCircle },
  schema_mismatch: { label: "Schema mismatch", variant: "destructive", icon: XCircle },
  tool_calls_only: { label: "Tool calls", variant: "info", icon: CheckCircle2 },
};

export function StatusBadge({ status, className }: { status: string | null | undefined; className?: string }) {
  const key = (status ?? "pending").toLowerCase();
  const visual = MAP[key] ?? {
    label: status ? status.replace(/_/g, " ") : "Unknown",
    variant: "outline" as const,
    icon: Clock3,
  };
  const Icon = visual.icon;
  return (
    <Badge variant={visual.variant} className={cn("capitalize font-medium", className)}>
      <Icon className={cn("size-3", visual.spin && "animate-spin")} aria-hidden="true" />
      <span>{visual.label}</span>
    </Badge>
  );
}
