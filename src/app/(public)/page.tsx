import Link from "next/link";
import { PageContainer } from "@/components/shared/page-container";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { siteConfig } from "@/config/site";
import { APP_ROUTES } from "@/lib/constants";

export default function FoundationHomePage() {
  return (
    <PageContainer className="flex min-h-screen items-center justify-center">
      <Card className="w-full max-w-xl">
        <CardHeader className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="secondary">Phase 1 — Foundation</Badge>
            <span className="font-mono text-xs text-muted-foreground">v{siteConfig.version}</span>
          </div>
          <CardTitle className="text-2xl tracking-tight">{siteConfig.name}</CardTitle>
          <CardDescription>{siteConfig.description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>
            Technical foundation initialized with Next.js App Router, TypeScript strict mode,
            Tailwind CSS v4, shadcn/ui primitives, and Prisma ORM 7 with the PostgreSQL driver
            adapter.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Link
              href={APP_ROUTES.healthApi}
              className="font-medium text-foreground underline underline-offset-4"
            >
              Inspect Health Endpoint (/api/health)
            </Link>
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
