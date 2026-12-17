import { UserAvatar, type AvatarMemberLike } from "@/components/shared/user-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface AvatarStackMember extends AvatarMemberLike {
  id: string;
  name: string;
  designation?: string;
}

interface AvatarStackProps {
  members: AvatarStackMember[];
  max?: number;
  size?: "xs" | "sm" | "md";
}

export function AvatarStack({ members, max = 4, size = "sm" }: AvatarStackProps) {
  const visible = members.slice(0, max);
  const overflow = members.length - visible.length;

  return (
    <div className="flex items-center -space-x-1.5">
      {visible.map((member) => (
        <Tooltip key={member.id}>
          <TooltipTrigger
            render={
              <div className="rounded-full ring-2 ring-background">
                <UserAvatar member={member} size={size} />
              </div>
            }
          />
          <TooltipContent className="text-xs">
            <span className="font-medium">{member.name}</span>
            {member.designation ? ` — ${member.designation}` : ""}
          </TooltipContent>
        </Tooltip>
      ))}
      {overflow > 0 ? (
        <div className="flex size-7 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground ring-2 ring-background">
          +{overflow}
        </div>
      ) : null}
    </div>
  );
}
