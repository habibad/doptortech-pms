import Link from "next/link";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { TaskCalendar } from "@/components/tasks/task-calendar";
import { Button } from "@/components/ui/button";

export default function TasksCalendarPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Work & Delivery Calendar"
        description="Unified monthly and weekly schedule for task deadlines, milestone checkpoints, and project delivery dates."
        actions={
          <Button variant="outline" size="sm" render={<Link href="/tasks" />}>
            Tasks List &amp; Board
          </Button>
        }
      />

      <TaskCalendar />
    </PageContainer>
  );
}
