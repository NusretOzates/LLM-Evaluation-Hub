import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "~/lib/utils";

export function WizardShell({
  steps,
  currentStep,
  furthestStep,
  onStepClick,
  error,
  children,
  footer,
  maxWidth = "max-w-5xl",
}: {
  steps: readonly string[];
  currentStep: number;
  furthestStep?: number;
  onStepClick?: (index: number) => void;
  error?: string | null;
  children: ReactNode;
  footer: ReactNode;
  maxWidth?: string;
}) {
  const maxClickable = furthestStep ?? currentStep;
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="border-b border-border bg-muted/25 px-6 py-3 shrink-0">
        <ol aria-label="Setup steps" className={cn("mx-auto flex items-center gap-2 flex-wrap", maxWidth)}>
          {steps.map((label, index) => {
            const done = index < currentStep;
            const active = index === currentStep;
            const clickable = Boolean(onStepClick && index <= maxClickable);
            return (
              <li key={label} className="flex items-center gap-2">
                {index > 0 && <div className={cn("h-px w-5 sm:w-8", done || active ? "bg-primary/50" : "bg-border")} />}
                <button
                  type="button"
                  disabled={!clickable}
                  aria-current={active ? "step" : undefined}
                  onClick={() => clickable && onStepClick?.(index)}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                    active && "bg-primary/12 text-primary ring-1 ring-primary/30",
                    done && "text-foreground hover:bg-muted cursor-pointer",
                    !active && !done && "text-muted-foreground",
                    !clickable && !active && "cursor-default opacity-65",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full text-[11px] font-mono",
                      active && "bg-primary text-primary-foreground",
                      done && "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                      !active && !done && "border border-border bg-background",
                    )}
                  >
                    {done ? <Check className="size-3" /> : index + 1}
                  </span>
                  <span>{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className={cn("mx-auto space-y-5", maxWidth)}>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-800 dark:text-rose-200"
            >
              {error}
            </div>
          )}
          {children}
        </div>
      </div>

      <footer className="border-t border-border bg-card/80 backdrop-blur-xs px-6 py-3 shrink-0">
        <div className={cn("mx-auto flex items-center justify-between gap-3", maxWidth)}>{footer}</div>
      </footer>
    </div>
  );
}
