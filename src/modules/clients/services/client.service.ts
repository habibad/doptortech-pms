import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { BadRequestError, ConflictError, NotFoundError } from "@/lib/errors";
import { idSchema, parseOrThrow } from "@/lib/validations";
import { normalizeEmail, writeSecurityAuditLog } from "@/server/auth";
import {
  findActiveClientByCompanyAndCountry,
  findClientContactById,
  findClientDetailById,
  findPaginatedClients,
  isPrismaUniqueViolation,
  type ClientSummaryRecord,
  type DbClientLike,
  type PaginatedResult,
} from "@/server/repositories";
import { PERMISSION_CODES } from "@/server/security";
import {
  enforceServiceAnyPermission,
  enforceServicePermission,
  runInTransaction,
  type ServiceContext,
} from "@/server/services/base-service";
import type {
  ClientContactDto,
  ClientDetailDto,
  ClientSummaryDto,
} from "../types/crm.types";
import {
  clientListQuerySchema,
  createClientContactInputSchema,
  createClientSchema,
  updateClientContactInputSchema,
  updateClientSchema,
  type ClientListQueryInput,
  type CreateClientContactInput,
  type CreateClientInput,
  type UpdateClientContactInput,
  type UpdateClientInput,
} from "../validators/crm.validators";

function toClientSummaryDto(record: ClientSummaryRecord): ClientSummaryDto {
  return {
    id: record.id,
    companyName: record.companyName,
    clientType: record.clientType,
    country: record.country,
    industry: record.industry,
    website: record.website,
    notes: record.notes,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    contacts: record.contacts.map((c) => ({
      id: c.id,
      clientId: c.clientId,
      name: c.name,
      email: c.email,
      phone: c.phone,
      designation: c.designation,
      isPrimary: c.isPrimary,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
    queriesCount: record._count.queries,
    projectsCount: record._count.projects,
    interactionsCount: record._count.clientInteractions,
  };
}

/**
 * Lists agency clients with search, status, and type filters.
 */
export async function listClients(
  db: DbClientLike,
  ctx: ServiceContext,
  rawQuery: Partial<ClientListQueryInput> = {},
): Promise<PaginatedResult<ClientSummaryDto>> {
  await enforceServiceAnyPermission(
    db,
    ctx,
    [PERMISSION_CODES.PROJECTS_READ_ALL, PERMISSION_CODES.QUERIES_READ],
    { entityType: "CLIENT", operation: "list_clients" },
  );

  const query = parseOrThrow(clientListQuerySchema, rawQuery);
  const result = await findPaginatedClients(db, {
    search: query.search,
    status: query.status,
    clientType: query.clientType,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toClientSummaryDto),
    pagination: result.pagination,
  };
}

/**
 * Fetches rich client details with contacts, linked queries, projects, and recent communications.
 */
export async function getClientById(
  db: DbClientLike,
  ctx: ServiceContext,
  rawClientId: string,
): Promise<ClientDetailDto> {
  const clientId = parseOrThrow(idSchema, rawClientId);

  await enforceServiceAnyPermission(
    db,
    ctx,
    [PERMISSION_CODES.PROJECTS_READ_ALL, PERMISSION_CODES.QUERIES_READ],
    { entityType: "CLIENT", entityId: clientId, operation: "read_client_detail" },
  );

  const client = await findClientDetailById(db, clientId);
  if (!client) {
    throw new NotFoundError("Client record not found.");
  }

  return {
    ...toClientSummaryDto(client),
    queries: client.queries.map((q) => ({
      id: q.id,
      queryCode: q.queryCode,
      subject: q.subject,
      status: q.status,
      estimatedBudget: q.estimatedBudget.toString(),
      currency: q.currency,
      receivedAt: q.receivedAt.toISOString(),
      leadSourceName: q.leadSource.name,
    })),
    projects: client.projects.map((p) => ({
      id: p.id,
      projectCode: p.projectCode,
      title: p.title,
      status: p.status,
      budget: p.budget.toString(),
      currency: p.currency,
      launchDate: p.launchDate.toISOString(),
      deadline: p.deadline.toISOString(),
    })),
    recentInteractions: client.clientInteractions.map((i) => ({
      id: i.id,
      channel: i.channel,
      direction: i.direction,
      subject: i.subject,
      summary: i.summary,
      occurredAt: i.occurredAt.toISOString(),
      nextFollowUpAt: i.nextFollowUpAt ? i.nextFollowUpAt.toISOString() : null,
      contactName: i.clientContact?.name ?? null,
      handledByName: i.handledBy.user.name,
    })),
  };
}

/**
 * Creates a new client with optional primary contact and duplicate-prevention enforcement.
 */
export async function createClient(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawInput: CreateClientInput,
): Promise<ClientSummaryDto> {
  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_CREATE, {
    entityType: "CLIENT",
    operation: "create_client",
  });

  const input = parseOrThrow(createClientSchema, rawInput);
  const existing = await findActiveClientByCompanyAndCountry(db, input.companyName, input.country);
  if (existing) {
    throw new ConflictError(
      `An active or prospect client named "${existing.companyName}" in "${existing.country}" already exists.`,
    );
  }

  try {
    const createdId = await runInTransaction(db, async (tx) => {
      const client = await tx.client.create({
        data: {
          companyName: input.companyName,
          clientType: input.clientType,
          country: input.country,
          industry: input.industry,
          website: input.website,
          notes: input.notes,
          status: input.status,
          ...(input.primaryContact
            ? {
                contacts: {
                  create: {
                    name: input.primaryContact.name,
                    email: normalizeEmail(input.primaryContact.email),
                    phone: input.primaryContact.phone,
                    designation: input.primaryContact.designation,
                    isPrimary: true,
                  },
                },
              }
            : {}),
        },
        select: { id: true },
      });

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "CLIENT",
        entityId: client.id,
        action: "CLIENT_CREATED",
        ipAddress: ctx.ipAddress,
        newValues: {
          companyName: input.companyName,
          clientType: input.clientType,
          country: input.country,
          status: input.status,
          hasPrimaryContact: Boolean(input.primaryContact),
        },
      });

      return client.id;
    });

    const loaded = await findClientDetailById(db, createdId);
    if (!loaded) {
      throw new NotFoundError("Created client could not be loaded.");
    }
    return toClientSummaryDto(loaded);
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new ConflictError("A client record with this company name and country already exists.");
    }
    throw error;
  }
}

/**
 * Updates client metadata while enforcing duplicate protection and audit history.
 */
export async function updateClient(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawClientId: string,
  rawInput: UpdateClientInput,
): Promise<ClientSummaryDto> {
  const clientId = parseOrThrow(idSchema, rawClientId);

  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_CREATE, {
    entityType: "CLIENT",
    entityId: clientId,
    operation: "update_client",
  });

  const input = parseOrThrow(updateClientSchema, rawInput);
  const existing = await findClientDetailById(db, clientId);
  if (!existing) {
    throw new NotFoundError("Client record not found.");
  }

  if (input.status !== "INACTIVE") {
    const duplicate = await findActiveClientByCompanyAndCountry(
      db,
      input.companyName,
      input.country,
      clientId,
    );
    if (duplicate) {
      throw new ConflictError(
        `Another client named "${duplicate.companyName}" in "${duplicate.country}" already exists.`,
      );
    }
  }

  try {
    await runInTransaction(db, async (tx) => {
      await tx.client.update({
        where: { id: clientId },
        data: {
          companyName: input.companyName,
          clientType: input.clientType,
          country: input.country,
          industry: input.industry,
          website: input.website,
          notes: input.notes,
          status: input.status,
        },
      });

      await writeSecurityAuditLog(tx, {
        actorId: ctx.actor.userId,
        entityType: "CLIENT",
        entityId: clientId,
        action: "CLIENT_UPDATED",
        ipAddress: ctx.ipAddress,
        oldValues: {
          companyName: existing.companyName,
          clientType: existing.clientType,
          country: existing.country,
          industry: existing.industry,
          status: existing.status,
        },
        newValues: {
          companyName: input.companyName,
          clientType: input.clientType,
          country: input.country,
          industry: input.industry,
          status: input.status,
        },
      });
    });

    const loaded = await findClientDetailById(db, clientId);
    if (!loaded) {
      throw new NotFoundError("Updated client record not found.");
    }
    return toClientSummaryDto(loaded);
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new ConflictError("A client record with this company name and country already exists.");
    }
    throw error;
  }
}

/**
 * Adds a new contact to a client; handles atomic primary-contact switching without violating `client_contacts_one_primary_idx`.
 */
export async function addClientContact(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawClientId: string,
  rawInput: CreateClientContactInput,
): Promise<ClientContactDto> {
  const clientId = parseOrThrow(idSchema, rawClientId);

  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_CREATE, {
    entityType: "CLIENT",
    entityId: clientId,
    operation: "add_client_contact",
  });

  const input = parseOrThrow(createClientContactInputSchema, rawInput);
  const normalizedContactEmail = normalizeEmail(input.email);

  const client = await db.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      contacts: { select: { id: true, email: true, isPrimary: true } },
    },
  });
  if (!client) {
    throw new NotFoundError("Client record not found.");
  }

  if (client.contacts.some((c) => normalizeEmail(c.email) === normalizedContactEmail)) {
    throw new ConflictError("A contact with this email already exists for this client.");
  }

  const shouldBePrimary = input.isPrimary || client.contacts.length === 0;

  const created = await runInTransaction(db, async (tx) => {
    if (shouldBePrimary) {
      await tx.clientContact.updateMany({
        where: { clientId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    const contact = await tx.clientContact.create({
      data: {
        clientId,
        name: input.name,
        email: normalizedContactEmail,
        phone: input.phone,
        designation: input.designation,
        isPrimary: shouldBePrimary,
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "CLIENT_CONTACT",
      entityId: contact.id,
      action: "CLIENT_CONTACT_ADDED",
      ipAddress: ctx.ipAddress,
      newValues: {
        clientId,
        name: contact.name,
        email: contact.email,
        isPrimary: contact.isPrimary,
      },
    });

    return contact;
  });

  return {
    id: created.id,
    clientId: created.clientId,
    name: created.name,
    email: created.email,
    phone: created.phone,
    designation: created.designation,
    isPrimary: created.isPrimary,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

/**
 * Updates an existing ClientContact record, preserving single-primary constraint atomically.
 */
export async function updateClientContact(
  db: PrismaClient | DbClientLike,
  ctx: ServiceContext,
  rawClientId: string,
  rawContactId: string,
  rawInput: UpdateClientContactInput,
): Promise<ClientContactDto> {
  const clientId = parseOrThrow(idSchema, rawClientId);
  const contactId = parseOrThrow(idSchema, rawContactId);

  await enforceServicePermission(db, ctx, PERMISSION_CODES.QUERIES_CREATE, {
    entityType: "CLIENT_CONTACT",
    entityId: contactId,
    operation: "update_client_contact",
  });

  const input = parseOrThrow(updateClientContactInputSchema, rawInput);
  const normalizedContactEmail = normalizeEmail(input.email);

  const existing = await findClientContactById(db, clientId, contactId);
  if (!existing) {
    throw new NotFoundError("Client contact not found.");
  }

  const duplicateEmail = await db.clientContact.findFirst({
    where: {
      clientId,
      id: { not: contactId },
      email: { equals: normalizedContactEmail, mode: "insensitive" },
    },
    select: { id: true },
  });
  if (duplicateEmail) {
    throw new ConflictError("Another contact on this client already uses this email address.");
  }

  if (existing.isPrimary && input.isPrimary === false) {
    throw new BadRequestError(
      "Promote another contact as primary instead of removing primary status directly.",
    );
  }

  const updated = await runInTransaction(db, async (tx) => {
    if (input.isPrimary === true && !existing.isPrimary) {
      await tx.clientContact.updateMany({
        where: { clientId, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    const row = await tx.clientContact.update({
      where: { id: contactId },
      data: {
        name: input.name,
        email: normalizedContactEmail,
        phone: input.phone,
        designation: input.designation,
        ...(typeof input.isPrimary === "boolean" ? { isPrimary: input.isPrimary } : {}),
      },
    });

    await writeSecurityAuditLog(tx, {
      actorId: ctx.actor.userId,
      entityType: "CLIENT_CONTACT",
      entityId: contactId,
      action: "CLIENT_CONTACT_UPDATED",
      ipAddress: ctx.ipAddress,
      oldValues: {
        name: existing.name,
        email: existing.email,
        isPrimary: existing.isPrimary,
      },
      newValues: {
        name: row.name,
        email: row.email,
        isPrimary: row.isPrimary,
      },
    });

    return row;
  });

  return {
    id: updated.id,
    clientId: updated.clientId,
    name: updated.name,
    email: updated.email,
    phone: updated.phone,
    designation: updated.designation,
    isPrimary: updated.isPrimary,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}
