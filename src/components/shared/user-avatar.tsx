import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { AgencyMember } from "@/data";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  member?: AgencyMember;
  name?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES = {
  xs: "size-6 text-[10px]",
  sm: "size-7 text-[11px]",
  md: "size-8 text-xs",
  lg: "size-11 text-sm",
};

export function UserAvatar({ member, name, size = "md", className }: UserAvatarProps) {
  const initials =
    member?.initials ??
    (name
      ? name
          .split(" ")
          .map((p) => p[0])
          .join("")
          .slice(0, 2)
          .toUpperCase()
      : "?");

  return (
    <Avatar className={cn(SIZE_CLASSES[size], "shrink-0", className)}>
      <AvatarFallback className={cn("font-semibold", member?.avatarColor ?? "bg-slate-600 text-white")}>
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}
