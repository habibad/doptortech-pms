"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2Icon, RocketIcon, ShieldAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/page-container";
import { useEffectiveCapabilities } from "@/hooks/use-effective-capabilities";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AGENCY_MEMBERS, DEALS, getClientById } from "@/data";
import { formatCurrency } from "@/lib/utils";

const ALL_SERVICES = [
  "Web Application",
  "UI/UX Design",
  "API Integration",
  "Cloud & DevOps",
  "Data Visualization",
  "Mobile App",
];

function ProjectLaunchContent() {
  const searchParams = useSearchParams();
  const capabilities = useEffectiveCapabilities();

  const confirmedDeals = DEALS.filter((d) => d.status === "Confirmed");
  const defaultDeal =
    DEALS.find((d) => d.id === searchParams.get("dealId")) ?? confirmedDeals[0] ?? DEALS[0];

  const [selectedDealId, setSelectedDealId] = useState(defaultDeal.id);
  const selectedDeal = DEALS.find((d) => d.id === selectedDealId) ?? defaultDeal;
  const client = getClientById(selectedDeal.clientId);

  const [projectTitle, setProjectTitle] = useState(
    `${client?.companyName ?? "Client"} — ${selectedDeal.agreedServices[0] ?? "Platform"} Build`,
  );
  const [projectScope, setProjectScope] = useState(
    selectedDeal.serviceItems.map((s) => `${s.service}: ${s.agreedScope}`).join("\n"),
  );
  const [budget, setBudget] = useState(String(selectedDeal.confirmedBudget));
  const [deadline, setDeadline] = useState("2027-02-28");
  const [selectedServices, setSelectedServices] = useState<string[]>(selectedDeal.agreedServices);

  const projectManagers = AGENCY_MEMBERS.filter(
    (m) => m.previewRole === "PROJECT_MANAGER" || m.assignedRoles.includes("Project Manager"),
  );
  const salesManagers = AGENCY_MEMBERS.filter((m) => m.previewRole === "SALES_MANAGER");

  const [pmId, setPmId] = useState(projectManagers[0]?.id ?? "");
  const [smId, setSmId] = useState(salesManagers[0]?.id ?? "");
  const [launchedCode, setLaunchedCode] = useState<string | null>(null);

  const handleDealChange = (dealId: string) => {
    setSelectedDealId(dealId);
    const nextDeal = DEALS.find((d) => d.id === dealId);
    if (!nextDeal) return;
    const nextClient = getClientById(nextDeal.clientId);
    setProjectTitle(`${nextClient?.companyName ?? "Client"} — ${nextDeal.agreedServices[0] ?? "Build"}`);
    setProjectScope(nextDeal.serviceItems.map((s) => `${s.service}: ${s.agreedScope}`).join("\n"));
    setBudget(String(nextDeal.confirmedBudget));
    setSelectedServices(nextDeal.agreedServices);
  };

  const toggleService = (service: string) => {
    setSelectedServices((prev) =>
      prev.includes(service) ? prev.filter((s) => s !== service) : [...prev, service],
    );
  };

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!capabilities.canLaunchProject) {
      toast.error("Only Project Assigner or Admin / CEO can launch projects.");
      return;
    }
    if (selectedDeal.status !== "Confirmed") {
      toast.error("A project requires a Confirmed deal before launch.");
      return;
    }
    if (!projectTitle.trim() || !pmId || !smId) {
      toast.error("Project title, Project Manager, and Sales Manager are required.");
      return;
    }

    const code = `PRJ-2026-${Math.floor(100 + Math.random() * 899)}`;
    setLaunchedCode(code);
    toast.success(`Project ${code} launched in temporary UI state (not persisted to DB).`);
  };

  return (
    <PageContainer>
      <PageHeader
        title="Guided Project Launch"
        description="Convert a Confirmed Deal into an active agency project and assign Project Manager & Sales Manager."
        badge={<Badge variant="outline">Project Assigner Workflow</Badge>}
      />

      {!capabilities.canLaunchProject ? (
        <Card className="border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30">
          <CardContent className="flex items-center gap-3 p-4 text-sm">
            <ShieldAlertIcon className="size-5 shrink-0 text-amber-600" />
            <div>
              <strong>Preview Restriction:</strong> Active role is{" "}
              <span className="font-semibold">{capabilities.label}</span>. Switch Role Preview to{" "}
              <strong>Project Assigner</strong> or <strong>Admin / CEO</strong> to submit a project
              launch.
            </div>
          </CardContent>
        </Card>
      ) : null}

      {launchedCode ? (
        <Card className="border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2Icon className="mt-0.5 size-5 text-emerald-600" />
              <div>
                <div className="font-semibold">
                  Demo Launch Simulated: {launchedCode} — {projectTitle}
                </div>
                <p className="text-xs text-muted-foreground">
                  Assigned PM &amp; Sales Manager. Next step in workflow: PM assigns Developers and
                  Sales Manager assigns Sales Member.
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" render={<Link href="/projects" />}>
              View All Projects
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <form onSubmit={handleLaunch} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {/* 1. Select Confirmed Deal */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">1. Select Confirmed Deal</CardTitle>
              <CardDescription>Only deals with confirmed scope &amp; budget appear for launch</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Select value={selectedDealId} onValueChange={(v) => v && handleDealChange(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {selectedDeal.dealCode} — {client?.companyName} (
                    {formatCurrency(selectedDeal.confirmedBudget, selectedDeal.currency)}) [
                    {selectedDeal.status}]
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {DEALS.map((deal) => (
                    <SelectItem key={deal.id} value={deal.id}>
                      {deal.dealCode} — {getClientById(deal.clientId)?.companyName} (
                      {formatCurrency(deal.confirmedBudget, deal.currency)}) [{deal.status}]
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2 text-xs">
                <span>Selected Deal Status:</span>
                <StatusBadge status={selectedDeal.status} />
              </div>
            </CardContent>
          </Card>

          {/* 2. Client & Project Information */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">2. Client &amp; Project Information</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>Client Organization</FieldLabel>
                <Input value={client?.companyName ?? ""} readOnly className="bg-muted/40" />
              </Field>
              <Field>
                <FieldLabel>Project Title *</FieldLabel>
                <Input value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} />
              </Field>
            </CardContent>
          </Card>

          {/* 3. Project Scope */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">3. Project Scope</CardTitle>
            </CardHeader>
            <CardContent>
              <Textarea rows={4} value={projectScope} onChange={(e) => setProjectScope(e.target.value)} />
            </CardContent>
          </Card>

          {/* 4. Budget & Deadline + 5. Service Selection */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">4. Budget &amp; Deadline</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Field>
                  <FieldLabel>Confirmed Budget ({selectedDeal.currency})</FieldLabel>
                  <Input
                    type="number"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel>Target Delivery Deadline</FieldLabel>
                  <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                </Field>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">5. Service Selection</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {ALL_SERVICES.map((srv) => (
                  <label key={srv} className="flex cursor-pointer items-center gap-2 text-xs">
                    <Checkbox
                      checked={selectedServices.includes(srv)}
                      onCheckedChange={() => toggleService(srv)}
                    />
                    <span>{srv}</span>
                  </label>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Right Column: 6. PM Assignment, 7. SM Assignment, 8. Launch Confirmation */}
        <div className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">6. Project Manager Assignment</CardTitle>
              <CardDescription>Project Manager will subsequently assign Developers</CardDescription>
            </CardHeader>
            <CardContent>
              <Select value={pmId} onValueChange={(v) => v && setPmId(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(() => {
                      const pm = projectManagers.find((m) => m.id === pmId);
                      return pm ? `${pm.name} — ${pm.designation}` : "Select Project Manager";
                    })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {projectManagers.map((pm) => (
                    <SelectItem key={pm.id} value={pm.id}>
                      {pm.name} — {pm.designation}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">7. Sales Manager Assignment</CardTitle>
              <CardDescription>Sales Manager will subsequently assign a Sales Member</CardDescription>
            </CardHeader>
            <CardContent>
              <Select value={smId} onValueChange={(v) => v && setSmId(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(() => {
                      const sm = salesManagers.find((m) => m.id === smId);
                      return sm ? `${sm.name} — ${sm.designation}` : "Select Sales Manager";
                    })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {salesManagers.map((sm) => (
                    <SelectItem key={sm.id} value={sm.id}>
                      {sm.name} — {sm.designation}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          <Card className="border-primary/30 bg-primary/[0.02]">
            <CardHeader>
              <CardTitle className="text-base">8. Launch Confirmation</CardTitle>
              <CardDescription>
                Project Assigner cannot assign Developers directly; PM receives developer authority upon
                launch.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Deal</span>
                <span className="font-mono font-semibold">{selectedDeal.dealCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Services</span>
                <span className="font-medium">{selectedServices.length} selected</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Developer Assignment</span>
                <span className="font-medium text-muted-foreground">Delegated to PM</span>
              </div>
              {selectedDeal.status !== "Confirmed" ? (
                <p className="rounded bg-amber-500/10 p-2 text-[11px] text-amber-700 dark:text-amber-300">
                  Selected deal is already <strong>{selectedDeal.status}</strong>. Select a{" "}
                  <strong>Confirmed</strong> deal (e.g., DEAL-2026-304) to launch a new project.
                </p>
              ) : null}
              <Button
                type="submit"
                className="w-full"
                disabled={!capabilities.canLaunchProject || selectedDeal.status !== "Confirmed"}
              >
                <RocketIcon className="mr-1.5 size-4" />
                Confirm &amp; Launch Project (Demo)
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>
    </PageContainer>
  );
}

export default function ProjectLaunchesPage() {
  return (
    <Suspense fallback={<PageContainer>Loading launch console...</PageContainer>}>
      <ProjectLaunchContent />
    </Suspense>
  );
}
