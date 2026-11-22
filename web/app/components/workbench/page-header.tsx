import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { cn } from "~/lib/utils";

export type Crumb = {
  label: string;
  to?: string;
};

export function PageHeader({
  title,
  count,
  description,
  badge,
  breadcrumbs,
  actions,
  className,
}: {
  title: ReactNode;
  count?: number;
  description?: ReactNode;
  badge?: ReactNode;
  breadcrumbs?: Crumb[];
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b border-border bg-gradient-to-r from-card via-card to-primary/[0.045] px-6 py-4 shrink-0",
        className,
      )}
    >
      <div className="min-w-0 flex flex-col gap-0.5">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-muted-foreground mb-0.5">
            {breadcrumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`} className="inline-flex items-center gap-1 min-w-0">
                {index > 0 && <ChevronRight className="size-3 shrink-0 opacity-60" aria-hidden="true" />}
                {crumb.to ? (
                  <Link to={crumb.to} className="hover:text-foreground transition-colors truncate">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="truncate">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-xl font-bold tracking-tight text-foreground truncate">{title}</h1>
          {count !== undefined && (
            <span className="rounded-md border border-border bg-muted/80 px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">
              {count}
            </span>
          )}
          {badge}
        </div>
        {description && <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </header>
  );
}
