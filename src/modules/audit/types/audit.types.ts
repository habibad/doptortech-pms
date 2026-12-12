export interface AuditLogActorDto {
  id: string;
  name: string;
  email: string;
}

export interface AuditLogItemDto {
  id: string;
  actorId: string | null;
  actor: AuditLogActorDto | null;
  entityType: string;
  entityId: string;
  action: string;
  oldValues: unknown;
  newValues: unknown;
  ipAddress: string | null;
  createdAt: string;
}
