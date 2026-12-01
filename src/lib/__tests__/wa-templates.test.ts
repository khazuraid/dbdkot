import { describe, expect, it } from 'vitest';
import {
    buildAppUrl,
    buildManualWaTemplate,
    buildWaReportMessage,
    formatWaWilayah,
    getWaEventLabel,
    resolveAppOrigin,
    WA_EVENT_LABELS,
    type WaTemplateEventKind,
} from '../domain/wa-templates';

describe('wa-templates pure formatting & privacy contract', () => {
    it('resolves origin from NEXT_PUBLIC_APP_URL then BETTER_AUTH_URL with trailing slash stripped', () => {
        expect(
            resolveAppOrigin({
                NEXT_PUBLIC_APP_URL: 'https://wali-epi.cirebonkota.go.id/',
                BETTER_AUTH_URL: 'http://localhost:3000',
            }),
        ).toBe('https://wali-epi.cirebonkota.go.id');

        expect(
            resolveAppOrigin({
                NEXT_PUBLIC_APP_URL: '',
                BETTER_AUTH_URL: 'https://auth.example.go.id///',
            }),
        ).toBe('https://auth.example.go.id');

        expect(resolveAppOrigin({})).toBe('');
    });

    it('builds clickable absolute URL when origin exists and relative path otherwise', () => {
        expect(
            buildAppUrl('/laporan/abc-123', 'https://wali-epi.cirebonkota.go.id'),
        ).toBe('https://wali-epi.cirebonkota.go.id/laporan/abc-123');
        expect(buildAppUrl('laporan/abc-123', '')).toBe('/laporan/abc-123');
    });

    it('formats wilayah cleanly with kelurahan, kecamatan, RT/RW, and optional kota', () => {
        expect(
            formatWaWilayah({
                kelurahan: 'Kalijaga',
                kecamatan: 'Harjamukti',
                rt: '01',
                rw: '02',
            }),
        ).toBe('Kel. Kalijaga, Kec. Harjamukti (RT 01/RW 02)');

        expect(
            formatWaWilayah({
                kelurahan: 'Sumber',
                kota: 'Kab. Cirebon',
            }),
        ).toBe('Kel. Sumber, Kab. Cirebon');

        expect(formatWaWilayah({})).toBe('-');
    });

    it('formats all WA event kinds with Patient Name, structured wilayah, and clickable URL', () => {
        const events: WaTemplateEventKind[] = [
            'ASSIGNMENT',
            'NEW_REPORT',
            'CROSS_BORDER',
            'REPORT_REJECTED',
            'CLUSTER_ALERT',
            'PE_COMPLETED',
            'PE_VERIFIED',
            'PE_REJECTED',
            'FOGGING_REQUIRED',
            'FOGGING_SCHEDULED',
            'FOGGING_H_MINUS_1',
            'FOGGING_DAY_0',
            'FOGGING_COMPLETED',
            'SLA_WARNING_6H',
            'SLA_ESCALATION_24H',
            'PE_SLA_WARNING',
            'MANUAL_ALERT',
        ];

        for (const eventKind of events) {
            expect(WA_EVENT_LABELS[eventKind]).toBeTruthy();
            expect(getWaEventLabel(eventKind)).toBe(WA_EVENT_LABELS[eventKind]);

            const msg = buildWaReportMessage({
                eventKind,
                reportId: '11111111-2222-4333-8444-555555555555',
                reportNumber: 'RS-2026-0042',
                patientName: 'Budi Santoso',
                caseType: 'DHF',
                kelurahan: 'Kalijaga',
                kecamatan: 'Harjamukti',
                rt: '03',
                rw: '05',
                sourceFacilityName: 'RSD Gunung Jati',
                clusterId: eventKind === 'CLUSTER_ALERT' ? 'CL-20261201-ABC' : null,
                clusterNeighborCount: eventKind === 'CLUSTER_ALERT' ? 2 : null,
                origin: 'https://wali-epi.cirebonkota.go.id',
            });

            expect(msg).toContain('• No. Laporan: RS-2026-0042');
            expect(msg).toContain('• Nama Pasien: Budi Santoso');
            expect(msg).toContain('• Klasifikasi: DHF');
            expect(msg).toContain('Kel. Kalijaga, Kec. Harjamukti (RT 03/RW 05)');
            expect(msg).toContain('• Sumber Faskes: RSD Gunung Jati');
            expect(msg).toContain('Tautan: https://wali-epi.cirebonkota.go.id/');
            // Privacy contract: never emits NIK, street address, or phone labels
            expect(msg).not.toMatch(/\bNIK\b/i);
            expect(msg).not.toMatch(/Alamat/i);
            expect(msg).not.toMatch(/No\.\s*HP/i);
        }
    });

    it('omits undecryptable or dash patient names cleanly', () => {
        const msg = buildWaReportMessage({
            eventKind: 'ASSIGNMENT',
            reportId: 'rep-1',
            reportNumber: 'RS-2026-0001',
            patientName: '[TIDAK DAPAT DIDEKRIPSI]',
            kelurahan: 'Kesambi',
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(msg).not.toContain('Nama Pasien:');
    });

    it('builds manual WA templates with Patient Name and clickable full URL', () => {
        const msgReport = buildManualWaTemplate({
            context: 'REPORT',
            reportId: 'rep-99',
            reportNumber: 'RS-2026-0099',
            patientName: 'Siti Aminah',
            caseType: 'DENGUE',
            kelurahan: 'Pekiringan',
            kecamatan: 'Kesambi',
            rt: '02',
            rw: '04',
            locationUnconfirmed: true,
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(msgReport).toContain('• Nama Pasien: Siti Aminah');
        expect(msgReport).toContain('konfirmasi lokasi/koordinat');
        expect(msgReport).toContain(
            'Tautan: https://wali-epi.cirebonkota.go.id/laporan/rep-99',
        );

        const msgFogging = buildManualWaTemplate({
            context: 'FOGGING',
            reportId: 'rep-99',
            reportNumber: 'RS-2026-0099',
            patientName: 'Siti Aminah',
            kelurahan: 'Pekiringan',
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(msgFogging).toContain(
            'Tautan: https://wali-epi.cirebonkota.go.id/tindak-lanjut',
        );
    });
});
