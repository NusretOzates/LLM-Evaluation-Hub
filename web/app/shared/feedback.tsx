import { AlertCircle } from "lucide-react";
import { isRouteErrorResponse } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";

export function CatalogAlert({ error }: { error: unknown }) {
  let message = "Something went wrong while reading the catalog.";
  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "Not found." : error.statusText || message;
  } else if (error instanceof Error) {
    message = error.message;
  }
  return (
    <Alert variant="destructive">
      <AlertCircle className="size-4 shrink-0 mt-0.5" />
      <div>
        <AlertTitle>Error</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
      </div>
    </Alert>
  );
}
