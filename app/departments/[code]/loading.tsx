import { ListSkeleton } from "@/components/States";

export default function ChannelLoading() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      <ListSkeleton rows={5} />
    </main>
  );
}
