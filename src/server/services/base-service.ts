import type { EmployeeType } from "@/lib/constants";

/**
 * Execution context passed across application services.
 * Authentication and session resolution will populate `actorId` and `actorRole` in a later phase.
 */
export interface ServiceContext {
  requestId: string;
  actorId?: string;
  actorRole?: EmployeeType;
}

/**
 * Base class for server-side domain services.
 * Keeps business rules decoupled from HTTP route handlers and UI components.
 */
export abstract class BaseService {
  protected readonly serviceName: string;

  protected constructor(serviceName: string) {
    this.serviceName = serviceName;
  }
}
