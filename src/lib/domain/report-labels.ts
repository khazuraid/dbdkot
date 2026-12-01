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
    SUSPECTED_DENGUE: 'Suspek DBD',
    DHF: 'DHF',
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

export type CrossBorderCategory = 'OUT_OF_CITY' | 'CROSS_PUSKESMAS' | 'ARCHIVED';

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
    status: ReportStatus;
    createdAt: Date;
};

export type Transition =
    | 'ACCEPT'
    | 'START_PE'
    | 'REJECT'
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
    if (!params.actorInstitutionId || params.actorInstitutionId !== params.peInstitutionId) {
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
    return actorRole === 'PUSKESMAS' && actorInstitutionId === targetInstitutionId;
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
    'DINKES' | 'PUSKESMAS' | 'FASKES' | 'PUSKESMAS_AND_DINKES';

export type ManualNotifyTargetOption = {
    value: ManualNotifyTarget;
    label: string;
};

export type PuskesmasOfficerOption = {
    id: string;
    name: string;
    phone: string;
};

export function buildManualNotifyTargets(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    reportInstitutionId: string;
    reportInstitutionName: string | null;
    puskesmasId: string | null;
    puskesmasName: string | null;
}): ManualNotifyTargetOption[] {
    const options: ManualNotifyTargetOption[] = [];
    const pkmLabel = `Puskesmas Wilayah (${params.puskesmasName ?? 'Puskesmas'})`;
    const faskesLabel = `Faskes Pelapor (${params.reportInstitutionName ?? 'Faskes'})`;

    if (params.actorRole === 'DINKES' || params.actorRole === 'ADMIN') {
        if (params.puskesmasId) {
            options.push({ value: 'PUSKESMAS', label: pkmLabel });
        }
        if (params.reportInstitutionId !== params.puskesmasId) {
            options.push({ value: 'FASKES', label: faskesLabel });
        }
        options.push({ value: 'DINKES', label: 'Tim Dinas Kesehatan' });
        if (params.puskesmasId) {
            options.push({
                value: 'PUSKESMAS_AND_DINKES',
                label: 'Puskesmas Wilayah & Dinkes',
            });
        }
        return options;
    }

    if (params.actorRole === 'PUSKESMAS') {
        if (params.puskesmasId) {
            options.push({ value: 'PUSKESMAS', label: pkmLabel });
        }
        options.push({ value: 'DINKES', label: 'Dinas Kesehatan' });
        if (params.reportInstitutionId !== params.actorInstitutionId) {
            options.push({ value: 'FASKES', label: faskesLabel });
        }
        if (params.puskesmasId) {
            options.push({
                value: 'PUSKESMAS_AND_DINKES',
                label: 'Puskesmas Wilayah & Dinkes',
            });
        }
        return options;
    }

    options.push({ value: 'DINKES', label: 'Dinas Kesehatan' });
    if (params.puskesmasId) {
        options.push({ value: 'PUSKESMAS', label: pkmLabel });
        options.push({
            value: 'PUSKESMAS_AND_DINKES',
            label: 'Puskesmas Wilayah & Dinkes',
        });
    }
    return options;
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
        return `[WALI-EPI] Pengingat Penyelidikan Epidemiologi (PE) kasus ${params.reportNumber} (Kel. ${kelLabel}). Mohon cek detail di /laporan/${params.reportId}.`;
    }
    if (params.context === 'FOGGING') {
        return `[WALI-EPI] Pengingat pelaksanaan Fogging Fokus kasus ${params.reportNumber} (Kel. ${kelLabel}). Mohon cek jadwal di /tindak-lanjut.`;
    }
    if (params.locationUnconfirmed) {
        return `[WALI-EPI] Mohon konfirmasi lokasi/koordinat pasien untuk laporan ${params.reportNumber} (Kel. ${kelLabel}). Cek detail di /laporan/${params.reportId}.`;
    }
    return `[WALI-EPI] Pengingat tindak lanjut laporan ${params.reportNumber} (Kel. ${kelLabel}). Cek detail di /laporan/${params.reportId}.`;
}
