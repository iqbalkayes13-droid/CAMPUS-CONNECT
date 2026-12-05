import Link from "next/link";
import { redirect } from "next/navigation";
import { AcademicPill } from "@/components/Badges";
import { EmptyState } from "@/components/States";
import { authorize } from "@/lib/auth/authorize";
import { getCurrentUser } from "@/lib/auth/session";
import { getAllHubChannels } from "@/lib/hub/queries";

export default async function DepartmentsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const departments = await getAllHubChannels();

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      <header>
        <h1 className="text-3xl font-bold">Department Discussion Hub</h1>
        <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
          Global channels shared across universities. Read any channel; post in your own department ({user.department.code}).
        </p>
      </header>

      {departments.length === 0 ? (
        <EmptyState
          title="No department channels available"
          description="Departments will appear here once configured."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {departments.map((dept) => {
            const canPost = authorize(user, "hub:post", { departmentId: dept.id });
            const isOwn = dept.id === user.departmentId;
            return (
              <article
                key={dept.id}
                className="ec-card ec-card-interactive p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <AcademicPill label={dept.code} />
                    {isOwn ? (
                      <AcademicPill label="Your Department" />
                    ) : null}
                    <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                      {canPost ? "Can Post" : "Read-Only"}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold">{dept.name}</h2>
                  <p className="text-sm" style={{ color: "var(--muted)" }}>
                    {dept._count.messages}{" "}
                    {dept._count.messages === 1 ? "thread" : "threads"}
                  </p>
                </div>
                <Link
                  href={`/departments/${dept.code}`}
                  className="ec-btn ec-btn-primary w-full text-sm"
                >
                  Open Channel
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
