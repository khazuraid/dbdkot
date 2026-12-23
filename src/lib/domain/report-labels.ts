/**
 * The display half of a report row: the labels and the shape of what a list
 * screen renders. It is deliberately separate from `domain/reports.ts`, which
 * imports the database — a client component that reaches for a label must not
 * pull a Postgres driver into the browser bundle with it.
 *
 * `STATUSES` here is the source of truth for the status values; the enum in
 * `db/schema.ts` declares the same ones. Nothing here imports from `@/db`,
 * so this file stays safe on both sides of the boundary.
 */

import type { RoleProfile } from '@/lib/permissions';
import type { Role } from '@/lib/roles';
import type { StatusTone } from './account-labels';

export const STATUSES = [
    'DRAFT',
    'SUBMITTED',
    'CROSS_BORDER_PENDING',
    'ARCHIVED_CROSS_BORDER',
    'ASSIGNED',
    'ASSIGNED_ACCEPTED',
    'PUSKESMAS_REJECTED',
    'PE_IN_PROGRESS',
    'PE_COMPLETED',
    'VERIFIED',
    'FOGGING_REQUIRED',
    'SIKLUS_1_DONE',
    'SIKLUS_2_SCHEDULED',
    'SIKLUS_2_DONE',
    'CLOSED',
    'REJECTED',
] as const;

export type ReportStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<ReportStatus, string> = {
    DRAFT: 'Draf',
    SUBMITTED: 'Terkirim',
    CROSS_BORDER_PENDING: 'Luar wilayah (Disposisi Dinkes)',
    ARCHIVED_CROSS_BORDER: 'Diteruskan ke Dinkes Daerah',
    ASSIGNED: 'Menunggu respon Puskesmas',
    ASSIGNED_ACCEPTED: 'Diterima Puskesmas',
    PUSKESMAS_REJECTED: 'Ditolak Puskesmas',
    PE_IN_PROGRESS: 'PE sedang berlangsung',
    PE_COMPLETED: 'PE selesai',
    VERIFIED: 'Terverifikasi Dinkes',
    FOGGING_REQUIRED: 'Wajib Fogging Fokus',
    SIKLUS_1_DONE: 'Fogging Siklus 1 selesai',
    SIKLUS_2_SCHEDULED: 'Fogging Siklus 2 terjadwal',
    SIKLUS_2_DONE: 'Fogging Siklus 2 selesai',
    CLOSED: 'Tuntas & Arsip',
    REJECTED: 'Ditolak',
};

export const STATUS_TONE: Record<ReportStatus, StatusTone> = {
    DRAFT: 'neutral',
    SUBMITTED: 'neutral',
    CROSS_BORDER_PENDING: 'warn',
    ARCHIVED_CROSS_BORDER: 'neutral',
    ASSIGNED: 'warn',
    ASSIGNED_ACCEPTED: 'warn',
    PUSKESMAS_REJECTED: 'bad',
    PE_IN_PROGRESS: 'warn',
    PE_COMPLETED: 'warn',
    VERIFIED: 'good',
    FOGGING_REQUIRED: 'bad',
    SIKLUS_1_DONE: 'warn',
    SIKLUS_2_SCHEDULED: 'warn',
    SIKLUS_2_DONE: 'good',
    CLOSED: 'good',
    REJECTED: 'bad',
};

export const CASE_TYPE_LABEL: Record<string, string> = {
    DENGUE: 'DBD',
    SUSPECTED_DENGUE: 'DD',
    DHF: 'DBD',
    DSS: 'DSS',
};

/**
 * Single source of truth for which report statuses require action from each
 * role. Shared between `reportCounts()`, the dashboard, and `/laporan/perlu-action`
 * so the badge count, KPI card, and action queue can never disagree.
 */
export const NEED_ACTION_STATUSES: Record<string, readonly ReportStatus[]> = {
    RUMAH_SAKIT: ['PUSKESMAS_REJECTED', 'REJECTED'],
    PUSKESMAS: [
        'ASSIGNED',
        'ASSIGNED_ACCEPTED',
        'PE_IN_PROGRESS',
        'REJECTED',
        'FOGGING_REQUIRED',
        'SIKLUS_1_DONE',
        'SIKLUS_2_SCHEDULED',
    ],
    DINKES: [
        'SUBMITTED',
        'CROSS_BORDER_PENDING',
        'PUSKESMAS_REJECTED',
        'PE_COMPLETED',
    ],
    ADMIN: [
        'SUBMITTED',
        'CROSS_BORDER_PENDING',
        'PUSKESMAS_REJECTED',
        'PE_COMPLETED',
    ],
};

export function needActionStatusesFor(role: string): readonly ReportStatus[] {
    return NEED_ACTION_STATUSES[role] ?? ['SUBMITTED', 'ASSIGNED'];
}

/** Clamps a 1-based page number to the valid range [1, lastPage]. */
export function clampPage(
    requestedPage: number,
    totalItems: number,
    perPage: number,
): { page: number; lastPage: number; wasClamped: boolean } {
    const safePerPage = Math.max(1, perPage);
    const lastPage = Math.max(
        1,
        Math.ceil(Math.max(0, totalItems) / safePerPage),
    );
    const requested = Math.max(1, Math.floor(requestedPage || 1));
    const page = Math.min(requested, lastPage);
    return { page, lastPage, wasClamped: page !== requested };
}

/** Pure helper describing why a report is stuck in the Koreksi Wilayah queue. */
export function classifyReassignReason(params: {
    status: ReportStatus;
    kelurahan: string | null;
    kota: string | null;
    crossBorderTargetCity: string | null;
    rejectionReason: string | null;
    matchedPuskesmasId: string | null;
    puskesmasHasActiveOfficer: boolean;
}): string {
    if (params.status === 'CROSS_BORDER_PENDING') {
        const target = (
            params.crossBorderTargetCity ||
            params.kota ||
            ''
        ).trim();
        return target
            ? `Domisili luar kota (${target})`
            : 'Domisili di luar wilayah Kota Cirebon';
    }
    if (params.status === 'PUSKESMAS_REJECTED') {
        return params.rejectionReason?.trim()
            ? `Ditolak Puskesmas: ${params.rejectionReason.trim()}`
            : 'Ditolak Puskesmas (tanpa catatan)';
    }
    if (!params.kelurahan?.trim()) {
        return 'Kelurahan pasien kosong';
    }
    if (!params.matchedPuskesmasId) {
        return 'Kelurahan belum masuk cakupan Puskesmas mana pun';
    }
    if (!params.puskesmasHasActiveOfficer) {
        return 'Puskesmas cakupan belum memiliki petugas aktif';
    }
    return 'Menunggu pencocokan atau penugasan ulang';
}

export type CrossBorderCategory =
    'OUT_OF_CITY' | 'CROSS_PUSKESMAS' | 'ARCHIVED';

const TERMINAL_NON_CROSS_BORDER = new Set<ReportStatus>([
    'DRAFT',
    'CLOSED',
    'REJECTED',
]);

/**
 * Classifies whether a report belongs in `/laporan/lintas-wilayah` and under
 * which queue tab (`OUT_OF_CITY`, `CROSS_PUSKESMAS`, or `ARCHIVED`).
 */
export function classifyCrossBorderCategory(params: {
    status: ReportStatus;
    kota: string | null;
    crossBorderTargetCity: string | null;
    assignedPuskesmasId: string | null;
    localCitiesLower: ReadonlySet<string>;
}): CrossBorderCategory | null {
    if (params.status === 'ARCHIVED_CROSS_BORDER') {
        return 'ARCHIVED';
    }
    if (params.status === 'CROSS_BORDER_PENDING') {
        return 'OUT_OF_CITY';
    }
    if (TERMINAL_NON_CROSS_BORDER.has(params.status)) {
        return null;
    }

    const cleanTarget = (params.crossBorderTargetCity ?? '').trim();
    if (cleanTarget) {
        return 'OUT_OF_CITY';
    }

    const cleanKota = (params.kota ?? '').trim().toLowerCase();
    if (
        params.localCitiesLower.size > 0 &&
        cleanKota &&
        !params.localCitiesLower.has(cleanKota)
    ) {
        return 'OUT_OF_CITY';
    }

    if (params.status === 'PUSKESMAS_REJECTED') {
        return 'CROSS_PUSKESMAS';
    }

    if (
        (params.status === 'SUBMITTED' || params.status === 'ASSIGNED') &&
        !params.assignedPuskesmasId
    ) {
        return 'CROSS_PUSKESMAS';
    }

    return null;
}

/** One report as a list screen shows it. No PII: name and NIK are absent. */
export type ReportListRow = {
    id: string;
    reportNumber: string;
    age: number;
    gender: 'L' | 'P';
    caseType: string;
    kelurahan: string | null;
    kecamatan: string | null;
    kota?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    clusterId?: string | null;
    assignedAt?: Date | null;
    acceptedAt?: Date | null;
    sourceType?: string | null;
    reporterName?: string | null;
    assignedPuskesmasName?: string | null;
    rejectionReason?: string | null;
    status: ReportStatus;
    createdAt: Date;
};

export type ReportPeriod = 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type ReportAgeGroup = 'under_5' | '5_14' | '15_44' | '45_plus';
export type ReportStageKey =
    'all' | 'action' | 'kdrs' | 'pe' | 'fogging' | 'closed';

export type ActiveReportFilters = {
    search?: string;
    period?: ReportPeriod;
    caseType?: string;
    gender?: 'L' | 'P';
    ageGroup?: ReportAgeGroup;
    sourceType?: 'RS' | 'PUSKESMAS';
    status?: ReportStatus;
    stage?: ReportStageKey;
    clusterOnly?: boolean;
    slaOverdueOnly?: boolean;
};

export function buildLaporanQuery(filters: ActiveReportFilters): string {
    const params = new URLSearchParams();
    if (filters.period) params.set('period', filters.period);
    if (filters.caseType) params.set('caseType', filters.caseType);
    if (filters.gender) params.set('gender', filters.gender);
    if (filters.ageGroup) params.set('ageGroup', filters.ageGroup);
    if (filters.sourceType) params.set('sourceType', filters.sourceType);
    if (filters.status) params.set('status', filters.status);
    if (filters.stage && filters.stage !== 'all') {
        params.set('stage', filters.stage);
    }
    if (filters.clusterOnly) params.set('clusterOnly', '1');
    if (filters.slaOverdueOnly) params.set('slaOverdueOnly', '1');
    if (filters.search?.trim()) params.set('search', filters.search.trim());
    return params.toString();
}

export const REPORT_STAGE_TABS: ReadonlyArray<{
    key: ReportStageKey;
    label: string;
    statuses: readonly ReportStatus[] | null;
}> = [
    { key: 'all', label: 'Semua', statuses: null },
    { key: 'action', label: 'Perlu Tindakan', statuses: null },
    {
        key: 'kdrs',
        label: 'KDRS',
        statuses: [
            'DRAFT',
            'SUBMITTED',
            'CROSS_BORDER_PENDING',
            'ARCHIVED_CROSS_BORDER',
            'PUSKESMAS_REJECTED',
            'REJECTED',
        ],
    },
    {
        key: 'pe',
        label: 'PE 72 Jam',
        statuses: [
            'ASSIGNED',
            'ASSIGNED_ACCEPTED',
            'PE_IN_PROGRESS',
            'PE_COMPLETED',
            'VERIFIED',
        ],
    },
    {
        key: 'fogging',
        label: 'Fogging',
        statuses: [
            'FOGGING_REQUIRED',
            'SIKLUS_1_DONE',
            'SIKLUS_2_SCHEDULED',
            'SIKLUS_2_DONE',
        ],
    },
    { key: 'closed', label: 'Selesai', statuses: ['CLOSED'] },
];

export function isReportStageKey(v: string | undefined): v is ReportStageKey {
    return (
        v === 'all' ||
        v === 'action' ||
        v === 'kdrs' ||
        v === 'pe' ||
        v === 'fogging' ||
        v === 'closed'
    );
}

export function statusesForStage(
    stage: ReportStageKey | undefined,
    role?: string,
): readonly ReportStatus[] | null {
    if (!stage || stage === 'all') return null;
    if (stage === 'action') {
        return needActionStatusesFor(role ?? 'PUSKESMAS');
    }
    return REPORT_STAGE_TABS.find((t) => t.key === stage)?.statuses ?? null;
}

/** Pure SLA overdue check matching SlaCountdown (24h ASSIGNED, 72h PE). */
export function isReportSlaOverdue(
    row: {
        status: ReportStatus;
        assignedAt?: Date | string | null;
        acceptedAt?: Date | string | null;
        createdAt: Date | string;
    },
    nowMs: number = Date.now(),
): boolean {
    if (row.status === 'ASSIGNED') {
        const start = new Date(row.assignedAt ?? row.createdAt).getTime();
        if (Number.isNaN(start)) return false;
        return nowMs > start + 24 * 3_600_000;
    }
    if (row.status === 'ASSIGNED_ACCEPTED' || row.status === 'PE_IN_PROGRESS') {
        const start = new Date(row.acceptedAt ?? row.createdAt).getTime();
        if (Number.isNaN(start)) return false;
        return nowMs > start + 72 * 3_600_000;
    }
    return false;
}

export const CASE_TYPE_BADGE_CLASS: Record<string, string> = {
    DENGUE: 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/25 ring-inset dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-500/30',
    DHF: 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/25 ring-inset dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-500/30',
    DSS: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/25 ring-inset dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-500/30',
    SUSPECTED_DENGUE:
        'bg-sky-50 text-sky-700 ring-1 ring-sky-600/20 ring-inset dark:bg-sky-950/50 dark:text-sky-300 dark:ring-sky-500/30',
};

export type Transition =
    | 'ACCEPT'
    | 'START_PE'
    | 'REJECT'
    | 'REVERT_TO_ASSIGNED'
    | 'VERIFY'
    | 'REJECT_BY_DINKES'
    | 'MARK_CLOSED';

export const ALLOWED_TRANSITIONS: Record<
    Transition,
    { from: ReportStatus[]; to: ReportStatus; roles: Role[] }
> = {
    ACCEPT: {
        from: ['ASSIGNED'],
        to: 'ASSIGNED_ACCEPTED',
        roles: ['ADMIN', 'PUSKESMAS'],
    },
    START_PE: {
        from: ['ASSIGNED_ACCEPTED'],
        to: 'PE_IN_PROGRESS',
        roles: ['ADMIN', 'PUSKESMAS'],
    },
    REJECT: {
        from: ['ASSIGNED'],
        to: 'PUSKESMAS_REJECTED',
        roles: ['ADMIN', 'PUSKESMAS'],
    },
    REVERT_TO_ASSIGNED: {
        from: ['ASSIGNED_ACCEPTED', 'PE_IN_PROGRESS'],
        to: 'ASSIGNED',
        roles: ['ADMIN'],
    },
    VERIFY: {
        from: ['PE_COMPLETED'],
        to: 'VERIFIED',
        roles: ['ADMIN', 'DINKES'],
    },
    REJECT_BY_DINKES: {
        from: ['PE_COMPLETED'],
        to: 'REJECTED',
        roles: ['ADMIN', 'DINKES'],
    },
    MARK_CLOSED: {
        from: ['VERIFIED', 'SIKLUS_2_DONE'],
        to: 'CLOSED',
        roles: ['ADMIN', 'DINKES', 'PUSKESMAS'],
    },
};

export function canRoleTransition(role: Role, transition: Transition): boolean {
    return ALLOWED_TRANSITIONS[transition].roles.includes(role);
}

export const LOCKED_PE_REPORT_STATUSES = new Set<string>([
    'VERIFIED',
    'FOGGING_REQUIRED',
    'SIKLUS_1_DONE',
    'SIKLUS_2_DONE',
    'CLOSED',
]);

export function canManagePeRow(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    peInstitutionId: string | null;
    peStatus: string;
    reportStatus: string;
}): boolean {
    if (params.actorRole === 'ADMIN' || params.actorRole === 'DINKES') {
        return true;
    }
    if (params.actorRole !== 'PUSKESMAS') {
        return false;
    }
    if (
        !params.actorInstitutionId ||
        params.actorInstitutionId !== params.peInstitutionId
    ) {
        return false;
    }
    if (
        params.peStatus === 'VERIFIED' ||
        LOCKED_PE_REPORT_STATUSES.has(params.reportStatus)
    ) {
        return false;
    }
    return true;
}

export function canRoleWriteAssets(
    actorRole: Role,
    actorInstitutionId: string | null,
    targetInstitutionId: string,
): boolean {
    if (actorRole === 'ADMIN' || actorRole === 'DINKES') return true;
    return (
        actorRole === 'PUSKESMAS' && actorInstitutionId === targetInstitutionId
    );
}

export const FACILITY_MUTABLE_REPORT_STATUSES = new Set<ReportStatus>([
    'DRAFT',
    'SUBMITTED',
    'ASSIGNED',
    'REJECTED',
    'PUSKESMAS_REJECTED',
]);

export function canManageFacilityReport(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string | null;
    reportStatus: ReportStatus | string;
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
    return FACILITY_MUTABLE_REPORT_STATUSES.has(
        params.reportStatus as ReportStatus,
    );
}

export function validateTransitionNote(
    transition: Transition,
    note?: string,
): { ok: true; note: string | null } | { ok: false; reason: 'NOTE_REQUIRED' } {
    const trimmed = note?.trim() ?? '';
    if (transition === 'REJECT' || transition === 'REJECT_BY_DINKES') {
        if (trimmed.length < 5) {
            return { ok: false, reason: 'NOTE_REQUIRED' };
        }
        return { ok: true, note: trimmed };
    }
    return { ok: true, note: trimmed || null };
}

export type ManualNotifyContext = 'REPORT' | 'PE' | 'FOGGING';
export type ManualNotifyTarget =
    | 'ROLE_MATRIX'
    | 'DINKES'
    | 'DINKES_LINSEK'
    | 'PUSKESMAS'
    | 'FASKES'
    | 'PUSKESMAS_AND_DINKES';

export type ManualNotifyTargetOption = {
    value: ManualNotifyTarget;
    label: string;
    description?: string;
};

export type PuskesmasOfficerOption = {
    id: string;
    name: string;
    phone: string;
};

export function resolveMatrixTargetFlags(
    matrixActiveRoles: readonly RoleProfile[] | undefined,
    opts?: { isGhpr?: boolean },
): {
    hasAnyMatrix: boolean;
    hasPuskesmasRole: boolean;
    hasCityRole: boolean;
    hasLinsek: boolean;
    hasDkppp: boolean;
    hasFacilityRole: boolean;
} {
    if (!matrixActiveRoles) {
        return {
            hasAnyMatrix: true,
            hasPuskesmasRole: true,
            hasCityRole: true,
            hasLinsek: true,
            hasDkppp: false,
            hasFacilityRole: true,
        };
    }
    const isGhpr = Boolean(opts?.isGhpr);
    const hasPuskesmasRole = matrixActiveRoles.some(
        (p) =>
            p === 'SURVEILANS_PUSKESMAS' ||
            p === 'ARBOVIROSIS' ||
            p === 'ZOONOSIS' ||
            p === 'PAGHBTB',
    );
    const hasCityRole = matrixActiveRoles.some(
        (p) =>
            p === 'SUPER_ADMIN' ||
            p === 'DINKES' ||
            p === 'DINKES_LINSEK' ||
            (isGhpr && p === 'DKPPP'),
    );
    const hasLinsek = matrixActiveRoles.includes('DINKES_LINSEK');
    const hasDkppp = isGhpr && matrixActiveRoles.includes('DKPPP');
    const hasFacilityRole =
        matrixActiveRoles.includes('SURVEILANS_RS') || hasPuskesmasRole;

    return {
        hasAnyMatrix: matrixActiveRoles.length > 0,
        hasPuskesmasRole,
        hasCityRole,
        hasLinsek,
        hasDkppp,
        hasFacilityRole,
    };
}

export function buildManualNotifyTargets(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    reportInstitutionName: string | null;
    puskesmasId: string | null;
    puskesmasName: string | null;
    matrixActiveRoles?: readonly RoleProfile[];
}): ManualNotifyTargetOption[] {
    const flags = resolveMatrixTargetFlags(params.matrixActiveRoles);
    const options: ManualNotifyTargetOption[] = [];
    if (flags.hasAnyMatrix) {
        options.push({
            value: 'ROLE_MATRIX',
            label: 'Semua Sasaran Modul DBD (Matriks Hak Akses)',
            description:
                'Kirim otomatis ke seluruh role sasaran modul DBD yang aktif di Matriks Role & Hak Akses (Dinkes, Linsek, Puskesmas wilayah & Faskes pelapor).',
        });
    }
    const pkmLabel = `Puskesmas Wilayah (${params.puskesmasName ?? 'Puskesmas'})`;
    const faskesLabel = `Faskes Pelapor (${params.reportInstitutionName ?? 'Faskes'})`;
    const linsekOption: ManualNotifyTargetOption = {
        value: 'DINKES_LINSEK',
        label: 'Dinkes Linsek (Lintas Sektor)',
        description:
            'Kirim WA & notifikasi khusus ke akun Dinkes Linsek sesuai ceklis modul DBD di Matriks Role & Hak Akses.',
    };

    if (params.actorRole === 'DINKES' || params.actorRole === 'ADMIN') {
        if (params.puskesmasId && flags.hasPuskesmasRole) {
            options.push({ value: 'PUSKESMAS', label: pkmLabel });
        }
        if (
            params.reportInstitutionId !== params.puskesmasId &&
            flags.hasFacilityRole
        ) {
            options.push({ value: 'FASKES', label: faskesLabel });
        }
        if (flags.hasCityRole) {
            options.push({ value: 'DINKES', label: 'Tim Dinas Kesehatan' });
        }
        if (flags.hasLinsek) {
            options.push(linsekOption);
        }
        if (
            params.puskesmasId &&
            flags.hasPuskesmasRole &&
            flags.hasCityRole
        ) {
            options.push({
                value: 'PUSKESMAS_AND_DINKES',
                label: 'Puskesmas Wilayah & Dinkes',
            });
        }
        return options;
    }

    if (params.actorRole === 'PUSKESMAS') {
        if (params.puskesmasId && flags.hasPuskesmasRole) {
            options.push({ value: 'PUSKESMAS', label: pkmLabel });
        }
        if (flags.hasCityRole) {
            options.push({ value: 'DINKES', label: 'Dinas Kesehatan' });
        }
        if (flags.hasLinsek) {
            options.push(linsekOption);
        }
        if (
            params.reportInstitutionId !== params.actorInstitutionId &&
            flags.hasFacilityRole
        ) {
            options.push({ value: 'FASKES', label: faskesLabel });
        }
        if (
            params.puskesmasId &&
            flags.hasPuskesmasRole &&
            flags.hasCityRole
        ) {
            options.push({
                value: 'PUSKESMAS_AND_DINKES',
                label: 'Puskesmas Wilayah & Dinkes',
            });
        }
        return options;
    }

    if (params.puskesmasId && flags.hasPuskesmasRole) {
        options.push({ value: 'PUSKESMAS', label: pkmLabel });
        if (flags.hasCityRole) {
            options.push({
                value: 'PUSKESMAS_AND_DINKES',
                label: 'Puskesmas Wilayah & Dinkes',
            });
        }
    }
    if (flags.hasCityRole) {
        options.push({ value: 'DINKES', label: 'Dinas Kesehatan' });
    }
    if (flags.hasLinsek) {
        options.push(linsekOption);
    }
    return options;
}

export function normalizeKelurahanLookup(
    raw: string | null | undefined,
): string {
    return (raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/^(?:kelurahan|kel\.?|desa|ds\.?)\s+/i, '')
        .replace(/\s+/g, ' ');
}

export function matchesDinkesRecipient(user: {
    role: string;
    actAsDinkes?: boolean | null;
}): boolean {
    return (
        user.role === 'DINKES' ||
        (user.role === 'ADMIN' && Boolean(user.actAsDinkes))
    );
}

export function buildDefaultManualNotifyMessage(params: {
    context: ManualNotifyContext;
    reportId: string;
    reportNumber: string;
    kelurahan: string | null;
    locationUnconfirmed?: boolean;
}): string {
    const kelLabel = params.kelurahan ?? '-';
    if (params.context === 'PE') {
        return `[VEKTORIS] Pengingat Penyelidikan Epidemiologi (PE) kasus ${params.reportNumber} (Kel. ${kelLabel}). Mohon cek detail di /laporan/${params.reportId}.`;
    }
    if (params.context === 'FOGGING') {
        return `[VEKTORIS] Pengingat pelaksanaan Fogging Fokus kasus ${params.reportNumber} (Kel. ${kelLabel}). Mohon cek jadwal di /tindak-lanjut.`;
    }
    if (params.locationUnconfirmed) {
        return `[VEKTORIS] Mohon konfirmasi lokasi/koordinat pasien untuk laporan ${params.reportNumber} (Kel. ${kelLabel}). Cek detail di /laporan/${params.reportId}.`;
    }
    return `[VEKTORIS] Pengingat tindak lanjut laporan ${params.reportNumber} (Kel. ${kelLabel}). Cek detail di /laporan/${params.reportId}.`;
}

export const NIK_UNIQUE_INDEX_NAME = 'reports_rs_nik_hash_open_uniq';

export const EXCLUDED_DUPLICATE_NIK_STATUSES = [
    'CLOSED',
    'REJECTED',
    'ARCHIVED_CROSS_BORDER',
] as const;

export const REINFECTION_MIN_GAP_DAYS = 14;

export const EPISODE_EXCLUDED_STATUSES = ['DRAFT', 'REJECTED'] as const;

export function formatEpisodeLabel(episodeNumber: number): string {
    return `DBD ke-${episodeNumber}`;
}

export function formatDuplicateNikMessage(existing: {
    reportNumber: string;
    facilityName: string | null;
}): string {
    const cleanFacility = existing.facilityName?.trim();
    if (cleanFacility) {
        return `NIK ini sudah terdaftar pada laporan aktif ${existing.reportNumber} (${cleanFacility}). NIK yang sama baru dapat diinput kembali setelah kasus sebelumnya selesai.`;
    }
    return `NIK ini sudah terdaftar pada laporan aktif ${existing.reportNumber}. NIK yang sama baru dapat diinput kembali setelah kasus sebelumnya selesai.`;
}

export function formatDuplicateEpisodeWindowMessage(
    existing: {
        reportNumber: string;
        admissionDate: Date;
        facilityName: string | null;
    },
    gapDays: number,
): string {
    const cleanFacility = existing.facilityName?.trim();
    const facilityText = cleanFacility ? ` (${cleanFacility})` : '';
    return `NIK ini sudah tercatat pada episode DBD ${existing.reportNumber}${facilityText} dalam rentang ${gapDays} hari. Episode DBD baru hanya dapat dicatat bila berjarak minimal ${REINFECTION_MIN_GAP_DAYS} hari dari tanggal masuk rawat kasus sebelumnya.`;
}

export type EpisodeRankInput = {
    id: string;
    admissionDate: Date;
    createdAt: Date;
    status: string;
};

export type RankedEpisode<T extends EpisodeRankInput> = T & {
    episodeNumber: number;
    totalEpisodes: number;
    daysSincePrevious: number | null;
};

const EPISODE_EXCLUDED_SET = new Set<string>(EPISODE_EXCLUDED_STATUSES);

export function computeEpisodeRankings<T extends EpisodeRankInput>(
    rows: readonly T[],
): Array<RankedEpisode<T>> {
    const eligible = rows
        .filter((r) => !EPISODE_EXCLUDED_SET.has(r.status))
        .slice()
        .sort((a, b) => {
            const admDiff =
                a.admissionDate.getTime() - b.admissionDate.getTime();
            if (admDiff !== 0) return admDiff;
            const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
            if (createdDiff !== 0) return createdDiff;
            return a.id.localeCompare(b.id);
        });

    const totalEpisodes = eligible.length;
    return eligible.map((row, index) => {
        // `slice(-1)` returns [] for index 0, so this never reads out of range.
        const prev = eligible.slice(Math.max(0, index - 1), index)[0] ?? null;
        const daysSincePrevious = prev
            ? Math.max(
                  0,
                  Math.round(
                      (row.admissionDate.getTime() -
                          prev.admissionDate.getTime()) /
                          86_400_000,
                  ),
              )
            : null;
        return {
            ...row,
            episodeNumber: index + 1,
            totalEpisodes,
            daysSincePrevious,
        };
    });
}

function readPgErrorFields(error: unknown): {
    code?: unknown;
    constraint?: unknown;
    message?: unknown;
} {
    if (typeof error !== 'object' || error === null) return {};
    const err = error as {
        code?: unknown;
        constraint?: unknown;
        constraint_name?: unknown;
        message?: unknown;
        cause?: unknown;
    };
    const cause =
        typeof err.cause === 'object' && err.cause !== null
            ? (err.cause as {
                  code?: unknown;
                  constraint?: unknown;
                  constraint_name?: unknown;
                  message?: unknown;
              })
            : undefined;
    return {
        code: err.code ?? cause?.code,
        constraint:
            err.constraint ??
            err.constraint_name ??
            cause?.constraint ??
            cause?.constraint_name,
        message: err.message ?? cause?.message,
    };
}

export function isNikUniqueViolation(error: unknown): boolean {
    const { code, constraint, message } = readPgErrorFields(error);
    if (code !== '23505') return false;
    if (
        typeof constraint === 'string' &&
        constraint.includes(NIK_UNIQUE_INDEX_NAME)
    ) {
        return true;
    }
    if (
        typeof message === 'string' &&
        message.includes(NIK_UNIQUE_INDEX_NAME)
    ) {
        return true;
    }
    return false;
}
