import { MilestoneDetailView } from "@/modules/milestones/components/milestone-detail-view";

export default async function MilestoneDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MilestoneDetailView milestoneId={id} />;
}
