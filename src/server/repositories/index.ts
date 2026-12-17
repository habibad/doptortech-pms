import "server-only";

export {
  findPaginatedAuditLogs,
  SAFE_AUDIT_LOG_SELECT,
  type AuditLogQueryFilters,
  type AuditLogRecord,
} from "./audit-log.repository";
export {
  buildPaginationMeta,
  isPrismaUniqueViolation,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
  type PaginationMeta,
  type PaginationParams,
} from "./base-repository";
export {
  buildProjectReadScopeWhere,
  buildTaskReadScopeWhere,
  findAuthorizedProjectSummary,
  findAuthorizedTaskSummary,
  SAFE_ACTIVE_PROJECT_ASSIGNMENT_SELECT,
  SAFE_ACTIVE_TASK_ASSIGNMENT_SELECT,
  SAFE_CLIENT_QUERY_SUMMARY_SELECT,
  SAFE_CLIENT_SUMMARY_SELECT,
} from "./domain-repository-patterns";
export {
  buildEmployeeDirectorySelect,
  countActiveAdminUsers,
  findDepartmentsWithActiveCounts,
  findEmployeeDetailById,
  findEmployeeDetailByUserId,
  findPaginatedEmployees,
  findSafeMemberDirectory,
  findSafeMemberProfileById,
  findTeamDetailById,
  findTeamsWithMembers,
  type EmployeeDirectoryRecord,
  type EmployeeQueryFilters,
  type SafeMemberDirectoryRecord,
} from "./employee.repository";
export {
  findActiveDepartmentById,
  findCanonicalRolesByCodes,
  listActiveDepartments,
  listCanonicalRolesWithPermissions,
  replaceUserRoles,
} from "./role-permission.repository";
export {
  findSafeUserByEmail,
  findSafeUserById,
  SAFE_USER_SELECT,
  updateUserActiveStatusRecord,
  updateUserNameRecord,
  type SafeUserRecord,
} from "./user.repository";
export {
  CLIENT_SUMMARY_SELECT,
  findActiveClientByCompanyAndCountry,
  findClientContactById,
  findClientDetailById,
  findPaginatedClients,
  type ClientListFilters,
  type ClientSummaryRecord,
} from "./client.repository";
export {
  findPaginatedQueries,
  findQueryDetailById,
  findQueryMetadataOptions,
  QUERY_SUMMARY_SELECT,
  type QueryListFilters,
  type QuerySummaryRecord,
} from "./query.repository";
export {
  findPaginatedProposals,
  findProposalDetailById,
  PROPOSAL_SUMMARY_SELECT,
  type ProposalListFilters,
  type ProposalSummaryRecord,
} from "./proposal.repository";
export {
  DEAL_SUMMARY_SELECT,
  findDealDetailById,
  findPaginatedDeals,
  type DealListFilters,
  type DealSummaryRecord,
} from "./deal.repository";
export {
  createInAppNotification,
  EMAIL_DELIVERY_SELECT,
  findPaginatedEmailDeliveries,
  findPaginatedUserNotifications,
  getUserNotificationPreference,
  getUserNotificationSummary,
  NOTIFICATION_ITEM_SELECT,
  upsertUserNotificationPreference,
  type CreateInAppNotificationInput,
  type EmailDeliveryRecord,
  type NotificationFeedFilters,
  type NotificationFeedRecord,
} from "./notification.repository";
export {
  CLIENT_INTERACTION_SELECT,
  findPaginatedSalesActivities,
  findSalesActivityById,
  type ClientInteractionRecord,
  type SalesActivityFilters,
} from "./sales-activity.repository";
export {
  findActiveAssignableEmployees,
  findEligibleLaunchDeals,
  findPaginatedProjectActivities,
  findPaginatedProjectUpdates,
  findPaginatedProjects,
  findProjectDetailById,
  PROJECT_DETAIL_SELECT,
  PROJECT_SUMMARY_SELECT,
  type ProjectDetailRecord,
  type ProjectListFilters,
  type ProjectSummaryRecord,
} from "./project.repository";
export {
  findMilestoneDetailById,
  findPaginatedMilestones,
  MILESTONE_SUMMARY_SELECT,
  type MilestoneListFilters,
  type MilestoneSummaryRecord,
} from "./milestone.repository";
export {
  findPaginatedTasks,
  findTaskDetailById,
  recalculateProjectProgressTx,
  TASK_DETAIL_SELECT,
  TASK_SUMMARY_SELECT,
  type TaskDetailRecord,
  type TaskListFilters,
  type TaskSummaryRecord,
} from "./task.repository";
export {
  DELIVERABLE_SUMMARY_SELECT,
  findDeliverableDetailById,
  findPaginatedDeliverables,
  type DeliverableListFilters,
  type DeliverableSummaryRecord,
} from "./deliverable.repository";
export {
  buildHandoverReadScopeWhere,
  findHandoverById,
  findHandoverCreationMetadata,
  findPaginatedHandovers,
  HANDOVER_DETAIL_SELECT,
  type HandoverListFilters,
  type HandoverRecord,
} from "./handover.repository";
export {
  buildInteractionReadScopeWhere,
  findClientInteractionById,
  findCommunicationMetadataOptions,
  findPaginatedClientInteractions,
  findProjectCommunicationSources,
  type CommunicationListFilters,
} from "./communication.repository";
export {
  CANCELLATION_DETAIL_SELECT,
  CANCELLATION_SUMMARY_SELECT,
  findCancellationDetailById,
  findCancellationMetadata,
  findPaginatedCancellations,
  type CancellationDetailRecord,
  type CancellationListFilters,
  type CancellationSummaryRecord,
} from "./cancellation.repository";
export {
  findApprovedCancellationsForRefund,
  findPaginatedRefunds,
  findRefundDetailById,
  REFUND_DETAIL_SELECT,
  type RefundDetailRecord,
  type RefundListFilters,
} from "./refund.repository";
export {
  findActiveDeveloperEmployees,
  findActiveDeveloperFormula,
  findKpiFormulaVersions,
  findKpiResultById,
  findKpiResults,
  findReportingPeriods,
  KPI_RESULT_SELECT,
  type KpiResultRecord,
} from "./kpi.repository";
export {
  findPersistedReportDetailById,
  findPersistedReports,
  lockReportingPeriodForUpdate,
  PERSISTED_REPORT_SUMMARY_SELECT,
} from "./report.repository";
