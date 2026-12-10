import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <main className="px-3 py-3 sm:px-6 sm:py-6" aria-busy="true">
      <div className="mx-auto w-full max-w-[1600px] space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton
                key={index}
                className="h-24 w-full rounded-xl"
              />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
