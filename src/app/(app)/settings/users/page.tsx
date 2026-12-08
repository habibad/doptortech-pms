import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { MemberTable } from "@/components/members/member-table";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { AGENCY_MEMBERS } from "@/data";

export default function UserManagementPage() {
  return (
    <PageContainer>
      <PageHeader
        title="User Management"
        description="System user accounts, assigned governance roles, and account statuses (UI prototype)."
        actions={
          <Button variant="outline" size="sm" render={<Link href="/settings/roles" />}>
            Roles &amp; Permissions
          </Button>
        }
      />

      <MemberTable members={AGENCY_MEMBERS} />
    </PageContainer>
  );
}
