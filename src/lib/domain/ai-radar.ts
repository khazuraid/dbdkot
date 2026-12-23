import crypto from 'node:crypto';
import {
    and,
    desc,
    eq,
    gte,
    inArray,
    isNotNull,
    lt,
    notInArray,
    sql,
} from 'drizzle-orm';
import Redis from 'ioredis';
import { getDb } from '@/db';
import {
    abjSurveys,
    aiAlerts,
    aiWebhookEndpoints,
    assets,
    auditLogs,
    crossBorderReferrals,
    foggingCycles,
    ghprReports,
    ghprSerumMovements,
    ghprSerumStocks,
    ghprVarDoses,
    institutions,
    kelurahan as kelurahanTable,
    leptospirosisReports,
    paghbtbReports,
    reportsPE,
    reportsRS,
} from '@/db/schema';
import { suggestAutoRouting } from '@/lib/ai/auto-routing';
import { computeKelurahanRiskScore } from '@/lib/ai/ears-klb';
import {
    analyzeContainerBreeding,
    computeFacilityQualityScores,
    detectCrossBorderSurges,
    detectFieldDataQualityAnomalies,
    detectFoggingRebounds,
    detectMultiHazardZones,
    detectSecurityAnomalies,
    detectSilentFacilities,
    predictSlaRisks,
    predictVarDropouts,
} from '@/lib/ai/extra-detectors';
import {
    evaluateInputErrors,
    sanitizeErrorFactorsForStorage,
} from '@/lib/ai/input-error-guard';
import { generateExecutiveSummary } from '@/lib/ai/nlg-summary';
import { buildAllRolePriorities } from '@/lib/ai/priority-actions';
import { detectMultiModuleClusters } from '@/lib/ai/spatial-cluster';
import { analyzeSerumStockForecasts } from '@/lib/ai/stock-forecast';
import {
    computeEndemicChannelSeries,
    getIsoEpiWeek,
} from '@/lib/ai/trend-forecast';
import type {
    AiAlertCategory,
    AiAlertFactor,
    AiAlertRecord,
    AiAlertSeverity,
    AiAlertStatus,
    AiEntityType,
    AiProgram,
    AiRadarSnapshot,
    OpenWaWebhookHealth,
    PostInputErrorFinding,
} from '@/lib/ai/types';
import { analyzeVectorLogistics } from '@/lib/ai/vector-logistics-forecast';
import { audit } from '@/lib/audit';
import { getOpenWaWebhookHealthSummary } from '@/lib/openwa-webhook';
import {
    hasPermission,
    isSuperAdminAccount,
    type PermissionKey,
} from '@/lib/permissions';
import type { Actor } from '@/lib/session';
import {
    buildZeroPiiWebhookPayload,
    shouldSendToWebhookEndpoint,
} from './ai-webhook';
import { insertNotifications } from './notify';
import { buildWaAiAlertMessage } from './wa-templates';

export const AI_RADAR_CACHE_KEY = 'wali-epi:ai:radar:v1';

/**
 * Mirrors `reportTenantScopeSql` kelurahan normalization so snapshot filtering
 * matches SQL tenant scoping verbatim.
 */
export function normalizeKelurahanName(raw?: string | null): string {
    return (raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/^(kelurahan|kel\.?|desa|ds\.?)\s+/, '')
        .replace(/\s+/g, ' ');
}
export const AI_RADAR_LOCK_KEY = 'wali-epi:ai:radar:lock';
export const AI_RADAR_DEBOUNCE_KEY = 'wali-epi:ai:radar:debounce';
export const AI_RADAR_TTL_SEC = 600; // 10 minutes
export const AI_RADAR_LOCK_TTL_SEC = 60;
export const AI_RADAR_DEBOUNCE_TTL_SEC = 60;

const globalForAiRedis = globalThis as unknown as {
    aiRadarRedis?: Redis;
};

function getAiRedis(): Redis | null {
    const url = process.env.REDIS_URL?.trim();
    if (!url) return null;
    if (!globalForAiRedis.aiRadarRedis) {
        globalForAiRedis.aiRadarRedis = new Redis(url, {
            maxRetriesPerRequest: 1,
            enableOfflineQueue: false,
            connectTimeout: 1_500,
            lazyConnect: true,
        });
        globalForAiRedis.aiRadarRedis.on('error', () => {
            // Suppress unhandled error events; callers fall back gracefully.
        });
    }
    return globalForAiRedis.aiRadarRedis;
}

async function redisGet(key: string): Promise<string | null> {
    const client = getAiRedis();
    if (!client) return null;
    try {
        if (client.status === 'wait') await client.connect();
        return await Promise.race([
            client.get(key),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1_500)),
        ]);
    } catch {
        return null;
    }
}

async function redisSetEx(
    key: string,
    ttlSec: number,
    value: string,
    nx = false,
): Promise<boolean> {
    const client = getAiRedis();
    if (!client) return false;
    try {
        if (client.status === 'wait') await client.connect();
        const res = nx
            ? await client.set(key, value, 'EX', ttlSec, 'NX')
            : await client.set(key, value, 'EX', ttlSec);
        return res === 'OK';
    } catch {
        return false;
    }
}

async function redisDel(key: string): Promise<void> {
    const client = getAiRedis();
    if (!client) return;
    try {
        if (client.status === 'wait') await client.connect();
        await client.del(key);
    } catch {
        // ignore
    }
}

function makeShortCode(alertKey: string): string {
    return crypto
        .createHash('sha1')
        .update(alertKey)
        .digest('hex')
        .slice(0, 6)
        .toUpperCase();
}

function dayBucket(now: Date, daysWindow = 1): string {
    const dayIndex = Math.floor(now.getTime() / (daysWindow * 86_400_000));
    return `d${dayIndex}`;
}

function emptyEndemicChannel(program: AiProgram, now: Date) {
    return computeEndemicChannelSeries({
        program,
        historyRows: [],
        recentWeeklyCounts: [],
        now,
    });
}

function editPathForEntity(entityType: AiEntityType, entityId: string): string {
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
        case 'FOGGING_CYCLE':
            return `/tindak-lanjut`;
        case 'GHPR_SERUM_STOCK':
            return `/ghpr/stok`;
        case 'ASSET':
            return `/aset`;
    }
}

type PendingAlertDraft = {
    alertKey: string;
    category: AiAlertCategory;
    program: AiProgram;
    severity: AiAlertSeverity;
    entityType: AiEntityType | null;
    entityId: string | null;
    kelurahan: string | null;
    institutionId: string | null;
    title: string;
    summary: string;
    factors: AiAlertFactor[];
    notifyRoles: Array<'DINKES' | 'ADMIN' | 'PUSKESMAS' | 'DKPPP' | 'LINSEK'>;
    sendWa: boolean;
};

/**
 * Core lightweight AI radar sweep (target < 120 ms, zero bulk PII decryption).
 * Persists deduplicated alerts into `ai_alerts`, auto-resolves fixed input errors,
 * auto-purges rows > 90 days, updates Redis snapshot, dispatches In-App/WA & outbound webhooks.
 */
export async function runAiRadarSweep(): Promise<{
    snapshot: AiRadarSnapshot;
    sweepDurationMs: number;
    alertsUpserted: number;
    alertsResolved: number;
    purgedCount: number;
}> {
    const startMs = Date.now();
    const now = new Date();
    const db = getDb();

    const d90 = new Date(now.getTime() - 90 * 86_400_000);
    const d30 = new Date(now.getTime() - 30 * 86_400_000);
    const d14 = new Date(now.getTime() - 14 * 86_400_000);
    const d60 = new Date(now.getTime() - 60 * 86_400_000);
    const EXCLUDED_STATUSES = [
        'DRAFT',
        'REJECTED',
        'ARCHIVED_CROSS_BORDER',
    ] as const;

    // Fetch compact non-PII columns in parallel
    const [
        instRows,
        kelRows,
        dbdRows,
        ghprRows,
        paghbtbRows,
        leptoRows,
        abjRows,
        foggingRows,
        serumStocksRows,
        serumMoveRows,
        assetRows,
        peRows,
        varDoseRows,
        webhookHealth,
        offHoursAuditRows,
        pinFailRows,
    ] = await Promise.all([
        db
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
                kelurahanList: institutions.kelurahanList,
                isActive: institutions.isActive,
            })
            .from(institutions)
            .where(eq(institutions.isActive, true))
            .catch(() => []),
        db
            .select({
                id: kelurahanTable.id,
                name: kelurahanTable.name,
                kecamatan: kelurahanTable.kecamatan,
                kota: kelurahanTable.kota,
                boundaryGeojson: kelurahanTable.boundaryGeojson,
                rtCountsByRw: kelurahanTable.rtCountsByRw,
            })
            .from(kelurahanTable)
            .catch(() => []),
        db
            .select({
                id: reportsRS.id,
                reportNumber: reportsRS.reportNumber,
                institutionId: reportsRS.institutionId,
                assignedPuskesmasId: reportsRS.assignedPuskesmasId,
                kelurahan: reportsRS.kelurahan,
                kecamatan: reportsRS.kecamatan,
                kota: reportsRS.kota,
                rt: reportsRS.rt,
                rw: reportsRS.rw,
                latitude: reportsRS.latitude,
                longitude: reportsRS.longitude,
                caseType: reportsRS.caseType,
                status: reportsRS.status,
                plateletCount: reportsRS.plateletCount,
                hematocrit: reportsRS.hematocrit,
                symptomOnsetDate: reportsRS.symptomOnsetDate,
                admissionDate: reportsRS.admissionDate,
                diagnosisDate: reportsRS.diagnosisDate,
                dischargeDate: reportsRS.dischargeDate,
                assignedAt: reportsRS.assignedAt,
                acceptedAt: reportsRS.acceptedAt,
                puskesmasReviewedAt: reportsRS.puskesmasReviewedAt,
                rejectionCategory: reportsRS.rejectionCategory,
                crossBorderTargetCity: reportsRS.crossBorderTargetCity,
                createdAt: reportsRS.createdAt,
            })
            .from(reportsRS)
            .where(
                and(
                    gte(reportsRS.createdAt, d90),
                    notInArray(reportsRS.status, [...EXCLUDED_STATUSES]),
                ),
            )
            .catch(() => []),
        db
            .select({
                id: ghprReports.id,
                reportNumber: ghprReports.reportNumber,
                institutionId: ghprReports.institutionId,
                assignedPuskesmasId: ghprReports.assignedPuskesmasId,
                kelurahan: ghprReports.kelurahan,
                kecamatan: ghprReports.kecamatan,
                kota: ghprReports.kota,
                latitude: ghprReports.latitude,
                longitude: ghprReports.longitude,
                exposureCategory: ghprReports.exposureCategory,
                isHighRiskWound: ghprReports.isHighRiskWound,
                varGiven: ghprReports.varGiven,
                varRegimen: ghprReports.varRegimen,
                sarGiven: ghprReports.sarGiven,
                sarType: ghprReports.sarType,
                sarDose: ghprReports.sarDose,
                animalType: ghprReports.animalType,
                animalTypeOther: ghprReports.animalTypeOther,
                incidentAt: ghprReports.incidentAt,
                treatmentDate: ghprReports.treatmentDate,
                isKlbAlert: ghprReports.isKlbAlert,
                status: ghprReports.status,
                assignedAt: ghprReports.assignedAt,
                rejectionCategory: ghprReports.rejectionCategory,
                crossBorderTargetCity: ghprReports.crossBorderTargetCity,
                createdAt: ghprReports.createdAt,
            })
            .from(ghprReports)
            .where(
                and(
                    gte(ghprReports.createdAt, d90),
                    notInArray(ghprReports.status, [...EXCLUDED_STATUSES]),
                ),
            )
            .catch(() => []),
        db
            .select({
                id: paghbtbReports.id,
                reportNumber: paghbtbReports.reportNumber,
                institutionId: paghbtbReports.institutionId,
                assignedPuskesmasId: paghbtbReports.assignedPuskesmasId,
                kelurahan: paghbtbReports.kelurahan,
                kecamatan: paghbtbReports.kecamatan,
                latitude: paghbtbReports.latitude,
                longitude: paghbtbReports.longitude,
                envenomationGrade: paghbtbReports.envenomationGrade,
                antivenomGiven: paghbtbReports.antivenomGiven,
                antivenomVialCount: paghbtbReports.antivenomVialCount,
                antivenomTotalVials: paghbtbReports.antivenomTotalVials,
                biteCount: paghbtbReports.biteCount,
                incidentAt: paghbtbReports.incidentAt,
                treatmentDate: paghbtbReports.treatmentDate,
                isSevereAlert: paghbtbReports.isSevereAlert,
                status: paghbtbReports.status,
                rejectionCategory: paghbtbReports.rejectionCategory,
                crossBorderTargetCity: paghbtbReports.crossBorderTargetCity,
                createdAt: paghbtbReports.createdAt,
            })
            .from(paghbtbReports)
            .where(
                and(
                    gte(paghbtbReports.createdAt, d90),
                    notInArray(paghbtbReports.status, [...EXCLUDED_STATUSES]),
                ),
            )
            .catch(() => []),
        db
            .select({
                id: leptospirosisReports.id,
                reportNumber: leptospirosisReports.reportNumber,
                institutionId: leptospirosisReports.institutionId,
                assignedPuskesmasId: leptospirosisReports.assignedPuskesmasId,
                kelurahan: leptospirosisReports.kelurahan,
                kecamatan: leptospirosisReports.kecamatan,
                latitude: leptospirosisReports.latitude,
                longitude: leptospirosisReports.longitude,
                onsetDate: leptospirosisReports.onsetDate,
                admissionDate: leptospirosisReports.admissionDate,
                outcomeDate: leptospirosisReports.outcomeDate,
                medicationDate: leptospirosisReports.medicationDate,
                isKlbAlert: leptospirosisReports.isKlbAlert,
                status: leptospirosisReports.status,
                rejectionCategory: leptospirosisReports.rejectionCategory,
                crossBorderTargetCity: leptospirosisReports.crossBorderTargetCity,
                createdAt: leptospirosisReports.createdAt,
            })
            .from(leptospirosisReports)
            .where(
                and(
                    gte(leptospirosisReports.createdAt, d90),
                    notInArray(leptospirosisReports.status, [...EXCLUDED_STATUSES]),
                ),
            )
            .catch(() => []),
        db
            .select({
                id: abjSurveys.id,
                institutionId: abjSurveys.institutionId,
                kelurahanName: abjSurveys.kelurahanName,
                kecamatan: abjSurveys.kecamatan,
                abj: abjSurveys.abj,
                housesInspected: abjSurveys.housesInspected,
                housesPositive: abjSurveys.housesPositive,
                containersInspected: abjSurveys.containersInspected,
                containersPositive: abjSurveys.containersPositive,
                abateDistributed: abjSurveys.abateDistributed,
                abateGram: abjSurveys.abateGram,
                containerBreakdown: abjSurveys.containerBreakdown,
                surveyDate: abjSurveys.surveyDate,
                status: abjSurveys.status,
            })
            .from(abjSurveys)
            .where(gte(abjSurveys.surveyDate, d90))
            .catch(() => []),
        db
            .select({
                id: foggingCycles.id,
                reportRSId: foggingCycles.reportRSId,
                institutionId: foggingCycles.institutionId,
                cycleNumber: foggingCycles.cycleNumber,
                status: foggingCycles.status,
                executedAt: foggingCycles.executedAt,
                abateUsedKg: foggingCycles.abateUsedKg,
                insecticideUsedLiter: foggingCycles.insecticideUsedLiter,
                totalBudget: foggingCycles.totalBudget,
            })
            .from(foggingCycles)
            .where(gte(foggingCycles.createdAt, d90))
            .catch(() => []),
        db
            .select({
                id: ghprSerumStocks.id,
                institutionId: ghprSerumStocks.institutionId,
                productType: ghprSerumStocks.productType,
                currentStock: ghprSerumStocks.currentStock,
                minimumStock: ghprSerumStocks.minimumStock,
                expiryDate: ghprSerumStocks.expiryDate,
                isActive: ghprSerumStocks.isActive,
            })
            .from(ghprSerumStocks)
            .where(eq(ghprSerumStocks.isActive, true))
            .catch(() => []),
        db
            .select({
                stockId: ghprSerumMovements.stockId,
                movementType: ghprSerumMovements.movementType,
                quantity: ghprSerumMovements.quantity,
                createdAt: ghprSerumMovements.createdAt,
            })
            .from(ghprSerumMovements)
            .where(gte(ghprSerumMovements.createdAt, d30))
            .catch(() => []),
        db
            .select({
                id: assets.id,
                name: assets.name,
                category: assets.category,
                unit: assets.unit,
                currentStock: assets.currentStock,
                minimumStock: assets.minimumStock,
                institutionId: assets.institutionId,
                isActive: assets.isActive,
            })
            .from(assets)
            .where(eq(assets.isActive, true))
            .catch(() => []),
        db
            .select({
                id: reportsPE.id,
                reportRSId: reportsPE.reportRSId,
                institutionId: reportsPE.institutionId,
                housesInspected: reportsPE.housesInspected,
                housesPositive: reportsPE.housesPositive,
                containersInspected: reportsPE.containersInspected,
                containersPositive: reportsPE.containersPositive,
                peDate: reportsPE.peDate,
            })
            .from(reportsPE)
            .where(gte(reportsPE.createdAt, d90))
            .catch(() => []),
        db
            .select({
                ghprReportId: ghprVarDoses.ghprReportId,
                dayLabel: ghprVarDoses.dayLabel,
                scheduledDate: ghprVarDoses.scheduledDate,
                status: ghprVarDoses.status,
            })
            .from(ghprVarDoses)
            .where(
                and(
                    eq(ghprVarDoses.status, 'SCHEDULED'),
                    isNotNull(ghprVarDoses.scheduledDate),
                ),
            )
            .catch(() => []),
        getOpenWaWebhookHealthSummary().catch(
            (): OpenWaWebhookHealth => ({
                healthy: true,
                sessionStatus: null,
                lastEventAt: null,
                lastAckAt: null,
                warnings: [],
            }),
        ),
        db
            .select({
                userId: auditLogs.userId,
                n: sql<number>`count(*)::int`,
            })
            .from(auditLogs)
            .where(
                and(
                    gte(auditLogs.createdAt, new Date(now.getTime() - 24 * 3_600_000)),
                    inArray(auditLogs.action, ['READ_PII']),
                    sql`(extract(hour from ${auditLogs.createdAt} at time zone 'Asia/Jakarta') >= 21 or extract(hour from ${auditLogs.createdAt} at time zone 'Asia/Jakarta') < 6)`,
                ),
            )
            .groupBy(auditLogs.userId)
            .catch(() => []),
        db
            .select({
                id: crossBorderReferrals.id,
                reportNumber: crossBorderReferrals.reportNumber,
                failedPinAttempts: crossBorderReferrals.failedPinAttempts,
            })
            .from(crossBorderReferrals)
            .where(gte(crossBorderReferrals.failedPinAttempts, 5))
            .catch(() => []),
    ]);

    const instMap = new Map(instRows.map((i) => [i.id, i]));
    const kelToPuskesmas = new Map<string, { id: string; name: string }>();
    const puskesmasKelurahanMap: Record<string, string[]> = {};
    for (const inst of instRows) {
        if (inst.type !== 'PUSKESMAS') continue;
        const normalizedList: string[] = [];
        for (const k of inst.kelurahanList ?? []) {
            const norm = normalizeKelurahanName(k);
            if (!norm) continue;
            normalizedList.push(norm);
            kelToPuskesmas.set(k.trim().toLowerCase(), {
                id: inst.id,
                name: inst.name,
            });
        }
        puskesmasKelurahanMap[inst.id] = Array.from(new Set(normalizedList));
    }

    // Latest ABJ per kelurahan
    const latestAbjByKel = new Map<string, number>();
    const abjSorted = abjRows
        .slice()
        .sort((a, b) => b.surveyDate.getTime() - a.surveyDate.getTime());
    for (const s of abjSorted) {
        const key = s.kelurahanName.trim().toLowerCase();
        if (!latestAbjByKel.has(key)) {
            latestAbjByKel.set(key, Number(s.abj));
        }
    }

    // 1. Multi-module spatial clusters
    const clusterPoints = [
        ...dbdRows.flatMap((r) =>
            r.latitude !== null && r.longitude !== null
                ? [
                      {
                          id: r.id,
                          program: 'DBD' as const,
                          latitude: r.latitude,
                          longitude: r.longitude,
                          createdAt: r.createdAt,
                          kelurahan: r.kelurahan,
                          kecamatan: r.kecamatan,
                          institutionId: r.assignedPuskesmasId ?? r.institutionId,
                      },
                  ]
                : [],
        ),
        ...ghprRows.flatMap((r) =>
            r.latitude !== null && r.longitude !== null
                ? [
                      {
                          id: r.id,
                          program: 'GHPR' as const,
                          latitude: r.latitude,
                          longitude: r.longitude,
                          createdAt: r.createdAt,
                          kelurahan: r.kelurahan,
                          kecamatan: r.kecamatan,
                          institutionId: r.assignedPuskesmasId ?? r.institutionId,
                      },
                  ]
                : [],
        ),
        ...leptoRows.flatMap((r) =>
            r.latitude !== null && r.longitude !== null
                ? [
                      {
                          id: r.id,
                          program: 'LEPTO' as const,
                          latitude: r.latitude,
                          longitude: r.longitude,
                          createdAt: r.createdAt,
                          kelurahan: r.kelurahan,
                          kecamatan: r.kecamatan,
                          institutionId: r.assignedPuskesmasId ?? r.institutionId,
                      },
                  ]
                : [],
        ),
        ...paghbtbRows.flatMap((r) =>
            r.latitude !== null && r.longitude !== null
                ? [
                      {
                          id: r.id,
                          program: 'PAGHBTB' as const,
                          latitude: r.latitude,
                          longitude: r.longitude,
                          createdAt: r.createdAt,
                          kelurahan: r.kelurahan,
                          kecamatan: r.kecamatan,
                          institutionId: r.assignedPuskesmasId ?? r.institutionId,
                      },
                  ]
                : [],
        ),
    ];
    const clusters = detectMultiModuleClusters(clusterPoints);

    // 2. Kelurahan Risk Scores + EARS (DBD primary + active multi-module counts)
    const weeklyIndexFor = (dt: Date): number => {
        const weeksAgo = Math.floor(
            (now.getTime() - dt.getTime()) / (7 * 86_400_000),
        );
        return 11 - weeksAgo; // 0..11 where 11 is current week
    };

    const kelStats = new Map<
        string,
        {
            kelurahan: string;
            kecamatan: string | null;
            puskesmasId: string | null;
            weekly: number[];
            cases14d: number;
            severe14d: number;
            overdueSla: number;
        }
    >();

    for (const r of dbdRows) {
        const kelName = (r.kelurahan ?? '').trim();
        if (!kelName) continue;
        const key = kelName.toLowerCase();
        const st = kelStats.get(key) ?? {
            kelurahan: kelName,
            kecamatan: r.kecamatan,
            puskesmasId:
                r.assignedPuskesmasId ?? kelToPuskesmas.get(key)?.id ?? null,
            weekly: new Array<number>(12).fill(0),
            cases14d: 0,
            severe14d: 0,
            overdueSla: 0,
        };
        const wkIdx = weeklyIndexFor(r.createdAt);
        if (wkIdx >= 0 && wkIdx < 12) st.weekly[wkIdx] += 1;
        if (r.createdAt >= d14) {
            st.cases14d += 1;
            if (r.caseType === 'DSS' || r.caseType === 'DHF') {
                st.severe14d += 1;
            }
        }
        if (
            r.status === 'ASSIGNED' &&
            !r.puskesmasReviewedAt &&
            now.getTime() - r.createdAt.getTime() > 24 * 3_600_000
        ) {
            st.overdueSla += 1;
        }
        kelStats.set(key, st);
    }

    const kelurahanRisks = Array.from(kelStats.entries())
        .map(([key, st]) => {
            const activeClusterCount = clusters.filter(
                (c) =>
                    c.program === 'DBD' &&
                    (c.kelurahan ?? '').trim().toLowerCase() === key,
            ).length;
            return computeKelurahanRiskScore({
                kelurahan: st.kelurahan,
                kecamatan: st.kecamatan,
                puskesmasId: st.puskesmasId,
                program: 'DBD',
                weeklyCounts: st.weekly,
                cases14d: st.cases14d,
                latestAbj: latestAbjByKel.get(key) ?? null,
                activeClusterCount,
                severeCases14d: st.severe14d,
                overdueSlaCount: st.overdueSla,
            });
        })
        .sort((a, b) => b.score - a.score);

    // 3. Endemic Channels (3-year SQL aggregate for DBD + current 12w for all 4 modules)
    const threeYearsAgo = new Date(
        Date.UTC(now.getUTCFullYear() - 3, 0, 1),
    );
    const dbdHistoryRows = await db
        .select({
            year: sql<number>`extract(isoyear from ${reportsRS.createdAt})::int`,
            epiWeek: sql<number>`extract(week from ${reportsRS.createdAt})::int`,
            count: sql<number>`count(*)::int`,
        })
        .from(reportsRS)
        .where(
            and(
                gte(reportsRS.createdAt, threeYearsAgo),
                notInArray(reportsRS.status, [...EXCLUDED_STATUSES]),
            ),
        )
        .groupBy(
            sql`extract(isoyear from ${reportsRS.createdAt})`,
            sql`extract(week from ${reportsRS.createdAt})`,
        )
        .catch(() => []);

    const buildRecent12Weeks = (items: ReadonlyArray<{ createdAt: Date }>) => {
        const arr = new Array<number>(12).fill(0);
        for (const it of items) {
            const idx = weeklyIndexFor(it.createdAt);
            if (idx >= 0 && idx < 12) arr[idx] += 1;
        }
        return arr;
    };

    const currentSeriesRows = (items: ReadonlyArray<{ createdAt: Date }>) => {
        const map = new Map<string, { year: number; epiWeek: number; count: number }>();
        for (const it of items) {
            const { year, epiWeek } = getIsoEpiWeek(it.createdAt);
            const k = `${year}:${epiWeek}`;
            const cur = map.get(k) ?? { year, epiWeek, count: 0 };
            cur.count += 1;
            map.set(k, cur);
        }
        return Array.from(map.values());
    };

    const endemicChannels = {
        DBD: computeEndemicChannelSeries({
            program: 'DBD',
            historyRows: dbdHistoryRows,
            recentWeeklyCounts: buildRecent12Weeks(dbdRows),
            now,
        }),
        GHPR: computeEndemicChannelSeries({
            program: 'GHPR',
            historyRows: currentSeriesRows(ghprRows),
            recentWeeklyCounts: buildRecent12Weeks(ghprRows),
            now,
        }),
        PAGHBTB: computeEndemicChannelSeries({
            program: 'PAGHBTB',
            historyRows: currentSeriesRows(paghbtbRows),
            recentWeeklyCounts: buildRecent12Weeks(paghbtbRows),
            now,
        }),
        LEPTO: computeEndemicChannelSeries({
            program: 'LEPTO',
            historyRows: currentSeriesRows(leptoRows),
            recentWeeklyCounts: buildRecent12Weeks(leptoRows),
            now,
        }),
    };

    // 4. Stock Forecasts (VAR / SAR / SABU) + Vector Logistics Forecast
    const { forecasts: stockForecasts, reallocations: stockReallocations } =
        analyzeSerumStockForecasts(
            serumStocksRows.map((s) => ({
                ...s,
                institutionName: instMap.get(s.institutionId)?.name ?? 'Faskes',
            })),
            serumMoveRows,
            now,
        );

    const vectorLogistics = analyzeVectorLogistics(
        assetRows.map((a) => ({
            ...a,
            institutionName: instMap.get(a.institutionId)?.name ?? 'Faskes',
        })),
        foggingRows.map((f) => ({
            institutionId: f.institutionId,
            status: f.status,
            executedAt: f.executedAt,
            abateUsedKg: Number(f.abateUsedKg),
            insecticideUsedLiter: Number(f.insecticideUsedLiter),
            totalBudget: f.totalBudget,
            cycleNumber: f.cycleNumber,
        })),
        endemicChannels.DBD.projectedTotal30d,
    );

    // 5. Extra Detectors (Pillar 3)
    const totalSurrounding14d = dbdRows.filter((r) => r.createdAt >= d14).length;
    const silentFacilities = detectSilentFacilities(
        instRows
            .filter((i) => i.type === 'RUMAH_SAKIT' || i.type === 'PUSKESMAS')
            .map((inst) => {
                const instReports = dbdRows.filter(
                    (r) =>
                        r.institutionId === inst.id ||
                        r.assignedPuskesmasId === inst.id,
                );
                return {
                    institutionId: inst.id,
                    institutionName: inst.name,
                    institutionType: inst.type,
                    program: 'DBD' as const,
                    total90d: instReports.length,
                    recent14d: instReports.filter((r) => r.createdAt >= d14)
                        .length,
                    surroundingCases14d: totalSurrounding14d,
                };
            }),
    );

    const activeQueueByInst = new Map<string, number>();
    for (const r of dbdRows) {
        if (
            r.assignedPuskesmasId &&
            (r.status === 'ASSIGNED' ||
                r.status === 'ASSIGNED_ACCEPTED' ||
                r.status === 'PE_IN_PROGRESS')
        ) {
            activeQueueByInst.set(
                r.assignedPuskesmasId,
                (activeQueueByInst.get(r.assignedPuskesmasId) ?? 0) + 1,
            );
        }
    }

    const slaRisks = predictSlaRisks(
        dbdRows
            .filter(
                (r) =>
                    r.status === 'ASSIGNED' ||
                    r.status === 'ASSIGNED_ACCEPTED' ||
                    r.status === 'PE_IN_PROGRESS',
            )
            .map((r) => ({
                entityType: 'REPORT_RS' as const,
                entityId: r.id,
                reportNumber: r.reportNumber,
                program: 'DBD' as const,
                institutionId: r.assignedPuskesmasId,
                reporterInstitutionId: r.institutionId,
                institutionName: r.assignedPuskesmasId
                    ? (instMap.get(r.assignedPuskesmasId)?.name ?? null)
                    : null,
                kelurahan: r.kelurahan,
                stage:
                    r.status === 'ASSIGNED'
                        ? ('ACCEPT_24H' as const)
                        : ('PE_72H' as const),
                startedAt:
                    r.status === 'ASSIGNED'
                        ? (r.assignedAt ?? r.createdAt)
                        : (r.acceptedAt ?? r.assignedAt ?? r.createdAt),
                activeQueueCount: r.assignedPuskesmasId
                    ? (activeQueueByInst.get(r.assignedPuskesmasId) ?? 1)
                    : 1,
                medianResponseHours30d: r.status === 'ASSIGNED' ? 18 : 54,
            })),
        now,
    );

    const allKelKeys = new Set([
        ...latestAbjByKel.keys(),
        ...kelStats.keys(),
        ...leptoRows.map((l) => (l.kelurahan ?? '').trim().toLowerCase()).filter(Boolean),
    ]);
    const multiHazards = detectMultiHazardZones(
        Array.from(allKelKeys).map((key) => {
            const dbd30 = dbdRows.filter(
                (r) =>
                    (r.kelurahan ?? '').trim().toLowerCase() === key &&
                    r.createdAt >= d30,
            ).length;
            const dbdPrev30 = dbdRows.filter(
                (r) =>
                    (r.kelurahan ?? '').trim().toLowerCase() === key &&
                    r.createdAt >= d60 &&
                    r.createdAt < d30,
            ).length;
            const lepto30 = leptoRows.filter(
                (l) =>
                    (l.kelurahan ?? '').trim().toLowerCase() === key &&
                    l.createdAt >= d30,
            ).length;
            const sample =
                dbdRows.find((r) => (r.kelurahan ?? '').trim().toLowerCase() === key) ??
                leptoRows.find((l) => (l.kelurahan ?? '').trim().toLowerCase() === key);
            return {
                kelurahan: sample?.kelurahan ?? key,
                kecamatan: sample?.kecamatan ?? null,
                institutionId:
                    sample?.assignedPuskesmasId ??
                    kelToPuskesmas.get(key)?.id ??
                    null,
                latestAbj: latestAbjByKel.get(key) ?? null,
                dbdCases30d: dbd30,
                dbdCasesPrev30d: dbdPrev30,
                leptoCases30d: lepto30,
            };
        }),
    );

    const dbdMap = new Map(dbdRows.map((r) => [r.id, r]));
    const foggingRebounds = detectFoggingRebounds(
        foggingRows
            .filter((f) => f.status === 'DONE' && f.executedAt !== null)
            .map((f) => {
                const rep = dbdMap.get(f.reportRSId);
                const key = (rep?.kelurahan ?? '').trim().toLowerCase();
                return {
                    foggingCycleId: f.id,
                    reportRSId: f.reportRSId,
                    kelurahan: rep?.kelurahan ?? null,
                    institutionId: f.institutionId,
                    executedAt: f.executedAt!,
                    latitude: rep?.latitude ?? null,
                    longitude: rep?.longitude ?? null,
                    latestAbj: key ? (latestAbjByKel.get(key) ?? null) : null,
                };
            }),
        dbdRows,
        now,
    );

    const ghprMap = new Map(ghprRows.map((g) => [g.id, g]));
    const varDropouts = predictVarDropouts(
        varDoseRows.flatMap((d) => {
            const rep = ghprMap.get(d.ghprReportId);
            if (!rep || !d.scheduledDate) return [];
            return [
                {
                    ghprReportId: rep.id,
                    reportNumber: rep.reportNumber,
                    institutionId: rep.assignedPuskesmasId ?? rep.institutionId,
                    reporterInstitutionId: rep.institutionId,
                    assignedPuskesmasId: rep.assignedPuskesmasId,
                    kelurahan: rep.kelurahan,
                    exposureCategory: rep.exposureCategory,
                    isHighRiskWound: rep.isHighRiskWound,
                    doseLabel: d.dayLabel,
                    scheduledDate: d.scheduledDate,
                    previousDoseLateDays: 0,
                    hasH1Confirmation: false,
                    isCrossBorder: Boolean(rep.crossBorderTargetCity),
                },
            ];
        }),
        now,
    );

    const crossBorderSurges = detectCrossBorderSurges([
        ...dbdRows
            .filter((r) => r.createdAt >= d14 && r.crossBorderTargetCity)
            .map((r) => ({
                originCity: r.crossBorderTargetCity,
                program: 'DBD' as const,
                kelurahan: r.kelurahan,
            })),
        ...ghprRows
            .filter((r) => r.createdAt >= d14 && r.crossBorderTargetCity)
            .map((r) => ({
                originCity: r.crossBorderTargetCity,
                program: 'GHPR' as const,
                kelurahan: r.kelurahan,
            })),
        ...paghbtbRows
            .filter((r) => r.createdAt >= d14 && r.crossBorderTargetCity)
            .map((r) => ({
                originCity: r.crossBorderTargetCity,
                program: 'PAGHBTB' as const,
                kelurahan: r.kelurahan,
            })),
        ...leptoRows
            .filter((r) => r.createdAt >= d14 && r.crossBorderTargetCity)
            .map((r) => ({
                originCity: r.crossBorderTargetCity,
                program: 'LEPTO' as const,
                kelurahan: r.kelurahan,
            })),
    ]);

    const containerIntel = analyzeContainerBreeding(
        abjRows.map((s) => ({
            kelurahan: s.kelurahanName,
            kecamatan: s.kecamatan,
            institutionId: s.institutionId,
            containerBreakdown: s.containerBreakdown as Record<
                string,
                { inspected?: number; positive?: number } | number
            > | null,
        })),
    );

    const highRiskKelNames = new Set(
        kelurahanRisks
            .filter((k) => k.category === 'HIGH' || k.category === 'CRITICAL')
            .map((k) => k.kelurahan.trim().toLowerCase()),
    );
    const dataQualityFindings = detectFieldDataQualityAnomalies({
        abjSurveys30d: abjRows
            .filter((s) => s.surveyDate >= d30)
            .map((s) => ({
                id: s.id,
                kelurahan: s.kelurahanName,
                institutionId: s.institutionId,
                abj: Number(s.abj),
            })),
        highRiskKelurahanNames: highRiskKelNames,
        geolocatedRecords: dbdRows.flatMap((r) =>
            r.latitude !== null && r.longitude !== null
                ? [
                      {
                          entityType: 'REPORT_RS' as const,
                          entityId: r.id,
                          kelurahan: r.kelurahan,
                          institutionId: r.institutionId,
                          latitude: r.latitude,
                          longitude: r.longitude,
                      },
                  ]
                : [],
        ),
    });

    // 6. Post-Input Error Audit (non-PII ONLY, 0 decryptPii)
    const kelurahanOptions = kelRows.map((k) => ({
        name: k.name,
        kecamatan: k.kecamatan,
        kota: k.kota,
        rtCountsByRw: k.rtCountsByRw ?? null,
        boundaryGeojson: k.boundaryGeojson ?? null,
    }));

    const inputErrorFindings: PostInputErrorFinding[] = [];
    for (const r of dbdRows) {
        const errs = evaluateInputErrors({
            module: 'DBD',
            now,
            kelurahanOptions,
            values: {
                symptomOnsetDate: r.symptomOnsetDate,
                admissionDate: r.admissionDate,
                diagnosisDate: r.diagnosisDate,
                dischargeDate: r.dischargeDate,
                plateletCount: r.plateletCount,
                hematocrit: r.hematocrit !== null ? Number(r.hematocrit) : null,
                kelurahan: r.kelurahan,
                kecamatan: r.kecamatan,
                kota: r.kota,
                rt: r.rt,
                rw: r.rw,
                latitude: r.latitude,
                longitude: r.longitude,
            },
        });
        if (errs.length > 0) {
            inputErrorFindings.push({
                entityType: 'REPORT_RS',
                entityId: r.id,
                reportNumber: r.reportNumber,
                program: 'DBD',
                institutionId: r.institutionId,
                assignedPuskesmasId: r.assignedPuskesmasId,
                kelurahan: r.kelurahan,
                severity: errs.some((e) => e.severity === 'CRITICAL_ERROR')
                    ? 'HIGH'
                    : 'MEDIUM',
                errorCodes: errs.map((e) => e.code),
                fields: errs.map((e) => e.field),
                summary: errs[0].message,
                createdAt: r.createdAt.toISOString(),
                editPath: editPathForEntity('REPORT_RS', r.id),
            });
        }
    }
    for (const g of ghprRows) {
        const errs = evaluateInputErrors({
            module: 'GHPR',
            now,
            values: {
                incidentAt: g.incidentAt,
                treatmentDate: g.treatmentDate,
                varGiven: g.varGiven,
                varRegimen: g.varRegimen,
                sarGiven: g.sarGiven,
                sarType: g.sarType,
                sarDose: g.sarDose,
                exposureCategory: g.exposureCategory,
                animalType: g.animalType,
                animalTypeOther: g.animalTypeOther,
            },
        });
        if (errs.length > 0) {
            inputErrorFindings.push({
                entityType: 'GHPR_REPORT',
                entityId: g.id,
                reportNumber: g.reportNumber,
                program: 'GHPR',
                institutionId: g.institutionId,
                assignedPuskesmasId: g.assignedPuskesmasId,
                kelurahan: g.kelurahan,
                severity: errs.some((e) => e.severity === 'CRITICAL_ERROR')
                    ? 'HIGH'
                    : 'MEDIUM',
                errorCodes: errs.map((e) => e.code),
                fields: errs.map((e) => e.field),
                summary: errs[0].message,
                createdAt: g.createdAt.toISOString(),
                editPath: editPathForEntity('GHPR_REPORT', g.id),
            });
        }
    }
    for (const p of peRows) {
        const errs = evaluateInputErrors({
            module: 'PE',
            now,
            values: {
                housesInspected: p.housesInspected,
                housesPositive: p.housesPositive,
                containersInspected: p.containersInspected,
                containersPositive: p.containersPositive,
            },
        });
        if (errs.length > 0) {
            inputErrorFindings.push({
                entityType: 'REPORT_PE',
                entityId: p.id,
                reportNumber: `PE-${p.id.slice(0, 6).toUpperCase()}`,
                program: 'DBD',
                institutionId: p.institutionId,
                kelurahan: null,
                severity: errs.some((e) => e.severity === 'CRITICAL_ERROR')
                    ? 'HIGH'
                    : 'MEDIUM',
                errorCodes: errs.map((e) => e.code),
                fields: errs.map((e) => e.field),
                summary: errs[0].message,
                createdAt: p.peDate.toISOString(),
                editPath: editPathForEntity('REPORT_PE', p.id),
            });
        }
    }
    for (const pg of paghbtbRows) {
        const errs = evaluateInputErrors({
            module: 'PAGHBTB',
            now,
            values: {
                incidentAt: pg.incidentAt,
                treatmentDate: pg.treatmentDate,
                antivenomGiven: pg.antivenomGiven,
                antivenomVialCount: pg.antivenomVialCount,
                antivenomTotalVials: pg.antivenomTotalVials,
                biteCount: pg.biteCount,
            },
        });
        if (errs.length > 0) {
            inputErrorFindings.push({
                entityType: 'PAGHBTB_REPORT',
                entityId: pg.id,
                reportNumber: pg.reportNumber,
                program: 'PAGHBTB',
                institutionId: pg.institutionId,
                assignedPuskesmasId: pg.assignedPuskesmasId,
                kelurahan: pg.kelurahan,
                severity: errs.some((e) => e.severity === 'CRITICAL_ERROR')
                    ? 'HIGH'
                    : 'MEDIUM',
                errorCodes: errs.map((e) => e.code),
                fields: errs.map((e) => e.field),
                summary: errs[0].message,
                createdAt: pg.createdAt.toISOString(),
                editPath: editPathForEntity('PAGHBTB_REPORT', pg.id),
            });
        }
    }
    for (const lp of leptoRows) {
        const errs = evaluateInputErrors({
            module: 'LEPTO',
            now,
            values: {
                onsetDate: lp.onsetDate,
                admissionDate: lp.admissionDate,
                outcomeDate: lp.outcomeDate,
                medicationDate: lp.medicationDate,
            },
        });
        if (errs.length > 0) {
            inputErrorFindings.push({
                entityType: 'LEPTO_REPORT',
                entityId: lp.id,
                reportNumber: lp.reportNumber,
                program: 'LEPTO',
                institutionId: lp.institutionId,
                assignedPuskesmasId: lp.assignedPuskesmasId,
                kelurahan: lp.kelurahan,
                severity: errs.some((e) => e.severity === 'CRITICAL_ERROR')
                    ? 'HIGH'
                    : 'MEDIUM',
                errorCodes: errs.map((e) => e.code),
                fields: errs.map((e) => e.field),
                summary: errs[0].message,
                createdAt: lp.createdAt.toISOString(),
                editPath: editPathForEntity('LEPTO_REPORT', lp.id),
            });
        }
    }

    const facilityQualityScores = computeFacilityQualityScores(
        instRows.map((i) => {
            const totalReports90d =
                dbdRows.filter((r) => r.institutionId === i.id).length +
                ghprRows.filter((r) => r.institutionId === i.id).length +
                paghbtbRows.filter((r) => r.institutionId === i.id).length +
                leptoRows.filter((r) => r.institutionId === i.id).length;
            const wrongDataRejections =
                dbdRows.filter(
                    (r) =>
                        r.institutionId === i.id &&
                        r.rejectionCategory === 'WRONG_DATA',
                ).length +
                ghprRows.filter(
                    (r) =>
                        r.institutionId === i.id &&
                        r.rejectionCategory === 'WRONG_DATA',
                ).length;
            return {
                institutionId: i.id,
                institutionName: i.name,
                totalReports90d,
                wrongDataRejections,
            };
        }),
        inputErrorFindings,
    );

    // 7. Auto-routing suggestions for rejected / unassigned DBD reports
    const routingEntries = kelRows.map((k) => {
        const pkm = kelToPuskesmas.get(k.name.trim().toLowerCase());
        return {
            name: k.name,
            kecamatan: k.kecamatan,
            boundaryGeojson: k.boundaryGeojson ?? null,
            puskesmasId: pkm?.id ?? null,
            puskesmasName: pkm?.name ?? null,
        };
    });
    const autoRoutingSuggestions = dbdRows
        .filter(
            (r) =>
                r.status === 'PUSKESMAS_REJECTED' ||
                (r.status === 'SUBMITTED' && !r.assignedPuskesmasId),
        )
        .slice(0, 10)
        .flatMap((r) => {
            const suggestion = suggestAutoRouting({
                latitude: r.latitude,
                longitude: r.longitude,
                currentKelurahan: r.kelurahan,
                kelurahanEntries: routingEntries,
            });
            if (!suggestion) return [];
            return [
                {
                    ...suggestion,
                    reportId: r.id,
                    reportNumber: r.reportNumber,
                    program: 'DBD' as const,
                    currentKelurahan: r.kelurahan,
                    currentPuskesmasId: r.assignedPuskesmasId,
                },
            ];
        });

    // 8. Security Behavior Guard (Super Admin only)
    const securityAnomalies = detectSecurityAnomalies({
        offHoursPiiAccessByUser: offHoursAuditRows.map((a) => ({
            userId: a.userId,
            count: Number(a.n),
            windowLabel: '24 jam terakhir',
        })),
        crossBorderPinFailures: pinFailRows.map((p) => ({
            referralId: p.id,
            reportNumber: p.reportNumber,
            failedPinAttempts: p.failedPinAttempts,
        })),
        now,
    });

    // 9. Build alert drafts to persist & deduplicate in `ai_alerts`
    const drafts: PendingAlertDraft[] = [];
    for (const k of kelurahanRisks.filter(
        (r) =>
            r.ears.level === 'ALERT' ||
            r.ears.level === 'KLB_CANDIDATE' ||
            r.score >= 75,
    )) {
        drafts.push({
            alertKey: `KLB:${k.program}:${k.kelurahan.toLowerCase()}:${dayBucket(now)}`,
            category: 'KLB_ANOMALY',
            program: k.program,
            severity:
                k.ears.level === 'KLB_CANDIDATE' || k.score >= 75
                    ? 'CRITICAL'
                    : 'HIGH',
            entityType: null,
            entityId: null,
            kelurahan: k.kelurahan,
            institutionId: k.puskesmasId,
            title: `Anomali ${k.program} di Kel. ${k.kelurahan} (Skor ${k.score}/100)`,
            summary: `${k.cases14d} kasus/14h · EARS ${k.ears.level} (Z=${k.ears.zScore}).`,
            factors: k.factors.map((f) => ({
                code: f.code,
                label: f.label,
                points: f.points,
                detail: f.detail,
            })),
            notifyRoles: ['DINKES', 'PUSKESMAS'],
            sendWa: true,
        });
    }
    for (const c of clusters) {
        drafts.push({
            alertKey: `CLUSTER:${c.program}:${c.clusterId}:${dayBucket(now)}`,
            category: 'CLUSTER_MULTI',
            program: c.program,
            severity: c.severity,
            entityType: null,
            entityId: null,
            kelurahan: c.kelurahan,
            institutionId: c.institutionId,
            title: `Klaster ${c.program} (${c.caseCount} kasus, ≤${c.radiusMeters} m)`,
            summary: `Terdeteksi ${c.caseCount} kasus ${c.program} di Kel. ${c.kelurahan ?? '-'} dalam ${c.windowDays} hari.`,
            factors: [
                {
                    code: 'CLUSTER_RADIUS',
                    label: 'Radius & Jendela',
                    detail: `≤${c.radiusMeters} m / ${c.windowDays} hari`,
                },
            ],
            notifyRoles:
                c.program === 'GHPR'
                    ? ['DINKES', 'PUSKESMAS', 'DKPPP']
                    : ['DINKES', 'PUSKESMAS'],
            sendWa: true,
        });
    }
    for (const s of stockForecasts.filter((f) => (f.daysOfSupply ?? 999) <= 7)) {
        drafts.push({
            alertKey: `STOCK:${s.productType}:${s.institutionId}:${dayBucket(now)}`,
            category: 'STOCK_CRITICAL',
            program: s.productType === 'SABU' ? 'PAGHBTB' : 'GHPR',
            severity: 'CRITICAL',
            entityType: 'GHPR_SERUM_STOCK',
            entityId: null,
            kelurahan: null,
            institutionId: s.institutionId,
            title: `Stok kritis ${s.productType} di ${s.institutionName}`,
            summary: `Sisa ${s.currentStock} unit (DoS ${s.daysOfSupply ?? 0} hari).`,
            factors: [],
            notifyRoles: ['DINKES', 'PUSKESMAS'],
            sendWa: true,
        });
    }
    for (const item of vectorLogistics.items.filter(
        (i) => i.riskLevel === 'CRITICAL' || i.riskLevel === 'HIGH',
    )) {
        drafts.push({
            alertKey: `LOGISTICS:${item.assetId}:${dayBucket(now, 2)}`,
            category: 'LOGISTICS_LOW',
            program: 'DBD',
            severity: item.riskLevel === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
            entityType: 'ASSET',
            entityId: item.assetId,
            kelurahan: null,
            institutionId: item.institutionId,
            title: `Logistik vektor menipis: ${item.name}`,
            summary: `Sisa ${item.currentStock} ${item.unit} di ${item.institutionName} (DoS ${item.daysOfSupply ?? '-'} hari).`,
            factors: [],
            notifyRoles: ['DINKES', 'PUSKESMAS'],
            sendWa: true,
        });
    }
    for (const m of multiHazards) {
        drafts.push({
            alertKey: `MULTI:${m.kelurahan.toLowerCase()}:${dayBucket(now, 2)}`,
            category: 'MULTI_HAZARD',
            program: 'ALL',
            severity: m.severity,
            entityType: null,
            entityId: null,
            kelurahan: m.kelurahan,
            institutionId: m.institutionId,
            title: `Multi-Hazard Kel. ${m.kelurahan}`,
            summary: `ABJ ${m.latestAbj.toFixed(1)}% + DBD ${m.dbdCases30d} kasus + Leptospirosis ${m.leptoCases30d} kasus.`,
            factors: [],
            notifyRoles: ['DINKES', 'PUSKESMAS', 'LINSEK'],
            sendWa: true,
        });
    }
    for (const f of foggingRebounds.filter((r) => r.severity === 'HIGH')) {
        drafts.push({
            alertKey: `REBOUND:${f.foggingCycleId}:${dayBucket(now, 2)}`,
            category: 'FOGGING_REBOUND',
            program: 'DBD',
            severity: 'HIGH',
            entityType: 'FOGGING_CYCLE',
            entityId: f.foggingCycleId,
            kelurahan: f.kelurahan,
            institutionId: f.institutionId,
            title: `Rebound kasus DBD pasca-fogging (${f.kelurahan ?? '-'})`,
            summary: `${f.newCasesAfterFogging} kasus baru muncul pasca-fogging (${f.daysSinceFogging} hari).`,
            factors: [],
            notifyRoles: ['DINKES', 'PUSKESMAS'],
            sendWa: true,
        });
    }
    for (const v of varDropouts.filter((r) => r.severity === 'HIGH')) {
        drafts.push({
            alertKey: `VARDROP:${v.ghprReportId}:${v.nextDoseLabel}:${dayBucket(now)}`,
            category: 'VAR_DROPOUT',
            program: 'GHPR',
            severity: 'HIGH',
            entityType: 'GHPR_REPORT',
            entityId: v.ghprReportId,
            kelurahan: v.kelurahan,
            institutionId: v.institutionId,
            title: `Risiko putus VAR ${v.nextDoseLabel} (${v.reportNumber})`,
            summary: v.reasons.join('; '),
            factors: [],
            notifyRoles: ['PUSKESMAS'],
            sendWa: true,
        });
    }
    for (const cb of crossBorderSurges) {
        drafts.push({
            alertKey: `CB:${cb.program}:${cb.originCity.toLowerCase()}:${dayBucket(now)}`,
            category: 'CROSS_BORDER_SURGE',
            program: cb.program,
            severity: cb.severity,
            entityType: null,
            entityId: null,
            kelurahan: cb.affectedKelurahan[0] ?? null,
            institutionId: null,
            title: `Lonjakan kasus lintas batas dari ${cb.originCity}`,
            summary: `${cb.cases14d} kasus ${cb.program} dalam 14 hari terakhir.`,
            factors: [],
            notifyRoles: ['DINKES', 'LINSEK'],
            sendWa: true,
        });
    }
    for (const err of inputErrorFindings) {
        drafts.push({
            alertKey: `INPUTERR:${err.entityType}:${err.entityId}`,
            category: 'INPUT_DATA_ERROR',
            program: err.program,
            severity: err.severity,
            entityType: err.entityType,
            entityId: err.entityId,
            kelurahan: err.kelurahan,
            institutionId: err.institutionId,
            title: `Kesalahan input pada ${err.reportNumber}`,
            summary: err.summary,
            factors: sanitizeErrorFactorsForStorage(
                err.errorCodes.map((code, idx) => ({
                    code,
                    severity: err.severity === 'HIGH' ? 'CRITICAL_ERROR' : 'WARNING',
                    field: err.fields[idx] ?? 'general',
                    message: err.summary,
                    suggestion: 'Buka laporan dan perbaiki data yang ditandai.',
                })),
            ),
            notifyRoles: ['PUSKESMAS'],
            // WA sent only via daily aggregated summary when >= 3 unresolved > 24h!
            sendWa: false,
        });
    }
    for (const sec of securityAnomalies) {
        drafts.push({
            alertKey: `SEC:${sec.id}:${dayBucket(now)}`,
            category: 'SECURITY_ANOMALY',
            program: 'ALL',
            severity: sec.severity,
            entityType: null,
            entityId: null,
            kelurahan: null,
            institutionId: null,
            title: sec.title,
            summary: sec.detail,
            factors: [],
            notifyRoles: ['ADMIN'],
            sendWa: sec.severity === 'CRITICAL',
        });
    }

    // Persist drafts with deduplication + notify + enqueue outbound webhook
    let alertsUpserted = 0;
    const activeInputErrorKeys = new Set(
        inputErrorFindings.map((e) => `INPUTERR:${e.entityType}:${e.entityId}`),
    );

    const webhookEndpoints = await db
        .select()
        .from(aiWebhookEndpoints)
        .where(eq(aiWebhookEndpoints.isActive, true))
        .catch(() => []);

    for (const draft of drafts) {
        const [inserted] = await db
            .insert(aiAlerts)
            .values({
                alertKey: draft.alertKey,
                category: draft.category,
                program: draft.program,
                severity: draft.severity,
                entityType: draft.entityType,
                entityId: draft.entityId,
                kelurahan: draft.kelurahan,
                institutionId: draft.institutionId,
                title: draft.title,
                summary: draft.summary,
                factorsJson: draft.factors,
                status: 'ACTIVE',
                notifiedAt: null,
            })
            .onConflictDoNothing({ target: aiAlerts.alertKey })
            .returning()
            .catch(() => []);

        if (!inserted) continue;
        alertsUpserted += 1;

        const shortCode = makeShortCode(draft.alertKey);
        const notifProgram =
            draft.program === 'ALL' ? undefined : draft.program;

        // In-App notifications respecting Role Matrix
        for (const r of draft.notifyRoles) {
            if (r === 'ADMIN') {
                await insertNotifications(
                    { kind: 'ROLE', role: 'ADMIN', roleProfileOnly: 'SUPER_ADMIN' },
                    {
                        title: draft.title,
                        message: `${draft.summary} (Kode: ${shortCode})`,
                        type: 'AI_EWS_ALERT',
                        entityType: draft.entityType ?? undefined,
                        entityId: draft.entityId ?? undefined,
                    },
                ).catch(() => 0);
            } else if (r === 'DINKES') {
                await insertNotifications(
                    { kind: 'ROLE', role: 'DINKES', program: notifProgram },
                    {
                        title: draft.title,
                        message: `${draft.summary} (Kode: ${shortCode})`,
                        type: 'AI_EWS_ALERT',
                        entityType: draft.entityType ?? undefined,
                        entityId: draft.entityId ?? undefined,
                    },
                ).catch(() => 0);
            } else if (r === 'DKPPP') {
                await insertNotifications(
                    {
                        kind: 'ROLE',
                        role: 'DINKES',
                        roleProfileOnly: 'DKPPP',
                        program: 'GHPR',
                    },
                    {
                        title: draft.title,
                        message: `${draft.summary} (Kode: ${shortCode})`,
                        type: 'AI_EWS_ALERT',
                        entityType: draft.entityType ?? undefined,
                        entityId: draft.entityId ?? undefined,
                    },
                ).catch(() => 0);
            } else if (r === 'LINSEK') {
                await insertNotifications(
                    {
                        kind: 'ROLE',
                        role: 'DINKES',
                        roleProfileOnly: 'DINKES_LINSEK',
                    },
                    {
                        title: draft.title,
                        message: `${draft.summary} (Kode: ${shortCode})`,
                        type: 'AI_EWS_ALERT',
                        entityType: draft.entityType ?? undefined,
                        entityId: draft.entityId ?? undefined,
                    },
                ).catch(() => 0);
            } else if (r === 'PUSKESMAS' && draft.institutionId) {
                await insertNotifications(
                    {
                        kind: 'INSTITUTION',
                        institutionId: draft.institutionId,
                        program: notifProgram,
                    },
                    {
                        title: draft.title,
                        message: `${draft.summary} (Kode: ${shortCode})`,
                        type: 'AI_EWS_ALERT',
                        entityType: draft.entityType ?? undefined,
                        entityId: draft.entityId ?? undefined,
                    },
                ).catch(() => 0);
            }
        }

        // Queue WA dispatch when enabled
        if (draft.sendWa) {
            const { enqueueWhatsAppDispatch } = await import('@/lib/queue');
            const waText = buildWaAiAlertMessage({
                shortCode,
                category: draft.category,
                program: draft.program,
                severity: draft.severity,
                title: draft.title,
                summary: draft.summary,
                kelurahan: draft.kelurahan,
            });
            for (const r of draft.notifyRoles) {
                const jobPayload = {
                    recipientPhone: '',
                    recipientRole: r === 'ADMIN' ? 'ADMIN' : r === 'PUSKESMAS' ? 'PUSKESMAS' : 'DINKES',
                    ...(r === 'ADMIN'
                        ? { recipientRoleProfile: 'SUPER_ADMIN' }
                        : r === 'DKPPP'
                          ? { recipientRoleProfile: 'DKPPP' }
                          : r === 'LINSEK'
                            ? { recipientRoleProfile: 'DINKES_LINSEK' }
                            : {}),
                    institutionId: r === 'PUSKESMAS' ? draft.institutionId : null,
                    eventKind: 'AI_EWS_ALERT' as const,
                    alertSeverity: draft.severity,
                    alertCode: shortCode,
                    message: waText,
                };
                if (r === 'PUSKESMAS' && !draft.institutionId) continue;
                await enqueueWhatsAppDispatch(jobPayload).catch(() => undefined);
            }
        }

        // Enqueue outbound webhooks on existing `notification` queue
        if (webhookEndpoints.length > 0 && draft.category !== 'SECURITY_ANOMALY') {
            const recordForWebhook: AiAlertRecord = {
                id: inserted.id,
                alertKey: inserted.alertKey,
                shortCode,
                category: draft.category,
                program: draft.program,
                severity: draft.severity,
                entityType: draft.entityType,
                entityId: draft.entityId,
                kelurahan: draft.kelurahan,
                institutionId: draft.institutionId,
                title: draft.title,
                summary: draft.summary,
                factors: draft.factors,
                status: 'ACTIVE',
                notifiedAt: null,
                acknowledgedBy: null,
                acknowledgedAt: null,
                createdAt: inserted.createdAt.toISOString(),
                updatedAt: inserted.updatedAt.toISOString(),
            };
            const payload = buildZeroPiiWebhookPayload(recordForWebhook);
            const { enqueueAiWebhookDispatch } = await import('@/lib/queue');
            for (const ep of webhookEndpoints) {
                if (
                    shouldSendToWebhookEndpoint(
                        ep,
                        { category: draft.category, severity: draft.severity },
                        now,
                    )
                ) {
                    await enqueueAiWebhookDispatch({
                        endpointId: ep.id,
                        event: 'ai_alert.created',
                        alertKey: draft.alertKey,
                        payload,
                    }).catch(() => undefined);
                }
            }
        }

        await db
            .update(aiAlerts)
            .set({ notifiedAt: new Date() })
            .where(eq(aiAlerts.id, inserted.id))
            .catch(() => undefined);
    }

    // Auto-resolve fixed INPUT_DATA_ERROR rows
    let alertsResolved = 0;
    const existingInputErrors = await db
        .select({ id: aiAlerts.id, alertKey: aiAlerts.alertKey })
        .from(aiAlerts)
        .where(
            and(
                eq(aiAlerts.category, 'INPUT_DATA_ERROR'),
                eq(aiAlerts.status, 'ACTIVE'),
            ),
        )
        .catch(() => []);

    const staleIds = existingInputErrors
        .filter((e) => !activeInputErrorKeys.has(e.alertKey))
        .map((e) => e.id);
    if (staleIds.length > 0) {
        const resolvedRows = await db
            .update(aiAlerts)
            .set({ status: 'RESOLVED', updatedAt: new Date() })
            .where(inArray(aiAlerts.id, staleIds))
            .returning({ id: aiAlerts.id })
            .catch(() => []);
        alertsResolved = resolvedRows.length;
    }

    // Auto-purge rows older than 90 days
    const purged = await db
        .delete(aiAlerts)
        .where(lt(aiAlerts.createdAt, d90))
        .returning({ id: aiAlerts.id })
        .catch(() => []);

    // Build final active alert counts
    const activeRows = await db
        .select({ severity: aiAlerts.severity })
        .from(aiAlerts)
        .where(eq(aiAlerts.status, 'ACTIVE'))
        .catch(() => []);

    const activeAlertCount = activeRows.length;
    const criticalAlertCount = activeRows.filter(
        (a) => a.severity === 'CRITICAL',
    ).length;

    // Daily aggregated WA reminder for INPUT_DATA_ERROR >= 3 unresolved > 24h
    const overdueInputErrs = inputErrorFindings.filter(
        (e) => now.getTime() - new Date(e.createdAt).getTime() > 24 * 3_600_000,
    );
    const errsByInst = new Map<string, number>();
    for (const e of overdueInputErrs) {
        if (!e.institutionId) continue;
        errsByInst.set(
            e.institutionId,
            (errsByInst.get(e.institutionId) ?? 0) + 1,
        );
    }
    for (const [instId, cnt] of errsByInst.entries()) {
        if (cnt < 3) continue;
        const summaryKey = `INPUTERR_RECAP:${instId}:${dayBucket(now)}`;
        const [ins] = await db
            .insert(aiAlerts)
            .values({
                alertKey: summaryKey,
                category: 'INPUT_DATA_ERROR',
                program: 'ALL',
                severity: 'MEDIUM',
                institutionId: instId,
                title: `Rekap ${cnt} laporan salah input (> 24 jam)`,
                summary: `Terdapat ${cnt} laporan dengan kesalahan input belum diperbaiki lebih dari 24 jam.`,
                factorsJson: [],
                status: 'ACTIVE',
                notifiedAt: new Date(),
            })
            .onConflictDoNothing({ target: aiAlerts.alertKey })
            .returning({ id: aiAlerts.id })
            .catch(() => []);
        if (ins) {
            const { enqueueWhatsAppDispatch } = await import('@/lib/queue');
            await enqueueWhatsAppDispatch({
                recipientPhone: '',
                recipientRole: 'PUSKESMAS',
                institutionId: instId,
                eventKind: 'AI_EWS_ALERT',
                alertSeverity: 'MEDIUM',
                message: buildWaAiAlertMessage({
                    shortCode: makeShortCode(summaryKey),
                    category: 'INPUT_DATA_ERROR',
                    program: 'ALL',
                    severity: 'MEDIUM',
                    title: `Rekap ${cnt} laporan menunggu koreksi (> 24 jam)`,
                    summary: `Mohon buka menu Radar AI & EWS → Tab Kesalahan Input & Koreksi untuk memperbaiki ${cnt} laporan.`,
                    kelurahan: null,
                }),
            }).catch(() => undefined);
        }
    }

    const sweepDurationMs = Date.now() - startMs;

    const baseSnapshot: Omit<
        AiRadarSnapshot,
        'executiveSummary' | 'rolePriorities'
    > = {
        version: 1,
        generatedAt: now.toISOString(),
        sweepDurationMs,
        cityStatus: 'AMAN',
        activeAlertCount,
        criticalAlertCount,
        kelurahanRisks,
        endemicChannels,
        clusters,
        stockForecasts,
        stockReallocations,
        vectorLogistics,
        silentFacilities,
        slaRisks,
        multiHazards,
        foggingRebounds,
        varDropouts,
        crossBorderSurges,
        containerIntel,
        dataQualityFindings,
        inputErrorFindings,
        facilityQualityScores,
        autoRoutingSuggestions,
        securityAnomalies,
        puskesmasKelurahanMap,
        webhookHealth,
    };

    const executiveSummary = generateExecutiveSummary(baseSnapshot);
    const snapshotWithoutRoles = {
        ...baseSnapshot,
        cityStatus: executiveSummary.cityStatus,
        executiveSummary,
    };
    const rolePriorities = buildAllRolePriorities(snapshotWithoutRoles);

    const snapshot: AiRadarSnapshot = {
        ...snapshotWithoutRoles,
        rolePriorities,
    };

    await redisSetEx(AI_RADAR_CACHE_KEY, AI_RADAR_TTL_SEC, JSON.stringify(snapshot));

    return {
        snapshot,
        sweepDurationMs,
        alertsUpserted,
        alertsResolved,
        purgedCount: purged.length,
    };
}

/**
 * Returns a minimal safe empty snapshot if cache is cold and DB is unreachable.
 */
function buildEmptySnapshot(now: Date = new Date()): AiRadarSnapshot {
    const base: Omit<AiRadarSnapshot, 'executiveSummary' | 'rolePriorities'> = {
        version: 1,
        generatedAt: now.toISOString(),
        sweepDurationMs: 0,
        cityStatus: 'AMAN',
        activeAlertCount: 0,
        criticalAlertCount: 0,
        kelurahanRisks: [],
        endemicChannels: {
            DBD: emptyEndemicChannel('DBD', now),
            GHPR: emptyEndemicChannel('GHPR', now),
            PAGHBTB: emptyEndemicChannel('PAGHBTB', now),
            LEPTO: emptyEndemicChannel('LEPTO', now),
        },
        clusters: [],
        stockForecasts: [],
        stockReallocations: [],
        vectorLogistics: {
            items: [],
            lowItemsCount: 0,
            foggerReadyCount: 0,
            estimatedMonthlyAbateKg: 0,
            estimatedMonthlyInsecticideLiter: 0,
            estimatedNextMonthBudgetIdr: 0,
            projectedDbdCases30d: 0,
            summary: 'Menunggu sinkronisasi snapshot Radar AI pertama.',
        },
        silentFacilities: [],
        slaRisks: [],
        multiHazards: [],
        foggingRebounds: [],
        varDropouts: [],
        crossBorderSurges: [],
        containerIntel: [],
        dataQualityFindings: [],
        inputErrorFindings: [],
        facilityQualityScores: [],
        autoRoutingSuggestions: [],
        securityAnomalies: [],
        puskesmasKelurahanMap: {},
        webhookHealth: {
            healthy: true,
            sessionStatus: null,
            lastEventAt: null,
            lastAckAt: null,
            warnings: [],
        },
    };
    const executiveSummary = generateExecutiveSummary(base);
    const withSummary = { ...base, executiveSummary };
    return {
        ...withSummary,
        rolePriorities: buildAllRolePriorities(withSummary),
    };
}

export type SnapshotFilterActor = Pick<
    Actor,
    'role' | 'roleProfile' | 'roleProfiles' | 'institutionId'
> & {
    permissions?: readonly PermissionKey[];
};

function applyProgramPermissionGate(
    snapshot: AiRadarSnapshot,
    actor: SnapshotFilterActor,
    isSuper: boolean,
): AiRadarSnapshot {
    if (isSuper || !actor.permissions) return snapshot;
    const perms = actor.permissions;
    const allowedPrograms = new Set<AiProgram>(['ALL']);
    if (hasPermission(perms, 'dbd:view')) allowedPrograms.add('DBD');
    if (hasPermission(perms, 'ghpr:view')) allowedPrograms.add('GHPR');
    if (hasPermission(perms, 'paghbtb:view')) allowedPrograms.add('PAGHBTB');
    if (hasPermission(perms, 'lepto:view')) allowedPrograms.add('LEPTO');

    const allow = (p: AiProgram) => allowedPrograms.has(p);
    const filtered: Omit<AiRadarSnapshot, 'executiveSummary' | 'rolePriorities'> = {
        ...snapshot,
        kelurahanRisks: snapshot.kelurahanRisks.filter((k) => allow(k.program)),
        clusters: snapshot.clusters.filter((c) => allow(c.program)),
        stockForecasts: snapshot.stockForecasts.filter((s) =>
            s.productType === 'SABU' ? allow('PAGHBTB') : allow('GHPR'),
        ),
        stockReallocations: snapshot.stockReallocations.filter((r) =>
            r.productType === 'SABU' ? allow('PAGHBTB') : allow('GHPR'),
        ),
        silentFacilities: snapshot.silentFacilities.filter((f) =>
            allow(f.program),
        ),
        slaRisks: snapshot.slaRisks.filter((s) => allow(s.program)),
        multiHazards:
            allow('DBD') || allow('LEPTO') ? snapshot.multiHazards : [],
        foggingRebounds: allow('DBD') ? snapshot.foggingRebounds : [],
        varDropouts: allow('GHPR') ? snapshot.varDropouts : [],
        crossBorderSurges: snapshot.crossBorderSurges.filter((c) =>
            allow(c.program),
        ),
        containerIntel: allow('DBD') ? snapshot.containerIntel : [],
        dataQualityFindings: allow('DBD') ? snapshot.dataQualityFindings : [],
        inputErrorFindings: snapshot.inputErrorFindings.filter((e) =>
            allow(e.program),
        ),
        autoRoutingSuggestions: snapshot.autoRoutingSuggestions.filter((s) =>
            allow(s.program),
        ),
    };
    const executiveSummary = generateExecutiveSummary(filtered);
    const withSummary = { ...filtered, executiveSummary };
    return {
        ...withSummary,
        rolePriorities: buildAllRolePriorities(withSummary),
    };
}

/**
 * Strict fail-closed tenant, wilayah, and reporter isolation filter over the
 * citywide Redis snapshot.
 */
export function filterSnapshotForActor(
    snapshot: AiRadarSnapshot,
    actor: SnapshotFilterActor,
): AiRadarSnapshot {
    const isSuper = isSuperAdminAccount(actor);
    const profiles = new Set([
        ...(actor.roleProfiles ?? []),
        ...(actor.roleProfile ? [actor.roleProfile] : []),
    ]);
    const isDkpppOnly =
        actor.role === 'DINKES' &&
        profiles.has('DKPPP') &&
        !profiles.has('DINKES') &&
        !profiles.has('DINKES_LINSEK');
    const isCityWide = isSuper || actor.role === 'DINKES';

    if (isCityWide && !isDkpppOnly) {
        return applyProgramPermissionGate(
            {
                ...snapshot,
                securityAnomalies: isSuper ? snapshot.securityAnomalies : [],
            },
            actor,
            isSuper,
        );
    }

    if (isDkpppOnly) {
        const ghprClusters = snapshot.clusters.filter(
            (c) => c.program === 'GHPR',
        );
        const filtered: Omit<AiRadarSnapshot, 'executiveSummary' | 'rolePriorities'> = {
            ...snapshot,
            kelurahanRisks: [],
            clusters: ghprClusters,
            stockForecasts: snapshot.stockForecasts.filter(
                (s) => s.productType !== 'SABU',
            ),
            stockReallocations: [],
            silentFacilities: [],
            slaRisks: snapshot.slaRisks.filter((s) => s.program === 'GHPR'),
            multiHazards: [],
            foggingRebounds: [],
            crossBorderSurges: snapshot.crossBorderSurges.filter(
                (c) => c.program === 'GHPR',
            ),
            containerIntel: [],
            dataQualityFindings: [],
            inputErrorFindings: snapshot.inputErrorFindings.filter(
                (e) => e.program === 'GHPR',
            ),
            facilityQualityScores: [],
            autoRoutingSuggestions: [],
            securityAnomalies: [],
        };
        const executiveSummary = generateExecutiveSummary(filtered);
        const withSummary = { ...filtered, executiveSummary };
        return applyProgramPermissionGate(
            {
                ...withSummary,
                rolePriorities: buildAllRolePriorities(withSummary),
            },
            actor,
            false,
        );
    }

    // Fail-closed: both RUMAH_SAKIT and PUSKESMAS require an institutionId
    const instId = actor.institutionId;
    if (!instId) {
        return buildEmptySnapshot();
    }

    const matchInst = (id: string | null | undefined) => id === instId;

    // RUMAH_SAKIT: strictly own reported cases & own stocks/quality only.
    // Zero wilayah-level intelligence, zero clusters, zero other facilities' data.
    if (actor.role === 'RUMAH_SAKIT') {
        const filtered: Omit<
            AiRadarSnapshot,
            'executiveSummary' | 'rolePriorities'
        > = {
            ...snapshot,
            kelurahanRisks: [],
            clusters: [],
            stockForecasts: snapshot.stockForecasts.filter((s) =>
                matchInst(s.institutionId),
            ),
            stockReallocations: snapshot.stockReallocations.filter(
                (r) =>
                    matchInst(r.fromInstitutionId) ||
                    matchInst(r.toInstitutionId),
            ),
            vectorLogistics: {
                ...snapshot.vectorLogistics,
                items: snapshot.vectorLogistics.items.filter((i) =>
                    matchInst(i.institutionId),
                ),
            },
            silentFacilities: snapshot.silentFacilities.filter((f) =>
                matchInst(f.institutionId),
            ),
            slaRisks: snapshot.slaRisks.filter((s) =>
                matchInst(s.reporterInstitutionId),
            ),
            multiHazards: [],
            foggingRebounds: [],
            varDropouts: snapshot.varDropouts.filter((v) =>
                matchInst(v.reporterInstitutionId),
            ),
            crossBorderSurges: [],
            containerIntel: [],
            dataQualityFindings: snapshot.dataQualityFindings.filter((d) =>
                matchInst(d.institutionId),
            ),
            inputErrorFindings: snapshot.inputErrorFindings.filter((e) =>
                matchInst(e.institutionId),
            ),
            facilityQualityScores: snapshot.facilityQualityScores.filter((f) =>
                matchInst(f.institutionId),
            ),
            autoRoutingSuggestions: [],
            securityAnomalies: [],
        };
        const executiveSummary = generateExecutiveSummary(filtered);
        const withSummary = { ...filtered, executiveSummary };
        return applyProgramPermissionGate(
            {
                ...withSummary,
                rolePriorities: buildAllRolePriorities(withSummary),
            },
            actor,
            false,
        );
    }

    // PUSKESMAS: strictly own institution/assigned/reported AND within kelurahan coverage list
    const allowedKelSet = new Set(
        (snapshot.puskesmasKelurahanMap?.[instId] ?? [])
            .map((k) => normalizeKelurahanName(k))
            .filter(Boolean),
    );
    const inWilayah = (kel: string | null | undefined): boolean => {
        if (allowedKelSet.size === 0) return true;
        const norm = normalizeKelurahanName(kel);
        return Boolean(norm && allowedKelSet.has(norm));
    };

    const filtered: Omit<AiRadarSnapshot, 'executiveSummary' | 'rolePriorities'> = {
        ...snapshot,
        kelurahanRisks: snapshot.kelurahanRisks.filter(
            (k) => matchInst(k.puskesmasId) && inWilayah(k.kelurahan),
        ),
        clusters: snapshot.clusters.filter(
            (c) => matchInst(c.institutionId) && inWilayah(c.kelurahan),
        ),
        stockForecasts: snapshot.stockForecasts.filter((s) =>
            matchInst(s.institutionId),
        ),
        stockReallocations: snapshot.stockReallocations.filter(
            (r) =>
                matchInst(r.fromInstitutionId) || matchInst(r.toInstitutionId),
        ),
        vectorLogistics: {
            ...snapshot.vectorLogistics,
            items: snapshot.vectorLogistics.items.filter((i) =>
                matchInst(i.institutionId),
            ),
        },
        silentFacilities: snapshot.silentFacilities.filter((f) =>
            matchInst(f.institutionId),
        ),
        slaRisks: snapshot.slaRisks.filter((s) => {
            const owned =
                matchInst(s.institutionId) ||
                matchInst(s.reporterInstitutionId);
            if (!owned) return false;
            return s.program === 'DBD' ? inWilayah(s.kelurahan) : true;
        }),
        multiHazards: snapshot.multiHazards.filter(
            (m) => matchInst(m.institutionId) && inWilayah(m.kelurahan),
        ),
        foggingRebounds: snapshot.foggingRebounds.filter(
            (f) => matchInst(f.institutionId) && inWilayah(f.kelurahan),
        ),
        varDropouts: snapshot.varDropouts.filter(
            (v) =>
                matchInst(v.institutionId) ||
                matchInst(v.assignedPuskesmasId) ||
                matchInst(v.reporterInstitutionId),
        ),
        crossBorderSurges: [],
        containerIntel: snapshot.containerIntel.filter(
            (c) => matchInst(c.institutionId) && inWilayah(c.kelurahan),
        ),
        dataQualityFindings: snapshot.dataQualityFindings.filter((d) => {
            if (!matchInst(d.institutionId)) return false;
            return d.kelurahan ? inWilayah(d.kelurahan) : true;
        }),
        inputErrorFindings: snapshot.inputErrorFindings.filter((e) => {
            const owned =
                matchInst(e.institutionId) || matchInst(e.assignedPuskesmasId);
            if (!owned) return false;
            if (e.program === 'DBD' && e.entityType !== 'REPORT_PE') {
                return inWilayah(e.kelurahan);
            }
            return true;
        }),
        facilityQualityScores: snapshot.facilityQualityScores.filter((f) =>
            matchInst(f.institutionId),
        ),
        autoRoutingSuggestions: [],
        securityAnomalies: [],
    };
    const executiveSummary = generateExecutiveSummary(filtered);
    const withSummary = { ...filtered, executiveSummary };
    return applyProgramPermissionGate(
        {
            ...withSummary,
            rolePriorities: buildAllRolePriorities(withSummary),
        },
        actor,
        false,
    );
}

/**
 * Reads snapshot from Redis (< 2 ms). Falls back to a single-flight locked sweep if cache is cold.
 */
export async function getAiRadarSnapshotForActor(
    actor: SnapshotFilterActor,
): Promise<AiRadarSnapshot> {
    const cached = await redisGet(AI_RADAR_CACHE_KEY);
    if (cached) {
        try {
            const parsed = JSON.parse(cached) as AiRadarSnapshot;
            return filterSnapshotForActor(parsed, actor);
        } catch {
            // corrupt cache entry -> fall through
        }
    }

    const gotLock = await redisSetEx(
        AI_RADAR_LOCK_KEY,
        AI_RADAR_LOCK_TTL_SEC,
        String(Date.now()),
        true,
    );
    if (gotLock) {
        try {
            const { snapshot } = await runAiRadarSweep();
            return filterSnapshotForActor(snapshot, actor);
        } catch {
            return buildEmptySnapshot();
        } finally {
            await redisDel(AI_RADAR_LOCK_KEY);
        }
    }

    return buildEmptySnapshot();
}

export async function listAiAlertsForActor(
    actor: Actor,
    opts?: { status?: AiAlertStatus; category?: AiAlertCategory; limit?: number },
): Promise<AiAlertRecord[]> {
    const db = getDb();
    const isSuper = isSuperAdminAccount(actor);
    const limit = Math.min(200, Math.max(1, opts?.limit ?? 80));

    const conditions = [];
    if (opts?.status) conditions.push(eq(aiAlerts.status, opts.status));
    if (opts?.category) conditions.push(eq(aiAlerts.category, opts.category));

    if (!isSuper && actor.role !== 'DINKES') {
        if (!actor.institutionId) return [];
        conditions.push(eq(aiAlerts.institutionId, actor.institutionId));
    }

    const rows = await db
        .select()
        .from(aiAlerts)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(aiAlerts.createdAt))
        .limit(limit)
        .catch(() => []);

    return rows
        .filter((r) => isSuper || r.category !== 'SECURITY_ANOMALY')
        .map((r) => ({
            id: r.id,
            alertKey: r.alertKey,
            shortCode: makeShortCode(r.alertKey),
            category: r.category as AiAlertCategory,
            program: r.program as AiProgram,
            severity: r.severity as AiAlertSeverity,
            entityType: (r.entityType as AiEntityType) ?? null,
            entityId: r.entityId ?? null,
            kelurahan: r.kelurahan ?? null,
            institutionId: r.institutionId ?? null,
            title: r.title,
            summary: r.summary,
            factors: Array.isArray(r.factorsJson)
                ? (r.factorsJson as AiAlertFactor[])
                : [],
            status: r.status as AiAlertStatus,
            notifiedAt: r.notifiedAt ? r.notifiedAt.toISOString() : null,
            acknowledgedBy: r.acknowledgedBy ?? null,
            acknowledgedAt: r.acknowledgedAt
                ? r.acknowledgedAt.toISOString()
                : null,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
        }));
}

export async function acknowledgeOrResolveAiAlert(
    actor: Actor,
    alertIdOrShortCode: string,
    nextStatus: 'ACKNOWLEDGED' | 'RESOLVED',
): Promise<{ ok: true; alertKey: string } | { ok: false; error: string }> {
    const db = getDb();
    const token = alertIdOrShortCode.trim();
    if (!token) {
        return { ok: false, error: 'ID atau kode alert tidak valid.' };
    }

    const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            token,
        );

    let target: typeof aiAlerts.$inferSelect | undefined;
    if (isUuid) {
        [target] = await db
            .select()
            .from(aiAlerts)
            .where(eq(aiAlerts.id, token))
            .limit(1);
    } else {
        const recent = await db
            .select()
            .from(aiAlerts)
            .orderBy(desc(aiAlerts.createdAt))
            .limit(200);
        const upper = token.toUpperCase();
        target = recent.find((r) => makeShortCode(r.alertKey) === upper);
    }

    if (!target) {
        return { ok: false, error: 'Peringatan AI tidak ditemukan.' };
    }

    const isSuper = isSuperAdminAccount(actor);
    if (target.category === 'SECURITY_ANOMALY' && !isSuper) {
        return { ok: false, error: 'Hanya Super Admin yang dapat menindak alert keamanan.' };
    }
    if (
        !isSuper &&
        actor.role !== 'DINKES' &&
        target.institutionId !== actor.institutionId
    ) {
        return { ok: false, error: 'Anda tidak memiliki akses ke peringatan faskes ini.' };
    }

    const now = new Date();
    await db
        .update(aiAlerts)
        .set({
            status: nextStatus,
            acknowledgedBy: actor.userId,
            acknowledgedAt: now,
            updatedAt: now,
        })
        .where(eq(aiAlerts.id, target.id));

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'AI_ALERT',
        entityId: target.id,
        changes: {
            status: { from: target.status, to: nextStatus },
            category: { from: target.category, to: target.category },
        },
    });

    return { ok: true, alertKey: target.alertKey };
}

/**
 * Automatically resolves active INPUT_DATA_ERROR alerts after an entity is edited/fixed.
 * Non-throwing helper safe to call after form save actions.
 */
export async function resolveInputErrorAlertsForEntity(
    entityType: AiEntityType,
    entityId: string,
): Promise<void> {
    try {
        await getDb()
            .update(aiAlerts)
            .set({ status: 'RESOLVED', updatedAt: new Date() })
            .where(
                and(
                    eq(aiAlerts.category, 'INPUT_DATA_ERROR'),
                    eq(aiAlerts.entityType, entityType),
                    eq(aiAlerts.entityId, entityId),
                    eq(aiAlerts.status, 'ACTIVE'),
                ),
            );
    } catch {
        // Non-fatal
    }
}

/**
 * Debounced (60s) trigger for a fresh background radar sweep after mutations.
 */
export async function requestDebouncedAiSweep(): Promise<boolean> {
    const acquired = await redisSetEx(
        AI_RADAR_DEBOUNCE_KEY,
        AI_RADAR_DEBOUNCE_TTL_SEC,
        String(Date.now()),
        true,
    );
    if (!acquired) return false;
    try {
        const { enqueueAiRadarSweep } = await import('@/lib/queue');
        await enqueueAiRadarSweep();
        return true;
    } catch {
        return false;
    }
}
