import type { Prisma } from "@prisma/client";
import prisma from "@/lib/db";
import { EVENT_MODES, EVENT_TYPES } from "./validation";

export type EventSortOption = "soonest" | "deadline" | "prize";

export interface EventFilterParams {
  q?: string;
  university?: string;
  department?: string;
  eventType?: string;
  mode?: string;
  fee?: "free" | "paid" | "";
  dateFrom?: string;
  dateTo?: string;
  deadlineSoon?: boolean;
  minPrize?: number;
  sort?: EventSortOption;
  page?: number;
  limit?: number;
}

export function parseEventFilterParams(
  searchParams: URLSearchParams | Record<string, string | string[] | undefined>
): EventFilterParams {
  const getOne = (key: string): string => {
    if (searchParams instanceof URLSearchParams) {
      return (searchParams.get(key) ?? "").trim();
    }
    const raw = searchParams[key];
    if (Array.isArray(raw)) return (raw[0] ?? "").trim();
    return (raw ?? "").trim();
  };

  const feeRaw = getOne("fee");
  const fee: "free" | "paid" | "" =
    feeRaw === "free" || feeRaw === "paid" ? feeRaw : "";

  const sortRaw = getOne("sort");
  const sort: EventSortOption =
    sortRaw === "deadline" || sortRaw === "prize" ? sortRaw : "soonest";

  const minPrizeRaw = getOne("minPrize");
  const parsedMinPrize = minPrizeRaw ? Number(minPrizeRaw) : NaN;
  const minPrize =
    Number.isFinite(parsedMinPrize) && parsedMinPrize >= 0
      ? Math.floor(parsedMinPrize)
      : undefined;

  const pageRaw = Number(getOne("page") || "1");
  const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;

  const limitRaw = Number(getOne("limit") || "12");
  const limit =
    Number.isInteger(limitRaw) && limitRaw >= 1 ? Math.min(limitRaw, 50) : 12;

  const eventTypeRaw = getOne("eventType") || getOne("type");
  const eventType = (EVENT_TYPES as readonly string[]).includes(eventTypeRaw)
    ? eventTypeRaw
    : "";

  const modeRaw = getOne("mode");
  const mode = (EVENT_MODES as readonly string[]).includes(modeRaw)
    ? modeRaw
    : "";

  const deadlineSoonRaw = getOne("deadlineSoon");
  const deadlineSoon = deadlineSoonRaw === "true" || deadlineSoonRaw === "1";

  return {
    q: getOne("q"),
    university: getOne("university"),
    department: getOne("department"),
    eventType,
    mode,
    fee,
    dateFrom: getOne("dateFrom"),
    dateTo: getOne("dateTo"),
    deadlineSoon,
    minPrize,
    sort,
    page,
    limit,
  };
}

export function buildPublicEventsWhere(
  filters: EventFilterParams,
  now: Date = new Date()
): Prisma.EventWhereInput {
  const andConditions: Prisma.EventWhereInput[] = [
    {
      status: { in: ["PUBLISHED", "CANCELLED"] },
    },
  ];

  if (filters.q) {
    andConditions.push({
      OR: [
        { title: { contains: filters.q, mode: "insensitive" } },
        { description: { contains: filters.q, mode: "insensitive" } },
      ],
    });
  }

  if (filters.university) {
    andConditions.push({
      OR: [
        { hostUniversityId: filters.university },
        { hostUniversity: { code: filters.university.toUpperCase() } },
      ],
    });
  }

  if (filters.department) {
    andConditions.push({
      OR: [
        { departmentId: filters.department },
        { department: { code: filters.department.toUpperCase() } },
      ],
    });
  }

  if (filters.eventType) {
    andConditions.push({ eventType: filters.eventType });
  }

  if (filters.mode) {
    andConditions.push({ mode: filters.mode });
  }

  if (filters.fee === "free") {
    andConditions.push({ registrationFee: 0 });
  } else if (filters.fee === "paid") {
    andConditions.push({ registrationFee: { gt: 0 } });
  }

  if (filters.dateFrom) {
    const start = new Date(`${filters.dateFrom}T00:00:00.000Z`);
    if (!Number.isNaN(start.getTime())) {
      andConditions.push({ eventStart: { gte: start } });
    }
  }

  if (filters.dateTo) {
    const end = new Date(`${filters.dateTo}T23:59:59.999Z`);
    if (!Number.isNaN(end.getTime())) {
      andConditions.push({ eventStart: { lte: end } });
    }
  }

  if (filters.deadlineSoon) {
    const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    andConditions.push({
      registrationDeadline: {
        gte: now,
        lte: sevenDaysLater,
      },
    });
  }

  if (filters.minPrize !== undefined && filters.minPrize > 0) {
    andConditions.push({ prizePool: { gte: filters.minPrize } });
  }

  return { AND: andConditions };
}

export function buildEventsOrderBy(
  sort: EventSortOption = "soonest"
): Prisma.EventOrderByWithRelationInput[] {
  if (sort === "deadline") {
    return [{ registrationDeadline: "asc" }, { eventStart: "asc" }];
  }
  if (sort === "prize") {
    return [{ prizePool: "desc" }, { eventStart: "asc" }];
  }
  return [{ eventStart: "asc" }, { registrationDeadline: "asc" }];
}

export async function queryPublicEvents(
  filters: EventFilterParams,
  now: Date = new Date()
) {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(50, Math.max(1, filters.limit ?? 12));
  const skip = (page - 1) * limit;

  const where = buildPublicEventsWhere(filters, now);
  const orderBy = buildEventsOrderBy(filters.sort);

  const [total, items] = await Promise.all([
    prisma.event.count({ where }),
    prisma.event.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      select: {
        id: true,
        title: true,
        description: true,
        eventType: true,
        mode: true,
        venue: true,
        onlineLink: true,
        registrationFee: true,
        prizePool: true,
        capacity: true,
        registrationDeadline: true,
        eventStart: true,
        eventEnd: true,
        status: true,
        hostUniversity: { select: { id: true, code: true, name: true } },
        department: { select: { id: true, code: true, name: true } },
        organizer: { select: { id: true, name: true } },
        _count: { select: { registrations: true } },
      },
    }),
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
