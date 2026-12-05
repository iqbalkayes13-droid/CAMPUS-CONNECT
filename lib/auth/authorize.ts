export interface PolicyUser {
  id: string;
  role: string;
  status: string;
  departmentId: string;
  universityId: string;
}

export type AuthAction =
  | "profile:read"
  | "profile:update"
  | "user:list"
  | "user:change_role"
  | "user:change_status"
  | "event:read"
  | "event:create"
  | "event:update"
  | "event:submit"
  | "event:approve"
  | "event:reject"
  | "event:cancel"
  | "event:delete"
  | "event:register"
  | "file:upload"
  | "file:read"
  | "hub:read"
  | "hub:post"
  | "hub:report"
  | "hub:moderate"
  | "audit:read";

export interface PolicyResource {
  userId?: string;
  organizerId?: string;
  ownerId?: string;
  departmentId?: string;
  status?: string;
  attachedEventStatus?: string;
}

const PUBLIC_EVENT_STATUSES = new Set(["PUBLISHED", "CANCELLED"]);

export function authorize(
  user: PolicyUser | null,
  action: AuthAction,
  resource?: PolicyResource
): boolean {
  switch (action) {
    case "event:read": {
      if (resource?.status && PUBLIC_EVENT_STATUSES.has(resource.status)) {
        return true;
      }
      if (!user) return false;
      if (user.role === "ADMIN") return true;
      return Boolean(resource?.organizerId && resource.organizerId === user.id);
    }

    case "file:read": {
      if (
        resource?.attachedEventStatus &&
        PUBLIC_EVENT_STATUSES.has(resource.attachedEventStatus)
      ) {
        return true;
      }
      if (!user) return false;
      if (user.role === "ADMIN") return true;
      return Boolean(resource?.ownerId && resource.ownerId === user.id);
    }

    case "profile:read": {
      if (!user) return false;
      if (resource?.userId && resource.userId !== user.id) {
        return user.role === "ADMIN";
      }
      return true;
    }

    case "profile:update": {
      if (!user || user.status !== "ACTIVE") return false;
      if (resource?.userId && resource.userId !== user.id) {
        return false;
      }
      return true;
    }

    case "user:list": {
      return Boolean(user && user.status === "ACTIVE" && user.role === "ADMIN");
    }

    case "user:change_role": {
      return Boolean(user && user.status === "ACTIVE" && user.role === "ADMIN");
    }

    case "user:change_status": {
      if (!user || user.status !== "ACTIVE" || user.role !== "ADMIN") {
        return false;
      }
      if (resource?.userId && resource.userId === user.id) {
        return false;
      }
      return true;
    }

    case "event:create": {
      return Boolean(
        user &&
          user.status === "ACTIVE" &&
          (user.role === "ORGANIZER" || user.role === "ADMIN")
      );
    }

    case "event:update": {
      if (!user || user.status !== "ACTIVE") return false;
      if (user.role === "ADMIN") return true;
      if (user.role !== "ORGANIZER") return false;
      if (!resource?.organizerId || resource.organizerId !== user.id) {
        return false;
      }
      return (
        resource.status === "DRAFT" ||
        resource.status === "REJECTED" ||
        resource.status === "PUBLISHED"
      );
    }

    case "event:submit": {
      if (!user || user.status !== "ACTIVE") return false;
      if (user.role === "ADMIN") return true;
      if (user.role !== "ORGANIZER") return false;
      return Boolean(resource?.organizerId && resource.organizerId === user.id);
    }

    case "event:approve":
    case "event:reject":
    case "event:delete": {
      return Boolean(user && user.status === "ACTIVE" && user.role === "ADMIN");
    }

    case "event:cancel": {
      if (!user || user.status !== "ACTIVE") return false;
      if (user.role === "ADMIN") return true;
      return Boolean(
        user.role === "ORGANIZER" &&
          resource?.organizerId &&
          resource.organizerId === user.id
      );
    }

    case "event:register": {
      return Boolean(user && user.status === "ACTIVE");
    }

    case "file:upload": {
      return Boolean(
        user &&
          user.status === "ACTIVE" &&
          (user.role === "ORGANIZER" || user.role === "ADMIN")
      );
    }

    case "hub:read": {
      return Boolean(user);
    }

    case "hub:post": {
      if (!user || user.status !== "ACTIVE") return false;
      if (user.role === "ADMIN") return true;
      return Boolean(
        resource?.departmentId && resource.departmentId === user.departmentId
      );
    }

    case "hub:report": {
      return Boolean(user && user.status === "ACTIVE");
    }

    case "hub:moderate":
    case "audit:read": {
      return Boolean(user && user.status === "ACTIVE" && user.role === "ADMIN");
    }

    default:
      return false;
  }
}

export function formatDegreeLabel(degreeLevel: string): string {
  if (degreeLevel === "BACHELORS") return "Bachelor's";
  if (degreeLevel === "MASTERS") return "Master's";
  return degreeLevel;
}

export function formatProfileBadge(input: {
  universityCode: string;
  departmentCode: string;
  degreeLevel: string;
}): string {
  return `${input.universityCode} - ${input.departmentCode} - ${formatDegreeLabel(input.degreeLevel)}`;
}
