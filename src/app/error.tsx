"use client";

import { useEffect } from "react";
import { ErrorBoundaryView } from "@/components/feedback/error-boundary-view";

interface RootErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function RootError({ error, reset }: RootErrorProps) {
  useEffect(() => {
    console.error("Unhandled route error:", error.message);
  }, [error]);

  return <ErrorBoundaryView onRetry={reset} />;
}
