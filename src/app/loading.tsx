import { LoadingSpinner } from "@/components/feedback/loading-spinner";

export default function RootLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <LoadingSpinner label="Loading application..." />
    </div>
  );
}
