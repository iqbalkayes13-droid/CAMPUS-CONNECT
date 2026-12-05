import Link from "next/link";
import { redirect } from "next/navigation";
import prisma from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import SignupForm from "./SignupForm";

export default async function SignupPage() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/profile");
  }

  const [universities, departments] = await Promise.all([
    prisma.university.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
    prisma.department.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { code: "asc" },
    }),
  ]);

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <div className="ec-card p-6 space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Create Student Account</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Already registered?{" "}
            <Link href="/login" className="ec-link font-semibold inline-flex items-center min-h-[44px]">
              Log in
            </Link>
          </p>
        </div>

        <SignupForm universities={universities} departments={departments} />
      </div>
    </main>
  );
}
