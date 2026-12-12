"use client";

import { useMemo } from "react";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import type { RoleCapability } from "@/config/navigation";
import { PERMISSION_CODES } from "@/modules/auth";

/**
 * Intersects real database-resolved permissions with the visual Role Preview capabilities.
 * Role Preview can narrow UI visibility for demonstration, but can NEVER elevate permissions
 * beyond the authenticated user's actual PostgreSQL grants.
 */
export function useEffectiveCapabilities(): RoleCapability {
  const { hasPermission, hasAllPermissions } = useAuthorization();
  const { capabilities } = useRolePreview();

  return useMemo<RoleCapability>(
    () => ({
      ...capabilities,
      canLaunchProject:
        hasAllPermissions([
          PERMISSION_CODES.PROJECTS_LAUNCH,
          PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
        ]) && capabilities.canLaunchProject,
      canAssignPmSm:
        hasPermission(PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS) && capabilities.canAssignPmSm,
      canAssignDevelopers:
        hasPermission(PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS) &&
        capabilities.canAssignDevelopers,
      canAssignSalesMember:
        hasPermission(PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER) &&
        capabilities.canAssignSalesMember,
      canCreateQuery:
        hasPermission(PERMISSION_CODES.QUERIES_CREATE) && capabilities.canCreateQuery,
      canManageMilestonesTasks:
        hasPermission(PERMISSION_CODES.TASKS_MANAGE) && capabilities.canManageMilestonesTasks,
      canSubmitHandover:
        hasPermission(PERMISSION_CODES.HANDOVERS_SUBMIT) && capabilities.canSubmitHandover,
      canSubmitDeliverable:
        hasPermission(PERMISSION_CODES.DELIVERABLES_SUBMIT) && capabilities.canSubmitDeliverable,
      canApproveCancellation:
        hasPermission(PERMISSION_CODES.CANCELLATIONS_APPROVE) &&
        capabilities.canApproveCancellation,
      canManageSystem:
        hasPermission(PERMISSION_CODES.SYSTEM_MANAGE) && capabilities.canManageSystem,
    }),
    [capabilities, hasPermission, hasAllPermissions],
  );
}
