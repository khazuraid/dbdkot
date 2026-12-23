import type { RoleProfile } from '@/lib/permissions';
import type { Role } from '@/lib/roles';
import type { StatusTone } from './account-labels';
import { resolveMatrixTargetFlags } from './report-labels';

export const GHPR_STATUSES = [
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
export type GhprReportStatus = (typeof GHPR_STATUSES)[number];

export const GHPR_STATUS_LABEL: Record<GhprReportStatus, string> = {
    DRAFT: 'Draf',
    SUBMITTED: 'Terkirim',
    CROSS_BORDER_PENDING: 'Luar wilayah (Disposisi Dinkes)',
    ARCHIVED_CROSS_BORDER: 'Diteruskan ke Dinkes Daerah',
    ASSIGNED: 'Menunggu respon Puskesmas',
    ACCEPTED: 'Diterima Puskesmas',
    PUSKESMAS_REJECTED: 'Ditolak Puskesmas',
    IN_FOLLOW_UP: 'VAR & Observasi Berjalan',
    FOLLOW_UP_COMPLETED: 'Tindak Lanjut Selesai',
    VERIFIED: 'Terverifikasi Dinkes',
    CLOSED: 'Tuntas & Arsip',
    REJECTED: 'Ditolak',
};

export const GHPR_STATUS_TONE: Record<GhprReportStatus, StatusTone> = {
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

export const GHPR_NEED_ACTION_STATUSES: Record<string, readonly GhprReportStatus[]> = {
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

export const GHPR_ANIMAL_TYPES = [
    'ANJING',
    'KUCING',
    'MONYET',
    'KELELAWAR',
    'MUSANG',
    'RUBAH',
    'LAINNYA',
] as const;
export type GhprAnimalType = (typeof GHPR_ANIMAL_TYPES)[number];

export const GHPR_ANIMAL_LABEL: Record<GhprAnimalType, string> = {
    ANJING: 'Anjing',
    KUCING: 'Kucing',
    MONYET: 'Monyet',
    KELELAWAR: 'Kelelawar',
    MUSANG: 'Musang',
    RUBAH: 'Rubah',
    LAINNYA: 'Lainnya',
};

export const GHPR_ANIMAL_OWNERSHIPS = ['PELIHARAAN', 'LIAR'] as const;
export type GhprAnimalOwnership = (typeof GHPR_ANIMAL_OWNERSHIPS)[number];

export const GHPR_ANIMAL_OWNERSHIP_LABEL: Record<GhprAnimalOwnership, string> = {
    PELIHARAAN: 'Peliharaan',
    LIAR: 'Liar',
};

export const GHPR_ANIMAL_CONDITIONS = [
    'HIDUP_SEHAT',
    'BERGEJALA_RABIES',
    'MATI',
    'DIBUNUH',
    'KABUR_HILANG',
] as const;
export type GhprAnimalCondition = (typeof GHPR_ANIMAL_CONDITIONS)[number];

export const GHPR_ANIMAL_CONDITION_LABEL: Record<GhprAnimalCondition, string> = {
    HIDUP_SEHAT: 'Hidup / Tampak Sehat',
    BERGEJALA_RABIES: 'Menunjukkan Gejala Rabies',
    MATI: 'Mati',
    DIBUNUH: 'Dibunuh',
    KABUR_HILANG: 'Kabur / Hilang',
};

export const GHPR_EXPOSURE_CATEGORIES = [
    'KATEGORI_1',
    'KATEGORI_2',
    'KATEGORI_3',
] as const;
export type GhprExposureCategory = (typeof GHPR_EXPOSURE_CATEGORIES)[number];

export const GHPR_EXPOSURE_LABEL: Record<GhprExposureCategory, string> = {
    KATEGORI_1: 'Kategori 1',
    KATEGORI_2: 'Kategori 2',
    KATEGORI_3: 'Kategori 3',
};

export const GHPR_EXPOSURE_DESC: Record<GhprExposureCategory, string> = {
    KATEGORI_1:
        'Menyentuh/memberi makan hewan, jilatan pada kulit utuh (tanpa luka).',
    KATEGORI_2:
        'Gigitan/cakaran superfisial tanpa perdarahan, atau jilatan pada kulit lecet.',
    KATEGORI_3:
        'Gigitan/cakaran transdermal (berdarah), multipel, mukosa, atau area risiko tinggi.',
};

export const GHPR_EXPOSURE_OPTION_KEYS = [
    'KATEGORI_1',
    'KATEGORI_2',
    'KATEGORI_3_NON_HIGH_RISK',
    'KATEGORI_3_HIGH_RISK',
] as const;
export type GhprExposureOptionKey =
    (typeof GHPR_EXPOSURE_OPTION_KEYS)[number];

export type GhprExposureOption = {
    key: GhprExposureOptionKey;
    label: string;
    description: string;
    exposureCategory: GhprExposureCategory;
    isHighRiskWound: boolean;
    tone: 'neutral' | 'warning' | 'danger';
};

export const GHPR_EXPOSURE_OPTIONS: readonly GhprExposureOption[] = [
    {
        key: 'KATEGORI_1',
        label: 'Kategori 1',
        description:
            'Menyentuh atau memberi makan hewan, jilatan pada kulit utuh (tanpa luka).',
        exposureCategory: 'KATEGORI_1',
        isHighRiskWound: false,
        tone: 'neutral',
    },
    {
        key: 'KATEGORI_2',
        label: 'Kategori 2',
        description:
            'Gigitan atau cakaran superfisial tanpa perdarahan, atau jilatan pada kulit lecet.',
        exposureCategory: 'KATEGORI_2',
        isHighRiskWound: false,
        tone: 'warning',
    },
    {
        key: 'KATEGORI_3_NON_HIGH_RISK',
        label: 'Kategori 3 Tidak Risiko Tinggi',
        description:
            'Gigitan atau cakaran transdermal (berdarah), luka multipel, atau paparan mukosa pada area non-risiko tinggi.',
        exposureCategory: 'KATEGORI_3',
        isHighRiskWound: false,
        tone: 'danger',
    },
    {
        key: 'KATEGORI_3_HIGH_RISK',
        label: 'Kategori 3 Risiko Tinggi',
        description:
            'Luka gigitan/cakaran berdarah atau paparan di area risiko tinggi (kepala, muka, leher, jari, atau genitalia).',
        exposureCategory: 'KATEGORI_3',
        isHighRiskWound: true,
        tone: 'danger',
    },
];

export function getGhprExposureOptionKey(
    exposureCategory: GhprExposureCategory,
    isHighRiskWound: boolean,
): GhprExposureOptionKey {
    if (exposureCategory === 'KATEGORI_1') return 'KATEGORI_1';
    if (exposureCategory === 'KATEGORI_2') return 'KATEGORI_2';
    return isHighRiskWound ? 'KATEGORI_3_HIGH_RISK' : 'KATEGORI_3_NON_HIGH_RISK';
}

export function formatGhprExposureLabel(
    exposureCategory: GhprExposureCategory | string,
    isHighRiskWound = false,
): string {
    if (exposureCategory === 'KATEGORI_1' || exposureCategory === 'Kategori 1') {
        return 'Kategori 1';
    }
    if (exposureCategory === 'KATEGORI_2' || exposureCategory === 'Kategori 2') {
        return 'Kategori 2';
    }
    if (exposureCategory === 'KATEGORI_3' || exposureCategory === 'Kategori 3') {
        return isHighRiskWound
            ? 'Kategori 3 Risiko Tinggi'
            : 'Kategori 3 Tidak Risiko Tinggi';
    }
    return exposureCategory;
}

export const HIGH_RISK_ANATOMY_TAGS = [
    'KEPALA_MUKA',
    'LEHER',
    'TANGAN_JARI',
    'KAKI_JARI',
    'GENITALIA',
] as const;

export const GHPR_ANATOMY_TAGS = [
    { key: 'KEPALA_MUKA', label: 'Kepala / Muka / Telinga', highRisk: true },
    { key: 'LEHER', label: 'Leher', highRisk: true },
    { key: 'TANGAN_JARI', label: 'Tangan / Jari Tangan', highRisk: true },
    { key: 'KAKI_JARI', label: 'Jari Kaki', highRisk: true },
    { key: 'GENITALIA', label: 'Genitalia', highRisk: true },
    { key: 'LENGAN_BAHU', label: 'Lengan / Bahu', highRisk: false },
    { key: 'BADAN_PUNGGUNG', label: 'Badan / Punggung', highRisk: false },
    { key: 'TUNGKAI_PAHA', label: 'Tungkai / Paha / Betis', highRisk: false },
] as const;

export function isAnatomyHighRisk(areas: string[]): boolean {
    const highRiskSet = new Set<string>(HIGH_RISK_ANATOMY_TAGS);
    return areas.some((a) => highRiskSet.has(a));
}

export const GHPR_VAR_REGIMENS = [
    'ZAGREB_211',
    'ESSEN_5',
    'ESSEN_4',
    'INTRADERMAL_222',
    'BOOSTER',
    'NONE',
    'CUSTOM',
] as const;
export type GhprVarRegimen = (typeof GHPR_VAR_REGIMENS)[number];

export const GHPR_VAR_REGIMEN_LABEL: Record<GhprVarRegimen, string> = {
    ZAGREB_211: 'Zagreb 2-1-1 (Standar Kemenkes RI: H0 [2×], H7, H21)',
    ESSEN_5: 'Essen 5 Dosis (H0, H3, H7, H14, H28)',
    ESSEN_4: 'Essen 4 Dosis (H0, H3, H7, H14)',
    INTRADERMAL_222: 'Intradermal 2-2-2 (H0, H3, H7 masing-masing 2 titik)',
    BOOSTER: 'Booster Gigitan Ulang (H0 / H3)',
    NONE: 'Tidak Diberikan VAR',
    CUSTOM: 'Jadwal Khusus',
};

export const GHPR_DOSE_DAY_LABELS = [
    'H0',
    'H3',
    'H7',
    'H14',
    'H21_28',
] as const;
export type GhprDoseDayLabel = (typeof GHPR_DOSE_DAY_LABELS)[number];

export const GHPR_DOSE_DAY_DISPLAY: Record<GhprDoseDayLabel, string> = {
    H0: 'Hari ke-0',
    H3: 'Hari ke-3',
    H7: 'Hari ke-7',
    H14: 'Hari ke-14',
    H21_28: 'Hari ke-(21-28)',
};

export const GHPR_DOSE_STATUSES = [
    'SCHEDULED',
    'COMPLETED',
    'STOPPED_HEALTHY_HPR',
    'MISSED',
    'NOT_REQUIRED',
] as const;
export type GhprDoseStatus = (typeof GHPR_DOSE_STATUSES)[number];

export const GHPR_DOSE_STATUS_LABEL: Record<GhprDoseStatus, string> = {
    SCHEDULED: 'Terjadwal',
    COMPLETED: 'Sudah Diberikan',
    STOPPED_HEALTHY_HPR: 'Dihentikan (HPR Sehat 14 Hari)',
    MISSED: 'Terlewat',
    NOT_REQUIRED: 'Tidak Diperlukan Regimen',
};

export const GHPR_OBSERVATION_RESULTS = [
    'NOT_STARTED',
    'OBSERVING',
    'HEALTHY_14D',
    'RABIES_SYMPTOMS',
    'DIED',
    'ESCAPED_LOST',
] as const;
export type GhprObservationResult = (typeof GHPR_OBSERVATION_RESULTS)[number];

export const GHPR_OBSERVATION_LABEL: Record<GhprObservationResult, string> = {
    NOT_STARTED: 'Belum Dimulai / HPR Tidak Ada',
    OBSERVING: 'Sedang Observasi (14 Hari)',
    HEALTHY_14D: 'Sehat s.d. Hari ke-14',
    RABIES_SYMPTOMS: 'Menunjukkan Gejala Rabies',
    DIED: 'HPR Mati Selama Observasi',
    ESCAPED_LOST: 'HPR Kabur / Hilang',
};

export const GHPR_COMPLETED_OBSERVATION_RESULTS = [
    'HEALTHY_14D',
    'RABIES_SYMPTOMS',
    'DIED',
    'ESCAPED_LOST',
] as const;

export function isGhprAnimalMonitoringCompleted(
    result: GhprObservationResult,
): boolean {
    return (
        result === 'HEALTHY_14D' ||
        result === 'RABIES_SYMPTOMS' ||
        result === 'DIED' ||
        result === 'ESCAPED_LOST'
    );
}

export const GHPR_OBSERVATION_TONE: Record<GhprObservationResult, StatusTone> = {
    NOT_STARTED: 'neutral',
    OBSERVING: 'warn',
    HEALTHY_14D: 'good',
    RABIES_SYMPTOMS: 'bad',
    DIED: 'bad',
    ESCAPED_LOST: 'warn',
};

export const GHPR_PATIENT_OUTCOMES = [
    'MONITORING',
    'RECOVERED_COMPLETED',
    'SUSPECT_LYSSA',
    'DIED_RABIES',
    'LOST_TO_FOLLOW_UP',
] as const;
export type GhprPatientOutcome = (typeof GHPR_PATIENT_OUTCOMES)[number];

export const GHPR_PATIENT_OUTCOME_LABEL: Record<GhprPatientOutcome, string> = {
    MONITORING: 'Dalam Pemantauan',
    RECOVERED_COMPLETED: 'Sembuh / Profilaksis Tuntas',
    SUSPECT_LYSSA: 'Suspek Lyssa (Gejala Rabies)',
    DIED_RABIES: 'Meninggal (Rabies/Lyssa)',
    LOST_TO_FOLLOW_UP: 'Putus Pemantauan (LTFU)',
};

export function getKemenkesAgeGroup(age: number): 'UNDER_15' | 'AGE_15_PLUS' {
    return age < 15 ? 'UNDER_15' : 'AGE_15_PLUS';
}

export type GhprClinicalGuidance = {
    recommendedHighRisk: boolean;
    canConsiderDeferral: boolean;
    varRecommendation: 'NONE' | 'BOOSTER' | 'FULL_VAR' | 'FULL_VAR_AND_SAR';
    sarIndicated: boolean;
    headline: string;
    rationale: string[];
};

/**
 * Kemenkes RI Buku Saku GHPR decision support (advisory, non-blocking).
 */
export function evaluateGhprClinicalGuidance(input: {
    exposureCategory: GhprExposureCategory;
    isHighRiskWound: boolean;
    woundBodyAreas: string[];
    deferralAnimalHealthyOwned: boolean;
    deferralObservable14d: boolean;
    prepStatus: 'BELUM_PERNAH' | 'PERNAH';
    pepStatus: 'BELUM_PERNAH' | 'PERNAH_LENGKAP' | 'PERNAH_2_DOSIS';
    previousExposureInterval?: string | null;
}): GhprClinicalGuidance {
    const anatomyHighRisk = isAnatomyHighRisk(input.woundBodyAreas);
    const recommendedHighRisk = input.isHighRiskWound || anatomyHighRisk;
    const bothDeferralMet =
        input.deferralAnimalHealthyOwned && input.deferralObservable14d;
    const rationale: string[] = [];

    if (anatomyHighRisk) {
        rationale.push(
            'Area luka termasuk zona risiko tinggi Kemenkes (kepala/muka/leher/jari/genitalia).',
        );
    }

    if (input.exposureCategory === 'KATEGORI_1') {
        rationale.push(
            'Kategori 1 (kulit utuh): tidak memerlukan VAR maupun SAR, cukup cuci bersih area pajanan.',
        );
        return {
            recommendedHighRisk,
            canConsiderDeferral: true,
            varRecommendation: 'NONE',
            sarIndicated: false,
            headline: 'Kategori 1 — Tidak perlu VAR / SAR',
            rationale,
        };
    }

    const hasCompletePrior =
        input.prepStatus === 'PERNAH' || input.pepStatus === 'PERNAH_LENGKAP';

    if (hasCompletePrior && input.previousExposureInterval === 'LESS_THAN_3M') {
        rationale.push(
            'Riwayat PrEP/PEP lengkap < 3 bulan lalu: antibodi masih protektif, cukup cuci & rawat luka (tanpa VAR/SAR).',
        );
        return {
            recommendedHighRisk,
            canConsiderDeferral: true,
            varRecommendation: 'NONE',
            sarIndicated: false,
            headline: 'Gigitan ulang < 3 bulan — Cuci luka saja (tanpa VAR/SAR)',
            rationale,
        };
    }

    if (
        hasCompletePrior &&
        input.previousExposureInterval === 'BETWEEN_3M_12M'
    ) {
        rationale.push(
            'Riwayat PrEP/PEP lengkap 3–12 bulan lalu: berikan dosis Booster VAR tanpa SAR.',
        );
        return {
            recommendedHighRisk,
            canConsiderDeferral: false,
            varRecommendation: 'BOOSTER',
            sarIndicated: false,
            headline: 'Gigitan ulang 3–12 bulan — Berikan Booster VAR (tanpa SAR)',
            rationale,
        };
    }

    if (
        hasCompletePrior &&
        input.previousExposureInterval === 'MORE_THAN_12M'
    ) {
        rationale.push(
            'Riwayat PrEP/PEP > 12 bulan lalu: ditatalaksana sebagai kasus gigitan baru sesuai kategori luka.',
        );
    }

    const canConsiderDeferral =
        bothDeferralMet &&
        input.exposureCategory === 'KATEGORI_2' &&
        !recommendedHighRisk;

    if (input.exposureCategory === 'KATEGORI_3' || recommendedHighRisk) {
        const isHighRiskCase =
            input.exposureCategory === 'KATEGORI_3'
                ? recommendedHighRisk
                : true;
        rationale.push(
            isHighRiskCase
                ? 'Kategori 3 Risiko Tinggi / Luka area berisiko tinggi: wajib segera berikan VAR H-0 + infiltrasi SAR (jangan tunda untuk observasi).'
                : 'Kategori 3 Tidak Risiko Tinggi (luka transdermal/mukosa): tetap wajib segera berikan VAR H-0 + SAR.',
        );
        return {
            recommendedHighRisk: isHighRiskCase,
            canConsiderDeferral: false,
            varRecommendation: 'FULL_VAR_AND_SAR',
            sarIndicated: true,
            headline: isHighRiskCase
                ? 'Kategori 3 Risiko Tinggi — Segera VAR + SAR'
                : 'Kategori 3 Tidak Risiko Tinggi — Segera VAR + SAR',
            rationale,
        };
    }

    if (canConsiderDeferral) {
        rationale.push(
            'Kedua syarat penundaan terpenuhi (HPR sehat berpemilik & terobservasi 14 hari oleh Dinas Peternakan): VAR dapat ditunda sambil observasi ketat, atau dihentikan jika HPR tetap sehat hari ke-14.',
        );
    } else {
        rationale.push(
            'Kategori 2 tanpa syarat observasi penuh: berikan VAR segera mulai Hari ke-0 (tanpa SAR).',
        );
    }

    return {
        recommendedHighRisk,
        canConsiderDeferral,
        varRecommendation: 'FULL_VAR',
        sarIndicated: false,
        headline: canConsiderDeferral
            ? 'Kategori 2 — Pertimbangkan Penundaan / Observasi HPR 14 Hari'
            : 'Kategori 2 — Berikan VAR mulai Hari ke-0',
        rationale,
    };
}

export type GeneratedVarSlot = {
    dayLabel: GhprDoseDayLabel;
    dayNumber: number;
    doseType: 'VAR' | 'BOOSTER';
    doseCount: number;
    scheduledDate: Date | null;
    status: 'SCHEDULED' | 'NOT_REQUIRED';
};

function addDays(base: Date, days: number): Date {
    return new Date(base.getTime() + days * 24 * 3600 * 1000);
}

/**
 * Generates the 5 canonical schedule slots matching the official form
 * (`Hari ke-0`, `Hari ke-3`, `Hari ke-7`, `Hari ke-14`, `Hari ke-(21-28)`).
 * Default regimen is Zagreb 2-1-1 (H0: 2 doses, H7: 1 dose, H21: 1 dose).
 */
export function generateVarScheduleSlots(
    day0Date: Date,
    regimen: GhprVarRegimen,
    varGiven: boolean,
    varActionType: 'VAR' | 'BOOSTER' | null = 'VAR',
): GeneratedVarSlot[] {
    const activeDayMap: Record<
        GhprVarRegimen,
        Partial<Record<GhprDoseDayLabel, { dayNumber: number; doseCount: number }>>
    > = {
        ZAGREB_211: {
            H0: { dayNumber: 0, doseCount: 2 },
            H7: { dayNumber: 7, doseCount: 1 },
            H21_28: { dayNumber: 21, doseCount: 1 },
        },
        ESSEN_5: {
            H0: { dayNumber: 0, doseCount: 1 },
            H3: { dayNumber: 3, doseCount: 1 },
            H7: { dayNumber: 7, doseCount: 1 },
            H14: { dayNumber: 14, doseCount: 1 },
            H21_28: { dayNumber: 28, doseCount: 1 },
        },
        ESSEN_4: {
            H0: { dayNumber: 0, doseCount: 1 },
            H3: { dayNumber: 3, doseCount: 1 },
            H7: { dayNumber: 7, doseCount: 1 },
            H14: { dayNumber: 14, doseCount: 1 },
        },
        INTRADERMAL_222: {
            H0: { dayNumber: 0, doseCount: 2 },
            H3: { dayNumber: 3, doseCount: 2 },
            H7: { dayNumber: 7, doseCount: 2 },
        },
        BOOSTER: {
            H0: { dayNumber: 0, doseCount: 1 },
            H3: { dayNumber: 3, doseCount: 1 },
        },
        NONE: {},
        CUSTOM: {
            H0: { dayNumber: 0, doseCount: 1 },
            H3: { dayNumber: 3, doseCount: 1 },
            H7: { dayNumber: 7, doseCount: 1 },
            H14: { dayNumber: 14, doseCount: 1 },
            H21_28: { dayNumber: 21, doseCount: 1 },
        },
    };

    const defaultDayNumbers: Record<GhprDoseDayLabel, number> = {
        H0: 0,
        H3: 3,
        H7: 7,
        H14: 14,
        H21_28: regimen === 'ESSEN_5' ? 28 : 21,
    };

    const activeMap = varGiven ? activeDayMap[regimen] : {};
    const resolvedDoseType: 'VAR' | 'BOOSTER' =
        regimen === 'BOOSTER' || varActionType === 'BOOSTER' ? 'BOOSTER' : 'VAR';

    return GHPR_DOSE_DAY_LABELS.map((dayLabel) => {
        const spec = activeMap[dayLabel];
        const dayNumber = spec?.dayNumber ?? defaultDayNumbers[dayLabel];
        return {
            dayLabel,
            dayNumber,
            doseType: resolvedDoseType,
            doseCount: spec?.doseCount ?? 1,
            scheduledDate: spec ? addDays(day0Date, dayNumber) : null,
            status: spec ? 'SCHEDULED' : 'NOT_REQUIRED',
        };
    });
}

export function canManageGhprReport(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    assignedPuskesmasId: string | null;
    rabiesCenterInstitutionId?: string | null;
}): boolean {
    if (params.actorRole === 'ADMIN' || params.actorRole === 'DINKES') {
        return true;
    }
    if (!params.actorInstitutionId) return false;
    return (
        params.actorInstitutionId === params.reportInstitutionId ||
        params.actorInstitutionId === params.assignedPuskesmasId ||
        params.actorInstitutionId === params.rabiesCenterInstitutionId
    );
}

export function canRecordGhprDose(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    assignedPuskesmasId: string | null;
    rabiesCenterInstitutionId?: string | null;
}): boolean {
    if (params.actorRole === 'ADMIN' || params.actorRole === 'DINKES') {
        return true;
    }
    if (!params.actorInstitutionId) return false;
    if (params.actorRole === 'PUSKESMAS') {
        return (
            params.actorInstitutionId === params.assignedPuskesmasId ||
            params.actorInstitutionId === params.rabiesCenterInstitutionId ||
            params.actorInstitutionId === params.reportInstitutionId
        );
    }
    if (params.actorRole === 'RUMAH_SAKIT') {
        return (
            params.actorInstitutionId === params.reportInstitutionId ||
            params.actorInstitutionId === params.rabiesCenterInstitutionId
        );
    }
    return false;
}

export function canVerifyGhprReport(role: Role): boolean {
    return role === 'ADMIN' || role === 'DINKES';
}

export function canReferGhprRabiesCenter(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    assignedPuskesmasId: string | null;
    rabiesCenterInstitutionId?: string | null;
    status: GhprReportStatus;
}): boolean {
    if (params.actorRole === 'ADMIN' || params.actorRole === 'DINKES') {
        return true;
    }
    if (
        params.status === 'DRAFT' ||
        params.status === 'CLOSED' ||
        params.status === 'ARCHIVED_CROSS_BORDER' ||
        params.status === 'REJECTED'
    ) {
        return false;
    }
    return canManageGhprReport({
        actorRole: params.actorRole,
        actorInstitutionId: params.actorInstitutionId,
        reportInstitutionId: params.reportInstitutionId,
        assignedPuskesmasId: params.assignedPuskesmasId,
        rabiesCenterInstitutionId: params.rabiesCenterInstitutionId,
    });
}

const EDITABLE_GHPR_FACILITY_STATUSES = new Set<GhprReportStatus>([
    'DRAFT',
    'SUBMITTED',
    'ASSIGNED',
    'CROSS_BORDER_PENDING',
    'PUSKESMAS_REJECTED',
    'REJECTED',
]);

export function canEditOrDeleteGhprReport(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    status: GhprReportStatus;
}): boolean {
    if (params.actorRole === 'ADMIN' || params.actorRole === 'DINKES') {
        return true;
    }
    if (
        !params.actorInstitutionId ||
        params.actorInstitutionId !== params.reportInstitutionId
    ) {
        return false;
    }
    return EDITABLE_GHPR_FACILITY_STATUSES.has(params.status);
}

export type GhprManualNotifyTarget =
    | 'ROLE_MATRIX'
    | 'PUSKESMAS'
    | 'RABIES_CENTER'
    | 'DINKES'
    | 'DINKES_LINSEK'
    | 'DKPPP'
    | 'PUSKESMAS_AND_DINKES'
    | 'FASKES'
    | 'PATIENT'
    | 'CUSTOM_PHONE';

export type GhprManualNotifyTargetOption = {
    value: GhprManualNotifyTarget;
    label: string;
    description: string;
};

export function buildGhprManualNotifyTargets(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    sourceFacilityName: string | null;
    puskesmasId: string | null;
    puskesmasName: string | null;
    rabiesCenterId: string | null;
    rabiesCenterName: string | null;
    hasPatientPhone: boolean;
    matrixActiveRoles?: readonly RoleProfile[];
}): GhprManualNotifyTargetOption[] {
    const flags = resolveMatrixTargetFlags(params.matrixActiveRoles, {
        isGhpr: true,
    });
    const out: GhprManualNotifyTargetOption[] = [];

    if (flags.hasAnyMatrix) {
        out.push({
            value: 'ROLE_MATRIX',
            label: 'Semua Sasaran Modul GHPR (Matriks Hak Akses)',
            description:
                'Kirim otomatis ke seluruh role sasaran modul GHPR yang aktif di Matriks Role & Hak Akses (Dinkes, Linsek, DKPPP, Puskesmas, Rabies Center & Faskes pelapor).',
        });
    }

    if (params.puskesmasId && flags.hasPuskesmasRole) {
        out.push({
            value: 'PUSKESMAS',
            label: params.puskesmasName ?? 'Puskesmas Domisili',
            description: 'Kirim WA & notifikasi ke petugas Zoonosis Puskesmas domisili',
        });
    }

    if (
        params.rabiesCenterId &&
        params.rabiesCenterId !== params.puskesmasId &&
        flags.hasFacilityRole
    ) {
        out.push({
            value: 'RABIES_CENTER',
            label: `Rabies Center · ${params.rabiesCenterName ?? 'Rujukan'}`,
            description: 'Kirim WA & notifikasi ke faskes Rabies Center rujukan',
        });
    }

    if (flags.hasCityRole) {
        out.push({
            value: 'DINKES',
            label: 'Dinas Kesehatan Kota',
            description:
                'Kirim WA & notifikasi ke role tingkat kota aktif modul GHPR (Dinkes, Linsek, DKPPP & Super Admin)',
        });
    }

    if (flags.hasLinsek) {
        out.push({
            value: 'DINKES_LINSEK',
            label: 'Dinkes Linsek (Lintas Sektor)',
            description:
                'Kirim WA & notifikasi khusus ke akun Dinkes Linsek sesuai ceklis modul GHPR di Matriks Role & Hak Akses.',
        });
    }

    if (flags.hasDkppp) {
        out.push({
            value: 'DKPPP',
            label: 'DKPPP (Keswan)',
            description:
                'Kirim WA & notifikasi khusus ke akun DKPPP untuk pemantauan hewan HPR (sesuai Matriks Role & Hak Akses).',
        });
    }

    if (params.puskesmasId && flags.hasPuskesmasRole && flags.hasCityRole) {
        out.push({
            value: 'PUSKESMAS_AND_DINKES',
            label: 'Puskesmas & Dinas Kesehatan',
            description: 'Kirim WA & notifikasi ke Puskesmas domisili sekaligus Dinkes',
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
            description: 'Push pesan WhatsApp pengingat jadwal VAR / informasi kasus ke pasien',
        });
    }

    out.push({
        value: 'CUSTOM_PHONE',
        label: 'Nomor WA Tujuan Manual',
        description: 'Push pesan WhatsApp langsung ke nomor HP/WA tertentu (08xx / 628xx)',
    });

    return out;
}
