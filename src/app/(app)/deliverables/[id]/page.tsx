import { DeliverableDetailView } from "@/modules/deliverables/components/deliverable-detail-view";

export default async function DeliverableDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DeliverableDetailView deliverableId={id} />;
}
