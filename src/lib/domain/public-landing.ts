import { cacheLife, cacheTag } from 'next/cache';
import { getPublicAbjSummary } from './abj';
import { getPublicGhprSummary } from './ghpr';
import { getPublicLeptoSummary } from './lepto';
import {
    publicCasePoints,
    publicGhprPoints,
    publicKelurahanZones,
    publicLeptoPoints,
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
        liveLeptoSummary,
        liveRabiesCenterPins,
        liveLeptoCases,
    ] = await Promise.all([
        publicCasePoints(),
        publicKelurahanZones(),
        getPublicSurveillanceSummary(),
        getPublicAbjSummary(),
        getPublicGhprSummary(),
        getPublicPaghbtbSummary(),
        getPublicLeptoSummary(),
        publicRabiesCenterPins(),
        publicLeptoPoints(),
    ]);

    const [liveGhprCases, livePaghbtbCases] = await Promise.all([
        publicGhprPoints(),
        publicPaghbtbPoints(),
    ]);

    return {
        liveCases,
        liveGhprCases,
        livePaghbtbCases,
        liveLeptoCases,
        liveRabiesCenterPins,
        liveZones,
        liveSummary,
        liveAbjSummary,
        liveGhprSummary,
        livePaghbtbSummary,
        liveLeptoSummary,
    };
}
