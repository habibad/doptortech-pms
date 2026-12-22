import "server-only";
import type { Prisma, ProjectStatus, ProjectUpdateType, PriorityLevel } from "@/generated/prisma/client";
import type { AuthorizationContext } from "@/server/security/permissions";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
  type PaginationParams,
} from "./base-repository";
import { buildProjectReadScopeWhere } from "./domain-repository-patterns";

export const PROJECT_SUMMARY_SELECT = {
  id: true,
  projectCode: true,
  title: true,
  description: true,
  priority: true,
  status: true,
  budget: true,
  currency: true,
  progressPercent: true,
  launchDate: true,
  deadline: true,
  verifiedSalesBriefId: true,
  verifiedBriefVersion: true,
  salesBriefVerifiedAt: true,
  clientApprovedAt: true,
  clientApprovalStatus: true,
  deliveryConfirmedAt: true,
  deliveredAt: true,
  createdAt: true,
  updatedAt: true,
  client: {
    select: {
      id: true,
      companyName: true,
      country: true,
      clientType: true,
    },
  },
  deal: {
    select: {
      id: true,
      dealCode: true,
      status: true,
      queryId: true,
      query: {
        select: {
          sourceProfileName: true,
          leadSource: { select: { name: true } },
        },
      },
    },
  },
  services: {
    select: {
      id: true,
      serviceId: true,
      scopeSummary: true,
      service: { select: { id: true, name: true } },
    },
  },
  assignments: {
    where: { endedAt: null },
    orderBy: [{ assignedAt: "asc" as const }],
    select: {
      id: true,
      assignmentRole: true,
      assignedAt: true,
      employee: {
        select: {
          id: true,
          userId: true,
          designation: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  },
  _count: {
    select: {
      milestones: true,
      tasks: true,
      deliverables: true,
      salesBriefs: true,
    },
  },
} satisfies Prisma.ProjectSelect;

export type ProjectSummaryRecord = Prisma.ProjectGetPayload<{
  select: typeof PROJECT_SUMMARY_SELECT;
}>;

export const PROJECT_DETAIL_SELECT = {
  ...PROJECT_SUMMARY_SELECT,
  clientApprovalReference: true,
  clientApprovalNotes: true,
  deliveryConfirmationNotes: true,
  launchedBy: {
    select: {
      id: true,
      designation: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
  verifiedSalesBrief: {
    select: {
      id: true,
      versionNumber: true,
      createdAt: true,
    },
  },
  salesBriefVerifiedBy: {
    select: {
      id: true,
      designation: true,
      user: { select: { name: true, email: true } },
    },
  },
  clientApprovedBy: {
    select: {
      id: true,
      name: true,
      email: true,
      designation: true,
    },
  },
  deliveryConfirmedBy: {
    select: {
      id: true,
      designation: true,
      user: { select: { name: true, email: true } },
    },
  },
  client: {
    select: {
      id: true,
      companyName: true,
      country: true,
      clientType: true,
      contacts: {
        orderBy: [{ isPrimary: "desc" as const }, { name: "asc" as const }],
        select: {
          id: true,
          name: true,
          email: true,
          designation: true,
          isPrimary: true,
        },
      },
    },
  },
  deal: {
    select: {
      id: true,
      dealCode: true,
      status: true,
      confirmedBudget: true,
      currency: true,
      confirmedAt: true,
      queryId: true,
      query: {
        select: {
          id: true,
          queryCode: true,
          subject: true,
          sourceProfileName: true,
          leadSource: { select: { name: true } },
        },
      },
      acceptedProposal: {
        select: {
          id: true,
          proposalCode: true,
          versionNumber: true,
        },
      },
    },
  },
  assignments: {
    orderBy: [{ endedAt: "asc" as const }, { assignedAt: "desc" as const }],
    select: {
      id: true,
      assignmentRole: true,
      assignedAt: true,
      endedAt: true,
      assignmentReason: true,
      employee: {
        select: {
          id: true,
          userId: true,
          designation: true,
          department: { select: { name: true } },
          user: { select: { id: true, name: true, email: true, isActive: true } },
        },
      },
      assignedBy: {
        select: {
          id: true,
          user: { select: { name: true, email: true } },
        },
      },
    },
  },
  salesBriefs: {
    orderBy: [{ versionNumber: "desc" as const }],
    select: {
      id: true,
      versionNumber: true,
      clientRequirements: true,
      agreedScope: true,
      expectedDeliverables: true,
      agreedBudget: true,
      clientCommitments: true,
      previousDiscussions: true,
      importantDeadlines: true,
      referenceLinks: true,
      importantNotes: true,
      createdAt: true,
      createdBy: {
        select: {
          id: true,
          designation: true,
          user: { select: { name: true, email: true } },
        },
      },
    },
  },
  milestones: {
    orderBy: [{ displayOrder: "asc" as const }, { deadline: "asc" as const }],
    select: {
      id: true,
      title: true,
      description: true,
      startDate: true,
      deadline: true,
      status: true,
      displayOrder: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { tasks: true } },
    },
  },
  tasks: {
    orderBy: [{ deadline: "asc" as const }, { createdAt: "asc" as const }],
    select: {
      id: true,
      taskCode: true,
      title: true,
      milestoneId: true,
      parentTaskId: true,
      priority: true,
      weight: true,
      progressPercent: true,
      previousProgressPercent: true,
      blockerReason: true,
      deadline: true,
      createdAt: true,
      status: {
        select: {
          id: true,
          code: true,
          name: true,
          progressPercent: true,
        },
      },
      milestone: {
        select: { id: true, title: true },
      },
      assignments: {
        where: { endedAt: null },
        orderBy: [{ contributionShare: "desc" as const }],
        select: {
          id: true,
          contributionShare: true,
          employee: {
            select: {
              id: true,
              designation: true,
              user: { select: { id: true, name: true, email: true } },
            },
          },
        },
      },
    },
  },
  deliverables: {
    orderBy: [{ submittedAt: "desc" as const }],
    select: {
      id: true,
      deliverableCode: true,
      taskId: true,
      deliverableType: true,
      title: true,
      description: true,
      referenceUrl: true,
      status: true,
      versionNumber: true,
      submittedAt: true,
      approvedAt: true,
      clientConfirmedAt: true,
      task: {
        select: { id: true, taskCode: true, title: true },
      },
      submittedBy: {
        select: {
          id: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
      reviews: {
        orderBy: [{ reviewedAt: "desc" as const }],
        select: {
          id: true,
          reviewType: true,
          decision: true,
          feedback: true,
          reviewedAt: true,
          reviewer: {
            select: { id: true, user: { select: { name: true } } },
          },
        },
      },
    },
  },
  scopeChanges: {
    orderBy: [{ requestedAt: "desc" as const }],
    select: {
      id: true,
      status: true,
      changeSource: true,
      changeReason: true,
      impactSummary: true,
      reviewNotes: true,
      taskWeightAdjustments: true,
      requestedAt: true,
      reviewedAt: true,
      requestedBy: {
        select: { id: true, user: { select: { name: true, email: true } } },
      },
      reviewedBy: {
        select: { id: true, user: { select: { name: true, email: true } } },
      },
      items: {
        select: {
          id: true,
          changeType: true,
          oldValue: true,
          proposedValue: true,
        },
      },
    },
  },
  scopeVersions: {
    orderBy: [{ versionNumber: "desc" as const }],
    select: {
      id: true,
      versionNumber: true,
      effectiveAt: true,
      approvedBy: {
        select: { id: true, user: { select: { name: true } } },
      },
      items: {
        select: {
          id: true,
          itemTitle: true,
          itemDescription: true,
          acceptanceCriteria: true,
        },
      },
    },
  },
  updates: {
    orderBy: [{ createdAt: "desc" as const }],
    take: 50,
    select: {
      id: true,
      taskId: true,
      updateType: true,
      visibility: true,
      title: true,
      content: true,
      updateStatus: true,
      hasBlocker: true,
      nextFollowUpAt: true,
      structuredData: true,
      createdAt: true,
      task: { select: { id: true, taskCode: true, title: true } },
      author: {
        select: {
          id: true,
          designation: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
      comments: {
        orderBy: [{ createdAt: "asc" as const }],
        select: {
          id: true,
          updateId: true,
          content: true,
          createdAt: true,
          author: {
            select: {
              id: true,
              designation: true,
              user: { select: { name: true } },
            },
          },
        },
      },
    },
  },
  activities: {
    orderBy: [{ createdAt: "desc" as const }],
    take: 80,
    select: {
      id: true,
      eventType: true,
      entityType: true,
      entityId: true,
      description: true,
      createdAt: true,
      actor: {
        select: {
          id: true,
          designation: true,
          user: { select: { name: true } },
        },
      },
    },
  },
  highPriorityCases: {
    orderBy: [{ escalatedAt: "desc" as const }],
    take: 20,
    select: {
      id: true,
      projectId: true,
      status: true,
      reason: true,
      previousPriority: true,
      escalatedPriority: true,
      escalatedAt: true,
      lastReminderDaySent: true,
      lastReminderSentAt: true,
      resolvedAt: true,
      resolutionSummary: true,
      escalatedBy: {
        select: {
          id: true,
          user: { select: { name: true } },
        },
      },
      resolvedBy: {
        select: {
          id: true,
          user: { select: { name: true } },
        },
      },
      solvedByDeveloper: {
        select: {
          id: true,
          designation: true,
          user: { select: { name: true } },
        },
      },
      acknowledgements: {
        orderBy: [{ acknowledgedAt: "asc" as const }],
        select: {
          id: true,
          employeeId: true,
          note: true,
          acknowledgedAt: true,
          employee: {
            select: {
              id: true,
              designation: true,
              user: { select: { name: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.ProjectSelect;

export type ProjectDetailRecord = Prisma.ProjectGetPayload<{
  select: typeof PROJECT_DETAIL_SELECT;
}>;

export interface ProjectListFilters extends PaginationParams {
  search?: string;
  status?: ProjectStatus;
  priority?: PriorityLevel;
  assignedOnly?: boolean;
}

export async function findPaginatedProjects(
  db: DbClientLike,
  actor: AuthorizationContext,
  filters: ProjectListFilters = {},
): Promise<PaginatedResult<ProjectSummaryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination(filters);
  const scopeWhere = filters.assignedOnly
    ? actor.employeeId
      ? {
          assignments: {
            some: { employeeId: actor.employeeId, endedAt: null },
          },
        }
      : { id: { in: [] as string[] } }
    : buildProjectReadScopeWhere(actor);

  const search = filters.search?.trim();
  const where: Prisma.ProjectWhereInput = {
    AND: [
      scopeWhere,
      ...(filters.status ? [{ status: filters.status }] : []),
      ...(filters.priority ? [{ priority: filters.priority }] : []),
      ...(search
        ? [
            {
              OR: [
                { projectCode: { contains: search, mode: "insensitive" as const } },
                { title: { contains: search, mode: "insensitive" as const } },
                { client: { companyName: { contains: search, mode: "insensitive" as const } } },
              ],
            },
          ]
        : []),
    ],
  };

  const [total, items] = await Promise.all([
    db.project.count({ where }),
    db.project.findMany({
      where,
      select: PROJECT_SUMMARY_SELECT,
      orderBy: [{ updatedAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findProjectDetailById(
  db: DbClientLike,
  projectId: string,
): Promise<ProjectDetailRecord | null> {
  return db.project.findUnique({
    where: { id: projectId },
    select: PROJECT_DETAIL_SELECT,
  });
}

export async function findEligibleLaunchDeals(db: DbClientLike) {
  return db.deal.findMany({
    where: {
      status: "CONFIRMED",
      projects: {
        none: {
          status: { not: "CANCELLED" },
        },
      },
    },
    orderBy: [{ confirmedAt: "desc" }],
    select: {
      id: true,
      dealCode: true,
      confirmedBudget: true,
      currency: true,
      confirmedAt: true,
      notes: true,
      query: {
        select: {
          id: true,
          queryCode: true,
          subject: true,
          requirements: true,
          client: {
            select: {
              id: true,
              companyName: true,
              country: true,
              clientType: true,
            },
          },
          leadSource: { select: { name: true } },
        },
      },
      acceptedProposal: {
        select: {
          id: true,
          proposalCode: true,
          versionNumber: true,
          scopeSummary: true,
        },
      },
      services: {
        select: {
          id: true,
          serviceId: true,
          agreedScope: true,
          agreedAmount: true,
          service: { select: { id: true, name: true } },
        },
      },
    },
  });
}

export async function findActiveAssignableEmployees(db: DbClientLike) {
  return db.employee.findMany({
    where: {
      isActive: true,
      user: { isActive: true },
    },
    orderBy: [{ user: { name: "asc" } }],
    select: {
      id: true,
      userId: true,
      designation: true,
      department: { select: { name: true } },
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          userRoles: {
            select: {
              role: { select: { code: true, name: true } },
            },
          },
        },
      },
    },
  });
}

export async function findPaginatedProjectActivities(
  db: DbClientLike,
  actor: AuthorizationContext,
  filters: PaginationParams & { projectId?: string; eventType?: string } = {},
) {
  const { page, pageSize, skip, take } = normalizePagination(filters);
  const projectScope = buildProjectReadScopeWhere(actor);

  const where: Prisma.ProjectActivityWhereInput = {
    project: projectScope,
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
    ...(filters.eventType ? { eventType: filters.eventType } : {}),
  };

  const [total, items] = await Promise.all([
    db.projectActivity.count({ where }),
    db.projectActivity.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take,
      select: {
        id: true,
        projectId: true,
        eventType: true,
        entityType: true,
        entityId: true,
        description: true,
        createdAt: true,
        project: {
          select: {
            id: true,
            projectCode: true,
            title: true,
          },
        },
        actor: {
          select: {
            id: true,
            designation: true,
            user: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

export async function findPaginatedProjectUpdates(
  db: DbClientLike,
  actor: AuthorizationContext,
  filters: PaginationParams & {
    projectId?: string;
    updateType?: ProjectUpdateType;
    hasBlocker?: boolean;
    search?: string;
  } = {},
) {
  const { page, pageSize, skip, take } = normalizePagination(filters);
  const projectScope = buildProjectReadScopeWhere(actor);
  const search = filters.search?.trim();

  const where: Prisma.ProjectUpdateWhereInput = {
    project: projectScope,
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
    ...(filters.updateType ? { updateType: filters.updateType } : {}),
    ...(filters.hasBlocker !== undefined ? { hasBlocker: filters.hasBlocker } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { content: { contains: search, mode: "insensitive" as const } },
            { project: { projectCode: { contains: search, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    db.projectUpdate.count({ where }),
    db.projectUpdate.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take,
      select: {
        id: true,
        projectId: true,
        taskId: true,
        updateType: true,
        visibility: true,
        title: true,
        content: true,
        updateStatus: true,
        hasBlocker: true,
        nextFollowUpAt: true,
        structuredData: true,
        createdAt: true,
        project: { select: { id: true, projectCode: true, title: true } },
        task: { select: { id: true, taskCode: true, title: true } },
        author: {
          select: {
            id: true,
            designation: true,
            user: { select: { id: true, name: true, email: true } },
          },
        },
        comments: {
          orderBy: [{ createdAt: "asc" as const }],
          select: {
            id: true,
            updateId: true,
            content: true,
            createdAt: true,
            author: {
              select: {
                id: true,
                designation: true,
                user: { select: { name: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}
