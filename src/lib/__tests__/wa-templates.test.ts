import { describe, expect, it } from 'vitest';
import {
    buildAppUrl,
    buildManualWaTemplate,
    buildWaGhprMessage,
    buildWaPaghbtbMessage,
    buildWaReportMessage,
    formatWaDate,
    formatWaDateKey,
    formatWaFullAddress,
    formatWaWilayah,
    getWaEventLabel,
    resolveAppOrigin,
    WA_EVENT_LABELS,
    type WaTemplateEventKind,
} from '../domain/wa-templates';

describe('wa-templates formal format, full address & conditional phone contract', () => {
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
            buildAppUrl(
                '/laporan/abc-123',
                'https://wali-epi.cirebonkota.go.id',
            ),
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

    it('formats full residential address with RT/RW and avoids duplicating RT/RW already in street', () => {
        expect(
            formatWaFullAddress({
                patientAddress: 'Jl. Ciremai Raya No. 12',
                rt: '01',
                rw: '02',
                kelurahan: 'Kalijaga',
                kecamatan: 'Harjamukti',
                kota: 'Kota Cirebon',
            }),
        ).toBe(
            'Jl. Ciremai Raya No. 12, RT 01/RW 02, Kel. Kalijaga, Kec. Harjamukti, Kota Cirebon',
        );

        expect(
            formatWaFullAddress({
                patientAddress: 'Jl. Ciremai Raya No. 12 RT 01/RW 02',
                rt: '01',
                rw: '02',
                kelurahan: 'Kalijaga',
                kecamatan: 'Harjamukti',
            }),
        ).toBe(
            'Jl. Ciremai Raya No. 12 RT 01/RW 02, Kel. Kalijaga, Kec. Harjamukti',
        );

        expect(formatWaFullAddress({})).toBe('-');
    });

    it('formats all WA event kinds in formal Dinkes style with NIK, Nama, Alamat + RT/RW, and conditional No. HP', () => {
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
            'PE_SLA_WARNING_12H',
            'PE_STARTED',
            'MANUAL_ALERT',
        ];

        for (const eventKind of events) {
            expect(WA_EVENT_LABELS[eventKind]).toBeTruthy();
            expect(getWaEventLabel(eventKind)).toBe(WA_EVENT_LABELS[eventKind]);

            const msg = buildWaReportMessage({
                eventKind,
                reportId: '11111111-2222-4333-8444-555555555555',
                reportNumber: 'RS-20261203-0042',
                patientNik: '3274010101900001',
                patientName: 'Budi Santoso',
                patientAddress: 'Jl. Ciremai Raya No. 12',
                patientPhone: '081234567890',
                caseType: 'DHF',
                kelurahan: 'Kalijaga',
                kecamatan: 'Harjamukti',
                kota: 'Kota Cirebon',
                rt: '03',
                rw: '05',
                sourceFacilityName: 'RSD Gunung Jati',
                clusterId:
                    eventKind === 'CLUSTER_ALERT' ? 'CL-20261201-ABC' : null,
                clusterNeighborCount: eventKind === 'CLUSTER_ALERT' ? 2 : null,
                origin: 'https://wali-epi.cirebonkota.go.id',
            });

            expect(msg).toContain('Yth.');
            expect(msg).toContain('Dengan hormat');
            expect(msg).toContain('• No. Laporan: RS-20261203-0042');
            expect(msg).toContain('• NIK: 3274010101900001');
            expect(msg).toContain('• Nama Pasien: Budi Santoso');
            expect(msg).toContain('• Klasifikasi: DBD');
            expect(msg).toContain(
                '• Alamat Lengkap: Jl. Ciremai Raya No. 12, RT 03/RW 05, Kel. Kalijaga, Kec. Harjamukti, Kota Cirebon',
            );
            expect(msg).toContain('• No. HP: 081234567890');
            expect(msg).toContain('• Sumber Faskes: RSD Gunung Jati');
            expect(msg).toContain(
                'Tautan: https://wali-epi.cirebonkota.go.id/',
            );
            expect(msg).toContain(
                'Atas perhatian dan kerja samanya, kami ucapkan terima kasih.',
            );
        }
    });

    it('omits No. HP when not provided and handles undecryptable placeholders cleanly', () => {
        const msg = buildWaReportMessage({
            eventKind: 'ASSIGNMENT',
            reportId: 'rep-1',
            reportNumber: 'RS-20261203-0001',
            patientNik: null,
            patientName: '[TIDAK DAPAT DIDEKRIPSI]',
            patientAddress: '—',
            patientPhone: null,
            kelurahan: 'Kesambi',
            rt: '01',
            rw: '04',
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(msg).toContain('• NIK: -');
        expect(msg).not.toContain('Nama Pasien:');
        expect(msg).not.toContain('No. HP:');
        expect(msg).toContain('• Alamat Lengkap: RT 01/RW 04, Kel. Kesambi');
        expect(msg).toContain('Yth. Petugas Arbovirosis Puskesmas,');
        expect(msg).toContain('Tim Surveilans Arbovirosis');
        expect(msg).not.toContain('Tim Surveilans DBD');
        expect(msg).toContain('*Konfirmasi Balasan via WhatsApp:*');
        expect(msg).toContain('TERIMA RS-20261203-0001');
        expect(msg).toContain('TOLAK RS-20261203-0001 <alasan>');
    });

    it('builds manual WA templates with formal details, optional No. HP, and clickable URL', () => {
        const msgReport = buildManualWaTemplate({
            context: 'REPORT',
            reportId: 'rep-99',
            reportNumber: 'RS-20261203-0099',
            patientNik: '3274021205950002',
            patientName: 'Siti Aminah',
            patientAddress: 'Jl. Perjuangan No. 8',
            patientPhone: '085298765432',
            caseType: 'DENGUE',
            kelurahan: 'Pekiringan',
            kecamatan: 'Kesambi',
            rt: '02',
            rw: '04',
            locationUnconfirmed: true,
            includeReplyInstructions: true,
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(msgReport).toContain('• NIK: 3274021205950002');
        expect(msgReport).toContain('• Nama Pasien: Siti Aminah');
        expect(msgReport).toContain(
            '• Alamat Lengkap: Jl. Perjuangan No. 8, RT 02/RW 04, Kel. Pekiringan, Kec. Kesambi',
        );
        expect(msgReport).toContain('• No. HP: 085298765432');
        expect(msgReport).toContain('konfirmasi lokasi/koordinat');
        expect(msgReport).toContain('TERIMA RS-20261203-0099');
        expect(msgReport).toContain(
            'Tautan: https://wali-epi.cirebonkota.go.id/laporan/rep-99',
        );

        const msgFogging = buildManualWaTemplate({
            context: 'FOGGING',
            reportId: 'rep-99',
            reportNumber: 'RS-20261203-0099',
            patientName: 'Siti Aminah',
            kelurahan: 'Pekiringan',
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(msgFogging).not.toContain('No. HP:');
        expect(msgFogging).not.toContain('*Konfirmasi Balasan via WhatsApp:*');
        expect(msgFogging).toContain(
            'Tautan: https://wali-epi.cirebonkota.go.id/tindak-lanjut',
        );
    });

    it('formats Tanggal Dirawat for DBD/Arbo and Tanggal Berobat / Kejadian for GHPR & PAGHBTB with short path support', () => {
        expect(formatWaDate('2026-12-17')).toContain('17 Des 2026');
        expect(formatWaDateKey('2026-12-17T01:00:00+07:00')).toBe('2026-12-17');

        const dbdMsg = buildWaReportMessage({
            eventKind: 'ASSIGNMENT',
            reportId: 'rep-10',
            reportNumber: 'RS-20261217-0010',
            patientName: 'Ahmad',
            caseType: 'DHF',
            admissionDate: '2026-12-16',
            kelurahan: 'Kalijaga',
            pathOverride: '/s/abc123',
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(dbdMsg).toContain('• Tanggal Dirawat: 16 Des 2026');
        expect(dbdMsg).toContain(
            'Tautan: https://wali-epi.cirebonkota.go.id/s/abc123',
        );

        const manualDbdMsg = buildManualWaTemplate({
            context: 'REPORT',
            reportId: 'rep-10',
            reportNumber: 'RS-20261217-0010',
            admissionDate: '2026-12-16',
            pathOverride: '/s/abc123',
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(manualDbdMsg).toContain('• Tanggal Dirawat: 16 Des 2026');
        expect(manualDbdMsg).toContain(
            'Tautan: https://wali-epi.cirebonkota.go.id/s/abc123',
        );

        const ghprSameDay = buildWaGhprMessage({
            eventKind: 'GHPR_ASSIGNMENT',
            ghprReportId: 'ghpr-1',
            reportNumber: 'GHPR-RS-20261217-0001',
            patientName: 'Dewi',
            treatmentDate: '2026-12-17',
            incidentAt: '2026-12-17T09:00:00+07:00',
            pathOverride: '/s/ghpr99',
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(ghprSameDay).toContain('• Tanggal Berobat: 17 Des 2026');
        expect(ghprSameDay).not.toContain('• Tanggal Kejadian:');
        expect(ghprSameDay).toContain(
            'Tautan Detail & Tindak Lanjut: https://wali-epi.cirebonkota.go.id/s/ghpr99',
        );

        const ghprDiffDay = buildWaGhprMessage({
            eventKind: 'GHPR_ASSIGNMENT',
            ghprReportId: 'ghpr-2',
            reportNumber: 'GHPR-RS-20261217-0002',
            patientName: 'Bima',
            treatmentDate: '2026-12-17',
            incidentAt: '2026-12-15T14:00:00+07:00',
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(ghprDiffDay).toContain('• Tanggal Berobat: 17 Des 2026');
        expect(ghprDiffDay).toContain('• Tanggal Kejadian: 15 Des 2026');
        expect(ghprDiffDay.indexOf('Tanggal Berobat')).toBeLessThan(
            ghprDiffDay.indexOf('Tanggal Kejadian'),
        );

        const paghbtbFallback = buildWaPaghbtbMessage({
            eventKind: 'PAGHBTB_ASSIGNED',
            paghbtbReportId: 'pag-1',
            reportNumber: 'PAGHBTB-20261217-0001',
            patientName: 'Rina',
            treatmentDate: null,
            incidentAt: '2026-12-14T18:30:00+07:00',
            pathOverride: '/s/pag111',
            origin: 'https://wali-epi.cirebonkota.go.id',
        });
        expect(paghbtbFallback).toContain('• Tanggal Berobat: 14 Des 2026');
        expect(paghbtbFallback).not.toContain('• Tanggal Kejadian:');
        expect(paghbtbFallback).toContain(
            'Tautan Detail & Tindak Lanjut: https://wali-epi.cirebonkota.go.id/s/pag111',
        );
    });

    it('separates GHPR notification contexts instead of reusing assignment copy', () => {
        const base = {
            ghprReportId: 'ghpr-ctx-1',
            reportNumber: 'GHPR-RS-20261217-0001',
            patientName: 'Dewi',
            kelurahan: 'Kalijaga',
            kecamatan: 'Harjamukti',
            kota: 'Kota Cirebon',
            origin: 'https://wali-epi.cirebonkota.go.id',
        };

        const assignment = buildWaGhprMessage({
            eventKind: 'GHPR_ASSIGNMENT',
            ...base,
        });
        // Only a real assignment invites TERIMA/TOLAK replies.
        expect(assignment).toContain('*Konfirmasi Balasan via WhatsApp:*');
        expect(assignment).toContain('TERIMA GHPR-RS-20261217-0001');

        const slaBreach = buildWaGhprMessage({
            eventKind: 'GHPR_SLA_BREACH',
            ...base,
            statusOrSla: 'Melewati SLA 24 jam',
        });
        expect(slaBreach).toContain('Peringatan SLA 24 Jam');
        expect(slaBreach).not.toContain('Penugasan Kasus Gigitan Rabies Baru');
        expect(slaBreach).not.toContain('*Konfirmasi Balasan via WhatsApp:*');

        const referral = buildWaGhprMessage({
            eventKind: 'GHPR_RC_REFERRAL',
            ...base,
        });
        expect(referral).toContain('Rujukan Jadwal VAR Lanjutan');
        expect(referral).toContain('Rabies Center');
        expect(referral).not.toContain('*Konfirmasi Balasan via WhatsApp:*');

        const unmapped = buildWaGhprMessage({
            eventKind: 'GHPR_UNMAPPED',
            ...base,
        });
        expect(unmapped).toContain('Belum Terpetakan');
        expect(unmapped).not.toContain('*Konfirmasi Balasan via WhatsApp:*');

        const verified = buildWaGhprMessage({
            eventKind: 'GHPR_VERIFIED',
            ...base,
        });
        expect(verified).toContain('Terverifikasi Dinkes');
        expect(verified).not.toContain('*Konfirmasi Balasan via WhatsApp:*');

        // Every new context keeps its own label in the shared event registry.
        for (const kind of [
            'GHPR_SLA_BREACH',
            'GHPR_RC_REFERRAL',
            'GHPR_UNMAPPED',
            'GHPR_VERIFIED',
        ] as const) {
            expect(getWaEventLabel(kind)).not.toBe(kind);
        }
    });
});
