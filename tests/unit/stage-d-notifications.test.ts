import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildTransactionalNotificationEmail,
  formatNotificationEventLabel,
  notificationListQuerySchema,
  markNotificationsReadSchema,
  retryDeliverySchema,
  sanitizeNotificationActionUrl,
  updateNotificationPreferenceSchema,
} from "@/modules/notifications";
import {
  computeEmailRetryDelayMs,
  DEFAULT_NOTIFICATION_PREFERENCES,
  evaluateNotificationPreference,
  sanitizeEmailErrorMessage,
} from "@/modules/notifications/services/notification-dispatcher.service";

describe("Stage D Notification Unit Tests", () => {
  it("sanitizes notification action URLs to prevent open redirects", () => {
    expect(sanitizeNotificationActionUrl("/projects/123")).toBe("/projects/123");
    expect(sanitizeNotificationActionUrl("/sales/queries/abc?tab=proposals")).toBe(
      "/sales/queries/abc?tab=proposals",
    );

    expect(sanitizeNotificationActionUrl("https://evil.example.com")).toBeNull();
    expect(sanitizeNotificationActionUrl("//evil.example.com/phish")).toBeNull();
    expect(sanitizeNotificationActionUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeNotificationActionUrl("\\\\unc\\share")).toBeNull();
    expect(sanitizeNotificationActionUrl("")).toBeNull();
  });

  it("evaluates preferences while protecting mandatory workflow accountability notifications", () => {
    // Default preferences enable in-app + eligible emails
    expect(
      evaluateNotificationPreference("HANDOVER_SUBMITTED", DEFAULT_NOTIFICATION_PREFERENCES),
    ).toEqual({ allowInApp: true, allowEmail: true });

    // Disabling inApp & handovers suppresses optional TASK_COMMENT_ADDED, NOT mandatory HANDOVER_SUBMITTED in-app
    const disabledAll = {
      inAppEnabled: false,
      emailEnabled: false,
      assignmentsEnabled: false,
      tasksDeliverablesEnabled: false,
      handoversEnabled: false,
    };
    expect(evaluateNotificationPreference("HANDOVER_SUBMITTED", disabledAll)).toEqual({
      allowInApp: true,
      allowEmail: false,
    });
    expect(evaluateNotificationPreference("DELIVERABLE_APPROVED", disabledAll)).toEqual({
      allowInApp: true,
      allowEmail: false,
    });
    expect(evaluateNotificationPreference("TASK_COMMENT_ADDED", disabledAll)).toEqual({
      allowInApp: false,
      allowEmail: false,
    });
    expect(evaluateNotificationPreference("PROPOSAL_UPDATED", disabledAll)).toEqual({
      allowInApp: false,
      allowEmail: false,
    });

    // Category-specific email suppression
    expect(
      evaluateNotificationPreference("NEW_TASK_ASSIGNMENT", {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        tasksDeliverablesEnabled: false,
      }),
    ).toEqual({
      allowInApp: true,
      allowEmail: false,
    });
  });

  it("redacts sensitive credentials from SMTP errors and formats emails & retry delays cleanly", () => {
    const scrubbed = sanitizeEmailErrorMessage(
      "Authentication failed for password=SuperSecretPassword123! token=abc123",
    );
    expect(scrubbed).not.toContain("SuperSecretPassword123!");
    expect(scrubbed).not.toContain("abc123");
    expect(scrubbed).toContain("[REDACTED]");

    expect(computeEmailRetryDelayMs(1)).toBe(120_000);
    expect(computeEmailRetryDelayMs(2)).toBe(600_000);
    expect(computeEmailRetryDelayMs(3)).toBe(1_800_000);

    const rendered = buildTransactionalNotificationEmail({
      recipientName: "Adib",
      title: "Task Submitted: TSK-2026-001",
      summary: "Task TSK-2026-001 was submitted for PM review.",
      actionUrl: "/tasks/123",
      appOrigin: "https://pms.doptortech.com/",
    });
    expect(rendered.subject).toBe("[DoptorTech PMS] Task Submitted: TSK-2026-001");
    expect(rendered.text).toContain("https://pms.doptortech.com/tasks/123");
    expect(formatNotificationEventLabel("HANDOVER_ACKNOWLEDGED")).toBe("Handover Acknowledged");
  });

  it("validates notification feed, mark-read, preference, and delivery retry schemas", () => {
    expect(
      notificationListQuerySchema.parse({ page: "2", pageSize: "15", unreadOnly: "true", eventType: "HANDOVER_SUBMITTED" }),
    ).toEqual({
      page: 2,
      pageSize: 15,
      unreadOnly: true,
      eventType: "HANDOVER_SUBMITTED",
    });

    expect(markNotificationsReadSchema.safeParse({ notificationIds: ["not-a-uuid"] }).success).toBe(
      false,
    );
    expect(markNotificationsReadSchema.safeParse({ notificationIds: [randomUUID()] }).success).toBe(
      true,
    );

    expect(
      updateNotificationPreferenceSchema.safeParse({
        inAppEnabled: true,
        emailEnabled: false,
        assignmentsEnabled: true,
        tasksDeliverablesEnabled: true,
        handoversEnabled: false,
      }).success,
    ).toBe(true);

    expect(retryDeliverySchema.safeParse({ deliveryId: randomUUID() }).success).toBe(true);
    expect(retryDeliverySchema.safeParse({ processPending: true }).success).toBe(true);

    expect(formatNotificationEventLabel("TASK_OVERDUE")).toBe("Task Deadline Overdue");
    expect(formatNotificationEventLabel("MILESTONE_DEADLINE_APPROACHING")).toBe(
      "Milestone Deadline Approaching",
    );
    expect(formatNotificationEventLabel("MILESTONE_OVERDUE")).toBe("Milestone Timeline Overdue");
    expect(
      evaluateNotificationPreference("TASK_OVERDUE", {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        inAppEnabled: false,
      }),
    ).toEqual({ allowInApp: true, allowEmail: true });
    expect(
      evaluateNotificationPreference("MILESTONE_OVERDUE", {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        tasksDeliverablesEnabled: false,
      }),
    ).toEqual({ allowInApp: true, allowEmail: false });
  });
});
