import "server-only";
import { Prisma, type RoleCode } from "@/generated/prisma/client";
import {
  buildPaginationMeta,
  normalizePagination,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories/base-repository";

/**
 * Explicit Employee + User + Roles + Department selection.
 * Never selects `User.passwordHash` or `UserSession.tokenHash`.
 */
export function buildEmployeeDirectorySelect(now = new Date()) {
  return {
    id: true,
    userId: true,
    departmentId: true,
    designation: true,
    employmentType: true,
    bio: true,
    joinedAt: true,
    isActive: true,
    createdAt: true,
    updatedAt: true,
    department: {
      select: {
        id: true,
        name: true,
      },
    },
    user: {
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: {
          orderBy: { assignedAt: "asc" as const },
          select: {
            assignedAt: true,
            role: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
          },
        },
        sessions: {
          where: {
            revokedAt: null,
            expiresAt: { gt: now },
          },
          select: { id: true },
        },
      },
    },
  } satisfies Prisma.EmployeeSelect;
}

export type EmployeeDirectoryRecord = Prisma.EmployeeGetPayload<{
  select: ReturnType<typeof buildEmployeeDirectorySelect>;
}>;

export interface EmployeeQueryFilters {
  search?: string;
  roleCode?: RoleCode;
  departmentId?: string;
  isActive?: boolean;
  page?: number;
  pageSize?: number;
}

/**
 * Lists employees with safe user, department, and role metadata using deterministic pagination.
 */
export async function findPaginatedEmployees(
  db: DbClientLike,
  filters: EmployeeQueryFilters = {},
): Promise<PaginatedResult<EmployeeDirectoryRecord>> {
  const { page, pageSize, skip, take } = normalizePagination({
    page: filters.page,
    pageSize: filters.pageSize,
  });

  const whereConditions: Prisma.EmployeeWhereInput[] = [];

  if (typeof filters.isActive === "boolean") {
    whereConditions.push({
      isActive: filters.isActive,
      user: { isActive: filters.isActive },
    });
  }

  if (filters.departmentId) {
    whereConditions.push({ departmentId: filters.departmentId });
  }

  if (filters.roleCode) {
    whereConditions.push({
      user: {
        userRoles: {
          some: {
            role: { code: filters.roleCode },
          },
        },
      },
    });
  }

  const trimmedSearch = filters.search?.trim();
  if (trimmedSearch) {
    whereConditions.push({
      OR: [
        { designation: { contains: trimmedSearch, mode: "insensitive" } },
        { user: { name: { contains: trimmedSearch, mode: "insensitive" } } },
        { user: { email: { contains: trimmedSearch, mode: "insensitive" } } },
        { department: { name: { contains: trimmedSearch, mode: "insensitive" } } },
      ],
    });
  }

  const where: Prisma.EmployeeWhereInput =
    whereConditions.length > 0 ? { AND: whereConditions } : {};

  const select = buildEmployeeDirectorySelect(new Date());

  const [total, items] = await Promise.all([
    db.employee.count({ where }),
    db.employee.findMany({
      where,
      select,
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      skip,
      take,
    }),
  ]);

  return {
    items,
    pagination: buildPaginationMeta(total, page, pageSize),
  };
}

/**
 * Fetches a single employee record by Employee ID with joined user, roles, and department.
 */
export async function findEmployeeDetailById(
  db: DbClientLike,
  employeeId: string,
): Promise<EmployeeDirectoryRecord | null> {
  return db.employee.findUnique({
    where: { id: employeeId },
    select: buildEmployeeDirectorySelect(new Date()),
  });
}

/**
 * Fetches an employee record by linked User ID.
 */
export async function findEmployeeDetailByUserId(
  db: DbClientLike,
  userId: string,
): Promise<EmployeeDirectoryRecord | null> {
  return db.employee.findUnique({
    where: { userId },
    select: buildEmployeeDirectorySelect(new Date()),
  });
}

/**
 * Counts active administrators (active `User` + active `Employee` + `ADMIN_CEO` role).
 * Used to protect against deactivating or stripping the final active administrator.
 */
export async function countActiveAdminUsers(
  db: DbClientLike,
  excludeUserId?: string,
): Promise<number> {
  return db.user.count({
    where: {
      isActive: true,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      employee: {
        isActive: true,
      },
      userRoles: {
        some: {
          role: {
            code: "ADMIN_CEO",
          },
        },
      },
    },
  });
}
