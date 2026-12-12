import { z } from "zod";
import { idSchema, paginationSchema } from "@/lib/validations/common";

export const auditLogListQuerySchema = paginationSchema.extend({
  action: z.string().trim().max(100).optional(),
  entityType: z.string().trim().max(80).optional(),
  actorId: idSchema.optional(),
  search: z.string().trim().max(120).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type AuditLogListQueryInput = z.infer<typeof auditLogListQuerySchema>;
