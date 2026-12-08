import { Skeleton } from "@/components/ui/skeleton";

export default function RecurringTasksLoading() {
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Skeleton className="h-3 w-12" />
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="space-y-5">
        {[0, 1].map((g) => (
          <div key={g} className="glass overflow-hidden rounded-2xl">
            <div className="border-b border-border/60 px-5 py-3">
              <Skeleton className="h-4 w-36" />
            </div>
            {[0, 1, 2].map((r) => (
              <div key={r} className="flex items-center gap-5 border-b border-border/60 px-5 py-3 last:border-0">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
                <Skeleton className="hidden h-8 w-36 sm:block" />
                <Skeleton className="h-8 w-20" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
