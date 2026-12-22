import { renderToBuffer } from '@react-pdf/renderer';
import React from 'react';
import { describe, expect, it } from 'vitest';
import { buildWaPaghbtbMessage } from '../domain/wa-templates';
import { PaghbtbFormPdfDocument } from '../pdf/paghbtb-templates';
import { canAccessGhpr, canAccessPaghbtb } from '../roles';

describe('PAGHBTB access, WA templates & PDF rendering', () => {
    it('shares Zoonosis GHPR access scope with PAGHBTB', () => {
        expect(canAccessPaghbtb('PUSKESMAS', 'ZOONOSIS')).toBe(
            canAccessGhpr('PUSKESMAS', 'ZOONOSIS'),
        );
        expect(canAccessPaghbtb('PUSKESMAS', 'ZOONOSIS')).toBe(true);
        expect(canAccessPaghbtb('RUMAH_SAKIT', 'ARBOVIROSIS')).toBe(false);
        expect(canAccessPaghbtb('DINKES', 'ALL')).toBe(true);
        expect(canAccessPaghbtb('ADMIN', 'ARBOVIROSIS')).toBe(true);
    });

    it('builds structured WhatsApp notifications for PAGHBTB events', () => {
        const msg = buildWaPaghbtbMessage({
            eventKind: 'PAGHBTB_ASSIGNED',
            paghbtbReportId: 'report-123',
            reportNumber: 'PAGHBTB-20261217-0001',
            patientName: 'Budi Santoso',
            patientNik: '3274010101900002',
            patientPhonePrimary: '081234567890',
            patientPhoneSecondary: '081987654321',
            kelurahan: 'Sukapura',
            kecamatan: 'Kejaksan',
            kota: 'Kota Cirebon',
            agentInfo: 'Ular Kobra / Sendok (Naja sputatrix)',
            envenomationLabel: 'Sistemik Neurotoksik',
            antivenomSummary: 'Ya (SABU Polivalen · 2 vial)',
            sourceFacilityName: 'RSUD Gunung Jati',
            origin: 'https://vektoris.example.id',
        });

        expect(msg).toContain('PAGHBTB-20261217-0001');
        expect(msg).toContain('Budi Santoso');
        expect(msg).toContain('Ular Kobra');
        expect(msg).toContain('SABU Polivalen');
        expect(msg).toContain('https://vektoris.example.id/paghbtb/report-123');
    });

    it('renders PaghbtbFormPdfDocument to a valid PDF buffer', async () => {
        const buf = await renderToBuffer(
            React.createElement(PaghbtbFormPdfDocument, {
                data: {
                    reportNumber: 'PAGHBTB-20261217-0001',
                    medicalRecordNumber: 'RM-99201',
                    patientName: 'Budi Santoso',
                    patientNik: '3274010101900002',
                    patientBirthPlace: 'Cirebon',
                    patientBirthDate: '1990-01-01',
                    patientAge: 36,
                    patientGender: 'L',
                    phonePrimary: '081234567890',
                    phoneSecondary: '081987654321',
                    patientAddress: 'Jl. Kartini No. 10',
                    kelurahan: 'Sukapura',
                    kecamatan: 'Kejaksan',
                    kota: 'Kota Cirebon',
                    rt: '001',
                    rw: '002',
                    incidentAt: new Date('2026-12-17T08:00:00+07:00'),
                    incidentSameAsDomicile: true,
                    incidentAddress: null,
                    incidentKelurahan: 'Sukapura',
                    incidentKecamatan: 'Kejaksan',
                    incidentKota: 'Kota Cirebon',
                    agentCategory: 'HEWAN_BERBISA',
                    agentType: 'ULAR_KOBRA',
                    agentDetail: 'Ular hitam ±1m',
                    chronology:
                        'Terpatuk di halaman belakang saat membersihkan semak.',
                    exposureMechanism: 'GIGITAN',
                    biteCount: 1,
                    affectedBodyAreas: ['KAKI_TUNGKAI'],
                    affectedBodyDetail: 'Punggung kaki kanan',
                    envenomationGrade: 'SISTEMIK_NEUROTOKSIK',
                    symptomTags: ['PTOSIS_OFTALMOPLEGI'],
                    firstAidTags: ['IMOBILISASI_BIDAI', 'OBSERVASI_20WBCT'],
                    igdInitialTreatment:
                        'Bidai imobilisasi, infus NaCl 0,9%, 20WBCT',
                    carePlan: 'RAWAT_INAP',
                    dpjpName: 'dr. Hendra, Sp.PD',
                    dpjpFollowUpTreatment:
                        'Observasi ICU 24 jam, monitor saturasi & ptosis',
                    antivenomGiven: true,
                    antivenomType: 'SABU_POLIVALEN',
                    antivenomVialCount: 2,
                    antivenomAdministeredAt: new Date(
                        '2026-12-17T09:15:00+07:00',
                    ),
                    antivenomBrand: 'Biosave Bio Farma',
                    antivenomBatch: 'SB-2026-01',
                    antivenomRoute: 'IV_DRIP',
                    antivenomRepeatGiven: false,
                    antivenomTotalVials: 2,
                    antivenomAdverseReaction: false,
                    antivenomAdverseNotes: null,
                    patientOutcome: 'SEMBUH',
                    dischargeDate: new Date('2026-12-19'),
                    outcomeNotes: 'Kondisi stabil, gejala ptosis membaik.',
                    sourceFacilityName: 'RSUD Gunung Jati',
                    assignedPuskesmasName: 'Puskesmas Kejaksan',
                    dinasHeaderName: 'Dinas Kesehatan Kota Cirebon',
                },
            }) as unknown as Parameters<typeof renderToBuffer>[0],
        );

        expect(Buffer.isBuffer(buf)).toBe(true);
        expect(buf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    });
});
