import type { RoleProfile } from '@/lib/permissions';
import type { Role } from '@/lib/roles';
import type { StatusTone } from './account-labels';
import { resolveMatrixTargetFlags } from './report-labels';

export const PAGHBTB_STATUSES = [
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
export type PaghbtbReportStatus = (typeof PAGHBTB_STATUSES)[number];

export const PAGHBTB_STATUS_LABEL: Record<PaghbtbReportStatus, string> = {
    DRAFT: 'Draf',
    SUBMITTED: 'Terkirim',
    CROSS_BORDER_PENDING: 'Luar wilayah (Disposisi Dinkes)',
    ARCHIVED_CROSS_BORDER: 'Diteruskan ke Dinkes Daerah',
    ASSIGNED: 'Menunggu respon Puskesmas',
    ACCEPTED: 'Diterima Puskesmas',
    PUSKESMAS_REJECTED: 'Ditolak Puskesmas',
    IN_FOLLOW_UP: 'Pemantauan DPJP / Wilayah',
    FOLLOW_UP_COMPLETED: 'Tindak Lanjut Selesai',
    VERIFIED: 'Terverifikasi Dinkes',
    CLOSED: 'Tuntas & Arsip',
    REJECTED: 'Ditolak',
};

export const PAGHBTB_STATUS_TONE: Record<PaghbtbReportStatus, StatusTone> = {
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

export const PAGHBTB_NEED_ACTION_STATUSES: Record<
    string,
    readonly PaghbtbReportStatus[]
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

export const PAGHBTB_AGENT_CATEGORIES = [
    'HEWAN_BERBISA',
    'TUMBUHAN_JAMUR_BERACUN',
] as const;
export type PaghbtbAgentCategory = (typeof PAGHBTB_AGENT_CATEGORIES)[number];

export const PAGHBTB_AGENT_CATEGORY_LABEL: Record<
    PaghbtbAgentCategory,
    string
> = {
    HEWAN_BERBISA: 'Hewan Berbisa',
    TUMBUHAN_JAMUR_BERACUN: 'Tumbuhan / Jamur Beracun',
};

export const PAGHBTB_AGENT_TYPES = [
    'ULAR_KOBRA',
    'ULAR_WELANG',
    'ULAR_TANAH',
    'ULAR_VIPER_HIJAU',
    'ULAR_LAUT',
    'ULAR_TIDAK_DIKENAL',
    'KALAJENGKING',
    'TAWON_LEBAH',
    'KELABANG',
    'LABA_LABA',
    'UBUR_UBUR_IKAN',
    'HEWAN_LAINNYA',
    'JAMUR_BERACUN',
    'TUMBUHAN_BERACUN',
] as const;
export type PaghbtbAgentType = (typeof PAGHBTB_AGENT_TYPES)[number];

export const PAGHBTB_AGENT_META: Record<
    PaghbtbAgentType,
    { label: string; category: PaghbtbAgentCategory; isSnake: boolean }
> = {
    ULAR_KOBRA: {
        label: 'Ular Kobra / Sendok (Naja sputatrix)',
        category: 'HEWAN_BERBISA',
        isSnake: true,
    },
    ULAR_WELANG: {
        label: 'Ular Welang / Weling (Bungarus sp.)',
        category: 'HEWAN_BERBISA',
        isSnake: true,
    },
    ULAR_TANAH: {
        label: 'Ular Tanah (Calloselasma rhodostoma)',
        category: 'HEWAN_BERBISA',
        isSnake: true,
    },
    ULAR_VIPER_HIJAU: {
        label: 'Ular Viper Pohon / Hijau (Trimeresurus)',
        category: 'HEWAN_BERBISA',
        isSnake: true,
    },
    ULAR_LAUT: {
        label: 'Ular Laut Berbisa',
        category: 'HEWAN_BERBISA',
        isSnake: true,
    },
    ULAR_TIDAK_DIKENAL: {
        label: 'Ular (Jenis Tidak Diketahui)',
        category: 'HEWAN_BERBISA',
        isSnake: true,
    },
    KALAJENGKING: {
        label: 'Kalajengking',
        category: 'HEWAN_BERBISA',
        isSnake: false,
    },
    TAWON_LEBAH: {
        label: 'Tawon / Lebah (Vespa / Apis)',
        category: 'HEWAN_BERBISA',
        isSnake: false,
    },
    KELABANG: {
        label: 'Kelabang / Lipan',
        category: 'HEWAN_BERBISA',
        isSnake: false,
    },
    LABA_LABA: {
        label: 'Laba-laba Berbisa',
        category: 'HEWAN_BERBISA',
        isSnake: false,
    },
    UBUR_UBUR_IKAN: {
        label: 'Ubur-ubur / Ikan Berbisa (Ikan Sembilang/Lepu)',
        category: 'HEWAN_BERBISA',
        isSnake: false,
    },
    HEWAN_LAINNYA: {
        label: 'Hewan Berbisa Lainnya',
        category: 'HEWAN_BERBISA',
        isSnake: false,
    },
    JAMUR_BERACUN: {
        label: 'Jamur Beracun',
        category: 'TUMBUHAN_JAMUR_BERACUN',
        isSnake: false,
    },
    TUMBUHAN_BERACUN: {
        label: 'Tumbuhan / Biji Beracun (Kecubung, Gadung, dll.)',
        category: 'TUMBUHAN_JAMUR_BERACUN',
        isSnake: false,
    },
};

export function getPaghbtbAgentLabel(agentType: string): string {
    return (
        PAGHBTB_AGENT_META[agentType as PaghbtbAgentType]?.label ?? agentType
    );
}

export const PAGHBTB_EXPOSURE_MECHANISMS = [
    'GIGITAN',
    'SENGATAN',
    'SEMBURAN_BISA',
    'TERTELAN_KONSUMSI',
    'KONTAK_KULIT_MUKOSA',
    'LAINNYA',
] as const;
export type PaghbtbExposureMechanism =
    (typeof PAGHBTB_EXPOSURE_MECHANISMS)[number];

export const PAGHBTB_MECHANISM_LABEL: Record<PaghbtbExposureMechanism, string> =
    {
        GIGITAN: 'Gigitan',
        SENGATAN: 'Sengatan',
        SEMBURAN_BISA: 'Semburan Bisa (Spitting)',
        TERTELAN_KONSUMSI: 'Tertelan / Konsumsi',
        KONTAK_KULIT_MUKOSA: 'Kontak Kulit / Mukosa',
        LAINNYA: 'Lainnya',
    };

export const PAGHBTB_BODY_AREA_TAGS = [
    { key: 'KEPALA_MUKA', label: 'Kepala / Muka' },
    { key: 'LEHER', label: 'Leher' },
    { key: 'MATA', label: 'Mata (Semburan Bisa)' },
    { key: 'TANGAN_LENGAN', label: 'Tangan / Jari / Lengan' },
    { key: 'BADAN', label: 'Badan / Punggung' },
    { key: 'KAKI_TUNGKAI', label: 'Kaki / Jari Kaki / Tungkai' },
    { key: 'SALURAN_CERNA_SISTEMIK', label: 'Saluran Cerna / Sistemik' },
] as const;

export const PAGHBTB_ENVENOMATION_GRADES = [
    'TANPA_ENVENOMASI',
    'LOKAL',
    'SISTEMIK_HEMATOTOKSIK',
    'SISTEMIK_NEUROTOKSIK',
    'KARDIOVASKULAR_RENAL',
    'KERACUNAN_TUMBUHAN_JAMUR',
] as const;
export type PaghbtbEnvenomationGrade =
    (typeof PAGHBTB_ENVENOMATION_GRADES)[number];

export const PAGHBTB_ENVENOMATION_LABEL: Record<
    PaghbtbEnvenomationGrade,
    string
> = {
    TANPA_ENVENOMASI: 'Tanpa Envenomasi (Dry Bite / Asimtomatik)',
    LOKAL: 'Envenomasi Lokal (Nyeri, Bengkak, Bula/Nekrosis)',
    SISTEMIK_HEMATOTOKSIK: 'Sistemik Hematotoksik (Perdarahan / Koagulopati)',
    SISTEMIK_NEUROTOKSIK: 'Sistemik Neurotoksik (Ptosis / Paralisis / Napas)',
    KARDIOVASKULAR_RENAL: 'Kardiovaskular / Gagal Ginjal Akut (Syok/AKI)',
    KERACUNAN_TUMBUHAN_JAMUR: 'Keracunan Tumbuhan / Jamur',
};

export const PAGHBTB_SYMPTOM_TAGS = [
    {
        key: 'FANG_MARKS',
        label: 'Tanda bekas taring / sengatan',
        severe: false,
    },
    {
        key: 'BENGKAK_NYERI_LOKAL',
        label: 'Nyeri & bengkak lokal ringan–sedang',
        severe: false,
    },
    {
        key: 'BENGKAK_LUAS',
        label: 'Bengkak luas (> 2 sendi / > ½ ekstremitas)',
        severe: true,
    },
    {
        key: 'BULA_NEKROSIS',
        label: 'Lepuh (bula), ekimosis, atau nekrosis',
        severe: true,
    },
    {
        key: 'PERDARAHAN_SPONTAN',
        label: 'Perdarahan spontan / 20WBCT memanjang',
        severe: true,
    },
    {
        key: 'PTOSIS_OFTALMOPLEGI',
        label: 'Ptosis / pandangan ganda / disfagia (Neurotoksik)',
        severe: true,
    },
    {
        key: 'GANGGUAN_NAPAS',
        label: 'Sesak / kelumpuhan otot pernapasan',
        severe: true,
    },
    {
        key: 'SYOK_HIPOTENSI',
        label: 'Hipotensi / syok / aritmia',
        severe: true,
    },
    {
        key: 'OLIGURIA_AKI',
        label: 'Oliguria / anuria (Gagal ginjal akut)',
        severe: true,
    },
    {
        key: 'GI_KERACUNAN',
        label: 'Mual, muntah, nyeri perut, diare',
        severe: false,
    },
    {
        key: 'NEURO_KERACUNAN',
        label: 'Halusinasi, kejang, atau penurunan kesadaran',
        severe: true,
    },
] as const;

export const PAGHBTB_FIRST_AID_TAGS = [
    { key: 'IMOBILISASI_BIDAI', label: 'Imobilisasi & pemasangan bidai' },
    { key: 'OBSERVASI_20WBCT', label: 'Uji pembekuan darah 20 menit (20WBCT)' },
    { key: 'INFUS_CAIRAN', label: 'Akses IV & resusitasi cairan' },
    { key: 'CUCI_RAWAT_LUKA', label: 'Pembersihan & perawatan luka' },
    { key: 'ANALGETIK_TETANUS', label: 'Analgetik & profilaksis tetanus' },
    { key: 'IRIGASI_MATA', label: 'Irigasi mata air mengalir (semburan bisa)' },
    { key: 'DEKONTAMINASI_GI', label: 'Dekontaminasi GI / arang aktif' },
] as const;

export const PAGHBTB_CARE_PLANS = [
    'RAWAT_JALAN',
    'RAWAT_INAP',
    'APS',
    'RUJUK',
    'OBSERVASI_IGD',
] as const;
export type PaghbtbCarePlan = (typeof PAGHBTB_CARE_PLANS)[number];

export const PAGHBTB_CARE_PLAN_LABEL: Record<PaghbtbCarePlan, string> = {
    RAWAT_JALAN: 'Rawat Jalan',
    RAWAT_INAP: 'Rawat Inap',
    APS: 'Pulang Atas Permintaan Sendiri (APS)',
    RUJUK: 'Dirujuk ke Faskes Lanjutan',
    OBSERVASI_IGD: 'Observasi IGD',
};

export const PAGHBTB_ANTIVENOM_TYPES = [
    'SABU_POLIVALEN',
    'ANTIVENOM_LAINNYA',
] as const;
export type PaghbtbAntivenomType = (typeof PAGHBTB_ANTIVENOM_TYPES)[number];

export const PAGHBTB_ANTIVENOM_LABEL: Record<PaghbtbAntivenomType, string> = {
    SABU_POLIVALEN: 'SABU Polivalen (Bio Farma)',
    ANTIVENOM_LAINNYA: 'Antivenom Spesifik / Lainnya',
};

export const PAGHBTB_OUTCOMES = [
    'MASIH_DIRAWAT',
    'SEMBUH',
    'DIRUJUK',
    'APS',
    'CACAT_DISABILITAS',
    'MENINGGAL',
] as const;
export type PaghbtbOutcome = (typeof PAGHBTB_OUTCOMES)[number];

export const PAGHBTB_OUTCOME_LABEL: Record<PaghbtbOutcome, string> = {
    MASIH_DIRAWAT: 'Masih Dirawat / Pemantauan',
    SEMBUH: 'Sembuh',
    DIRUJUK: 'Dirujuk',
    APS: 'Pulang APS',
    CACAT_DISABILITAS: 'Sembuh dengan Cacat / Disabilitas',
    MENINGGAL: 'Meninggal Dunia',
};

export type PaghbtbClinicalGuidance = {
    sabuIndicated: boolean;
    isSevere: boolean;
    headline: string;
    rationale: string[];
};

const SEVERE_SYMPTOM_KEYS = new Set<string>(
    PAGHBTB_SYMPTOM_TAGS.filter((t) => t.severe).map((t) => t.key),
);

/**
 * Kemenkes RI Pedoman PAGHBTB clinical decision support (advisory, non-blocking).
 */
export function evaluatePaghbtbClinicalGuidance(input: {
    agentCategory: PaghbtbAgentCategory;
    agentType: string;
    envenomationGrade: PaghbtbEnvenomationGrade;
    symptomTags: string[];
}): PaghbtbClinicalGuidance {
    const isSnake = Boolean(
        PAGHBTB_AGENT_META[input.agentType as PaghbtbAgentType]?.isSnake,
    );
    const hasSevereTag = input.symptomTags.some((t) =>
        SEVERE_SYMPTOM_KEYS.has(t),
    );
    const isSystemicOrSevere =
        input.envenomationGrade === 'SISTEMIK_HEMATOTOKSIK' ||
        input.envenomationGrade === 'SISTEMIK_NEUROTOKSIK' ||
        input.envenomationGrade === 'KARDIOVASKULAR_RENAL' ||
        hasSevereTag;

    const sabuIndicated =
        isSnake &&
        (isSystemicOrSevere ||
            input.symptomTags.includes('BENGKAK_LUAS') ||
            input.symptomTags.includes('PERDARAHAN_SPONTAN') ||
            input.symptomTags.includes('PTOSIS_OFTALMOPLEGI') ||
            input.symptomTags.includes('GANGGUAN_NAPAS') ||
            input.symptomTags.includes('SYOK_HIPOTENSI') ||
            input.symptomTags.includes('OLIGURIA_AKI'));

    const rationale: string[] = [];

    if (input.agentCategory === 'TUMBUHAN_JAMUR_BERACUN') {
        rationale.push(
            'Keracunan tumbuhan/jamur tidak memerlukan SABU; prioritaskan stabilisasi jalan napas, cairan, dan dekontaminasi saluran cerna sesuai indikasi DPJP.',
        );
        return {
            sabuIndicated: false,
            isSevere: isSystemicOrSevere,
            headline: isSystemicOrSevere
                ? 'Keracunan Tumbuhan/Jamur Berat — Rawat Inap & Monitoring Ketat'
                : 'Keracunan Tumbuhan/Jamur — Tatalaksana Simtomatik & Observasi',
            rationale,
        };
    }

    if (sabuIndicated) {
        rationale.push(
            'Indikasi SABU Polivalen (Kemenkes RI): berikan 2 vial SABU (10 ml/vial) dalam 100–250 ml NaCl 0,9% atau D5% secara drip IV 30–60 menit (dosis anak = dewasa).',
        );
        rationale.push(
            'Evaluasi ulang 6–8 jam (atau 24 jam bila koagulopati menetap); siapkan pengulangan 2 vial dan pantau reaksi anafilaksis.',
        );
        return {
            sabuIndicated: true,
            isSevere: true,
            headline: 'Indikasi Anti Venom (SABU) — Evaluasi & Pantau Ketat',
            rationale,
        };
    }

    if (input.envenomationGrade === 'TANPA_ENVENOMASI') {
        rationale.push(
            'Tanpa tanda envenomasi (dry bite): tidak perlu SABU. Lakukan observasi minimal 24 jam (termasuk 20WBCT berkala) untuk memastikan tidak ada gejala lambat.',
        );
        return {
            sabuIndicated: false,
            isSevere: false,
            headline: 'Tanpa Envenomasi — Observasi Klinis & 20WBCT',
            rationale,
        };
    }

    rationale.push(
        'Imobilisasi bagian tubuh yang terkena (bidai); JANGAN menyayat luka, menghisap bisa, menempelkan ramuan, atau memasang tourniquet keras.',
    );
    return {
        sabuIndicated: false,
        isSevere: hasSevereTag,
        headline: hasSevereTag
            ? 'Gejala Lokal Berat — Pantau Progresivitas & Pertimbangkan SABU'
            : 'Envenomasi Lokal / Sengatan — Rawat Luka & Observasi',
        rationale,
    };
}

export function canManagePaghbtbReport(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    assignedPuskesmasId: string | null;
}): boolean {
    if (params.actorRole === 'ADMIN' || params.actorRole === 'DINKES') {
        return true;
    }
    if (!params.actorInstitutionId) return false;
    return (
        params.actorInstitutionId === params.reportInstitutionId ||
        params.actorInstitutionId === params.assignedPuskesmasId
    );
}

export function canVerifyPaghbtbReport(role: Role): boolean {
    return role === 'ADMIN' || role === 'DINKES';
}

const EDITABLE_PAGHBTB_FACILITY_STATUSES = new Set<PaghbtbReportStatus>([
    'DRAFT',
    'SUBMITTED',
    'ASSIGNED',
    'CROSS_BORDER_PENDING',
    'PUSKESMAS_REJECTED',
    'REJECTED',
]);

export function canEditOrDeletePaghbtbReport(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    status: PaghbtbReportStatus;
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
    return EDITABLE_PAGHBTB_FACILITY_STATUSES.has(params.status);
}

export type PaghbtbManualNotifyTarget =
    | 'ROLE_MATRIX'
    | 'PUSKESMAS'
    | 'DINKES'
    | 'DINKES_LINSEK'
    | 'PUSKESMAS_AND_DINKES'
    | 'FASKES'
    | 'PATIENT'
    | 'CUSTOM_PHONE';

export type PaghbtbManualNotifyTargetOption = {
    value: PaghbtbManualNotifyTarget;
    label: string;
    description: string;
};

export function buildPaghbtbManualNotifyTargets(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    sourceFacilityName: string | null;
    puskesmasId: string | null;
    puskesmasName: string | null;
    hasPatientPhone: boolean;
    matrixActiveRoles?: readonly RoleProfile[];
}): PaghbtbManualNotifyTargetOption[] {
    const flags = resolveMatrixTargetFlags(params.matrixActiveRoles);
    const out: PaghbtbManualNotifyTargetOption[] = [];

    if (flags.hasAnyMatrix) {
        out.push({
            value: 'ROLE_MATRIX',
            label: 'Semua Sasaran Modul PAGHBTB (Matriks Hak Akses)',
            description:
                'Kirim otomatis ke seluruh role sasaran modul PAGHBTB yang aktif di Matriks Role & Hak Akses (Dinkes, Linsek, Puskesmas wilayah & Faskes pelapor).',
        });
    }

    if (params.puskesmasId && flags.hasPuskesmasRole) {
        out.push({
            value: 'PUSKESMAS',
            label: params.puskesmasName ?? 'Puskesmas Domisili',
            description:
                'Kirim WA & notifikasi ke petugas Zoonosis Puskesmas domisili',
        });
    }

    if (flags.hasCityRole) {
        out.push({
            value: 'DINKES',
            label: 'Dinas Kesehatan Kota',
            description:
                'Kirim WA & notifikasi ke role tingkat kota aktif modul PAGHBTB (Dinkes, Linsek & Super Admin)',
        });
    }

    if (flags.hasLinsek) {
        out.push({
            value: 'DINKES_LINSEK',
            label: 'Dinkes Linsek (Lintas Sektor)',
            description:
                'Kirim WA & notifikasi khusus ke akun Dinkes Linsek sesuai ceklis modul PAGHBTB di Matriks Role & Hak Akses.',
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
            description: 'Push pesan WhatsApp pemantauan ke pasien/keluarga',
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
