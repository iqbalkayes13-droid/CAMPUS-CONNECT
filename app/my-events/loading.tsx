import { ListSkeleton } from "@/components/States";

export default function MyEventsLoading() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-6">
      <ListSkeleton rows={4} />
    </main>
  );
}
