"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AssignableEmployeeOptionDto } from "@/modules/projects";

export interface DeveloperAllocationRow {
  employeeId: string;
  contributionShare: string;
}

const SELECT_CLS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

export function computeAllocationTotalBasisPoints(rows: DeveloperAllocationRow[]): number {
  return rows.reduce((acc, r) => {
    const val = Number(r.contributionShare);
    if (!Number.isFinite(val)) return acc;
    return acc + Math.round(val * 100);
  }, 0);
}

interface DynamicContributionEditorProps {
  developers: AssignableEmployeeOptionDto[];
  rows: DeveloperAllocationRow[];
  onChange: (rows: DeveloperAllocationRow[]) => void;
  disabled?: boolean;
}

export function DynamicContributionEditor({
  developers,
  rows,
  onChange,
  disabled = false,
}: DynamicContributionEditorProps) {
  const usedEmployeeIds = new Set(rows.map((r) => r.employeeId));
  const totalBasis = computeAllocationTotalBasisPoints(rows);
  const totalPercent = Math.round(totalBasis) / 100;
  const hasInvalidRow = rows.some((r) => {
    const val = Number(r.contributionShare);
    return !Number.isFinite(val) || val <= 0 || val > 100;
  });
  const isValid = rows.length === 0 || (!hasInvalidRow && totalBasis === 10_000);

  function handleAddDeveloper() {
    const nextDev = developers.find((d) => !usedEmployeeIds.has(d.employeeId));
    if (!nextDev) return;

    if (rows.length === 0) {
      onChange([{ employeeId: nextDev.employeeId, contributionShare: "100" }]);
      return;
    }

    const remaining = Math.max(0, (10_000 - totalBasis) / 100);
    onChange([
      ...rows,
      {
        employeeId: nextDev.employeeId,
        contributionShare: remaining > 0 ? String(remaining) : "25",
      },
    ]);
  }

  function handleSplitEqually() {
    if (rows.length === 0) return;
    const baseBp = Math.floor(10_000 / rows.length);
    const remainderBp = 10_000 - baseBp * rows.length;
    onChange(
      rows.map((r, idx) => ({
        ...r,
        contributionShare: String((baseBp + (idx === 0 ? remainderBp : 0)) / 100),
      })),
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-xs font-semibold">
          Dynamic Developer Allocation (Must total 100%)
        </Label>
        <div className="flex items-center gap-1.5">
          {rows.length > 1 ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={disabled}
              onClick={handleSplitEqually}
            >
              Equal Split
            </Button>
          ) : null}
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={disabled || rows.length >= developers.length}
            onClick={handleAddDeveloper}
          >
            <PlusIcon className="mr-1 size-3" />
            Add Developer
          </Button>
        </div>
      </div>

      {developers.length === 0 ? (
        <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
          No active employees holding the DEVELOPER role exist in the system yet.
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
          No developers assigned yet. Click &quot;Add Developer&quot; to allocate 100% or custom
          contribution shares (e.g., 70% / 30%).
        </div>
      ) : (
        <div className="space-y-2 rounded-md border bg-muted/20 p-2.5">
          {rows.map((row, idx) => {
            const devName =
              developers.find((d) => d.employeeId === row.employeeId)?.name ?? "Developer";
            return (
              <div key={`${row.employeeId}-${idx}`} className="grid grid-cols-12 items-center gap-2">
                <div className="col-span-7">
                  <select
                    aria-label={`Select developer ${idx + 1}`}
                    disabled={disabled}
                    value={row.employeeId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      onChange(
                        rows.map((r, i) => (i === idx ? { ...r, employeeId: nextId } : r)),
                      );
                    }}
                    className={SELECT_CLS}
                  >
                    {developers
                      .filter((d) => d.employeeId === row.employeeId || !usedEmployeeIds.has(d.employeeId))
                      .map((d) => (
                        <option key={d.employeeId} value={d.employeeId}>
                          {d.name} ({d.designation})
                        </option>
                      ))}
                  </select>
                </div>
                <div className="col-span-4 flex items-center gap-1">
                  <Input
                    aria-label={`Contribution percentage for ${devName}`}
                    type="number"
                    min="0.01"
                    max="100"
                    step="0.01"
                    disabled={disabled}
                    value={row.contributionShare}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange(
                        rows.map((r, i) => (i === idx ? { ...r, contributionShare: val } : r)),
                      );
                    }}
                  />
                  <span className="text-xs font-medium text-muted-foreground">%</span>
                </div>
                <div className="col-span-1 flex justify-end">
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    disabled={disabled}
                    aria-label={`Remove ${devName}`}
                    onClick={() => onChange(rows.filter((_, i) => i !== idx))}
                  >
                    <Trash2Icon className="size-3.5 text-destructive" />
                  </Button>
                </div>
              </div>
            );
          })}
          <div className="flex items-center justify-between border-t pt-2 text-xs font-semibold">
            <span>Contribution Total</span>
            <span className={isValid ? "text-emerald-600" : "text-destructive"}>
              {rows.length === 0
                ? "Unassigned (0%)"
                : isValid
                  ? `Total: ${totalPercent}% ✓ Valid`
                  : `Total: ${totalPercent}% (Must equal 100%)`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
