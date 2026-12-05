import type { ReactNode } from "react";
import { AlertCircleIcon } from "./Icons";

export function CardSkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading content"
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="ec-card p-4 space-y-3 animate-pulse"
          aria-hidden="true"
        >
          <div
            className="h-5 w-2/3 rounded"
            style={{ backgroundColor: "var(--bg)" }}
          />
          <div
            className="h-6 w-full rounded"
            style={{ backgroundColor: "var(--bg)" }}
          />
          <div
            className="h-12 w-full rounded"
            style={{ backgroundColor: "var(--bg)" }}
          />
          <div
            className="h-11 w-full rounded-lg"
            style={{ backgroundColor: "var(--bg)" }}
          />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading list"
      className="space-y-3"
    >
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="ec-card p-4 space-y-2 animate-pulse"
          aria-hidden="true"
        >
          <div
            className="h-4 w-1/3 rounded"
            style={{ backgroundColor: "var(--bg)" }}
          />
          <div
            className="h-5 w-3/4 rounded"
            style={{ backgroundColor: "var(--bg)" }}
          />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="ec-card p-8 text-center space-y-3">
      <p className="text-lg font-semibold">{title}</p>
      <p className="text-sm" style={{ color: "var(--muted)" }}>
        {description}
      </p>
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="ec-card p-4 flex items-start gap-3"
      style={{
        borderColor: "var(--danger)",
        color: "var(--danger)",
      }}
    >
      <AlertCircleIcon className="h-5 w-5 mt-0.5" />
      <p className="text-sm font-medium">{message}</p>
    </div>
  );
}
