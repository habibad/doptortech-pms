import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getSmtpEnv } from "@/lib/env.server";
import {
  createClientCommunicationSchema,
  createInternalNoteSchema,
  updateFollowUpSchema,
} from "@/modules/communications/validators/communication.validators";
import {
  acknowledgeHandoverSchema,
  cancelHandoverSchema,
  createHandoverSchema,
  rejectHandoverSchema,
  reviseHandoverSchema,
  validateMandatoryHandoverContent,
} from "@/modules/handovers/validators/handover.validators";
import { sendTransactionalEmail, verifySmtpConnection } from "@/server/email/email.service";

describe("Stage C Handover & Communication Unit Tests", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("enforces mandatory handover notes and follow-up deadline on submit while allowing minimal draft", () => {
    const projectId = randomUUID();
    const incomingEmployeeId = randomUUID();

    // Draft with minimal fields passes
    const draft = createHandoverSchema.safeParse({
      projectId,
      incomingEmployeeId,
      handoverTitle: "Weekend Coverage Draft",
      lastCommunication: "",
      conversationStatus: "",
      latestRequirements: "",
      pendingActions: "",
      submitImmediately: false,
    });
    expect(draft.success).toBe(true);

    // Immediate submission missing mandatory content fails cleanly with specific paths
    const invalidSubmit = createHandoverSchema.safeParse({
      projectId,
      incomingEmployeeId,
      lastCommunication: "hi",
      conversationStatus: "",
      latestRequirements: "no",
      pendingActions: "na",
      nextFollowUpAt: null,
      submitImmediately: true,
    });
    expect(invalidSubmit.success).toBe(false);
    if (!invalidSubmit.success) {
      const paths = invalidSubmit.error.issues.map((i) => i.path.join("."));
      expect(paths).toContain("lastCommunication");
      expect(paths).toContain("conversationStatus");
      expect(paths).toContain("latestRequirements");
      expect(paths).toContain("pendingActions");
      expect(paths).toContain("nextFollowUpAt");
    }

    // Complete mandatory submission succeeds
    const validSubmit = createHandoverSchema.safeParse({
      projectId,
      incomingEmployeeId,
      lastCommunication: "Confirmed staging walkthrough schedule via Slack.",
      conversationStatus: "Waiting on client QA approval",
      latestRequirements: "Keep audit log export enabled for UAT",
      pendingActions: "Follow up on Friday at 3pm UTC",
      nextFollowUpAt: "2026-12-20",
      submitImmediately: true,
    });
    expect(validSubmit.success).toBe(true);

    expect(
      validateMandatoryHandoverContent({
        lastCommunication: "Valid summary note",
        conversationStatus: "Active",
        latestRequirements: "Phase 2 deliverables",
        pendingActions: "Send UAT checklist",
        nextFollowUpAt: new Date("2026-12-20"),
      }),
    ).toEqual([]);
  });

  it("validates acknowledgement, rejection, cancellation, and revision schemas", () => {
    expect(acknowledgeHandoverSchema.safeParse({ acknowledgementNote: "" }).success).toBe(true);
    expect(
      acknowledgeHandoverSchema.safeParse({ acknowledgementNote: "Reviewed and taking over." })
        .success,
    ).toBe(true);

    expect(rejectHandoverSchema.safeParse({ rejectionReason: "No" }).success).toBe(false);
    expect(
      rejectHandoverSchema.safeParse({
        rejectionReason: "Missing promised billing deadline details.",
      }).success,
    ).toBe(true);

    expect(cancelHandoverSchema.safeParse({ cancellationReason: "no" }).success).toBe(false);
    expect(
      cancelHandoverSchema.safeParse({
        cancellationReason: "Original shift swap was cancelled.",
      }).success,
    ).toBe(true);

    expect(
      reviseHandoverSchema.safeParse({
        lastCommunication: "Updated after client call.",
        conversationStatus: "Escalated",
        latestRequirements: "Needs extra security test pass.",
        pendingActions: "Share revised timeline today.",
        nextFollowUpAt: "2026-12-22",
        submitImmediately: true,
      }).success,
    ).toBe(true);
  });

  it("validates manual client interaction channels, URL safety, follow-up updates, and internal notes", () => {
    const projectId = randomUUID();

    // Missing both projectId and queryId fails
    const orphan = createClientCommunicationSchema.safeParse({
      channel: "MEETING",
      direction: "OUTBOUND",
      subject: "Weekly Review",
      summary: "Discussed sprint priorities.",
    });
    expect(orphan.success).toBe(false);

    // Unsafe URL rejected
    const badUrl = createClientCommunicationSchema.safeParse({
      projectId,
      channel: "OTHER",
      direction: "INBOUND",
      subject: "Follow-up link",
      summary: "Client shared link.",
      referenceUrl: "javascript:alert(1)",
    });
    expect(badUrl.success).toBe(false);

    // Valid MEETING / OTHER interaction passes
    const valid = createClientCommunicationSchema.safeParse({
      projectId,
      channel: "MEETING",
      direction: "INBOUND",
      subject: "Client UAT Sync",
      summary: "Reviewed UAT sign-off criteria with client lead.",
      outcome: "Positive",
      referenceUrl: "https://meet.example.com/rec/123",
      nextFollowUpAt: "2026-12-24",
    });
    expect(valid.success).toBe(true);

    expect(
      updateFollowUpSchema.safeParse({ markFollowUpCompleted: true, outcome: "Closed" }).success,
    ).toBe(true);

    expect(
      createInternalNoteSchema.safeParse({
        projectId,
        title: "Internal prep before Friday call",
        content: "Keep engineering buffer note internal; do not expose draft pricing.",
      }).success,
    ).toBe(true);
  });

  it("handles unconfigured and configured SMTP safely without false delivery claims", async () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;

    expect(getSmtpEnv().configured).toBe(false);

    const verifyUnconfigured = await verifySmtpConnection();
    expect(verifyUnconfigured.configured).toBe(false);
    expect(verifyUnconfigured.verified).toBe(false);

    const sendUnconfigured = await sendTransactionalEmail({
      to: "sales@doptortech.local",
      subject: "Handover Submitted",
      text: "Check /handovers",
    });
    expect(sendUnconfigured).toEqual({
      configured: false,
      delivered: false,
      messageId: null,
      reason: "SMTP transport is not configured; outbound email was skipped.",
    });

    process.env.SMTP_HOST = "smtp.doptortech.local";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_SECURE = "false";
    process.env.SMTP_FROM = "noreply@doptortech.local";
    process.env.SMTP_USER = "smtp-user";
    process.env.SMTP_PASS = "super-secret-smtp-password";

    const parsed = getSmtpEnv();
    expect(parsed.configured).toBe(true);
    expect(parsed.host).toBe("smtp.doptortech.local");
    expect(parsed.port).toBe(587);
    expect(parsed.secure).toBe(false);
  });
});
