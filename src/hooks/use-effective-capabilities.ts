"use client";

import { useMemo } from "react";
import { useAuthorization } from "@/components/providers/auth-session-provider";
import { useRolePreview } from "@/components/providers/role-preview-provider";
import { ROLE_PREVIEW_CONFIG, type RoleCapability } from "@/config/navigation";
import { PERMISSION_CODES } from "@/modules/auth";

/**
 * Resolves effective UI capabilities from real database-resolved permissions.
 * - When Role Preview is NOT explicitly active, capabilities derive directly from the
 *   authenticated user's PostgreSQL permission grants (supporting single or multi-role users).
 * - When Role Preview IS explicitly active, capabilities intersect DB permissions with the
 *   selected preview profile so UI demonstration can narrow visibility but NEVER elevate access.
 */
export function useEffectiveCapabilities(): RoleCapability {
  const { user, hasPermission, hasAllPermissions } = useAuthorization();
  const { capabilities, isPreviewActive, canPreviewRoles } = useRolePreview();

  return useMemo<RoleCapability>(() => {
    const dbCapabilities = {
      canLaunchProject: hasAllPermissions([
        PERMISSION_CODES.PROJECTS_LAUNCH,
        PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS,
      ]),
      canAssignPmSm: hasPermission(PERMISSION_CODES.PROJECTS_ASSIGN_MANAGERS),
      canAssignDevelopers: hasPermission(PERMISSION_CODES.PROJECTS_ASSIGN_DEVELOPERS),
      canAssignSalesMember: hasPermission(PERMISSION_CODES.PROJECTS_ASSIGN_SALES_MEMBER),
      canCreateQuery: hasPermission(PERMISSION_CODES.QUERIES_CREATE),
      canManageMilestonesTasks: hasPermission(PERMISSION_CODES.TASKS_MANAGE),
      canSubmitHandover: hasPermission(PERMISSION_CODES.HANDOVERS_SUBMIT),
      canSubmitDeliverable: hasPermission(PERMISSION_CODES.DELIVERABLES_SUBMIT),
      canApproveCancellation: hasPermission(PERMISSION_CODES.CANCELLATIONS_APPROVE),
      canManageSystem: hasPermission(PERMISSION_CODES.SYSTEM_MANAGE),
    };

    if ((!canPreviewRoles || !isPreviewActive) && user) {
      const primaryRole = user.roles[0] ?? "DEVELOPER";
      const baseProfile = ROLE_PREVIEW_CONFIG[primaryRole] ?? capabilities;
      return {
        ...baseProfile,
        ...dbCapabilities,
      };
    }

    return {
      ...capabilities,
      canLaunchProject: dbCapabilities.canLaunchProject && capabilities.canLaunchProject,
      canAssignPmSm: dbCapabilities.canAssignPmSm && capabilities.canAssignPmSm,
      canAssignDevelopers: dbCapabilities.canAssignDevelopers && capabilities.canAssignDevelopers,
      canAssignSalesMember:
        dbCapabilities.canAssignSalesMember && capabilities.canAssignSalesMember,
      canCreateQuery: dbCapabilities.canCreateQuery && capabilities.canCreateQuery,
      canManageMilestonesTasks:
        dbCapabilities.canManageMilestonesTasks && capabilities.canManageMilestonesTasks,
      canSubmitHandover: dbCapabilities.canSubmitHandover && capabilities.canSubmitHandover,
      canSubmitDeliverable:
        dbCapabilities.canSubmitDeliverable && capabilities.canSubmitDeliverable,
      canApproveCancellation:
        dbCapabilities.canApproveCancellation && capabilities.canApproveCancellation,
      canManageSystem: dbCapabilities.canManageSystem && capabilities.canManageSystem,
    };
  }, [user, capabilities, isPreviewActive, canPreviewRoles, hasPermission, hasAllPermissions]);
}
