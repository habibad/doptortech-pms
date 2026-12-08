import Link from "next/link";
import { PageContainer } from "@/components/shared/page-container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_ROUTES } from "@/lib/constants";

export default function NotFound() {
  return (
    <PageContainer className="flex min-h-[70vh] items-center justify-center">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Page not found</CardTitle>
          <CardDescription>The requested route does not exist in this foundation.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href={APP_ROUTES.home}
            className="text-sm font-medium text-primary underline underline-offset-4"
          >
            Return to home
          </Link>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
