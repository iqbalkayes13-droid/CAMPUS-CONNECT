import { ListSkeleton } from "@/components/States";

export default function ProfileLoading() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 space-y-6">
      <ListSkeleton rows={3} />
    </main>
  );
}
