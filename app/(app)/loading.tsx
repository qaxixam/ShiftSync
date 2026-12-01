import { Skeleton } from "@/components/ui";

/** Shown while a page is loading during navigation. Sized like the cards it stands in for. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading page" className="mt-6">
      <Skeleton className="mb-3 h-11 w-[min(520px,90%)]" />
      <Skeleton className="mb-6 h-4 w-40" />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[232px]" />
        ))}
      </div>
    </div>
  );
}
