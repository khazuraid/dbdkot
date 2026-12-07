import { cacheLife, cacheTag } from 'next/cache';
import { getPublicAbjSummary } from './abj';
import { publicCasePoints, publicKelurahanZones } from './map-data';
import { getPublicSurveillanceSummary } from './reports';

export async function getCachedPublicLandingData() {
    'use cache';
    cacheTag('public-landing');
    cacheLife({ stale: 60, revalidate: 60, expire: 300 });

    const [liveCases, liveZones, liveSummary, liveAbjSummary] =
        await Promise.all([
            publicCasePoints(),
            publicKelurahanZones(),
            getPublicSurveillanceSummary(),
            getPublicAbjSummary(),
        ]);

    return {
        liveCases,
        liveZones,
        liveSummary,
        liveAbjSummary,
    };
}
