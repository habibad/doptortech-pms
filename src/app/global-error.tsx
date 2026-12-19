"use client";

import "./globals.css";
import { AlertTriangleIcon } from "lucide-react";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}

/**
 * Root-level Next.js error boundary catching catastrophic layout/root failures.
 * Defines its own <html> and <body> tags and never leaks raw error messages or stack traces.
 */
export default function GlobalError({ error, retry, reset }: GlobalErrorProps) {
  const handleRetry = () => {
    if (typeof retry === "function") {
      retry();
      return;
    }
    if (typeof reset === "function") {
      reset();
      return;
    }
    window.location.reload();
  };

  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <main className="flex min-h-screen items-center justify-center p-6">
          <section
            role="alert"
            aria-labelledby="global-error-title"
            className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-sm"
          >
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangleIcon className="size-5 shrink-0" aria-hidden="true" />
              <h1 id="global-error-title" className="text-lg font-semibold">
                Application error
              </h1>
            </div>

            <p className="mt-2 text-sm text-muted-foreground">
              Something went wrong while loading the application. Your data has not been lost;
              please try again.
            </p>

            {error?.digest ? (
              <p className="mt-3 rounded-md bg-muted px-3 py-1.5 font-mono text-xs text-muted-foreground">
                Reference ID: {error.digest}
              </p>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Try again
              </button>
              <a
                href="/login"
                className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                Return to Sign In
              </a>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
