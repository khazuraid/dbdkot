import { describe, expect, it } from 'vitest';
import {
    detectMultiModuleClusters,
    isPointInBoundary,
    validateCoordinates,
} from '../ai/spatial-cluster';
import {
    assessClinicalAnomaliesAndWarnings,
    findFuzzyDuplicates,
    jaroWinkler,
} from '../ai/triage-anomaly';
import type { BoundaryGeoJson } from '../geo/boundary-schema';

const SQUARE_BOUNDARY: BoundaryGeoJson = {
    type: 'Polygon',
    coordinates: [
        [
            [108.55, -6.72],
            [108.57, -6.72],
            [108.57, -6.70],
            [108.55, -6.70],
            [108.55, -6.72],
        ],
    ],
};

describe('AI Spatial Clustering & Smart Triage', () => {
    it('detects multi-module clusters using module-specific radii', () => {
        const now = new Date('2026-12-20T00:00:00Z');
        const clusters = detectMultiModuleClusters([
            // DBD pair ~40m apart -> cluster
            {
                id: 'dbd-1',
                program: 'DBD',
                latitude: -6.71,
                longitude: 108.56,
                createdAt: now,
                kelurahan: 'Kejaksan',
                kecamatan: 'Kejaksan',
                institutionId: 'inst-1',
            },
            {
                id: 'dbd-2',
                program: 'DBD',
                latitude: -6.7103,
                longitude: 108.5602,
                createdAt: now,
                kelurahan: 'Kejaksan',
                kecamatan: 'Kejaksan',
                institutionId: 'inst-1',
            },
            // GHPR pair ~350m apart -> cluster (radius 500m)
            {
                id: 'ghpr-1',
                program: 'GHPR',
                latitude: -6.72,
                longitude: 108.55,
                createdAt: now,
                kelurahan: 'Kesambi',
                kecamatan: 'Kesambi',
                institutionId: 'inst-2',
            },
            {
                id: 'ghpr-2',
                program: 'GHPR',
                latitude: -6.723,
                longitude: 108.55,
                createdAt: now,
                kelurahan: 'Kesambi',
                kecamatan: 'Kesambi',
                institutionId: 'inst-2',
            },
        ]);
        expect(clusters.some((c) => c.program === 'DBD' && c.caseCount === 2)).toBe(true);
        expect(clusters.some((c) => c.program === 'GHPR' && c.caseCount === 2)).toBe(true);
    });

    it('detects Point-in-Polygon, swapped lat/lng, missing minus, and Null Island', () => {
        expect(isPointInBoundary(-6.71, 108.56, SQUARE_BOUNDARY)).toBe(true);
        expect(isPointInBoundary(-6.80, 108.56, SQUARE_BOUNDARY)).toBe(false);

        const boundaries = [
            {
                name: 'Kejaksan',
                kecamatan: 'Kejaksan',
                boundaryGeojson: SQUARE_BOUNDARY,
            },
        ];

        const nullIsland = validateCoordinates(0, 0, 'Kejaksan', boundaries);
        expect(nullIsland?.issue).toBe('NULL_ISLAND');

        const swapped = validateCoordinates(108.56, -6.71, 'Kejaksan', boundaries);
        expect(swapped?.issue).toBe('SWAPPED_LAT_LNG');
        expect(swapped?.autoFixLat).toBe(-6.71);
        expect(swapped?.autoFixLng).toBe(108.56);

        const noMinus = validateCoordinates(6.71, 108.56, 'Kejaksan', boundaries);
        expect(noMinus?.issue).toBe('MISSING_MINUS_SIGN');
        expect(noMinus?.autoFixLat).toBe(-6.71);
    });

    it('masks cross-facility fuzzy duplicates with zero PII leak (UU PDP)', () => {
        expect(jaroWinkler('Budi Santoso', 'Budi Santsos')).toBeGreaterThanOrEqual(0.86);
        const now = new Date('2026-12-20T00:00:00Z');
        const matches = findFuzzyDuplicates(
            {
                actorInstitutionId: 'rs-a',
                patientName: 'Budi Santoso',
                kelurahan: 'Kejaksan',
                admissionDate: now,
            },
            [
                {
                    id: 'secret-other-id',
                    reportNumber: 'RS-20261220-0099',
                    institutionId: 'rs-b',
                    patientNikHash: null,
                    patientNamePlain: 'Budi Santoso',
                    kelurahan: 'Kejaksan',
                    admissionDate: now,
                },
            ],
        );

        expect(matches).toHaveLength(1);
        expect(matches[0].isCrossFacility).toBe(true);
        expect(matches[0].reportId).toBeUndefined();
        expect(matches[0].reportNumberMasked).not.toBe('RS-20261220-0099');
        expect(matches[0].reportNumberMasked).toContain('••••');
    });

    it('evaluates clinical warning signs across all 4 modules', () => {
        const dbd = assessClinicalAnomaliesAndWarnings('DBD', {
            caseType: 'DHF',
            plateletCount: 38000,
            hematocrit: 47,
            bleeding: 'YA',
        });
        expect(dbd.level).toBe('CRITICAL');
        expect(dbd.badges).toContain('Risiko Tinggi DSS');

        const ghpr = assessClinicalAnomaliesAndWarnings('GHPR', {
            exposureCategory: 'KATEGORI_3',
            varGiven: false,
            sarGiven: false,
        });
        expect(ghpr.level).toBe('HIGH');

        const paghbtb = assessClinicalAnomaliesAndWarnings('PAGHBTB', {
            envenomationGrade: 'BERAT',
            antivenomGiven: false,
            carePlan: 'RAWAT_INAP',
        });
        expect(paghbtb.level).toBe('CRITICAL');

        const lepto = assessClinicalAnomaliesAndWarnings('LEPTO', {
            symJaundice: true,
            symRenalFailure: true,
        });
        expect(lepto.level).toBe('CRITICAL');
        expect(lepto.badges).toContain("Suspek Weil's Disease");
    });
});
