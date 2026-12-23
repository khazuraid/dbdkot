import type { RoleProfile } from '@/lib/permissions';
import type { Role } from '@/lib/roles';
import type { StatusTone } from './account-labels';
import { resolveMatrixTargetFlags } from './report-labels';

export const LEPTO_STATUSES = [
    'DRAFT',
    'SUBMITTED',
    'CROSS_BORDER_PENDING',
    'ARCHIVED_CROSS_BORDER',
    'ASSIGNED',
    'ACCEPTED',
    'PUSKESMAS_REJECTED',
    'IN_FOLLOW_UP',
    'FOLLOW_UP_COMPLETED',
    'VERIFIED',
    'CLOSED',
    'REJECTED',
] as const;
export type LeptoReportStatus = (typeof LEPTO_STATUSES)[number];

export const LEPTO_STATUS_LABEL: Record<LeptoReportStatus, string> = {
    DRAFT: 'Draf',
    SUBMITTED: 'Terkirim',
    CROSS_BORDER_PENDING: 'Luar wilayah (Disposisi Dinkes)',
    ARCHIVED_CROSS_BORDER: 'Diteruskan ke Dinkes Daerah',
    ASSIGNED: 'Menunggu respon Puskesmas',
    ACCEPTED: 'Diterima Puskesmas',
    PUSKESMAS_REJECTED: 'Ditolak Puskesmas',
    IN_FOLLOW_UP: 'PE & Tindak Lanjut Berjalan',
    FOLLOW_UP_COMPLETED: 'Hasil PE Selesai',
    VERIFIED: 'Terverifikasi Dinkes',
    CLOSED: 'Tuntas & Arsip',
    REJECTED: 'Ditolak',
};

export const LEPTO_STATUS_TONE: Record<LeptoReportStatus, StatusTone> = {
    DRAFT: 'neutral',
    SUBMITTED: 'neutral',
    CROSS_BORDER_PENDING: 'warn',
    ARCHIVED_CROSS_BORDER: 'neutral',
    ASSIGNED: 'warn',
    ACCEPTED: 'warn',
    PUSKESMAS_REJECTED: 'bad',
    IN_FOLLOW_UP: 'warn',
    FOLLOW_UP_COMPLETED: 'good',
    VERIFIED: 'good',
    CLOSED: 'good',
    REJECTED: 'bad',
};

export const LEPTO_NEED_ACTION_STATUSES: Record<
    string,
    readonly LeptoReportStatus[]
> = {
    RUMAH_SAKIT: ['DRAFT', 'PUSKESMAS_REJECTED', 'REJECTED'],
    PUSKESMAS: ['ASSIGNED', 'ACCEPTED', 'IN_FOLLOW_UP'],
    DINKES: [
        'SUBMITTED',
        'CROSS_BORDER_PENDING',
        'PUSKESMAS_REJECTED',
        'FOLLOW_UP_COMPLETED',
    ],
    ADMIN: [
        'SUBMITTED',
        'CROSS_BORDER_PENDING',
        'PUSKESMAS_REJECTED',
        'FOLLOW_UP_COMPLETED',
    ],
};

export const LEPTO_CASE_CLASSES = ['SUSPEK', 'PROBABLE', 'KONFIRMASI'] as const;
export type LeptoCaseClass = (typeof LEPTO_CASE_CLASSES)[number];

export const LEPTO_CASE_CLASS_LABEL: Record<LeptoCaseClass, string> = {
    SUSPEK: 'Suspek',
    PROBABLE: 'Probable',
    KONFIRMASI: 'Konfirmasi',
};

export const LEPTO_CASE_CLASS_TONE: Record<LeptoCaseClass, StatusTone> = {
    SUSPEK: 'warn',
    PROBABLE: 'warn',
    KONFIRMASI: 'bad',
};

export const LEPTO_OCCUPATIONS = [
    'PETANI',
    'LABORATORIUM',
    'VETERINARIAN',
    'PETERNAK',
    'PETUGAS_KEBERSIHAN',
    'LAINNYA',
] as const;
export type LeptoOccupation = (typeof LEPTO_OCCUPATIONS)[number];

export const LEPTO_OCCUPATION_LABEL: Record<LeptoOccupation, string> = {
    PETANI: 'Petani',
    LABORATORIUM: 'Laboratorium',
    VETERINARIAN: 'Veterinarian',
    PETERNAK: 'Peternak',
    PETUGAS_KEBERSIHAN: 'Petugas Kebersihan',
    LAINNYA: 'Lainnya',
};

export const LEPTO_OUTCOMES = [
    'MASIH_DIRAWAT',
    'SEMBUH',
    'SAKIT_RS',
    'SAKIT_KLINIK',
    'SAKIT_RUMAH',
    'MENINGGAL',
] as const;
export type LeptoOutcome = (typeof LEPTO_OUTCOMES)[number];

export const LEPTO_OUTCOME_LABEL: Record<LeptoOutcome, string> = {
    MASIH_DIRAWAT: 'Masih dirawat',
    SEMBUH: 'Sembuh',
    SAKIT_RS: 'Sakit dirawat RS',
    SAKIT_KLINIK: 'Sakit dirawat klinik',
    SAKIT_RUMAH: 'Sakit dirawat di rumah',
    MENINGGAL: 'Meninggal',
};

export const LEPTO_OUTCOME_TONE: Record<LeptoOutcome, StatusTone> = {
    MASIH_DIRAWAT: 'warn',
    SEMBUH: 'good',
    SAKIT_RS: 'bad',
    SAKIT_KLINIK: 'warn',
    SAKIT_RUMAH: 'warn',
    MENINGGAL: 'bad',
};

/** Pilihan gejala & pemeriksaan penunjang (PE bagian II.2). */
export const LEPTO_SYMPTOM_KEY_LABEL: Record<string, string> = {
    fever: 'Demam Akut',
    headache: 'Nyeri Kepala',
    myalgia: 'Myalgia',
    malaise: 'Malaise / Lemah',
    conjunctivalSuffusion: 'Conjunctival Suffusion',
    calfPain: 'Nyeri Betis',
    jaundice: 'Jaundice / Terik (Ikterik)',
    coughBlood: 'Batuk dengan / tanpa Darah',
    hemorrhage: 'Manifestasi Pendarahan',
    anuriaAlogoria: 'Anuria-Alogoria',
    arrhythmia: 'Aritmia Jantung',
    renalFailure: 'Gagal Ginjal',
    leukocyte: 'Leukosit',
    plateletMin: 'Trombosit Terendah',
    bilirubin: 'Bilirubin',
    sgotSgptMax: 'SGOT/SGPT Tertinggi',
    chestXray: 'Foto Paru',
    creatinine: 'Creatinin',
};

export const LEPTO_SYMPTOM_ORDER = [
    'fever',
    'headache',
    'myalgia',
    'malaise',
    'conjunctivalSuffusion',
    'calfPain',
    'jaundice',
    'coughBlood',
    'hemorrhage',
    'anuriaAlogoria',
    'arrhythmia',
    'renalFailure',
    'leukocyte',
    'plateletMin',
    'bilirubin',
    'sgotSgptMax',
    'chestXray',
    'creatinine',
] as const;

export const LEPTO_SPECIMEN_TYPES = ['SERUM_DARAH', 'URINE'] as const;
export type LeptoSpecimenType = (typeof LEPTO_SPECIMEN_TYPES)[number];

export const LEPTO_SPECIMEN_LABEL: Record<LeptoSpecimenType, string> = {
    SERUM_DARAH: 'Serum Darah',
    URINE: 'Spesimen Urine',
};

export const LEPTO_HYGIENE_FREQUENCIES = [
    'YA',
    'KADANG_KADANG',
    'TIDAK_PERNAH',
] as const;
export type LeptoHygieneFrequency = (typeof LEPTO_HYGIENE_FREQUENCIES)[number];

export const LEPTO_HYGIENE_LABEL: Record<LeptoHygieneFrequency, string> = {
    YA: 'Ya',
    KADANG_KADANG: 'Kadang-kadang',
    TIDAK_PERNAH: 'Tidak Pernah',
};

export const LEPTO_DRAIN_CONDITIONS = ['BURUK', 'BAIK', 'TIDAK_ADA'] as const;
export type LeptoDrainCondition = (typeof LEPTO_DRAIN_CONDITIONS)[number];

export const LEPTO_DRAIN_LABEL: Record<LeptoDrainCondition, string> = {
    BURUK: 'Buruk — sering meluap, tergenang, ada tikus, jarak ke rumah < 2 meter',
    BAIK: 'Baik — air mengalir lancar, tidak meluap, tidak ada tikus, jarak ≥ 2 meter',
    TIDAK_ADA: 'Tidak ada',
};

export const LEPTO_WOUND_CARE = [
    'CLEANED_SEALED',
    'CLEANED_OPEN',
    'NOT_TREATED',
] as const;
export type LeptoWoundCare = (typeof LEPTO_WOUND_CARE)[number];

export const LEPTO_WOUND_CARE_LABEL: Record<LeptoWoundCare, string> = {
    CLEANED_SEALED: 'Dibersihkan dan ditutup luka dengan plester kedap air',
    CLEANED_OPEN: 'Dibersihkan dan tidak ditutup',
    NOT_TREATED: 'Tidak dirawat sama sekali',
};

export const LEPTO_RAW_FOOD_STORAGE = ['TERBUKA', 'TERTUTUP'] as const;
export type LeptoRawFoodStorage = (typeof LEPTO_RAW_FOOD_STORAGE)[number];

export const LEPTO_RAW_FOOD_STORAGE_LABEL: Record<LeptoRawFoodStorage, string> =
    {
        TERBUKA: 'Diletakkan di tempat terbuka',
        TERTUTUP: 'Diletakkan dalam keadaan tertutup',
    };

export const LEPTO_READY_FOOD_STORAGE = [
    'TABLE_UNCOVERED',
    'TABLE_COVERED',
    'CABINET_COVERED',
    'CABINET_UNCOVERED',
] as const;
export type LeptoReadyFoodStorage = (typeof LEPTO_READY_FOOD_STORAGE)[number];

export const LEPTO_READY_FOOD_STORAGE_LABEL: Record<
    LeptoReadyFoodStorage,
    string
> = {
    TABLE_UNCOVERED: 'Di atas meja tanpa ditutup',
    TABLE_COVERED: 'Di atas meja selalu ditutup',
    CABINET_COVERED: 'Di lemari dengan penutup',
    CABINET_UNCOVERED: 'Di lemari tanpa penutup',
};

export const LEPTO_YES_NO = ['YA', 'TIDAK'] as const;
export type LeptoYesNo = (typeof LEPTO_YES_NO)[number];

export const LEPTO_YES_NO_LABEL: Record<LeptoYesNo, string> = {
    YA: 'Ya',
    TIDAK: 'Tidak',
};

export const LEPTO_WEEKLY_STATUSES = [
    'DRAFT',
    'SUBMITTED',
    'VERIFIED',
    'REJECTED',
] as const;
export type LeptoWeeklyStatus = (typeof LEPTO_WEEKLY_STATUSES)[number];

export const LEPTO_WEEKLY_STATUS_LABEL: Record<LeptoWeeklyStatus, string> = {
    DRAFT: 'Draf',
    SUBMITTED: 'Terkirim',
    VERIFIED: 'Terverifikasi',
    REJECTED: 'Dikembalikan',
};

export const LEPTO_WEEKLY_STATUS_TONE: Record<LeptoWeeklyStatus, StatusTone> = {
    DRAFT: 'neutral',
    SUBMITTED: 'warn',
    VERIFIED: 'good',
    REJECTED: 'bad',
};

/** Status yang boleh dibuka pemilik institusi pelapor untuk diedit. */
export const LEPTO_EDITABLE_STATUSES: readonly LeptoReportStatus[] = [
    'DRAFT',
    'SUBMITTED',
    'PUSKESMAS_REJECTED',
    'REJECTED',
    'ASSIGNED',
    'ACCEPTED',
    'IN_FOLLOW_UP',
];

export function canEditOrDeleteLeptoReport(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    reportSourceInstitutionId: string | null;
    status: LeptoReportStatus;
}): boolean {
    if (params.actorRole === 'ADMIN' || params.actorRole === 'DINKES') {
        return true;
    }
    const owns =
        params.actorInstitutionId === params.reportInstitutionId ||
        params.actorInstitutionId === params.reportSourceInstitutionId;
    return owns && LEPTO_EDITABLE_STATUSES.includes(params.status);
}

/**
 * PE Leptospirosis hanya boleh diisi Puskesmas yang ditugaskan (petugas
 * zoonosis), atau Dinkes/Admin saat mendampingi. RS selalu read-only.
 */
export function canManageLeptoPe(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    assignedPuskesmasId: string | null;
    reportInstitutionId: string;
}): boolean {
    if (params.actorRole === 'ADMIN' || params.actorRole === 'DINKES') {
        return true;
    }
    if (params.actorRole === 'RUMAH_SAKIT') return false;
    const target = params.assignedPuskesmasId ?? params.reportInstitutionId;
    return Boolean(
        params.actorInstitutionId && params.actorInstitutionId === target,
    );
}

export function canVerifyLeptoReport(role: Role): boolean {
    return role === 'ADMIN' || role === 'DINKES';
}

export function isLeptoEditableStatus(
    status: string | null | undefined,
): boolean {
    return LEPTO_EDITABLE_STATUSES.includes(status as LeptoReportStatus);
}

export function leptoStatusLabel(status: string | null | undefined): string {
    if (!status) return '—';
    return LEPTO_STATUS_LABEL[status as LeptoReportStatus] ?? status;
}

export function leptoStatusTone(status: string | null | undefined): StatusTone {
    if (!status) return 'neutral';
    return LEPTO_STATUS_TONE[status as LeptoReportStatus] ?? 'neutral';
}

export function leptoCaseClassLabel(value: string | null | undefined): string {
    if (!value) return '—';
    return LEPTO_CASE_CLASS_LABEL[value as LeptoCaseClass] ?? value;
}

export function leptoOutcomeLabel(value: string | null | undefined): string {
    if (!value) return '—';
    return LEPTO_OUTCOME_LABEL[value as LeptoOutcome] ?? value;
}

export function leptoOccupationLabel(value: string | null | undefined): string {
    if (!value) return '—';
    return LEPTO_OCCUPATION_LABEL[value as LeptoOccupation] ?? value;
}

/**
 * Pure JS ISO week calculation in Asia/Jakarta (WIB, UTC+7). Safe for client,
 * server, and worker so all three agree on the calendar day and week number.
 */
export function currentWeekWib(date = new Date()): {
    year: number;
    weekNumber: number;
    today: string;
} {
    const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    const yyyy = wib.getUTCFullYear();
    const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(wib.getUTCDate()).padStart(2, '0');
    const today = `${yyyy}-${mm}-${dd}`;
    const d = new Date(
        Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()),
    );
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNumber = Math.ceil(
        ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
    );
    return { year: d.getUTCFullYear(), weekNumber, today };
}

/** ISO week immediately preceding `date` in WIB (used by Monday reminder). */
export function previousWeekWib(date = new Date()): {
    year: number;
    weekNumber: number;
} {
    const weekAgo = new Date(date.getTime() - 7 * 24 * 60 * 60 * 1000);
    const { year, weekNumber } = currentWeekWib(weekAgo);
    return { year, weekNumber };
}

/** Current calendar year in Asia/Jakarta (WIB). */
export function currentYearWib(date = new Date()): number {
    const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    return wib.getUTCFullYear();
}

export type LeptoManualNotifyTarget =
    | 'ROLE_MATRIX'
    | 'PUSKESMAS'
    | 'DINKES'
    | 'DINKES_LINSEK'
    | 'PUSKESMAS_AND_DINKES'
    | 'FASKES'
    | 'PATIENT'
    | 'CUSTOM_PHONE';

export type LeptoManualNotifyTargetOption = {
    value: LeptoManualNotifyTarget;
    label: string;
    description: string;
};

export function buildLeptoManualNotifyTargets(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    sourceFacilityName: string | null;
    puskesmasId: string | null;
    puskesmasName: string | null;
    hasPatientPhone: boolean;
    matrixActiveRoles?: readonly RoleProfile[];
}): LeptoManualNotifyTargetOption[] {
    const flags = resolveMatrixTargetFlags(params.matrixActiveRoles);
    const out: LeptoManualNotifyTargetOption[] = [];

    if (flags.hasAnyMatrix) {
        out.push({
            value: 'ROLE_MATRIX',
            label: 'Semua Sasaran Modul Leptospirosis (Matriks Hak Akses)',
            description:
                'Kirim otomatis ke seluruh role sasaran modul Leptospirosis yang aktif di Matriks Role & Hak Akses (Dinkes, Linsek, Puskesmas wilayah & Faskes pelapor).',
        });
    }

    if (params.puskesmasId && flags.hasPuskesmasRole) {
        out.push({
            value: 'PUSKESMAS',
            label: params.puskesmasName ?? 'Puskesmas Domisili',
            description:
                'Kirim WA & notifikasi ke petugas sasaran modul Leptospirosis di Puskesmas domisili',
        });
    }

    if (flags.hasCityRole) {
        out.push({
            value: 'DINKES',
            label: 'Dinas Kesehatan Kota',
            description:
                'Kirim WA & notifikasi ke role tingkat kota aktif modul Leptospirosis (Dinkes, Linsek & Super Admin)',
        });
    }

    if (flags.hasLinsek) {
        out.push({
            value: 'DINKES_LINSEK',
            label: 'Dinkes Linsek (Lintas Sektor)',
            description:
                'Kirim WA & notifikasi khusus ke akun Dinkes Linsek sesuai ceklis modul Leptospirosis di Matriks Role & Hak Akses.',
        });
    }

    if (params.puskesmasId && flags.hasPuskesmasRole && flags.hasCityRole) {
        out.push({
            value: 'PUSKESMAS_AND_DINKES',
            label: 'Puskesmas & Dinas Kesehatan',
            description:
                'Kirim WA & notifikasi ke Puskesmas domisili sekaligus Dinkes',
        });
    }

    if (
        params.actorRole !== 'RUMAH_SAKIT' &&
        params.reportInstitutionId &&
        params.reportInstitutionId !== params.actorInstitutionId &&
        flags.hasFacilityRole
    ) {
        out.push({
            value: 'FASKES',
            label: `Faskes Pelapor · ${params.sourceFacilityName ?? 'Pengirim'}`,
            description: 'Kirim WA & notifikasi ke fasilitas pengirim laporan',
        });
    }

    if (params.hasPatientPhone) {
        out.push({
            value: 'PATIENT',
            label: 'Nomor HP Pasien / Keluarga',
            description:
                'Push pesan WhatsApp tindak lanjut / edukasi ke pasien atau keluarga',
        });
    }

    out.push({
        value: 'CUSTOM_PHONE',
        label: 'Nomor WA Tujuan Manual',
        description:
            'Push pesan WhatsApp langsung ke nomor HP/WA tertentu (08xx / 628xx)',
    });

    return out;
}
