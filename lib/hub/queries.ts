import prisma from "@/lib/db";

export interface RawHubMessage {
  id: string;
  departmentId: string;
  authorId: string;
  parentId: string | null;
  title: string | null;
  body: string;
  status: string;
  hiddenReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  author: {
    id: string;
    name: string;
    role: string;
    university: { code: string };
    department: { code: string };
  };
  _count?: {
    reports?: number;
    replies?: number;
  };
}

export interface SerializedHubMessage {
  id: string;
  departmentId: string;
  parentId: string | null;
  title: string | null;
  body: string;
  status: string;
  isRemoved: boolean;
  hiddenReason: string | null;
  createdAt: string;
  author: {
    id: string;
    name: string;
    role: string;
    universityCode: string;
    departmentCode: string;
    isAdmin: boolean;
  };
  reportCount: number;
  replyCount: number;
}

export function serializeHubMessage(
  msg: RawHubMessage,
  viewerRole: string
): SerializedHubMessage {
  const isAdminViewer = viewerRole === "ADMIN";
  const isHiddenOrDeleted = msg.status !== "VISIBLE";

  // Non-admins never receive the body or title of hidden/deleted messages.
  const safeBody =
    isHiddenOrDeleted && !isAdminViewer ? "Removed by moderator" : msg.body;
  const safeTitle =
    msg.parentId === null
      ? isHiddenOrDeleted && !isAdminViewer
        ? "Removed by moderator"
        : msg.title
      : null;

  return {
    id: msg.id,
    departmentId: msg.departmentId,
    parentId: msg.parentId,
    title: safeTitle,
    body: safeBody,
    status: msg.status,
    isRemoved: isHiddenOrDeleted,
    hiddenReason: isAdminViewer ? msg.hiddenReason : null,
    createdAt: msg.createdAt.toISOString(),
    author: {
      id: msg.author.id,
      name: msg.author.name,
      role: msg.author.role,
      universityCode: msg.author.university.code,
      departmentCode: msg.author.department.code,
      isAdmin: msg.author.role === "ADMIN",
    },
    reportCount: isAdminViewer ? (msg._count?.reports ?? 0) : 0,
    replyCount: msg._count?.replies ?? 0,
  };
}

export async function getDepartmentByCode(code: string) {
  return prisma.department.findUnique({
    where: { code: code.trim().toUpperCase() },
    select: { id: true, code: true, name: true },
  });
}

export async function getAllHubChannels() {
  return prisma.department.findMany({
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      _count: {
        select: {
          messages: { where: { parentId: null } },
        },
      },
    },
  });
}

export async function getDepartmentThreads(
  departmentId: string,
  viewerRole: string
) {
  const threads = await prisma.departmentMessage.findMany({
    where: {
      departmentId,
      parentId: null,
    },
    include: {
      author: {
        select: {
          id: true,
          name: true,
          role: true,
          university: { select: { code: true } },
          department: { select: { code: true } },
        },
      },
      replies: {
        select: { createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      _count: {
        select: { replies: true, reports: true },
      },
    },
  });

  const enriched = threads.map((t) => {
    const latestReplyAt = t.replies[0]?.createdAt;
    const lastActivityAt =
      latestReplyAt && latestReplyAt.getTime() > t.createdAt.getTime()
        ? latestReplyAt
        : t.createdAt;
    return {
      ...serializeHubMessage(t, viewerRole),
      lastActivityAt: lastActivityAt.toISOString(),
      _sortTs: lastActivityAt.getTime(),
    };
  });

  enriched.sort((a, b) => b._sortTs - a._sortTs);

  return enriched.map(({ _sortTs, ...rest }) => {
    void _sortTs;
    return rest;
  });
}

export async function getThreadWithReplies(
  threadId: string,
  viewerRole: string,
  viewerId?: string
) {
  const thread = await prisma.departmentMessage.findUnique({
    where: { id: threadId },
    include: {
      department: { select: { id: true, code: true, name: true } },
      author: {
        select: {
          id: true,
          name: true,
          role: true,
          university: { select: { code: true } },
          department: { select: { code: true } },
        },
      },
      _count: { select: { replies: true, reports: true } },
      replies: {
        orderBy: { createdAt: "asc" },
        include: {
          author: {
            select: {
              id: true,
              name: true,
              role: true,
              university: { select: { code: true } },
              department: { select: { code: true } },
            },
          },
          _count: { select: { reports: true } },
        },
      },
    },
  });

  if (!thread || thread.parentId !== null) {
    return null;
  }

  let reportedIds = new Set<string>();
  if (viewerId) {
    const allMessageIds = [thread.id, ...thread.replies.map((r) => r.id)];
    const userReports = await prisma.messageReport.findMany({
      where: {
        reporterId: viewerId,
        messageId: { in: allMessageIds },
      },
      select: { messageId: true },
    });
    reportedIds = new Set(userReports.map((r) => r.messageId));
  }

  return {
    department: thread.department,
    thread: {
      ...serializeHubMessage(thread, viewerRole),
      hasReported: reportedIds.has(thread.id),
    },
    replies: thread.replies.map((r) => ({
      ...serializeHubMessage(r, viewerRole),
      hasReported: reportedIds.has(r.id),
    })),
  };
}
