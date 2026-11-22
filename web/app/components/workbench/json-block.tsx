import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

export function JsonCodeBlock({
  value,
  title,
  maxHeight = "max-h-96",
  className,
}: {
  value: unknown;
  title?: string;
  maxHeight?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Clipboard unavailable");
    }
  }

  return (
    <div className={cn("rounded-lg border border-border bg-muted/35 overflow-hidden", className)}>
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border/70 bg-muted/50">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground font-mono">
          {title ?? "JSON"}
        </span>
        <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => void copy()}>
          {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre
        className={cn("p-3 text-xs font-mono leading-relaxed overflow-auto whitespace-pre-wrap break-words", maxHeight)}
      >
        {text}
      </pre>
    </div>
  );
}
