import { Toaster as Sonner } from "sonner";
import { useTheme } from "~/shared/theme";

export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme}
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: "bg-card text-card-foreground border border-border shadow-lg font-sans",
          description: "text-muted-foreground text-xs",
        },
      }}
    />
  );
}
