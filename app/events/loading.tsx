import { CardSkeletonGrid } from "@/components/States";

export default function EventsLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      <div className="space-y-2">
        <div
          className="h-8 w-48 rounded animate-pulse"
          style={{ backgroundColor: "var(--surface)" }}
        />
        <div
          className="h-4 w-72 rounded animate-pulse"
          style={{ backgroundColor: "var(--surface)" }}
        />
      </div>
      <CardSkeletonGrid count={6} />
    </main>
  );
}
