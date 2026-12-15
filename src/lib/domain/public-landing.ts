import { cacheLife, cacheTag } from 'next/cache';
import { getPublicAbjSummary } from './abj';
import { getPublicGhprSummary } from './ghpr';
import {
    publicCasePoints,
    publicGhprPoints,
    publicKelurahanZones,
    publicRabiesCenterPins,
} from './map-data';
import { getPublicSurveillanceSummary } from './reports';

export async function getCachedPublicLandingData() {
    'use cache';
    cacheTag('public-landing');
    cacheLife({ stale: 60, revalidate: 60, expire: 300 });

    const [
        liveCases,
        liveZones,
        liveSummary,
        liveAbjSummary,
        liveGhprSummary,
        liveRabiesCenterPins,
    ] = await Promise.all([
        publicCasePoints(),
        publicKelurahanZones(),
        getPublicSurveillanceSummary(),
        getPublicAbjSummary(),
        getPublicGhprSummary(),
        publicRabiesCenterPins(),
    ]);

    const liveGhprCases = await publicGhprPoints(liveZones);

    return {
        liveCases,
        liveGhprCases,
        liveRabiesCenterPins,
        liveZones,
        liveSummary,
        liveAbjSummary,
        liveGhprSummary,
    };
}
