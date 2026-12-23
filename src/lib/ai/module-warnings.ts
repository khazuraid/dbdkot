import type {
    AiAlertSeverity,
    AiEntityType,
    AiProgram,
    AiRadarSnapshot,
} from './types';

export type ModuleRowWarningKind =
    | 'INPUT_ERROR'
    | 'SLA_RISK'
    | 'VAR_DROPOUT'
    | 'AUTO_ROUTING'
    | 'CLUSTER';

export type ModuleRowWarning = {
    kind: ModuleRowWarningKind;
    severity: AiAlertSeverity;
    label: string;
    detail: string;
    href: string;
};

export type ModuleAiSummaryItem = {
    id: string;
    reportNumber: string;
    kind: ModuleRowWarningKind;
    severity: AiAlertSeverity;
    label: string;
    detail: string;
    href: string;
};

export type ModuleAiWarningSummary = {
    totalAffectedCases: number;
    inputErrorCount: number;
    slaRiskCount: number;
    varDropoutCount: number;
    autoRoutingCount: number;
    clusterCount: number;
    hasCritical: boolean;
    topItems: ModuleAiSummaryItem[];
};

export type ModuleProgram = Exclude<AiProgram, 'ALL'>;

const SEVERITY_RANK: Record<AiAlertSeverity, number> = {
    CRITICAL: 4,
    HIGH: 3,
    MEDIUM: 2,
    LOW: 1,
};

export function detailPathForEntity(
    entityType: AiEntityType,
    entityId: string,
): string {
    switch (entityType) {
        case 'REPORT_RS':
            return `/laporan/${entityId}`;
        case 'REPORT_PE':
            return `/pe/${entityId}`;
        case 'ABJ_SURVEY':
            return `/abj/${entityId}`;
        case 'GHPR_REPORT':
            return `/ghpr/${entityId}`;
        case 'PAGHBTB_REPORT':
            return `/paghbtb/${entityId}`;
        case 'LEPTO_REPORT':
            return `/lepto/${entityId}`;
        case 'FOGGING_CYCLE':
            return '/tindak-lanjut';
        case 'GHPR_SERUM_STOCK':
            return '/ghpr/stok';
        case 'ASSET':
            return '/aset';
    }
}

export function editPathForModuleEntity(
    entityType: AiEntityType,
    entityId: string,
): string {
    switch (entityType) {
        case 'REPORT_RS':
            return `/laporan/${entityId}/edit`;
        case 'REPORT_PE':
            return `/pe/${entityId}/edit`;
        case 'ABJ_SURVEY':
            return `/abj/${entityId}/edit`;
        case 'GHPR_REPORT':
            return `/ghpr/${entityId}/edit`;
        case 'PAGHBTB_REPORT':
            return `/paghbtb/${entityId}/edit`;
        case 'LEPTO_REPORT':
            return `/lepto/${entityId}/edit`;
        default:
            return detailPathForEntity(entityType, entityId);
    }
}

/**
 * Resolves a safe href for an entity: edit URL only when the actor can edit.
 */
export function safeHrefForEntity(
    entityType: AiEntityType,
    entityId: string,
    canEdit: boolean,
    preferEdit: boolean,
): string {
    if (canEdit && preferEdit) {
        return editPathForModuleEntity(entityType, entityId);
    }
    return detailPathForEntity(entityType, entityId);
}

const REPORT_ENTITY_BY_PROGRAM: Record<ModuleProgram, AiEntityType> = {
    DBD: 'REPORT_RS',
    GHPR: 'GHPR_REPORT',
    PAGHBTB: 'PAGHBTB_REPORT',
    LEPTO: 'LEPTO_REPORT',
};

/**
 * Builds inline per-row warnings AND a module banner summary from an already
 * tenant-filtered `AiRadarSnapshot`.
 *
 * Double-lock guarantee:
 * - `warningsById` ONLY attaches entries to IDs present in `visibleRowIds`
 *   (which were loaded by the module's SQL tenant-scoped query).
 * - `summary` aggregates strictly from the tenant-filtered `snapshot`.
 */
export function buildModuleAiWarnings(params: {
    snapshot: AiRadarSnapshot;
    program: ModuleProgram;
    visibleRowIds: readonly string[];
    canEdit: boolean;
}): {
    warningsById: Record<string, ModuleRowWarning[]>;
    summary: ModuleAiWarningSummary;
} {
    const { snapshot, program, visibleRowIds, canEdit } = params;
    const visibleSet = new Set(visibleRowIds);
    const reportEntity = REPORT_ENTITY_BY_PROGRAM[program];

    const warningsById: Record<string, ModuleRowWarning[]> = {};
    const affectedIds = new Set<string>();
    const allSummaryItems: ModuleAiSummaryItem[] = [];

    let inputErrorCount = 0;
    let slaRiskCount = 0;
    let varDropoutCount = 0;
    let autoRoutingCount = 0;
    let clusterCount = 0;
    let hasCritical = false;

    const pushRowWarning = (id: string, warning: ModuleRowWarning) => {
        if (!visibleSet.has(id)) return;
        const arr = warningsById[id] ?? [];
        arr.push(warning);
        warningsById[id] = arr;
    };

    const registerItem = (item: ModuleAiSummaryItem) => {
        affectedIds.add(item.id);
        if (item.severity === 'CRITICAL') hasCritical = true;
        allSummaryItems.push(item);
        pushRowWarning(item.id, {
            kind: item.kind,
            severity: item.severity,
            label: item.label,
            detail: item.detail,
            href: item.href,
        });
    };

    // 1. Input errors (strictly matching this module's report entity type)
    for (const err of snapshot.inputErrorFindings) {
        if (err.program !== program || err.entityType !== reportEntity) continue;
        inputErrorCount += 1;
        registerItem({
            id: err.entityId,
            reportNumber: err.reportNumber,
            kind: 'INPUT_ERROR',
            severity: err.severity,
            label: 'Salah Input',
            detail: err.summary,
            href: safeHrefForEntity(err.entityType, err.entityId, canEdit, true),
        });
    }

    // 2. SLA breach predictions
    for (const sla of snapshot.slaRisks) {
        if (sla.program !== program || sla.entityType !== reportEntity) continue;
        slaRiskCount += 1;
        const hrs = Math.max(0, Math.round(sla.remainingHours));
        registerItem({
            id: sla.entityId,
            reportNumber: sla.reportNumber,
            kind: 'SLA_RISK',
            severity: sla.severity,
            label: `SLA <${hrs}j`,
            detail: sla.reason,
            href: safeHrefForEntity(
                sla.entityType,
                sla.entityId,
                canEdit,
                false,
            ),
        });
    }

    // 3. GHPR VAR drop-out risks
    if (program === 'GHPR') {
        for (const v of snapshot.varDropouts) {
            varDropoutCount += 1;
            registerItem({
                id: v.ghprReportId,
                reportNumber: v.reportNumber,
                kind: 'VAR_DROPOUT',
                severity: v.severity,
                label: 'Putus VAR',
                detail: `${v.nextDoseLabel}: ${v.reasons.join('; ')}`,
                href: detailPathForEntity('GHPR_REPORT', v.ghprReportId),
            });
        }
    }

    // 4. Auto-routing suggestions (DBD city-level)
    if (program === 'DBD') {
        for (const s of snapshot.autoRoutingSuggestions) {
            autoRoutingCount += 1;
            registerItem({
                id: s.reportId,
                reportNumber: s.reportNumber,
                kind: 'AUTO_ROUTING',
                severity: 'MEDIUM',
                label: 'Saran Routing',
                detail: `Rekomendasi: ${s.puskesmasName ?? s.kelurahan} (${s.confidencePercent}% yakin)`,
                href: detailPathForEntity('REPORT_RS', s.reportId),
            });
        }
    }

    // 5. Spatial clusters matching this module
    for (const c of snapshot.clusters) {
        if (c.program !== program) continue;
        clusterCount += 1;
        if (c.severity === 'CRITICAL') hasCritical = true;
        for (const rid of c.reportIds) {
            if (!visibleSet.has(rid)) continue;
            pushRowWarning(rid, {
                kind: 'CLUSTER',
                severity: c.severity,
                label: `Klaster AI`,
                detail: `Klaster ${c.caseCount} kasus dalam radius ≤${c.radiusMeters} m (Kel. ${c.kelurahan ?? '-'})`,
                href: detailPathForEntity(reportEntity, rid),
            });
            affectedIds.add(rid);
        }
    }

    // Sort warnings inside each row by severity descending
    for (const key of Object.keys(warningsById)) {
        warningsById[key].sort(
            (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity],
        );
    }

    // Pick top 5 highest-severity unique items for the banner strip
    allSummaryItems.sort(
        (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity],
    );
    const seen = new Set<string>();
    const topItems: ModuleAiSummaryItem[] = [];
    for (const item of allSummaryItems) {
        const dedupeKey = `${item.id}:${item.kind}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        topItems.push(item);
        if (topItems.length >= 5) break;
    }

    return {
        warningsById,
        summary: {
            totalAffectedCases: affectedIds.size,
            inputErrorCount,
            slaRiskCount,
            varDropoutCount,
            autoRoutingCount,
            clusterCount,
            hasCritical,
            topItems,
        },
    };
}
