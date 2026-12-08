"use client";

import { AlertTriangleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface ErrorBoundaryViewProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
}

/**
 * Safe fallback UI for Next.js error boundaries. Never exposes stack traces to the user.
 */
export function ErrorBoundaryView({
  title = "Something went wrong",
  description = "An unexpected application error occurred. Please try again.",
  onRetry,
}: ErrorBoundaryViewProps) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2 text-destructive">
            <AlertTriangleIcon className="size-5" aria-hidden="true" />
            <CardTitle>{title}</CardTitle>
          </div>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          If the issue persists, check server logs or verify environment configuration.
        </CardContent>
        {onRetry ? (
          <CardFooter>
            <Button onClick={onRetry} variant="outline">
              Try again
            </Button>
          </CardFooter>
        ) : null}
      </Card>
    </div>
  );
}
