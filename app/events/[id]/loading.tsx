import { ListSkeleton } from "@/components/States";

export default function EventDetailLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      <div
        className="h-10 w-64 rounded animate-pulse"
        style={{ backgroundColor: "var(--surface)" }}
      />
      <ListSkeleton rows={4} />
    </main>
  );
}
