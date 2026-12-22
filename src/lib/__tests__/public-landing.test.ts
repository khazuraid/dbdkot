import { describe, expect, it } from 'vitest';
import {
    getLandingBreakFixture,
    LANDING_BREAK_MODES,
    parseLandingBreakMode,
} from '../../components/landing/landing-break-fixtures';
import {
    EMERGENCY_PREP,
    PILLARS_BY_PROGRAM,
    PREVENTION_BY_PROGRAM,
    type PublicPortalBranding,
    sanitizeTelHref,
    WARNING_SIGNS_BY_PROGRAM,
} from '../../components/landing/landing-content';

const BASE_BRANDING: PublicPortalBranding = {
    title: 'VEKTORIS',
    tagline: 'Surveilans Terpadu',
    logoUrl: null,
    institutionName: 'Dinas Kesehatan Kota',
    emergencyHotline: '119',
    supportEmail: 'posko@example.org',
};

const FORBIDDEN_PII_KEYS = [
    'patientName',
    'patientNik',
    'phone',
    'patientAddress',
    'patientNameEncrypted',
] as const;

describe('Public landing page contracts & fixtures', () => {
    it('parses break modes safely with live fallback', () => {
        expect(parseLandingBreakMode(undefined)).toBe('live');
        expect(parseLandingBreakMode('unknown')).toBe('live');
        for (const mode of LANDING_BREAK_MODES) {
            expect(parseLandingBreakMode(mode.id)).toBe(mode.id);
        }
    });

    it('provides complete zero-PII 4-program fixtures for all break modes', () => {
        for (const mode of ['empty', 'one', 'thousands', 'worst'] as const) {
            const fixture = getLandingBreakFixture(mode, BASE_BRANDING);
            expect(Array.isArray(fixture.cases)).toBe(true);
            expect(Array.isArray(fixture.ghprCases)).toBe(true);
            expect(Array.isArray(fixture.paghbtbCases)).toBe(true);
            expect(Array.isArray(fixture.leptoCases)).toBe(true);
            expect(Array.isArray(fixture.rabiesCenterPins)).toBe(true);
            expect(fixture.summary.abjSummary).toBeDefined();
            expect(fixture.summary.ghprSummary).toBeDefined();
            expect(fixture.summary.paghbtbSummary).toBeDefined();
            expect(fixture.summary.leptoSummary).toBeDefined();

            const allPoints = [
                ...fixture.cases,
                ...fixture.ghprCases,
                ...fixture.paghbtbCases,
                ...fixture.leptoCases,
            ];
            for (const point of allPoints) {
                for (const key of FORBIDDEN_PII_KEYS) {
                    expect(point).not.toHaveProperty(key);
                }
            }
        }

        const empty = getLandingBreakFixture('empty', BASE_BRANDING);
        expect(empty.cases).toHaveLength(0);
        expect(empty.ghprCases).toHaveLength(0);
        expect(empty.paghbtbCases).toHaveLength(0);
        expect(empty.leptoCases).toHaveLength(0);
        expect(empty.summary.paghbtbSummary?.totalThisMonth).toBe(0);
        expect(empty.summary.leptoSummary?.totalThisMonth).toBe(0);

        const thousands = getLandingBreakFixture('thousands', BASE_BRANDING);
        expect(thousands.cases.length).toBeGreaterThan(0);
        expect(thousands.ghprCases.length).toBeGreaterThan(0);
        expect(thousands.paghbtbCases.length).toBeGreaterThan(0);
        expect(thousands.leptoCases.length).toBeGreaterThan(0);
        expect(
            thousands.summary.paghbtbSummary?.antivenomGivenCount,
        ).toBeGreaterThan(0);
        expect(
            thousands.summary.leptoSummary?.peCompletedCount,
        ).toBeGreaterThan(0);
    });

    it('sanitizes telephone href strings safely', () => {
        expect(sanitizeTelHref('119')).toBe('tel:119');
        expect(sanitizeTelHref('(0231) 206-330')).toBe('tel:0231206330');
        expect(sanitizeTelHref('+62 811-2233-4455')).toBe('tel:+6281122334455');
        expect(sanitizeTelHref('abc-xyz')).toBe('tel:119');
    });

    it('defines 3-pillar workflow, prevention steps, clinical warnings, and emergency prep for all 4 programs', () => {
        for (const program of ['DBD', 'GHPR', 'PAGHBTB', 'LEPTO'] as const) {
            expect(PILLARS_BY_PROGRAM[program]).toHaveLength(3);
            expect(PREVENTION_BY_PROGRAM[program]).toHaveLength(4);
            expect(
                WARNING_SIGNS_BY_PROGRAM[program].signs.length,
            ).toBeGreaterThanOrEqual(4);
        }
        expect(EMERGENCY_PREP).toHaveLength(4);
    });
});
