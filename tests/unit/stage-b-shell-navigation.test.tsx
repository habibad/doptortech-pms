import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthSessionProvider } from "@/components/providers/auth-session-provider";
import { NotificationsProvider } from "@/components/providers/notifications-provider";
import { RolePreviewProvider } from "@/components/providers/role-preview-provider";
import { AppHeader } from "@/components/layout/app-header";
import { PERMISSION_CODES, type AuthSessionUser } from "@/modules/auth";

const replaceMock = vi.fn();
const refreshMock = vi.fn();
const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    replace: replaceMock,
    refresh: refreshMock,
  }),
  usePathname: () => "/dashboard",
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({
    theme: "light",
    setTheme: vi.fn(),
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function makeAuthUser(overrides: Partial<AuthSessionUser> = {}): AuthSessionUser {
  return {
    sessionId: "11111111-1111-4111-8111-111111111111",
    userId: "22222222-2222-4222-8222-222222222222",
    employeeId: "33333333-3333-4333-8333-333333333333",
    name: "Fahim Developer",
    email: "fahim@doptortech.com",
    designation: "Senior Full-Stack Developer",
    departmentName: "Engineering",
    roles: ["DEVELOPER"],
    permissions: [PERMISSION_CODES.DELIVERABLES_SUBMIT],
    lastLoginAt: null,
    sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    ...overrides,
  };
}

function renderShellHeader(user: AuthSessionUser) {
  return render(
    <AuthSessionProvider user={user}>
      <RolePreviewProvider>
        <NotificationsProvider>
          <AppHeader
            sidebarCollapsed={false}
            onToggleCollapse={vi.fn()}
            onOpenMobileMenu={vi.fn()}
          />
        </NotificationsProvider>
      </RolePreviewProvider>
    </AuthSessionProvider>,
  );
}

describe("Stage B AppHeader, Notifications & Role Preview Production Behavior", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/notifications/summary")) {
          return new Response(
            JSON.stringify({
              success: true,
              data: { unreadCount: 1, latestNotificationId: "notif-1" },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url.includes("/api/notifications")) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                unreadCount: 1,
                items: [
                  {
                    id: "notif-1",
                    projectId: null,
                    eventType: "TASK_ASSIGNED",
                    title: "Task Assigned",
                    message: "You were assigned TSK-101.",
                    actionUrl: "/tasks",
                    isRead: false,
                    createdAt: new Date().toISOString(),
                  },
                ],
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url.includes("/api/auth/logout")) {
          return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }),
    );
  });

  it("uses authenticated employee UUID for Profile and KPI links and hides Workspace Settings without system:manage", async () => {
    const empId = "33333333-3333-4333-8333-333333333333";
    renderShellHeader(makeAuthUser({ employeeId: empId }));

    fireEvent.click(screen.getByRole("button", { name: /Fahim Developer/i }));

    const profileLink = await screen.findByRole("menuitem", { name: /My Member Profile/i });
    const kpiLink = await screen.findByRole("menuitem", { name: /My Performance & KPI/i });
    expect(profileLink.getAttribute("href")).toBe(`/members/${empId}`);
    expect(kpiLink.getAttribute("href")).toBe(`/performance/${empId}`);
    expect(profileLink.getAttribute("href")).not.toContain("emp-");
    expect(screen.queryByRole("menuitem", { name: /Workspace Settings/i })).toBeNull();
  });

  it("renders Workspace Settings only when user has system:manage and safely disables links when employeeId is null", async () => {
    renderShellHeader(
      makeAuthUser({
        employeeId: null,
        roles: ["ADMIN_CEO"],
        permissions: [PERMISSION_CODES.SYSTEM_MANAGE],
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Fahim Developer/i }));

    expect((await screen.findAllByText(/No employee linked/i)).length).toBeGreaterThanOrEqual(2);
    expect(await screen.findByRole("menuitem", { name: /Workspace Settings/i })).toBeDefined();
  });

  it("hides Role Preview Switcher and ignores localStorage manipulation in NODE_ENV=production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    window.localStorage.setItem("doptortech_pms_preview_role", "ADMIN_CEO");

    renderShellHeader(makeAuthUser());

    expect(screen.queryByRole("button", { name: /Role:/i })).toBeNull();
    vi.unstubAllEnvs();
  });

  it("displays live unread count and navigates cleanly via router.replace on logout", async () => {
    renderShellHeader(makeAuthUser());

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Notifications" }).textContent).toContain("1");
    });

    fireEvent.click(screen.getByRole("button", { name: /Fahim Developer/i }));
    const signOutItem = await screen.findByRole("menuitem", { name: /Sign Out/i });
    fireEvent.click(signOutItem);

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
  });
});
