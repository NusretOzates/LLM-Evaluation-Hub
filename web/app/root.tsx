import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import type { ReactNode } from "react";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import { isRouteErrorResponse, Links, Meta, Scripts, ScrollRestoration } from "react-router";
import type { Route } from "./+types/root";
import "./app.css";
import { listDatasets, listTags } from "./catalog";
import { Toaster } from "./components/ui/sonner";
import { TooltipProvider } from "./components/ui/tooltip";
import { Shell, ShellSkeleton } from "./shell";
import { ThemeProvider } from "./shared/theme";

export function meta() {
  return [{ title: "LLM Evaluation Hub" }];
}

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const [tags, datasets] = await Promise.all([listTags(request.signal), listDatasets(null, request.signal)]);
  return { tags, datasets };
}

export function shouldRevalidate({
  currentUrl,
  defaultShouldRevalidate,
  formMethod,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod !== undefined || currentUrl.pathname !== nextUrl.pathname || currentUrl.href === nextUrl.href)
    return defaultShouldRevalidate;
  return false;
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static first-paint theme bootstrap contains no user input.
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var p=localStorage.getItem('evaluation-hub.theme');var t=p==='dark'||p==='light'?p:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');var r=document.documentElement;r.dataset.theme=t;r.classList.toggle('dark',t==='dark');r.style.colorScheme=t}catch(e){var t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var r=document.documentElement;r.dataset.theme=t;r.classList.toggle('dark',t==='dark');r.style.colorScheme=t}})()`,
          }}
        />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData }: Route.ComponentProps) {
  return (
    <ThemeProvider>
      <TooltipProvider delayDuration={150}>
        <Shell datasets={loaderData.datasets} />
        <Toaster />
      </TooltipProvider>
    </ThemeProvider>
  );
}

export function HydrateFallback() {
  return <ShellSkeleton />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "The catalog could not be loaded.";
  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "This page does not exist." : error.statusText || message;
  } else if (error instanceof Error) {
    message = error.message;
  }
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background p-6 text-center">
      <div className="max-w-md space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm">
        <h1 className="text-lg font-semibold text-foreground">{message}</h1>
        <p className="text-sm text-muted-foreground">Start the catalog API, then reload this page.</p>
        <pre className="rounded-md bg-muted p-3 text-left text-xs font-mono overflow-x-auto">
          LLM_EVAL_CATALOG=data/catalog uv run uvicorn llm_evaluation_hub.api.asgi:app --factory
        </pre>
        <a
          className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          href="/"
        >
          Reload
        </a>
      </div>
    </main>
  );
}
