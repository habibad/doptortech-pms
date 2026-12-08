"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

const PROJECT_STATUS_CONFIG = [
  "Draft",
  "Launched",
  "Assigned",
  "In Progress",
  "On Hold",
  "Internal Review",
  "Client Review",
  "Revision Required",
  "Delivered",
  "Cancelled",
];

const TASK_STATUS_CONFIG = [
  { name: "To Do", progress: "0%" },
  { name: "In Progress", progress: "50%" },
  { name: "Submitted / Under Review", progress: "85%" },
  { name: "Revision Required", progress: "65%" },
  { name: "Approved / Completed", progress: "100%" },
  { name: "Blocked", progress: "40%" },
];

export default function SettingsPage() {
  const [agencyName, setAgencyName] = useState("DoptorTech Agency");
  const [defaultCurrency, setDefaultCurrency] = useState("USD");
  const [handoverAlerts, setHandoverAlerts] = useState(true);
  const [deadlineAlerts, setDeadlineAlerts] = useState(true);

  return (
    <PageContainer>
      <PageHeader
        title="System Settings"
        description="General workspace configuration, workflow status definitions, and notification preferences (visual prototype)."
        actions={
          <>
            <Button variant="outline" size="sm" render={<Link href="/settings/users" />}>
              Users
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/settings/roles" />}>
              Roles
            </Button>
            <Button variant="outline" size="sm" render={<Link href="/settings/permissions" />}>
              Permissions
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">General Settings</CardTitle>
            <CardDescription>Agency identity and default commercial currency</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field>
              <FieldLabel>Workspace Name</FieldLabel>
              <Input value={agencyName} onChange={(e) => setAgencyName(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Default Reporting Currency</FieldLabel>
              <Input value={defaultCurrency} onChange={(e) => setDefaultCurrency(e.target.value)} />
            </Field>
            <Button
              size="sm"
              onClick={() => toast.success("Settings updated in temporary demo state.")}
            >
              Save General Settings
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Notification Preferences</CardTitle>
            <CardDescription>Toggle operational alert categories</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium">Shift Handover Acknowledgements</div>
                <div className="text-xs text-muted-foreground">
                  Notify incoming Sales Member on new handover
                </div>
              </div>
              <Switch checked={handoverAlerts} onCheckedChange={setHandoverAlerts} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium">Task Deadline Escalations</div>
                <div className="text-xs text-muted-foreground">
                  Notify PM when tasks cross scheduled deadlines
                </div>
              </div>
              <Switch checked={deadlineAlerts} onCheckedChange={setDeadlineAlerts} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Project Status Configuration</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {PROJECT_STATUS_CONFIG.map((st) => (
              <StatusBadge key={st} status={st} />
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Task Status Configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {TASK_STATUS_CONFIG.map((item) => (
              <div key={item.name} className="flex items-center justify-between rounded border p-2">
                <StatusBadge status={item.name} />
                <span className="font-mono text-muted-foreground">Default weight: {item.progress}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
