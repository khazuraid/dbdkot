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
            <Skeleton className="h-[460px] w-full rounded-[var(--radius-card)]" />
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
    return <AbjChoroplethMapInner zones={zones} height={height} />;
}
