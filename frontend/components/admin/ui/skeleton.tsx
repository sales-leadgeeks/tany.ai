import { clsx } from "clsx";

function Block({ className }: { className?: string }) {
  return <div className={clsx("animate-pulse rounded-md bg-muted motion-reduce:animate-none", className)} />;
}

function Loading({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">Memuat…</span>
      {children}
    </div>
  );
}

/** Placeholder for list pages: a toolbar and rows. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Loading>
      <div className="flex justify-between gap-3">
        <Block className="h-10 w-64" />
        <Block className="h-10 w-36" />
      </div>
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        {Array.from({ length: rows }, (_, index) => (
          <Block key={index} className="h-12 w-full" />
        ))}
      </div>
    </Loading>
  );
}

/** Placeholder for form pages. */
export function FormSkeleton({ fields = 5 }: { fields?: number }) {
  return (
    <Loading>
      <div className="space-y-5 rounded-2xl border border-border bg-card p-6">
        {Array.from({ length: fields }, (_, index) => (
          <div key={index} className="space-y-2">
            <Block className="h-4 w-28" />
            <Block className="h-10 w-full" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** Placeholder for pages made of cards: dashboard and analytics. */
export function CardsSkeleton() {
  return (
    <Loading>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Block key={index} className="h-32" />
        ))}
      </div>
      <Block className="h-72" />
    </Loading>
  );
}
