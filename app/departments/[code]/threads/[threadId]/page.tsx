import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AcademicPill, AdminRoleBadge } from "@/components/Badges";
import { ArrowLeftIcon } from "@/components/Icons";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getAllHubChannels,
  getDepartmentThreads,
  getThreadWithReplies,
} from "@/lib/hub/queries";
import ThreadClient from "./ThreadClient";

export default async function ThreadDetailPage({
  params,
}: {
  params: Promise<{ code: string; threadId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { code, threadId } = await params;
  const [data, allChannels] = await Promise.all([
    getThreadWithReplies(threadId, user.role, user.id),
    getAllHubChannels(),
  ]);

  if (
    !data ||
    data.department.code.toUpperCase() !== code.trim().toUpperCase()
  ) {
    notFound();
  }

  const departmentThreads = await getDepartmentThreads(
    data.department.id,
    user.role
  );

  const canPost = authorize(user, "hub:post", {
    departmentId: data.department.id,
  });
  const canReport = authorize(user, "hub:report");

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 xl:hidden">
        <Link
          href={`/departments/${data.department.code}`}
          className="ec-btn ec-btn-outline text-sm"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          <span>Back to {data.department.code}</span>
        </Link>
      </div>

      <header>
        <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
          {data.department.code} — {data.department.name}
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold">Discussion Thread</h1>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Pane 1: Channels (xl+) */}
        <aside aria-label="Channels" className="hidden xl:block xl:col-span-2">
          <div className="ec-card p-3 space-y-2 sticky top-20">
            <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              Channels
            </h2>
            <nav className="space-y-1.5">
              {allChannels.map((ch) => {
                const active = ch.id === data.department.id;
                return (
                  <Link
                    key={ch.id}
                    href={`/departments/${ch.code}`}
                    aria-current={active ? "page" : undefined}
                    className="ec-btn justify-start w-full text-xs !px-3"
                    style={{
                      backgroundColor: active ? "var(--primary)" : "var(--bg)",
                      color: active ? "var(--on-primary)" : "var(--text)",
                      border: active ? "1px solid var(--gold)" : "1px solid var(--border)",
                    }}
                  >
                    {ch.code}
                  </Link>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Pane 2: Threads list (xl+) */}
        <aside aria-label="Channel threads" className="hidden xl:block xl:col-span-4">
          <div className="ec-card p-3 space-y-2 sticky top-20 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-2" style={{ borderBottom: "1px solid var(--border)" }}>
              <h2 className="text-sm font-bold">{data.department.code} Threads</h2>
              <Link
                href={`/departments/${data.department.code}`}
                className="ec-link text-xs font-semibold inline-flex items-center min-h-[44px] px-2"
              >
                New / All
              </Link>
            </div>
            <div className="space-y-2">
              {departmentThreads.map((t) => {
                const active = t.id === data.thread.id;
                return (
                  <Link
                    key={t.id}
                    href={`/departments/${data.department.code}/threads/${t.id}`}
                    className="block rounded-lg p-3 space-y-1 text-xs"
                    style={{
                      backgroundColor: active ? "var(--own-message-bg)" : "var(--bg)",
                      border: active ? "1px solid var(--gold)" : "1px solid var(--border)",
                    }}
                  >
                    <p className="font-bold text-sm">{t.title}</p>
                    <div className="flex flex-wrap items-center gap-1">
                      <span>{t.author.name}</span>
                      <AcademicPill label={t.author.universityCode} />
                      {t.author.isAdmin ? <AdminRoleBadge /> : null}
                      <span style={{ color: "var(--muted)" }}>• {t.replyCount} replies</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Pane 3: Active Thread & Replies */}
        <section aria-label="Active thread" className="xl:col-span-6 min-w-0">
          <ThreadClient
            thread={data.thread}
            replies={data.replies}
            canPost={canPost}
            canReport={canReport}
            isAdmin={user.role === "ADMIN"}
            userDepartmentCode={user.department.code}
            currentUserId={user.id}
          />
        </section>
      </div>
    </main>
  );
}
