import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "~/lib/utils";

const alertVariants = cva("relative w-full rounded-lg border px-4 py-3 text-sm flex items-start gap-3", {
  variants: {
    variant: {
      default: "bg-card text-foreground border-border",
      destructive: "border-rose-500/35 bg-rose-500/8 text-rose-800 dark:text-rose-200 [&>svg]:text-rose-500",
      warning: "border-amber-500/35 bg-amber-500/8 text-amber-900 dark:text-amber-200 [&>svg]:text-amber-500",
      info: "border-sky-500/35 bg-sky-500/8 text-sky-900 dark:text-sky-200 [&>svg]:text-sky-500",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export function Alert({ className, variant, ...props }: ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: ComponentProps<"h5">) {
  return <h5 className={cn("font-semibold leading-none tracking-tight mb-1", className)} {...props} />;
}

export function AlertDescription({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("text-xs leading-relaxed opacity-90", className)} {...props} />;
}
