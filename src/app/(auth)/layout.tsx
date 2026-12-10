import type { ReactNode } from "react";
import { Layers3Icon } from "lucide-react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/30 px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
          <Layers3Icon className="size-5" />
        </div>
        <div className="leading-none">
          <p className="text-base font-semibold tracking-tight">DoptorTech</p>
          <p className="text-xs text-muted-foreground">Agency Project Management System</p>
        </div>
      </div>
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
