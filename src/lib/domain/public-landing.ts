import { cacheLife, cacheTag } from 'next/cache';
import { getPublicAbjSummary } from './abj';
import { getPublicGhprSummary } from './ghpr';
import {
    publicCasePoints,
    publicGhprPoints,
    publicKelurahanZones,
    publicPaghbtbPoints,
    publicRabiesCenterPins,
} from './map-data';
import { getPublicPaghbtbSummary } from './paghbtb';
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
        livePaghbtbSummary,
        liveRabiesCenterPins,
    ] = await Promise.all([
        publicCasePoints(),
        publicKelurahanZones(),
        getPublicSurveillanceSummary(),
        getPublicAbjSummary(),
        getPublicGhprSummary(),
        getPublicPaghbtbSummary(),
        publicRabiesCenterPins(),
    ]);

    const [liveGhprCases, livePaghbtbCases] = await Promise.all([
        publicGhprPoints(liveZones),
        publicPaghbtbPoints(liveZones),
    ]);

    return {
        liveCases,
        liveGhprCases,
        livePaghbtbCases,
        liveRabiesCenterPins,
        liveZones,
        liveSummary,
        liveAbjSummary,
        liveGhprSummary,
        livePaghbtbSummary,
    };
}
