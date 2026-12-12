"use client";

import { useState } from "react";
import { ShieldCheckIcon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AGENCY_MEMBERS, getMemberById, type Project } from "@/data";

export function ProjectTeamSection({ project }: { project: Project }) {
  const capabilities = useEffectiveCapabilities();
  const [primaryDevId, setPrimaryDevId] = useState(project.primaryDeveloperId);
  const [secondaryDevId, setSecondaryDevId] = useState(project.secondaryDeveloperId ?? "");
  const [additionalDevIds, setAdditionalDevIds] = useState<string[]>(project.additionalDeveloperIds);
  const [salesMemberId, setSalesMemberId] = useState(project.salesMemberId);
  const [devDialogOpen, setDevDialogOpen] = useState(false);

  const assigner = getMemberById(project.projectAssignerId);
  const pm = getMemberById(project.projectManagerId);
  const sm = getMemberById(project.salesManagerId);
  const primaryDev = getMemberById(primaryDevId);
  const secondaryDev = secondaryDevId ? getMemberById(secondaryDevId) : undefined;
  const additionalDevs = additionalDevIds
    .map((id) => getMemberById(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));
  const salesMember = getMemberById(salesMemberId);

  const developers = AGENCY_MEMBERS.filter((m) => m.previewRole === "DEVELOPER");
  const salesStaff = AGENCY_MEMBERS.filter(
    (m) => m.previewRole === "SALES_MEMBER" || m.previewRole === "SALES_MANAGER",
  );

  const toggleAdditionalDev = (id: string) => {
    setAdditionalDevIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSaveDevelopers = (e: React.FormEvent) => {
    e.preventDefault();
    setDevDialogOpen(false);
    toast.success("Developer assignment updated in temporary demo state.");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
        <div className="flex items-center gap-2">
          <ShieldCheckIcon className="size-4 text-primary" />
          <span>
            <strong>Assignment Governance:</strong> Project Assigner assigns PM &amp; Sales Manager.
            Project Manager assigns Developers. Sales Manager assigns Sales Member.
          </span>
        </div>
        {capabilities.canAssignDevelopers ? (
          <Button size="xs" onClick={() => setDevDialogOpen(true)}>
            <UserPlusIcon className="mr-1.5 size-3.5" />
            Manage Developers
          </Button>
        ) : (
          <Button
            size="xs"
            variant="outline"
            disabled
            title="Only the Project Manager (or Admin) can assign Developers"
          >
            Manage Developers (PM Authority)
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[
          {
            roleTitle: "Project Manager",
            authority: `Assigned by Project Assigner (${assigner?.name ?? "Assigner"})`,
            member: pm,
          },
          {
            roleTitle: "Sales Manager",
            authority: `Assigned by Project Assigner (${assigner?.name ?? "Assigner"})`,
            member: sm,
          },
          {
            roleTitle: "Sales Member",
            authority: `Assigned by Sales Manager (${sm?.name ?? "SM"})`,
            member: salesMember,
          },
          {
            roleTitle: "Primary Developer",
            authority: `Assigned by Project Manager (${pm?.name ?? "PM"})`,
            member: primaryDev,
          },
          {
            roleTitle: "Secondary Developer",
            authority: `Assigned by Project Manager (${pm?.name ?? "PM"})`,
            member: secondaryDev,
          },
        ].map((slot) => (
          <Card key={slot.roleTitle}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">{slot.roleTitle}</CardTitle>
                <Badge variant="outline" className="text-[10px]">
                  {slot.member ? "Assigned" : "Unassigned"}
                </Badge>
              </div>
              <CardDescription className="text-[11px]">{slot.authority}</CardDescription>
            </CardHeader>
            <CardContent>
              {slot.member ? (
                <div className="flex items-center gap-3">
                  <UserAvatar member={slot.member} size="md" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{slot.member.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {slot.member.designation}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">No member assigned.</p>
              )}
            </CardContent>
          </Card>
        ))}

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Additional Developers</CardTitle>
            <CardDescription className="text-[11px]">
              Assigned by Project Manager ({pm?.name ?? "PM"})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {additionalDevs.length === 0 ? (
              <p className="text-xs text-muted-foreground">No additional developers assigned.</p>
            ) : (
              additionalDevs.map((dev) => (
                <div key={dev.id} className="flex items-center gap-2.5">
                  <UserAvatar member={dev} size="sm" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold">{dev.name}</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {dev.designation}
                    </div>
                  </div>
                </div>
              ))
            )}

            {capabilities.canAssignSalesMember ? (
              <div className="border-t pt-2.5">
                <Field>
                  <FieldLabel className="text-[11px]">Reassign Sales Member (SM)</FieldLabel>
                  <Select
                    value={salesMemberId}
                    onValueChange={(v) => {
                      if (v) {
                        setSalesMemberId(v);
                        toast.success("Sales Member reassigned in demo state.");
                      }
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue>{getMemberById(salesMemberId)?.name ?? salesMemberId}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {salesStaff.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Dialog open={devDialogOpen} onOpenChange={setDevDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Project Developers</DialogTitle>
            <DialogDescription>
              Project Manager authority — Primary &amp; Secondary Developers cannot assign other
              developers.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveDevelopers} className="space-y-4">
            <Field>
              <FieldLabel>Primary Developer</FieldLabel>
              <Select value={primaryDevId} onValueChange={(v) => v && setPrimaryDevId(v)}>
                <SelectTrigger>
                  <SelectValue>
                    {primaryDev ? `${primaryDev.name} (${primaryDev.designation})` : primaryDevId}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {developers.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name} ({d.designation})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Secondary Developer</FieldLabel>
              <Select value={secondaryDevId} onValueChange={(v) => setSecondaryDevId(v ?? "")}>
                <SelectTrigger>
                  <SelectValue placeholder="Optional secondary developer">
                    {secondaryDev
                      ? `${secondaryDev.name} (${secondaryDev.designation})`
                      : "Optional secondary developer"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {developers.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name} ({d.designation})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Additional Developers (Optional)</FieldLabel>
              <div className="space-y-2 rounded-md border p-2.5">
                {developers
                  .filter((d) => d.id !== primaryDevId && d.id !== secondaryDevId)
                  .map((d) => (
                    <label key={d.id} className="flex cursor-pointer items-center gap-2 text-xs">
                      <Checkbox
                        checked={additionalDevIds.includes(d.id)}
                        onCheckedChange={() => toggleAdditionalDev(d.id)}
                      />
                      <span>
                        {d.name} ({d.designation})
                      </span>
                    </label>
                  ))}
              </div>
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDevDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Update Team (Demo)</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
