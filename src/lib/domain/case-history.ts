import {
    GHPR_OBSERVATION_LABEL,
    GHPR_PATIENT_OUTCOME_LABEL,
    GHPR_STATUS_LABEL,
} from './ghpr-labels';
import { LEPTO_STATUS_LABEL } from './lepto-labels';
import { PAGHBTB_OUTCOME_LABEL, PAGHBTB_STATUS_LABEL } from './paghbtb-labels';
import { type ReportStatus, STATUS_LABEL } from './report-labels';

export type CaseHandlingHistoryTone =
    'accent' | 'good' | 'warn' | 'bad' | 'info' | 'neutral';

export type CaseHandlingHistoryItem = {
    id: string;
    actorName: string;
    actorRole?: string | null;
    description: string;
    badge?: string | null;
    tone?: CaseHandlingHistoryTone;
    createdAt: Date;
};

type ChangeDiff = {
    from?: unknown;
    to?: unknown;
};

function asChangeMap(changes: unknown): Record<string, ChangeDiff> {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
        return {};
    }
    const out: Record<string, ChangeDiff> = {};
    for (const [k, v] of Object.entries(changes as Record<string, unknown>)) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            const diff = v as Record<string, unknown>;
            out[k] = { from: diff.from, to: diff.to };
        }
    }
    return out;
}

function asString(val: unknown): string | null {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
}

function asNumber(val: unknown): number | null {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    return null;
}

function formatDbdStatusLabel(status: string | null): string {
    if (!status) return '-';
    return STATUS_LABEL[status as ReportStatus] ?? status;
}

function formatPaghbtbStatusLabel(status: string | null): string {
    if (!status) return '-';
    return (PAGHBTB_STATUS_LABEL as Record<string, string>)[status] ?? status;
}

function formatPaghbtbOutcomeLabel(outcome: string | null): string | null {
    if (!outcome) return null;
    return (
        (PAGHBTB_OUTCOME_LABEL as Record<string, string>)[outcome] ?? outcome
    );
}

function formatLeptoStatusLabel(status: string | null): string {
    if (!status) return '-';
    return (LEPTO_STATUS_LABEL as Record<string, string>)[status] ?? status;
}

function formatGhprStatusLabel(status: string | null): string {
    if (!status) return '-';
    return (GHPR_STATUS_LABEL as Record<string, string>)[status] ?? status;
}

function formatGhprObservationLabel(result: string | null): string | null {
    if (!result) return null;
    return (
        (GHPR_OBSERVATION_LABEL as Record<string, string>)[result] ?? result
    );
}

function formatGhprOutcomeLabel(outcome: string | null): string | null {
    if (!outcome) return null;
    return (
        (GHPR_PATIENT_OUTCOME_LABEL as Record<string, string>)[outcome] ??
        outcome
    );
}

export function formatDbdAuditEntry(input: {
    action: string;
    entityType: string;
    changes: unknown;
}): {
    description: string;
    badge: string;
    tone: CaseHandlingHistoryTone;
} {
    const map = asChangeMap(input.changes);

    if (input.entityType === 'REPORT_PE') {
        if (input.action === 'CREATE') {
            const abj = asNumber(map.abj?.to);
            const fogRec = map.foggingRecommended?.to === true;
            return {
                description: `Hasil Penyelidikan Epidemiologi (PE) dicatat${abj !== null ? ` (ABJ ${abj}%)` : ''}${fogRec ? ' · Rekomendasi fogging' : ''}.`,
                badge: 'PE Dicatat',
                tone: 'good',
            };
        }
        if (input.action === 'DELETE') {
            return {
                description: 'Data Penyelidikan Epidemiologi (PE) dihapus.',
                badge: 'PE Dihapus',
                tone: 'bad',
            };
        }
        if (map.documentMetaUpdated?.to === true) {
            return {
                description:
                    'Metadata dokumen & tanda tangan laporan PE diperbarui.',
                badge: 'Dokumen PE',
                tone: 'neutral',
            };
        }
        return {
            description: 'Data Penyelidikan Epidemiologi (PE) diperbarui.',
            badge: 'PE Diperbarui',
            tone: 'accent',
        };
    }

    // REPORT_RS
    if (input.action === 'CREATE') {
        const reportNumber = asString(map.reportNumber?.to);
        const initialStatus = asString(map.status?.to);
        return {
            description: `Laporan kasus DBD dibuat${reportNumber ? ` (${reportNumber})` : ''}${initialStatus ? ` · Status: ${formatDbdStatusLabel(initialStatus)}` : ''}.`,
            badge: 'Laporan Baru',
            tone: 'info',
        };
    }

    if (input.action === 'DELETE') {
        return {
            description: 'Laporan kasus DBD dihapus.',
            badge: 'Dihapus',
            tone: 'bad',
        };
    }

    if (map.foggingCycle) {
        const cycle = asNumber(map.foggingCycle.to);
        const nextStatus = asString(map.status?.to);
        return {
            description: `Siklus fogging${cycle !== null ? ` ke-${cycle}` : ''} dicatat${nextStatus ? ` · Status: ${formatDbdStatusLabel(nextStatus)}` : ''}.`,
            badge: 'Fogging',
            tone: 'accent',
        };
    }

    if (map.status) {
        const fromStatus = asString(map.status.from);
        const toStatus = asString(map.status.to);
        const fromLabel = formatDbdStatusLabel(fromStatus);
        const toLabel = formatDbdStatusLabel(toStatus);
        const note =
            asString(map.note?.to) ??
            asString(map.notes?.to) ??
            asString(map.crossBorderNotes?.to);
        const city = asString(map.crossBorderTargetCity?.to);

        if (fromStatus === 'DRAFT') {
            return {
                description: `Draf laporan dikirim ke surveilans (${toLabel}).`,
                badge: 'Dikirim',
                tone: 'info',
            };
        }
        if (toStatus === 'ARCHIVED_CROSS_BORDER') {
            return {
                description: `Kasus diteruskan / diarsipkan lintas wilayah${city ? ` (${city})` : ''}${note ? `. Catatan: ${note}` : '.'}`,
                badge: 'Lintas Wilayah',
                tone: 'warn',
            };
        }
        if (
            input.action === 'VERIFY' ||
            toStatus === 'VERIFIED' ||
            toStatus === 'CLOSED'
        ) {
            return {
                description: `Status kasus diverifikasi (${toLabel})${note ? `. Catatan: ${note}` : '.'}`,
                badge: toStatus === 'CLOSED' ? 'Tuntas & Arsip' : 'Verifikasi',
                tone: 'good',
            };
        }
        if (toStatus === 'REJECTED' || toStatus === 'PUSKESMAS_REJECTED') {
            return {
                description: `Laporan dikembalikan / ditolak (${toLabel})${note ? `. Alasan: ${note}` : '.'}`,
                badge: 'Dikembalikan',
                tone: 'bad',
            };
        }
        if (
            input.action === 'ASSIGN' ||
            toStatus === 'ASSIGNED' ||
            toStatus === 'ASSIGNED_ACCEPTED'
        ) {
            return {
                description: `Penugasan wilayah diperbarui (${toLabel})${note ? `. Catatan: ${note}` : '.'}`,
                badge: 'Penugasan',
                tone: 'info',
            };
        }
        return {
            description: `Status kasus diperbarui dari ${fromLabel} menjadi ${toLabel}${note ? `. Catatan: ${note}` : '.'}`,
            badge: 'Perubahan Status',
            tone: 'accent',
        };
    }

    if (map.updatedFields) {
        const fields = map.updatedFields.to;
        const count = Array.isArray(fields) ? fields.length : null;
        return {
            description: `Data laporan kasus diperbarui${count !== null ? ` (${count} bidang diubah)` : ''}.`,
            badge: 'Perubahan Data',
            tone: 'neutral',
        };
    }

    return {
        description: 'Pembaruan pada laporan kasus DBD.',
        badge: 'Pembaruan',
        tone: 'neutral',
    };
}

export function formatPaghbtbAuditEntry(input: {
    action: string;
    changes: unknown;
}): {
    description: string;
    badge: string;
    tone: CaseHandlingHistoryTone;
} {
    const map = asChangeMap(input.changes);

    if (input.action === 'CREATE') {
        const reportNumber = asString(map.reportNumber?.to);
        const initialStatus = asString(map.status?.to);
        return {
            description: `Laporan kasus PAGHBTB dibuat${reportNumber ? ` (${reportNumber})` : ''}${initialStatus ? ` · Status: ${formatPaghbtbStatusLabel(initialStatus)}` : ''}.`,
            badge: 'Laporan Baru',
            tone: 'info',
        };
    }

    if (input.action === 'DELETE') {
        return {
            description: 'Laporan kasus PAGHBTB dihapus.',
            badge: 'Dihapus',
            tone: 'bad',
        };
    }

    if (map.status) {
        const fromStatus = asString(map.status.from);
        const toStatus = asString(map.status.to);
        const fromLabel = formatPaghbtbStatusLabel(fromStatus);
        const toLabel = formatPaghbtbStatusLabel(toStatus);
        const reason = asString(map.rejectionReason?.to);
        const notes =
            asString(map.notes?.to) ?? asString(map.crossBorderNotes?.to);
        const city = asString(map.crossBorderTargetCity?.to);

        if (fromStatus === 'DRAFT') {
            return {
                description: `Draf laporan PAGHBTB dikirim (${toLabel}).`,
                badge: 'Dikirim',
                tone: 'info',
            };
        }
        if (toStatus === 'ACCEPTED') {
            return {
                description: 'Penugasan kasus PAGHBTB diterima oleh Puskesmas.',
                badge: 'Diterima',
                tone: 'good',
            };
        }
        if (toStatus === 'PUSKESMAS_REJECTED') {
            return {
                description: `Kasus PAGHBTB dikembalikan oleh Puskesmas${reason ? `: ${reason}` : '.'}`,
                badge: 'Dikembalikan',
                tone: 'bad',
            };
        }
        if (toStatus === 'ARCHIVED_CROSS_BORDER') {
            return {
                description: `Kasus lintas wilayah diteruskan / diarsipkan${city ? ` (${city})` : ''}${notes ? `. Catatan: ${notes}` : '.'}`,
                badge: 'Lintas Wilayah',
                tone: 'warn',
            };
        }
        if (toStatus === 'VERIFIED' || toStatus === 'CLOSED') {
            return {
                description: `Kasus PAGHBTB ${toStatus === 'CLOSED' ? 'ditutup & diarsipkan' : 'diverifikasi Dinkes'}${notes ? `. Catatan: ${notes}` : '.'}`,
                badge: toStatus === 'CLOSED' ? 'Ditutup' : 'Terverifikasi',
                tone: 'good',
            };
        }
        return {
            description: `Status kasus diperbarui dari ${fromLabel} menjadi ${toLabel}.`,
            badge: 'Status',
            tone: 'accent',
        };
    }

    if (map.assignedPuskesmasId) {
        return {
            description: 'Kasus didisposisikan ke Puskesmas wilayah.',
            badge: 'Disposisi',
            tone: 'info',
        };
    }

    if (map.patientOutcome || map.antivenomGiven || map.dpjpName) {
        const outcomeLabel = formatPaghbtbOutcomeLabel(
            asString(map.patientOutcome?.to),
        );
        return {
            description: `Tatalaksana klinis, SABU, atau outcome pasien diperbarui${outcomeLabel ? ` (${outcomeLabel})` : ''}.`,
            badge: 'Klinis / SABU',
            tone: 'accent',
        };
    }

    return {
        description: 'Data laporan kasus PAGHBTB diperbarui.',
        badge: 'Perubahan Data',
        tone: 'neutral',
    };
}

export function buildDbdHandlingHistory(input: {
    auditRows: Array<{
        id: string;
        action: string;
        entityType: string;
        actorName: string | null;
        actorRole: string | null;
        changes: unknown;
        createdAt: Date;
    }>;
    entityHistoryRows?: Array<{
        id: string;
        eventType: string;
        description: string;
        actorName: string | null;
        actorRole: string | null;
        createdAt: Date;
    }>;
    fallback?: {
        reportNumber: string;
        createdAt: Date;
        acceptedAt?: Date | null;
        peDate?: Date | null;
        foggingCycles?: Array<{
            id: string;
            cycleNumber: number;
            status: string;
            executedAt: Date | null;
            scheduledDate: Date;
        }>;
    };
}): CaseHandlingHistoryItem[] {
    const items: CaseHandlingHistoryItem[] = [];

    for (const row of input.entityHistoryRows ?? []) {
        items.push({
            id: `eh-${row.id}`,
            actorName: row.actorName ?? 'Sistem',
            actorRole: row.actorRole,
            description: row.description,
            badge: row.eventType === 'CREATE' ? 'Laporan Baru' : null,
            tone: row.eventType === 'CREATE' ? 'info' : 'accent',
            createdAt: row.createdAt,
        });
    }

    for (const row of input.auditRows) {
        if (row.action === 'READ_PII') continue;
        const formatted = formatDbdAuditEntry({
            action: row.action,
            entityType: row.entityType,
            changes: row.changes,
        });
        items.push({
            id: `al-${row.id}`,
            actorName: row.actorName ?? 'Sistem',
            actorRole: row.actorRole,
            description: formatted.description,
            badge: formatted.badge,
            tone: formatted.tone,
            createdAt: row.createdAt,
        });
    }

    if (items.length === 0 && input.fallback) {
        items.push({
            id: 'fallback-created',
            actorName: 'Sistem',
            description: `Laporan kasus DBD (${input.fallback.reportNumber}) tercatat.`,
            badge: 'Laporan Baru',
            tone: 'info',
            createdAt: input.fallback.createdAt,
        });
        if (input.fallback.acceptedAt) {
            items.push({
                id: 'fallback-accepted',
                actorName: 'Puskesmas Wilayah',
                description: 'Penugasan kasus diterima oleh Puskesmas.',
                badge: 'Penugasan',
                tone: 'good',
                createdAt: input.fallback.acceptedAt,
            });
        }
        if (input.fallback.peDate) {
            items.push({
                id: 'fallback-pe',
                actorName: 'Petugas PE',
                description: 'Hasil Penyelidikan Epidemiologi (PE) dicatat.',
                badge: 'PE Dicatat',
                tone: 'good',
                createdAt: input.fallback.peDate,
            });
        }
        for (const c of input.fallback.foggingCycles ?? []) {
            if (c.status === 'DONE' && c.executedAt) {
                items.push({
                    id: `fallback-fog-${c.id}`,
                    actorName: 'Petugas Vektor',
                    description: `Fogging siklus ke-${c.cycleNumber} selesai dilaksanakan.`,
                    badge: 'Fogging',
                    tone: 'accent',
                    createdAt: c.executedAt,
                });
            }
        }
    }

    return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export function buildPaghbtbHandlingHistory(input: {
    auditRows: Array<{
        id: string;
        action: string;
        actorName: string | null;
        actorRole: string | null;
        changes: unknown;
        createdAt: Date;
    }>;
    fallback?: {
        reportNumber: string;
        createdAt: Date;
        acceptedAt?: Date | null;
        verifiedAt?: Date | null;
    };
}): CaseHandlingHistoryItem[] {
    const items: CaseHandlingHistoryItem[] = [];

    for (const row of input.auditRows) {
        if (row.action === 'READ_PII') continue;
        const formatted = formatPaghbtbAuditEntry({
            action: row.action,
            changes: row.changes,
        });
        items.push({
            id: `al-${row.id}`,
            actorName: row.actorName ?? 'Sistem',
            actorRole: row.actorRole,
            description: formatted.description,
            badge: formatted.badge,
            tone: formatted.tone,
            createdAt: row.createdAt,
        });
    }

    if (items.length === 0 && input.fallback) {
        items.push({
            id: 'fallback-created',
            actorName: 'Sistem',
            description: `Laporan kasus PAGHBTB (${input.fallback.reportNumber}) tercatat.`,
            badge: 'Laporan Baru',
            tone: 'info',
            createdAt: input.fallback.createdAt,
        });
        if (input.fallback.acceptedAt) {
            items.push({
                id: 'fallback-accepted',
                actorName: 'Puskesmas Wilayah',
                description: 'Penugasan kasus diterima oleh Puskesmas.',
                badge: 'Diterima',
                tone: 'good',
                createdAt: input.fallback.acceptedAt,
            });
        }
        if (input.fallback.verifiedAt) {
            items.push({
                id: 'fallback-verified',
                actorName: 'Dinkes',
                description: 'Kasus PAGHBTB diverifikasi Dinkes.',
                badge: 'Terverifikasi',
                tone: 'good',
                createdAt: input.fallback.verifiedAt,
            });
        }
    }

    return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export function formatLeptoAuditEntry(input: {
    action: string;
    entityType?: string;
    changes: unknown;
}): {
    description: string;
    badge: string;
    tone: CaseHandlingHistoryTone;
} {
    const map = asChangeMap(input.changes);

    if (input.entityType === 'LEPTO_PE') {
        return {
            description:
                input.action === 'CREATE'
                    ? 'Data Penyelidikan Epidemiologi (PE) Leptospirosis dicatat.'
                    : 'Data Penyelidikan Epidemiologi (PE) Leptospirosis diperbarui.',
            badge: input.action === 'CREATE' ? 'PE Dicatat' : 'PE Diperbarui',
            tone: input.action === 'CREATE' ? 'good' : 'accent',
        };
    }

    if (map.peId || map.peDate) {
        return {
            description: 'Data Penyelidikan Epidemiologi (PE) Leptospirosis disimpan.',
            badge: 'PE Dicatat',
            tone: 'good',
        };
    }

    if (input.action === 'CREATE') {
        const reportNumber = asString(map.reportNumber?.to);
        const initialStatus = asString(map.status?.to);
        return {
            description: `Laporan kasus Leptospirosis dibuat${reportNumber ? ` (${reportNumber})` : ''}${initialStatus ? ` · Status: ${formatLeptoStatusLabel(initialStatus)}` : ''}.`,
            badge: 'Laporan Baru',
            tone: 'info',
        };
    }

    if (input.action === 'DELETE') {
        return {
            description: 'Laporan kasus Leptospirosis dihapus.',
            badge: 'Dihapus',
            tone: 'bad',
        };
    }

    if (map.status) {
        const fromStatus = asString(map.status.from);
        const toStatus = asString(map.status.to);
        const fromLabel = formatLeptoStatusLabel(fromStatus);
        const toLabel = formatLeptoStatusLabel(toStatus);
        const reason = asString(map.rejectionReason?.to);
        const notes =
            asString(map.notes?.to) ?? asString(map.crossBorderNotes?.to);
        const city = asString(map.crossBorderTargetCity?.to);

        if (fromStatus === 'DRAFT') {
            return {
                description: `Draf laporan Leptospirosis dikirim (${toLabel}).`,
                badge: 'Dikirim',
                tone: 'info',
            };
        }
        if (toStatus === 'ACCEPTED') {
            return {
                description:
                    'Penugasan kasus Leptospirosis diterima oleh Puskesmas.',
                badge: 'Diterima',
                tone: 'good',
            };
        }
        if (toStatus === 'PUSKESMAS_REJECTED') {
            return {
                description: `Kasus Leptospirosis dikembalikan oleh Puskesmas${reason ? `: ${reason}` : '.'}`,
                badge: 'Dikembalikan',
                tone: 'bad',
            };
        }
        if (toStatus === 'ARCHIVED_CROSS_BORDER') {
            return {
                description: `Kasus lintas wilayah diteruskan / diarsipkan${city ? ` (${city})` : ''}${notes ? `. Catatan: ${notes}` : '.'}`,
                badge: 'Lintas Wilayah',
                tone: 'warn',
            };
        }
        if (
            input.action === 'VERIFY' ||
            toStatus === 'VERIFIED' ||
            toStatus === 'CLOSED'
        ) {
            return {
                description: `Kasus Leptospirosis ${toStatus === 'CLOSED' ? 'ditutup & diarsipkan' : 'diverifikasi Dinkes'}${notes ? `. Catatan: ${notes}` : '.'}`,
                badge: toStatus === 'CLOSED' ? 'Ditutup' : 'Terverifikasi',
                tone: 'good',
            };
        }
        return {
            description: `Status kasus diperbarui dari ${fromLabel} menjadi ${toLabel}.`,
            badge: 'Status',
            tone: 'accent',
        };
    }

    if (map.assignedPuskesmasId) {
        return {
            description: 'Kasus didisposisikan ke Puskesmas wilayah.',
            badge: 'Disposisi',
            tone: 'info',
        };
    }

    return {
        description: 'Data laporan kasus Leptospirosis diperbarui.',
        badge: 'Perubahan Data',
        tone: 'neutral',
    };
}

function formatLeptoEntityHistoryMeta(eventType: string): {
    badge: string;
    tone: CaseHandlingHistoryTone;
} {
    switch (eventType) {
        case 'CREATE':
            return { badge: 'Laporan Baru', tone: 'info' };
        case 'CORRECTION':
            return { badge: 'Koreksi Wilayah', tone: 'warn' };
        case 'NOTIFICATION_SENT':
            return { badge: 'Notifikasi', tone: 'info' };
        case 'VERIFICATION':
            return { badge: 'Verifikasi', tone: 'good' };
        case 'ASSIGNMENT':
            return { badge: 'Disposisi', tone: 'info' };
        default:
            return { badge: 'Aktivitas', tone: 'accent' };
    }
}

export function buildLeptoHandlingHistory(input: {
    auditRows: Array<{
        id: string;
        action: string;
        entityType?: string;
        actorName: string | null;
        actorRole: string | null;
        changes: unknown;
        createdAt: Date;
    }>;
    entityHistoryRows?: Array<{
        id: string;
        eventType: string;
        description: string;
        actorName: string | null;
        actorRole: string | null;
        createdAt: Date;
    }>;
    fallback?: {
        reportNumber: string;
        createdAt: Date;
        acceptedAt?: Date | null;
        peDate?: Date | null;
        verifiedAt?: Date | null;
    };
}): CaseHandlingHistoryItem[] {
    const items: CaseHandlingHistoryItem[] = [];
    const entityKeys = new Set<string>();

    for (const row of input.entityHistoryRows ?? []) {
        const meta = formatLeptoEntityHistoryMeta(row.eventType);
        const secBucket = Math.floor(row.createdAt.getTime() / 1000);
        entityKeys.add(`${secBucket}:${(row.actorName ?? 'Sistem').toLowerCase()}`);
        items.push({
            id: `eh-${row.id}`,
            actorName: row.actorName ?? 'Sistem',
            actorRole: row.actorRole,
            description: row.description,
            badge: meta.badge,
            tone: meta.tone,
            createdAt: row.createdAt,
        });
    }

    for (const row of input.auditRows) {
        if (row.action === 'READ_PII') continue;
        const secBucket = Math.floor(row.createdAt.getTime() / 1000);
        const actorKey = (row.actorName ?? 'Sistem').toLowerCase();
        // Prefer richer entityHistory descriptions when both rows fire for the same click.
        if (entityKeys.has(`${secBucket}:${actorKey}`)) continue;
        const formatted = formatLeptoAuditEntry({
            action: row.action,
            entityType: row.entityType,
            changes: row.changes,
        });
        items.push({
            id: `al-${row.id}`,
            actorName: row.actorName ?? 'Sistem',
            actorRole: row.actorRole,
            description: formatted.description,
            badge: formatted.badge,
            tone: formatted.tone,
            createdAt: row.createdAt,
        });
    }

    if (items.length === 0 && input.fallback) {
        items.push({
            id: 'fallback-created',
            actorName: 'Sistem',
            description: `Laporan kasus Leptospirosis (${input.fallback.reportNumber}) tercatat.`,
            badge: 'Laporan Baru',
            tone: 'info',
            createdAt: input.fallback.createdAt,
        });
        if (input.fallback.acceptedAt) {
            items.push({
                id: 'fallback-accepted',
                actorName: 'Puskesmas Wilayah',
                description: 'Penugasan kasus diterima oleh Puskesmas.',
                badge: 'Diterima',
                tone: 'good',
                createdAt: input.fallback.acceptedAt,
            });
        }
        if (input.fallback.peDate) {
            items.push({
                id: 'fallback-pe',
                actorName: 'Petugas PE',
                description: 'Data Penyelidikan Epidemiologi (PE) dicatat.',
                badge: 'PE Dicatat',
                tone: 'good',
                createdAt: input.fallback.peDate,
            });
        }
        if (input.fallback.verifiedAt) {
            items.push({
                id: 'fallback-verified',
                actorName: 'Dinkes',
                description: 'Kasus Leptospirosis diverifikasi Dinkes.',
                badge: 'Terverifikasi',
                tone: 'good',
                createdAt: input.fallback.verifiedAt,
            });
        }
    }

    return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

function formatGhprEntityHistoryMeta(eventType: string): {
    badge: string;
    tone: CaseHandlingHistoryTone;
} {
    switch (eventType) {
        case 'REPORT_CREATED':
        case 'CREATE':
            return { badge: 'Laporan Baru', tone: 'info' };
        case 'REPORT_UPDATED':
            return { badge: 'Perubahan Data', tone: 'neutral' };
        case 'CORRECTION':
            return { badge: 'Koreksi Wilayah', tone: 'warn' };
        case 'ASSIGNMENT':
            return { badge: 'Disposisi / Rujukan', tone: 'info' };
        case 'FINDINGS_RECORDED':
            return { badge: 'Tindak Lanjut', tone: 'accent' };
        case 'VERIFICATION':
            return { badge: 'Verifikasi', tone: 'good' };
        case 'STATUS_CHANGE':
            return { badge: 'Perubahan Status', tone: 'accent' };
        default:
            return { badge: 'Aktivitas', tone: 'accent' };
    }
}

export function formatGhprAuditEntry(input: {
    action: string;
    changes: unknown;
}): {
    description: string;
    badge: string;
    tone: CaseHandlingHistoryTone;
} {
    const map = asChangeMap(input.changes);

    if (input.action === 'CREATE') {
        const reportNumber = asString(map.reportNumber?.to);
        const initialStatus = asString(map.status?.to);
        return {
            description: `Laporan kasus GHPR dibuat${reportNumber ? ` (${reportNumber})` : ''}${initialStatus ? ` · Status: ${formatGhprStatusLabel(initialStatus)}` : ''}.`,
            badge: 'Laporan Baru',
            tone: 'info',
        };
    }

    if (input.action === 'DELETE') {
        return {
            description: 'Laporan kasus GHPR dihapus.',
            badge: 'Dihapus',
            tone: 'bad',
        };
    }

    if (map.status) {
        const fromStatus = asString(map.status.from);
        const toStatus = asString(map.status.to);
        const fromLabel = formatGhprStatusLabel(fromStatus);
        const toLabel = formatGhprStatusLabel(toStatus);
        const reason = asString(map.rejectionReason?.to);
        const notes =
            asString(map.notes?.to) ?? asString(map.crossBorderNotes?.to);
        const city = asString(map.crossBorderTargetCity?.to);

        if (fromStatus === 'DRAFT') {
            return {
                description: `Draf laporan GHPR dikirim (${toLabel}).`,
                badge: 'Dikirim',
                tone: 'info',
            };
        }
        if (toStatus === 'ACCEPTED') {
            return {
                description: 'Penugasan kasus GHPR diterima oleh Puskesmas.',
                badge: 'Diterima',
                tone: 'good',
            };
        }
        if (toStatus === 'PUSKESMAS_REJECTED') {
            return {
                description: `Kasus GHPR dikembalikan oleh Puskesmas${reason ? `: ${reason}` : '.'}`,
                badge: 'Dikembalikan',
                tone: 'bad',
            };
        }
        if (toStatus === 'ARCHIVED_CROSS_BORDER') {
            return {
                description: `Kasus lintas wilayah diteruskan / diarsipkan${city ? ` (${city})` : ''}${notes ? `. Catatan: ${notes}` : '.'}`,
                badge: 'Lintas Wilayah',
                tone: 'warn',
            };
        }
        if (
            input.action === 'VERIFY' ||
            toStatus === 'VERIFIED' ||
            toStatus === 'CLOSED'
        ) {
            return {
                description: `Kasus GHPR ${toStatus === 'CLOSED' ? 'ditutup & diarsipkan' : 'diverifikasi Dinkes'}${notes ? `. Catatan: ${notes}` : '.'}`,
                badge: toStatus === 'CLOSED' ? 'Ditutup' : 'Terverifikasi',
                tone: 'good',
            };
        }
        return {
            description: `Status kasus diperbarui dari ${fromLabel} menjadi ${toLabel}.`,
            badge: 'Status',
            tone: 'accent',
        };
    }

    if (map.rabiesCenterInstitutionId) {
        return {
            description: 'Rujukan Rabies Center diperbarui.',
            badge: 'Rujukan RC',
            tone: 'info',
        };
    }

    if (map.assignedPuskesmasId) {
        return {
            description: 'Kasus didisposisikan ke Puskesmas wilayah.',
            badge: 'Disposisi',
            tone: 'info',
        };
    }

    if (map.observationResult || map.labSpecimenResult) {
        const obsLabel = formatGhprObservationLabel(
            asString(map.observationResult?.to),
        );
        const labResult = asString(map.labSpecimenResult?.to);
        return {
            description: `Pemantauan hewan (HPR) diperbarui${obsLabel ? `: ${obsLabel}` : ''}${labResult ? ` · Lab: ${labResult}` : ''}.`,
            badge: 'Pemantauan HPR',
            tone: 'accent',
        };
    }

    if (map.patientOutcome) {
        const outcomeLabel = formatGhprOutcomeLabel(
            asString(map.patientOutcome.to),
        );
        return {
            description: `Status akhir pasien diperbarui${outcomeLabel ? ` (${outcomeLabel})` : ''}.`,
            badge: 'Status Pasien',
            tone: 'accent',
        };
    }

    if (map.varRegimen || map.doseId || map.varGiven) {
        return {
            description: 'Jadwal atau pemberian dosis VAR/SAR diperbarui.',
            badge: 'VAR / SAR',
            tone: 'accent',
        };
    }

    return {
        description: 'Data laporan kasus GHPR diperbarui.',
        badge: 'Perubahan Data',
        tone: 'neutral',
    };
}

export function buildGhprHandlingHistory(input: {
    auditRows: Array<{
        id: string;
        action: string;
        actorName: string | null;
        actorRole: string | null;
        changes: unknown;
        createdAt: Date;
    }>;
    entityHistoryRows?: Array<{
        id: string;
        eventType: string;
        description: string;
        actorName: string | null;
        actorRole: string | null;
        createdAt: Date;
    }>;
    fallback?: {
        reportNumber: string;
        createdAt: Date;
        acceptedAt?: Date | null;
        animalMonitoringCompletedAt?: Date | null;
        verifiedAt?: Date | null;
    };
}): CaseHandlingHistoryItem[] {
    const items: CaseHandlingHistoryItem[] = [];
    const entityKeys = new Set<string>();

    for (const row of input.entityHistoryRows ?? []) {
        const meta = formatGhprEntityHistoryMeta(row.eventType);
        const secBucket = Math.floor(row.createdAt.getTime() / 1000);
        entityKeys.add(
            `${secBucket}:${(row.actorName ?? 'Sistem').toLowerCase()}`,
        );
        items.push({
            id: `eh-${row.id}`,
            actorName: row.actorName ?? 'Sistem',
            actorRole: row.actorRole,
            description: row.description,
            badge: meta.badge,
            tone: meta.tone,
            createdAt: row.createdAt,
        });
    }

    for (const row of input.auditRows) {
        if (row.action === 'READ_PII') continue;
        const secBucket = Math.floor(row.createdAt.getTime() / 1000);
        const actorKey = (row.actorName ?? 'Sistem').toLowerCase();
        // Prefer richer entityHistory descriptions when both rows fire for the same click.
        if (entityKeys.has(`${secBucket}:${actorKey}`)) continue;
        const formatted = formatGhprAuditEntry({
            action: row.action,
            changes: row.changes,
        });
        items.push({
            id: `al-${row.id}`,
            actorName: row.actorName ?? 'Sistem',
            actorRole: row.actorRole,
            description: formatted.description,
            badge: formatted.badge,
            tone: formatted.tone,
            createdAt: row.createdAt,
        });
    }

    if (items.length === 0 && input.fallback) {
        items.push({
            id: 'fallback-created',
            actorName: 'Sistem',
            description: `Laporan kasus GHPR (${input.fallback.reportNumber}) tercatat.`,
            badge: 'Laporan Baru',
            tone: 'info',
            createdAt: input.fallback.createdAt,
        });
        if (input.fallback.acceptedAt) {
            items.push({
                id: 'fallback-accepted',
                actorName: 'Puskesmas Wilayah',
                description: 'Penugasan kasus GHPR diterima oleh Puskesmas.',
                badge: 'Diterima',
                tone: 'good',
                createdAt: input.fallback.acceptedAt,
            });
        }
        if (input.fallback.animalMonitoringCompletedAt) {
            items.push({
                id: 'fallback-animal-monitoring',
                actorName: 'DKPPP',
                description: 'Pemantauan hewan (HPR) 14 hari selesai dicatat.',
                badge: 'Pemantauan HPR',
                tone: 'accent',
                createdAt: input.fallback.animalMonitoringCompletedAt,
            });
        }
        if (input.fallback.verifiedAt) {
            items.push({
                id: 'fallback-verified',
                actorName: 'Dinkes',
                description: 'Kasus GHPR diverifikasi Dinkes.',
                badge: 'Terverifikasi',
                tone: 'good',
                createdAt: input.fallback.verifiedAt,
            });
        }
    }

    return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
