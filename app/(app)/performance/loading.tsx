import { Skeleton, SkeletonCard, SkeletonTable } from "@/components/ui/skeleton";

// Mirrors /performance: header, period tabs, 4 headline tiles, chart + attention split, listings table.
export default function PerformanceLoading() {
  return (
    <div className="space-y-8">
      <div className="space-y-5">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-end">
          <div className="space-y-2">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-10 w-[310px] max-w-full rounded-xl" />
        </div>
        <Skeleton className="h-8 w-[520px] max-w-full rounded-lg" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-[104px] rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-golden">
        <Skeleton className="h-[318px] rounded-2xl" />
        <SkeletonCard lines={5} />
      </div>
      <SkeletonTable rows={8} columns={9} />
    </div>
  );
}
