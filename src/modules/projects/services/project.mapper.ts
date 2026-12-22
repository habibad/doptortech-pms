import "server-only";
import type {
  findActiveAssignableEmployees,
  ProjectDetailRecord,
  ProjectSummaryRecord,
} from "@/server/repositories";
import type {
  AssignableEmployeeOptionDto,
  HighPriorityAckDto,
  ProjectDetailDto,
  ProjectHighPriorityCaseDto,
  ProjectSummaryDto,
} from "../types/project.types";

export function toEmployeeCandidateDto(
  emp: Awaited<ReturnType<typeof findActiveAssignableEmployees>>[number],
): AssignableEmployeeOptionDto {
  return {
    employeeId: emp.id,
    userId: emp.userId,
    name: emp.user.name,
    email: emp.user.email,
    designation: emp.designation,
    departmentName: emp.department.name,
    roles: emp.user.userRoles.map((ur) => ur.role.code),
  };
}

export function toProjectSummaryDto(record: ProjectSummaryRecord): ProjectSummaryDto {
  return {
    id: record.id,
    projectCode: record.projectCode,
    title: record.title,
    description: record.description,
    priority: record.priority,
    status: record.status,
    budget: record.budget.toString(),
    currency: record.currency,
    progressPercent: record.progressPercent.toString(),
    launchDate: record.launchDate.toISOString().slice(0, 10),
    deadline: record.deadline.toISOString().slice(0, 10),
    verifiedSalesBriefId: record.verifiedSalesBriefId,
    verifiedBriefVersion: record.verifiedBriefVersion,
    salesBriefVerifiedAt: record.salesBriefVerifiedAt
      ? record.salesBriefVerifiedAt.toISOString()
      : null,
    clientApprovedAt: record.clientApprovedAt ? record.clientApprovedAt.toISOString() : null,
    clientApprovalStatus: record.clientApprovalStatus,
    deliveryConfirmedAt: record.deliveryConfirmedAt
      ? record.deliveryConfirmedAt.toISOString()
      : null,
    deliveredAt: record.deliveredAt ? record.deliveredAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    client: record.client,
    deal: {
      id: record.deal.id,
      dealCode: record.deal.dealCode,
      status: record.deal.status,
      queryId: record.deal.queryId,
    },
    leadSourceName: record.deal.query?.leadSource?.name ?? null,
    sourceProfileName: record.deal.query?.sourceProfileName ?? null,
    services: record.services.map((s) => ({
      id: s.id,
      serviceId: s.serviceId,
      serviceName: s.service.name,
      scopeSummary: s.scopeSummary,
    })),
    assignments: record.assignments.map((a) => ({
      id: a.id,
      assignmentRole: a.assignmentRole,
      assignedAt: a.assignedAt.toISOString(),
      endedAt: null,
      assignmentReason: null,
      employee: {
        id: a.employee.id,
        userId: a.employee.userId,
        name: a.employee.user.name,
        email: a.employee.user.email,
        designation: a.employee.designation,
      },
    })),
    counts: record._count,
  };
}

export function toProjectDetailDto(
  record: ProjectDetailRecord,
  allEmployees: Awaited<ReturnType<typeof findActiveAssignableEmployees>>,
): ProjectDetailDto {
  const candidates = allEmployees.map(toEmployeeCandidateDto);

  return {
    ...toProjectSummaryDto(record),
    assignments: record.assignments.map((a) => ({
      id: a.id,
      assignmentRole: a.assignmentRole,
      assignedAt: a.assignedAt.toISOString(),
      endedAt: a.endedAt ? a.endedAt.toISOString() : null,
      assignmentReason: a.assignmentReason,
      employee: {
        id: a.employee.id,
        userId: a.employee.userId,
        name: a.employee.user.name,
        email: a.employee.user.email,
        designation: a.employee.designation,
        departmentName: a.employee.department.name,
      },
      assignedByName: a.assignedBy.user.name,
    })),
    clientApprovalReference: record.clientApprovalReference,
    clientApprovalNotes: record.clientApprovalNotes,
    deliveryConfirmationNotes: record.deliveryConfirmationNotes,
    launchedByName: record.launchedBy.user.name,
    salesBriefVerifiedByName: record.salesBriefVerifiedBy?.user.name ?? null,
    clientApprovedBy: record.clientApprovedBy,
    deliveryConfirmedByName: record.deliveryConfirmedBy?.user.name ?? null,
    clientContacts: record.client.contacts,
    dealDetail: {
      id: record.deal.id,
      dealCode: record.deal.dealCode,
      confirmedBudget: record.deal.confirmedBudget.toString(),
      currency: record.deal.currency,
      confirmedAt: record.deal.confirmedAt.toISOString(),
      queryId: record.deal.query.id,
      queryCode: record.deal.query.queryCode,
      querySubject: record.deal.query.subject,
      acceptedProposalCode: record.deal.acceptedProposal?.proposalCode ?? null,
      acceptedProposalVersion: record.deal.acceptedProposal?.versionNumber ?? null,
    },
    salesBriefs: record.salesBriefs.map((b) => ({
      id: b.id,
      versionNumber: b.versionNumber,
      clientRequirements: b.clientRequirements,
      agreedScope: b.agreedScope,
      expectedDeliverables: b.expectedDeliverables,
      agreedBudget: b.agreedBudget,
      clientCommitments: b.clientCommitments,
      previousDiscussions: b.previousDiscussions,
      importantDeadlines: b.importantDeadlines,
      referenceLinks: b.referenceLinks,
      importantNotes: b.importantNotes,
      createdAt: b.createdAt.toISOString(),
      createdByName: b.createdBy.user.name,
      createdByEmail: b.createdBy.user.email,
      isCurrentVerified: record.verifiedSalesBriefId === b.id,
    })),
    milestones: record.milestones.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      startDate: m.startDate.toISOString().slice(0, 10),
      deadline: m.deadline.toISOString().slice(0, 10),
      status: m.status,
      displayOrder: m.displayOrder,
      tasksCount: m._count.tasks,
    })),
    tasks: record.tasks.map((t) => ({
      id: t.id,
      taskCode: t.taskCode,
      title: t.title,
      milestoneId: t.milestoneId,
      milestoneTitle: t.milestone?.title ?? null,
      parentTaskId: t.parentTaskId,
      priority: t.priority,
      weight: t.weight.toString(),
      progressPercent: t.progressPercent.toString(),
      previousProgressPercent: t.previousProgressPercent
        ? t.previousProgressPercent.toString()
        : null,
      blockerReason: t.blockerReason,
      deadline: t.deadline.toISOString().slice(0, 10),
      statusCode: t.status.code,
      statusName: t.status.name,
      assignees: t.assignments.map((a) => ({
        id: a.id,
        employeeId: a.employee.id,
        name: a.employee.user.name,
        designation: a.employee.designation,
        contributionShare: a.contributionShare.toString(),
      })),
    })),
    deliverables: record.deliverables.map((d) => ({
      id: d.id,
      deliverableCode: d.deliverableCode,
      taskId: d.taskId,
      taskCode: d.task.taskCode,
      taskTitle: d.task.title,
      deliverableType: d.deliverableType,
      title: d.title,
      description: d.description,
      referenceUrl: d.referenceUrl,
      status: d.status,
      versionNumber: d.versionNumber,
      submittedAt: d.submittedAt.toISOString(),
      approvedAt: d.approvedAt ? d.approvedAt.toISOString() : null,
      submittedById: d.submittedBy.id,
      submittedByName: d.submittedBy.user.name,
      reviews: d.reviews.map((r) => ({
        id: r.id,
        reviewType: r.reviewType,
        decision: r.decision,
        feedback: r.feedback,
        reviewedAt: r.reviewedAt.toISOString(),
        reviewerName: r.reviewer.user.name,
      })),
    })),
    scopeChanges: record.scopeChanges.map((sc) => ({
      id: sc.id,
      status: sc.status,
      changeSource: sc.changeSource,
      changeReason: sc.changeReason,
      impactSummary: sc.impactSummary,
      reviewNotes: sc.reviewNotes,
      taskWeightAdjustments: Array.isArray(sc.taskWeightAdjustments)
        ? (sc.taskWeightAdjustments as Array<{ taskId: string; newWeight: number }>)
        : null,
      requestedAt: sc.requestedAt.toISOString(),
      reviewedAt: sc.reviewedAt ? sc.reviewedAt.toISOString() : null,
      requestedByName: sc.requestedBy.user.name,
      reviewedByName: sc.reviewedBy?.user.name ?? null,
      items: sc.items,
    })),
    scopeVersions: record.scopeVersions.map((sv) => ({
      id: sv.id,
      versionNumber: sv.versionNumber,
      effectiveAt: sv.effectiveAt.toISOString(),
      approvedByName: sv.approvedBy.user.name,
      items: sv.items,
    })),
    updates: record.updates.map((u) => ({
      id: u.id,
      projectId: record.id,
      taskId: u.taskId,
      taskCode: u.task?.taskCode ?? null,
      taskTitle: u.task?.title ?? null,
      updateType: u.updateType,
      visibility: u.visibility,
      title: u.title,
      content: u.content,
      updateStatus: u.updateStatus,
      hasBlocker: u.hasBlocker,
      nextFollowUpAt: u.nextFollowUpAt ? u.nextFollowUpAt.toISOString().slice(0, 10) : null,
      structuredData:
        u.structuredData && typeof u.structuredData === "object"
          ? (u.structuredData as Record<string, unknown>)
          : null,
      createdAt: u.createdAt.toISOString(),
      authorId: u.author.id,
      authorName: u.author.user.name,
      authorDesignation: u.author.designation,
      comments: u.comments.map((c) => ({
        id: c.id,
        updateId: c.updateId,
        authorId: c.author.id,
        authorName: c.author.user.name,
        authorDesignation: c.author.designation,
        content: c.content,
        createdAt: c.createdAt.toISOString(),
      })),
    })),
    activities: record.activities.map((act) => ({
      id: act.id,
      projectId: record.id,
      eventType: act.eventType,
      entityType: act.entityType,
      entityId: act.entityId,
      description: act.description,
      createdAt: act.createdAt.toISOString(),
      actorName: act.actor.user.name,
      actorDesignation: act.actor.designation,
    })),
    ...(() => {
      const activeDevs = record.assignments.filter(
        (a) =>
          a.endedAt === null &&
          (a.assignmentRole === "PRIMARY_DEVELOPER" ||
            a.assignmentRole === "SECONDARY_DEVELOPER" ||
            a.assignmentRole === "ADDITIONAL_DEVELOPER"),
      );
      const nowMs = Date.now();
      const mappedCases: ProjectHighPriorityCaseDto[] = record.highPriorityCases.map((hp) => {
        const endMs = hp.resolvedAt ? hp.resolvedAt.getTime() : nowMs;
        const daysElapsed = Math.max(0, Math.floor((endMs - hp.escalatedAt.getTime()) / 86_400_000));
        const ackMap = new Map(hp.acknowledgements.map((a) => [a.employeeId, a]));

        const developerAcknowledgements: HighPriorityAckDto[] =
          hp.status === "ACTIVE"
            ? activeDevs.map((dev) => {
                const existingAck = ackMap.get(dev.employee.id);
                return {
                  id: existingAck?.id ?? `${hp.id}:${dev.employee.id}`,
                  employeeId: dev.employee.id,
                  employeeName: dev.employee.user.name,
                  designation: dev.employee.designation,
                  assignmentRole: dev.assignmentRole,
                  acknowledged: Boolean(existingAck),
                  acknowledgedAt: existingAck ? existingAck.acknowledgedAt.toISOString() : null,
                  note: existingAck?.note ?? null,
                };
              })
            : hp.acknowledgements.map((a) => ({
                id: a.id,
                employeeId: a.employeeId,
                employeeName: a.employee.user.name,
                designation: a.employee.designation,
                assignmentRole: null,
                acknowledged: true,
                acknowledgedAt: a.acknowledgedAt.toISOString(),
                note: a.note ?? null,
              }));

        // Preserve acknowledgements from developers who were later unassigned while ACTIVE
        if (hp.status === "ACTIVE") {
          for (const ack of hp.acknowledgements) {
            if (!developerAcknowledgements.some((d) => d.employeeId === ack.employeeId)) {
              developerAcknowledgements.push({
                id: ack.id,
                employeeId: ack.employeeId,
                employeeName: ack.employee.user.name,
                designation: ack.employee.designation,
                assignmentRole: null,
                acknowledged: true,
                acknowledgedAt: ack.acknowledgedAt.toISOString(),
                note: ack.note ?? null,
              });
            }
          }
        }

        const acknowledgedCount = developerAcknowledgements.filter((d) => d.acknowledged).length;

        return {
          id: hp.id,
          projectId: hp.projectId,
          status: hp.status,
          reason: hp.reason,
          previousPriority: hp.previousPriority,
          escalatedPriority: hp.escalatedPriority,
          escalatedAt: hp.escalatedAt.toISOString(),
          escalatedById: hp.escalatedBy.id,
          escalatedByName: hp.escalatedBy.user.name,
          daysElapsed,
          lastReminderDaySent: hp.lastReminderDaySent,
          lastReminderSentAt: hp.lastReminderSentAt ? hp.lastReminderSentAt.toISOString() : null,
          resolvedAt: hp.resolvedAt ? hp.resolvedAt.toISOString() : null,
          resolvedById: hp.resolvedBy?.id ?? null,
          resolvedByName: hp.resolvedBy?.user.name ?? null,
          solvedByDeveloperId: hp.solvedByDeveloper?.id ?? null,
          solvedByDeveloperName: hp.solvedByDeveloper?.user.name ?? null,
          solvedByDeveloperDesignation: hp.solvedByDeveloper?.designation ?? null,
          resolutionSummary: hp.resolutionSummary ?? null,
          developerAcknowledgements,
          acknowledgedCount,
          requiredDeveloperCount:
            hp.status === "ACTIVE" ? activeDevs.length : developerAcknowledgements.length,
        };
      });
      return {
        activeHighPriority: mappedCases.find((c) => c.status === "ACTIVE") ?? null,
        highPriorityCases: mappedCases,
      };
    })(),
    candidates: {
      projectManagers: candidates.filter((c) => c.roles.includes("PROJECT_MANAGER")),
      salesManagers: candidates.filter((c) => c.roles.includes("SALES_MANAGER")),
      salesMembers: candidates.filter((c) => c.roles.includes("SALES_MEMBER")),
      developers: candidates.filter((c) => c.roles.includes("DEVELOPER")),
    },
  };
}
