import { describe, expect, it } from 'vitest';
import {
    buildLaporanQuery,
    isReportSlaOverdue,
    isReportStageKey,
    REPORT_STAGE_TABS,
    STATUSES,
    statusesForStage,
} from '../domain/report-labels';

describe('Report stage mapping', () => {
    it('partitions every ReportStatus across stage tabs with no gaps or duplicates', () => {
        const seen = new Set<string>();
        for (const tab of REPORT_STAGE_TABS) {
            if (!tab.statuses) continue;
            for (const s of tab.statuses) {
                expect(seen.has(s)).toBe(false);
                seen.add(s);
            }
        }
        for (const s of STATUSES) {
            expect(seen.has(s)).toBe(true);
        }
        expect(seen.size).toBe(STATUSES.length);
    });

    it('validates stage keys and resolves statuses cleanly', () => {
        expect(isReportStageKey('all')).toBe(true);
        expect(isReportStageKey('action')).toBe(true);
        expect(isReportStageKey('kdrs')).toBe(true);
        expect(isReportStageKey('pe')).toBe(true);
        expect(isReportStageKey('fogging')).toBe(true);
        expect(isReportStageKey('closed')).toBe(true);
        expect(isReportStageKey('invalid')).toBe(false);
        expect(isReportStageKey(undefined)).toBe(false);

        expect(statusesForStage('all')).toBeNull();
        expect(statusesForStage('action', 'PUSKESMAS')).toContain('ASSIGNED');
        expect(statusesForStage('closed')).toEqual(['CLOSED']);
        expect(statusesForStage('pe')).toContain('PE_IN_PROGRESS');
    });

    it('builds server-safe laporan query strings cleanly', () => {
        expect(buildLaporanQuery({ stage: 'all' })).toBe('');
        expect(
            buildLaporanQuery({
                stage: 'pe',
                period: 'monthly',
                search: '  Kesambi ',
                clusterOnly: true,
                slaOverdueOnly: true,
            }),
        ).toBe(
            'period=monthly&stage=pe&clusterOnly=1&slaOverdueOnly=1&search=Kesambi',
        );
    });
});

describe('Report SLA overdue detection', () => {
    const now = Date.UTC(2026, 11, 2, 12, 0, 0);
    const hour = 3_600_000;

    it('flags ASSIGNED reports past 24 hours and allows those within 24 hours', () => {
        expect(
            isReportSlaOverdue(
                {
                    status: 'ASSIGNED',
                    assignedAt: new Date(now - 25 * hour),
                    createdAt: new Date(now - 26 * hour),
                },
                now,
            ),
        ).toBe(true);

        expect(
            isReportSlaOverdue(
                {
                    status: 'ASSIGNED',
                    assignedAt: new Date(now - 10 * hour),
                    createdAt: new Date(now - 11 * hour),
                },
                now,
            ),
        ).toBe(false);
    });

    it('flags ASSIGNED_ACCEPTED and PE_IN_PROGRESS past 72 hours', () => {
        expect(
            isReportSlaOverdue(
                {
                    status: 'PE_IN_PROGRESS',
                    acceptedAt: new Date(now - 73 * hour),
                    createdAt: new Date(now - 80 * hour),
                },
                now,
            ),
        ).toBe(true);

        expect(
            isReportSlaOverdue(
                {
                    status: 'ASSIGNED_ACCEPTED',
                    acceptedAt: new Date(now - 48 * hour),
                    createdAt: new Date(now - 50 * hour),
                },
                now,
            ),
        ).toBe(false);
    });

    it('returns false for completed or non-SLA statuses', () => {
        expect(
            isReportSlaOverdue(
                {
                    status: 'CLOSED',
                    assignedAt: new Date(now - 200 * hour),
                    acceptedAt: new Date(now - 190 * hour),
                    createdAt: new Date(now - 210 * hour),
                },
                now,
            ),
        ).toBe(false);
    });
});
