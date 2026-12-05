import { CardSkeletonGrid } from "@/components/States";

export default function DepartmentsLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      <CardSkeletonGrid count={6} />
    </main>
  );
}
