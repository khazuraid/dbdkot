import { PAGHBTB_OUTCOME_LABEL, PAGHBTB_STATUS_LABEL } from './paghbtb-labels';
import { STATUS_LABEL, type ReportStatus } from './report-labels';

export type CaseHandlingHistoryTone =
    | 'accent'
    | 'good'
    | 'warn'
    | 'bad'
    | 'info'
    | 'neutral';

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
    return (
        (PAGHBTB_STATUS_LABEL as Record<string, string>)[status] ?? status
    );
}

function formatPaghbtbOutcomeLabel(outcome: string | null): string | null {
    if (!outcome) return null;
    return (
        (PAGHBTB_OUTCOME_LABEL as Record<string, string>)[outcome] ?? outcome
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
                description:
                    'Penugasan kasus PAGHBTB diterima oleh Puskesmas.',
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

    return items.sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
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

    return items.sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
}
