import { Activity, ArrowRight, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Progress } from "~/components/ui/progress";
import { StatusBadge } from "~/components/workbench/status-badge";
import { type ActiveJob, overviewApi } from "~/lib/overview-api";
import { cn } from "~/lib/utils";

export function ActiveJobsIndicator({ collapsed }: { collapsed: boolean }) {
  const [jobs, setJobs] = useState<ActiveJob[]>([]);

  useEffect(() => {
    let alive = true;
    const poll = () => {
      void overviewApi
        .overview()
        .then((data) => {
          if (alive) setJobs(data.active_jobs);
        })
        .catch(() => {});
    };
    poll();
    const timer = setInterval(poll, 4000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (jobs.length === 0) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={`${jobs.length} active job${jobs.length === 1 ? "" : "s"}`}
          className={cn(
            "flex items-center gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-medium transition-colors hover:bg-sky-500/18 cursor-pointer",
            collapsed ? "size-9 justify-center mx-auto" : "w-full px-2.5 py-2",
          )}
        >
          <LoaderCircle className="size-3.5 animate-spin shrink-0" />
          {!collapsed && (
            <>
              <span className="truncate flex-1 text-left">Active jobs</span>
              <span className="font-mono text-[11px] rounded bg-sky-500/20 px-1.5 py-0.5">{jobs.length}</span>
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-80 p-3 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Activity className="size-3.5 text-sky-500" />
          <span>Running background jobs ({jobs.length})</span>
        </div>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {jobs.map((job) => {
            const pct = job.total && job.total > 0 ? Math.round((job.completed / job.total) * 100) : null;
            return (
              <Link
                key={`${job.kind}-${job.id}`}
                to={job.href}
                className="block rounded-md border border-border bg-card p-2.5 hover:bg-muted/50 transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate">{job.name}</span>
                  <StatusBadge status={job.state} className="text-[10px] px-1.5 py-0" />
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono">
                  <span className="capitalize">{job.kind}</span>
                  <span className="inline-flex items-center gap-1">
                    {job.total !== null ? `${job.completed} / ${job.total}` : `${job.completed} rows`}
                    <ArrowRight className="size-3" />
                  </span>
                </div>
                {pct !== null && <Progress value={pct} className="h-1" />}
              </Link>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
