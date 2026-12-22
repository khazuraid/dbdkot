import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Actor } from '../session';

const mocks = vi.hoisted(() => ({
    ensureDatabaseSchema: vi.fn().mockResolvedValue(undefined),
    ensureDinkesInstitution: vi.fn().mockResolvedValue({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Dinas Kesehatan',
        type: 'DINAS_KESEHATAN',
    }),
    audit: vi.fn().mockResolvedValue(undefined),
    findPuskesmasByKelurahan: vi.fn().mockResolvedValue(null),
    isCityCrossBorder: vi.fn().mockResolvedValue(false),
    enqueueWaSafe: vi.fn().mockResolvedValue(undefined),
    insertNotifications: vi.fn().mockResolvedValue(1),
    encryptPii: vi.fn((s: string) => `enc:${s}`),
    decryptPii: vi.fn((s: string) => s.replace(/^enc:/, '')),
    hashPii: vi.fn((s: string) => `hash:${s}`),
    updateSetCalls: [] as Array<Record<string, unknown>>,
    selectQueue: [] as unknown[],
    txUpdateReturning: [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }] as unknown[],
}));

function makeDb() {
    const select = () => {
        const next = mocks.selectQueue.shift() ?? [];
        const chain: Record<string, unknown> = {};
        chain.from = () => chain;
        chain.leftJoin = () => chain;
        chain.where = () => chain;
        chain.orderBy = () => chain;
        chain.limit = () => Promise.resolve(next);
        chain.then = (resolve: (v: unknown) => unknown) =>
            Promise.resolve(next).then(resolve);
        return chain;
    };
    const update = () => ({
        set: (vals: Record<string, unknown>) => {
            mocks.updateSetCalls.push(vals);
            return {
                where: () => ({
                    returning: () => Promise.resolve(mocks.txUpdateReturning),
                    then: (resolve: (v: unknown) => unknown) =>
                        Promise.resolve(undefined).then(resolve),
                }),
            };
        },
    });
    const insert = () => ({
        values: () => ({
            returning: () =>
                Promise.resolve([
                    {
                        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                        version: 1,
                    },
                ]),
            then: (resolve: (v: unknown) => unknown) =>
                Promise.resolve(undefined).then(resolve),
        }),
    });
    const tx = { select, update, insert };
    return {
        select,
        update,
        insert,
        transaction: async <T>(fn: (t: typeof tx) => Promise<T>) => fn(tx),
    };
}

vi.mock('@/db', () => ({
    getDb: () => makeDb(),
}));
vi.mock('@/db/ensure-schema', () => ({
    ensureDatabaseSchema: mocks.ensureDatabaseSchema,
}));
vi.mock('@/lib/audit', () => ({
    audit: mocks.audit,
}));
vi.mock('@/lib/crypto', () => ({
    encryptPii: mocks.encryptPii,
    decryptPii: mocks.decryptPii,
    hashPii: mocks.hashPii,
}));
vi.mock('../domain/assignment', () => ({
    findPuskesmasByKelurahan: mocks.findPuskesmasByKelurahan,
}));
vi.mock('../domain/report-create', () => ({
    isCityCrossBorder: mocks.isCityCrossBorder,
}));
vi.mock('../domain/master', () => ({
    ensureDinkesInstitution: mocks.ensureDinkesInstitution,
}));
vi.mock('../domain/notify', () => ({
    enqueueWaSafe: mocks.enqueueWaSafe,
    insertNotifications: mocks.insertNotifications,
}));
vi.mock('../domain/wa-routing', () => ({
    resolveNewCaseWaTargets: () => ({
        notifyPuskesmasWa: true,
        notifyDinkesWa: true,
    }),
}));

import {
    createLeptoReport,
    saveLeptoWeeklyMonitoring,
    submitDraftLeptoReport,
    updateLeptoReport,
} from '../domain/lepto';
import {
    createLeptoReportSchema,
    leptoWeeklyMonitoringSchema,
    updateLeptoReportSchema,
} from '../domain/lepto-contracts';
import { generateLeptoExcel } from '../domain/lepto-excel';

const REPORT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PKM_ID = '22222222-2222-4222-8222-222222222222';
const RS_ID = '33333333-3333-4333-8333-333333333333';

function baseRow(overrides: Record<string, unknown> = {}) {
    return {
        id: REPORT_ID,
        reportNumber: 'LEPTO-RS-20261210-0001',
        medicalRecordNumber: 'RM-9988',
        patientNameEncrypted: 'enc:Budi',
        patientNikEncrypted: null,
        patientBirthDate: null,
        patientAge: 30,
        patientAgeMonths: null,
        patientAddressEncrypted: 'enc:Jl. Mawar',
        phoneEncrypted: null,
        kelurahan: 'Kalijaga',
        kecamatan: 'Harjamukti',
        kota: 'Kota Cirebon',
        rt: '001',
        rw: '002',
        latitude: -6.732,
        longitude: 108.552,
        onsetDate: new Date('2026-12-10T00:00:00Z'),
        admissionDate: null,
        wardName: null,
        outcome: 'MASIH_DIRAWAT',
        outcomeDate: null,
        caseClass: 'SUSPEK',
        isKlbAlert: false,
        sourceType: 'RS',
        sourceInstitutionId: RS_ID,
        sourceFacilityName: 'RSUD',
        institutionId: RS_ID,
        assignedPuskesmasId: null,
        assignedToId: null,
        assignedAt: null,
        status: 'SUBMITTED',
        ...overrides,
    };
}

describe('Leptospirosis domain regression tests', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.updateSetCalls.length = 0;
        mocks.selectQueue.length = 0;
        mocks.txUpdateReturning = [{ id: REPORT_ID }];
    });

    it('saveLeptoWeeklyMonitoring rejects RUMAH_SAKIT actors', async () => {
        const rsActor: Actor = {
            userId: 'u-rs',
            email: 'rs@test.local',
            role: 'RUMAH_SAKIT',
            programScope: 'ALL',
            institutionId: RS_ID,
        };
        const res = await saveLeptoWeeklyMonitoring(
            rsActor,
            leptoWeeklyMonitoringSchema.parse({
                year: 2026,
                weekNumber: 51,
                isNil: true,
                entries: [],
                submitMode: 'SUBMIT',
            }),
        );
        expect(res.ok).toBe(false);
        if (!res.ok) {
            expect(res.error).toContain('Puskesmas atau Admin');
        }
    });

    it('updateLeptoReport allows ADMIN without institutionId and preserves omitted MRN/RT/RW/coords', async () => {
        const adminActor: Actor = {
            userId: 'u-admin',
            email: 'admin@test.local',
            role: 'ADMIN',
            programScope: 'ALL',
            institutionId: null,
        };
        mocks.selectQueue.push(
            [baseRow()],
            [
                {
                    id: '11111111-1111-4111-8111-111111111111',
                    name: 'Dinas Kesehatan',
                    type: 'DINAS_KESEHATAN',
                },
            ],
        );

        const parsed = updateLeptoReportSchema.parse({
            submitMode: 'SUBMIT',
            patientName: 'Budi Santoso',
            patientAge: 30,
            patientGender: 'L',
            patientAddress: 'Jl. Mawar No. 1',
            provinsi: 'Jawa Barat',
            kota: 'Kota Cirebon',
            kecamatan: 'Harjamukti',
            kelurahan: 'Kalijaga',
            onsetDate: '2026-12-10',
            outcome: 'MASIH_DIRAWAT',
            caseClass: 'SUSPEK',
        });

        const res = await updateLeptoReport(adminActor, REPORT_ID, parsed);
        expect(res.ok).toBe(true);
        expect(mocks.ensureDinkesInstitution).toHaveBeenCalledTimes(1);
        const setPayload = mocks.updateSetCalls[0];
        expect(setPayload.medicalRecordNumber).toBe('RM-9988');
        expect(setPayload.rt).toBe('001');
        expect(setPayload.rw).toBe('002');
        expect(setPayload.latitude).toBe(-6.732);
        expect(setPayload.longitude).toBe(108.552);
    });

    it('updateLeptoReport and createLeptoReport derive patientAge & patientAgeMonths from patientBirthDate', async () => {
        const adminActor: Actor = {
            userId: 'u-admin',
            email: 'admin@test.local',
            role: 'ADMIN',
            programScope: 'ALL',
            institutionId: null,
        };

        // 1. Infant (6 months old relative to today)
        const now = new Date();
        const sixMonthsAgo = new Date(
            Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 1),
        )
            .toISOString()
            .slice(0, 10);

        mocks.selectQueue.push(
            [baseRow()],
            [
                {
                    id: '11111111-1111-4111-8111-111111111111',
                    name: 'Dinas Kesehatan',
                    type: 'DINAS_KESEHATAN',
                },
            ],
        );

        const infantInput = createLeptoReportSchema.parse({
            submitMode: 'DRAFT',
            patientName: 'Bayi Uji',
            patientBirthDate: sixMonthsAgo,
            patientAge: 99, // intentionally wrong; server must override from DOB
            patientGender: 'L',
            patientAddress: 'Jl. Melati No. 5',
            provinsi: 'Jawa Barat',
            kota: 'Kota Cirebon',
            kecamatan: 'Harjamukti',
            kelurahan: 'Kalijaga',
            onsetDate: sixMonthsAgo,
            outcome: 'MASIH_DIRAWAT',
            caseClass: 'SUSPEK',
        });

        const updRes = await updateLeptoReport(
            adminActor,
            REPORT_ID,
            infantInput,
        );
        expect(updRes.ok).toBe(true);
        expect(mocks.updateSetCalls[0].patientAge).toBe(0);
        expect(mocks.updateSetCalls[0].patientAgeMonths).toBeGreaterThanOrEqual(
            5,
        );
        expect(mocks.updateSetCalls[0].patientBirthDate).toBeInstanceOf(Date);

        // 2. Adult create via createLeptoReport
        mocks.selectQueue.push(
            [
                {
                    id: '11111111-1111-4111-8111-111111111111',
                    name: 'Dinas Kesehatan',
                    type: 'DINAS_KESEHATAN',
                },
            ],
            [],
        );

        const adultInput = createLeptoReportSchema.parse({
            submitMode: 'DRAFT',
            patientName: 'Bapak Uji',
            patientBirthDate: '1990-01-15',
            patientGender: 'L',
            patientAddress: 'Jl. Kenanga No. 10',
            provinsi: 'Jawa Barat',
            kota: 'Kota Cirebon',
            kecamatan: 'Harjamukti',
            kelurahan: 'Kalijaga',
            onsetDate: '2026-12-10',
            outcome: 'MASIH_DIRAWAT',
            caseClass: 'SUSPEK',
        });

        const createRes = await createLeptoReport(adminActor, adultInput);
        expect(createRes.ok).toBe(true);
    });

    it('submitDraftLeptoReport self-accepts for Puskesmas own kelurahan and prevents duplicate submit races', async () => {
        const pkmActor: Actor = {
            userId: 'u-pkm',
            email: 'pkm@test.local',
            role: 'PUSKESMAS',
            programScope: 'ZOONOSIS',
            institutionId: PKM_ID,
        };
        mocks.findPuskesmasByKelurahan.mockResolvedValueOnce({
            id: PKM_ID,
            name: 'Puskesmas Kalijaga',
        });
        mocks.selectQueue.push([
            baseRow({ status: 'DRAFT', institutionId: PKM_ID }),
        ]);

        const okRes = await submitDraftLeptoReport(pkmActor, REPORT_ID);
        expect(okRes.ok).toBe(true);
        expect(mocks.updateSetCalls[0].status).toBe('ACCEPTED');
        expect(mocks.updateSetCalls[0].assignedPuskesmasId).toBe(PKM_ID);

        // Concurrent duplicate submit: UPDATE ... WHERE status = 'DRAFT' returns 0 rows
        mocks.txUpdateReturning = [];
        mocks.selectQueue.push([
            baseRow({ status: 'DRAFT', institutionId: PKM_ID }),
        ]);
        mocks.insertNotifications.mockClear();
        mocks.enqueueWaSafe.mockClear();

        const raceRes = await submitDraftLeptoReport(pkmActor, REPORT_ID);
        expect(raceRes.ok).toBe(false);
        expect(mocks.insertNotifications).not.toHaveBeenCalled();
        expect(mocks.enqueueWaSafe).not.toHaveBeenCalled();
    });

    it('generateLeptoExcel neutralizes formula injection cells (CWE-1236)', async () => {
        const adminActor: Actor = {
            userId: 'u-admin',
            email: 'admin@test.local',
            role: 'ADMIN',
            programScope: 'ALL',
            institutionId: null,
        };
        mocks.selectQueue.push([
            {
                r: baseRow({
                    patientNameEncrypted: 'enc:=CMD|"/C calc"!A0',
                    patientAddressEncrypted: 'enc:+SUM(1,2)',
                    symFever: true,
                    symHeadache: false,
                    symMyalgia: false,
                    symMalaise: false,
                    symConjunctivalSuffusion: false,
                    symCalfPain: false,
                    symJaundice: false,
                    symCoughBlood: false,
                    symHemorrhage: false,
                    symAnuriaAlogoria: false,
                    symArrhythmia: false,
                    symRenalFailure: false,
                    patientAge: 30,
                    patientAgeMonths: null,
                    patientGender: 'L',
                    parentOrKKName: null,
                    occupation: null,
                    occupationOther: null,
                    provinsi: 'Jawa Barat',
                    labLeukocyte: '=1+1',
                    labPlateletMin: null,
                    labBilirubin: null,
                    labSgotSgptMax: null,
                    labChestXray: null,
                    labCreatinine: null,
                    createdAt: new Date('2026-12-10T00:00:00Z'),
                }),
                pkmName: 'Puskesmas Kalijaga',
                hasPe: false,
            },
        ]);

        const buf = await generateLeptoExcel(adminActor);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buf as unknown as ArrayBuffer);
        const ws = wb.getWorksheet('Register Leptospirosis');
        expect(ws).toBeDefined();
        const dataRow = ws!.getRow(4);
        expect(dataRow.getCell(4).value).toBe('\'=CMD|"/C calc"!A0');
        expect(dataRow.getCell(9).value).toBe("'+SUM(1,2)");
        expect(dataRow.getCell(17).value).toBe("'=1+1");
    });
});
