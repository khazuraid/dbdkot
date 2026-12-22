import { PageBody, PageContent } from '@/components/shell/page';
import { Skeleton } from '@/components/ui/skeleton';

export default function GhprAnimalMonitoringDetailLoading() {
    return (
        <PageBody>
            <div className="border-b border-[var(--rule)] bg-[var(--surface)] px-4 py-4 sm:px-6">
                <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <Skeleton className="h-7 w-48" />
                        <Skeleton className="h-5 w-32" />
                        <Skeleton className="h-5 w-28" />
                    </div>
                    <Skeleton className="h-4 w-80 max-w-full" />
                </div>
            </div>
            <PageContent className="space-y-5">
                <div className="surface grid grid-cols-1 divide-y divide-[var(--rule)] rounded-[var(--radius-card)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} className="space-y-2 p-4">
                            <Skeleton className="h-3 w-24" />
                            <Skeleton className="h-5 w-36" />
                            <Skeleton className="h-3 w-40" />
                        </div>
                    ))}
                </div>
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                    <div className="space-y-4">
                        <Skeleton className="h-80 w-full rounded-[var(--radius-card)]" />
                        <Skeleton className="h-72 w-full rounded-[var(--radius-card)]" />
                    </div>
                    <div className="space-y-4">
                        <Skeleton className="h-56 w-full rounded-[var(--radius-card)]" />
                        <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />
                    </div>
                </div>
            </PageContent>
        </PageBody>
    );
}
