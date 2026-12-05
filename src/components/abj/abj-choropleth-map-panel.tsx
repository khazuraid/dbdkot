'use client';

import dynamic from 'next/dynamic';
import type { AbjMapZone } from '@/lib/domain/abj';
import { Skeleton } from '@/components/ui/skeleton';

const AbjChoroplethMapInner = dynamic(
    () =>
        import('./abj-choropleth-map').then((m) => ({
            default: m.AbjChoroplethMap,
        })),
    {
        ssr: false,
        loading: () => (
            <div className="flex h-full flex-col gap-3">
                <div className="flex flex-wrap gap-1.5">
                    <Skeleton className="h-8 w-24 rounded-[var(--radius-control)]" />
                    <Skeleton className="h-8 w-24 rounded-[var(--radius-control)]" />
                    <Skeleton className="h-8 w-24 rounded-[var(--radius-control)]" />
                </div>
                <Skeleton className="w-full flex-1 rounded-[var(--radius-card)]" />
            </div>
        ),
    },
);

export function AbjChoroplethMapPanel({
    zones,
    height = 460,
}: {
    zones: AbjMapZone[];
    height?: number;
}) {
    return (
        <div style={{ minHeight: height + 44 }}>
            <AbjChoroplethMapInner zones={zones} height={height} />
        </div>
    );
}
