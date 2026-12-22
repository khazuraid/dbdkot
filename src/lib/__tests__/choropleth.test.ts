import { describe, expect, it } from 'vitest';
import { classifyCrossBorderCategory } from '../domain/report-labels';
import { buildChoroplethScale, getChoroplethBucket } from '../geo/choropleth';
import { resolveTileUpstream } from '../tiles';

describe('Choropleth 7-step scale', () => {
    it('handles all-zero datasets cleanly', () => {
        const scale = buildChoroplethScale([0, 0, 0]);
        expect(scale.maxCount).toBe(0);
        expect(scale.steps).toHaveLength(7);
        const zero = getChoroplethBucket(0, scale);
        expect(zero.level).toBe(0);
        expect(zero.label).toBe('Tidak ada data');
        expect(zero.color).toBe('#e2e8f0');
        expect(getChoroplethBucket(0, scale, true).color).toBe('#1e293b');
    });

    it('maps small datasets (max = 3) monotonically across positive tiers', () => {
        const scale = buildChoroplethScale([0, 1, 2, 3]);
        expect(scale.maxCount).toBe(3);
        expect(getChoroplethBucket(0, scale).level).toBe(0);
        expect(getChoroplethBucket(1, scale).level).toBe(1);
        expect(getChoroplethBucket(2, scale).level).toBe(2);
        expect(getChoroplethBucket(3, scale).level).toBe(3);
    });

    it('creates strictly increasing buckets for medium (max = 25) and large (max = 200) datasets', () => {
        for (const maxVal of [25, 200]) {
            const scale = buildChoroplethScale([
                0,
                1,
                Math.floor(maxVal / 2),
                maxVal,
            ]);
            expect(scale.maxCount).toBe(maxVal);
            expect(scale.steps).toHaveLength(7);

            let prevMax = 0;
            for (let i = 1; i <= 6; i++) {
                const step = scale.steps[i];
                expect(step.min).toBeGreaterThan(prevMax);
                expect(step.max).not.toBeNull();
                expect(step.max!).toBeGreaterThanOrEqual(step.min);
                prevMax = step.max!;
            }
            expect(prevMax).toBe(maxVal);

            expect(getChoroplethBucket(1, scale).level).toBe(1);
            expect(getChoroplethBucket(maxVal, scale).level).toBe(6);
            expect(getChoroplethBucket(maxVal, scale).label).toBe(
                'Sangat tinggi',
            );
        }
    });
});

describe('Tile upstream routing', () => {
    it('defaults all styles to API-key-free OpenStreetMap (never cartocdn)', () => {
        const pos = resolveTileUpstream('positron');
        const dark = resolveTileUpstream('dark_matter');
        const osm = resolveTileUpstream('osm');

        expect(pos).toContain('openstreetmap.org');
        expect(dark).toContain('openstreetmap.org');
        expect(osm).toContain('openstreetmap.org');
        expect(pos).not.toContain('cartocdn.com');
        expect(dark).not.toContain('cartocdn.com');
    });

    it('honors explicit TILE_UPSTREAM_POSITRON env override when configured', () => {
        const prev = process.env.TILE_UPSTREAM_POSITRON;
        process.env.TILE_UPSTREAM_POSITRON =
            'https://tiles.example.internal/light/';
        try {
            expect(resolveTileUpstream('positron')).toBe(
                'https://tiles.example.internal/light',
            );
        } finally {
            if (prev === undefined) delete process.env.TILE_UPSTREAM_POSITRON;
            else process.env.TILE_UPSTREAM_POSITRON = prev;
        }
    });
});

describe('Cross-border queue classification', () => {
    const localCities = new Set(['kota cirebon']);

    it('classifies out-of-city pending and mismatched kota as OUT_OF_CITY', () => {
        expect(
            classifyCrossBorderCategory({
                status: 'CROSS_BORDER_PENDING',
                kota: 'Kabupaten Cirebon',
                crossBorderTargetCity: 'Kabupaten Cirebon',
                assignedPuskesmasId: null,
                localCitiesLower: localCities,
            }),
        ).toBe('OUT_OF_CITY');

        expect(
            classifyCrossBorderCategory({
                status: 'SUBMITTED',
                kota: 'Kabupaten Indramayu',
                crossBorderTargetCity: null,
                assignedPuskesmasId: null,
                localCitiesLower: localCities,
            }),
        ).toBe('OUT_OF_CITY');
    });

    it('classifies PUSKESMAS_REJECTED and unmapped SUBMITTED as CROSS_PUSKESMAS', () => {
        expect(
            classifyCrossBorderCategory({
                status: 'PUSKESMAS_REJECTED',
                kota: 'Kota Cirebon',
                crossBorderTargetCity: null,
                assignedPuskesmasId: 'pkm-1',
                localCitiesLower: localCities,
            }),
        ).toBe('CROSS_PUSKESMAS');

        expect(
            classifyCrossBorderCategory({
                status: 'SUBMITTED',
                kota: 'Kota Cirebon',
                crossBorderTargetCity: null,
                assignedPuskesmasId: null,
                localCitiesLower: localCities,
            }),
        ).toBe('CROSS_PUSKESMAS');
    });

    it('classifies archived cases as ARCHIVED and excludes drafts or normal assigned local cases', () => {
        expect(
            classifyCrossBorderCategory({
                status: 'ARCHIVED_CROSS_BORDER',
                kota: 'Kabupaten Cirebon',
                crossBorderTargetCity: 'Kabupaten Cirebon',
                assignedPuskesmasId: null,
                localCitiesLower: localCities,
            }),
        ).toBe('ARCHIVED');

        expect(
            classifyCrossBorderCategory({
                status: 'DRAFT',
                kota: 'Kabupaten Cirebon',
                crossBorderTargetCity: null,
                assignedPuskesmasId: null,
                localCitiesLower: localCities,
            }),
        ).toBeNull();

        expect(
            classifyCrossBorderCategory({
                status: 'ASSIGNED_ACCEPTED',
                kota: 'Kota Cirebon',
                crossBorderTargetCity: null,
                assignedPuskesmasId: 'pkm-1',
                localCitiesLower: localCities,
            }),
        ).toBeNull();
    });
});
