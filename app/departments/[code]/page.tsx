import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AcademicPill, AdminRoleBadge } from "@/components/Badges";
import { ArrowLeftIcon } from "@/components/Icons";
import { EmptyState } from "@/components/States";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getAllHubChannels,
  getDepartmentByCode,
  getDepartmentThreads,
} from "@/lib/hub/queries";
import NewThreadForm from "./NewThreadForm";

export default async function DepartmentChannelPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { code } = await params;
  const [department, allChannels] = await Promise.all([
    getDepartmentByCode(code),
    getAllHubChannels(),
  ]);

  if (!department) {
    notFound();
  }

  const threads = await getDepartmentThreads(department.id, user.role);
  const canPost = authorize(user, "hub:post", { departmentId: department.id });

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 xl:hidden">
        <Link href="/departments" className="ec-btn ec-btn-outline text-sm">
          <ArrowLeftIcon className="h-4 w-4" />
          <span>Back to Channels</span>
        </Link>
      </div>

      <header>
        <h1 className="text-2xl sm:text-3xl font-bold">
          {department.code} — {department.name}
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
          Cross-university {department.code} discussion channel (newest activity first).
        </p>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Pane 1: Channels (xl+) */}
        <aside aria-label="Channels" className="hidden xl:block xl:col-span-3">
          <div className="ec-card p-4 space-y-2 sticky top-20">
            <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              Channels
            </h2>
            <nav className="space-y-1.5">
              {allChannels.map((ch) => {
                const active = ch.id === department.id;
                const chCanPost = authorize(user, "hub:post", { departmentId: ch.id });
                return (
                  <Link
                    key={ch.id}
                    href={`/departments/${ch.code}`}
                    aria-current={active ? "page" : undefined}
                    className="ec-btn justify-between w-full text-sm"
                    style={{
                      backgroundColor: active ? "var(--primary)" : "var(--bg)",
                      color: active ? "var(--on-primary)" : "var(--text)",
                      border: active ? "1px solid var(--gold)" : "1px solid var(--border)",
                    }}
                  >
                    <span className="truncate">{ch.code}</span>
                    <span className="text-xs opacity-80">
                      {chCanPost ? "Post" : "Read"}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Pane 2: Threads list + composer */}
        <section aria-label="Threads" className="xl:col-span-5 space-y-4 min-w-0">
          {canPost ? (
            <NewThreadForm departmentCode={department.code} />
          ) : (
            <div className="ec-card p-4 text-sm" style={{ color: "var(--muted)" }}>
              Read-only view: you can browse all channels, and post in your own department ({user.department.code}).
            </div>
          )}

          <h2 className="text-lg font-bold">Threads ({threads.length})</h2>

          {threads.length === 0 ? (
            <EmptyState
              title={`No threads yet in ${department.code}`}
              description="Start the first conversation in this department channel."
            />
          ) : (
            <div className="space-y-3">
              {threads.map((t) => (
                <article
                  key={t.id}
                  className="ec-card ec-card-interactive p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-bold">{t.author.name}</span>
                    <AcademicPill label={t.author.universityCode} />
                    <AcademicPill label={t.author.departmentCode} />
                    {t.author.isAdmin ? <AdminRoleBadge /> : null}
                  </div>
                  <h3 className="text-base font-bold">
                    <Link
                      href={`/departments/${department.code}/threads/${t.id}`}
                      className="ec-link inline-flex items-center min-h-[44px]"
                    >
                      {t.title}
                    </Link>
                  </h3>
                  <p
                    className={`text-sm whitespace-pre-wrap line-clamp-2 ${
                      t.isRemoved ? "italic" : ""
                    }`}
                    style={{ color: "var(--muted)" }}
                  >
                    {t.body}
                  </p>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    {t.replyCount} {t.replyCount === 1 ? "reply" : "replies"} • Active{" "}
                    {new Date(t.lastActivityAt).toLocaleString()}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Pane 3: Thread preview prompt (xl+) */}
        <aside className="hidden xl:block xl:col-span-4">
          <div className="ec-card p-6 text-center space-y-2">
            <p className="text-base font-bold">Select a thread</p>
            <p className="text-sm" style={{ color: "var(--muted)" }}>
              Choose any thread from {department.code} to read replies, post responses, or report messages.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
