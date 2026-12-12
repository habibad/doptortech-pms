import Link from "next/link";
import { ShieldAlertIcon } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AccessDeniedViewProps {
  title?: string;
  description?: string;
}

export function AccessDeniedView({
  title = "Access Denied (403)",
  description = "Your assigned role does not grant permission to access this module.",
}: AccessDeniedViewProps) {
  return (
    <PageContainer>
      <div className="flex min-h-[55vh] items-center justify-center py-8">
        <Card className="w-full max-w-md border-destructive/30">
          <CardHeader className="space-y-2 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <ShieldAlertIcon className="size-5" />
            </div>
            <CardTitle className="text-lg">{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap justify-center gap-2 pt-0">
            <Button size="sm" render={<Link href="/dashboard" />}>
              Return to Dashboard
            </Button>
            <Button size="sm" variant="outline" render={<Link href="/projects/my-projects" />}>
              My Assigned Projects
            </Button>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
