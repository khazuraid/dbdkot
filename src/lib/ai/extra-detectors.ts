import { haversineMeters } from '@/lib/spatial-cluster';
import type {
    AiAlertSeverity,
    AiEntityType,
    AiProgram,
    ContainerBreedingIntel,
    CrossBorderSurgeFinding,
    FacilityQualityScore,
    FieldDataQualityFinding,
    FoggingReboundFinding,
    MultiHazardFinding,
    PostInputErrorFinding,
    SecurityAnomalyFinding,
    SilentFacilityFinding,
    SlaRiskFinding,
    VarDropoutFinding,
} from './types';

// ---------------------------------------------------------------------------
// 1. Silent Facility / Under-Reporting Detector
// ---------------------------------------------------------------------------
export function detectSilentFacilities(
    facilities: ReadonlyArray<{
        institutionId: string;
        institutionName: string;
        institutionType: 'RUMAH_SAKIT' | 'PUSKESMAS' | 'DINAS_KESEHATAN';
        program: AiProgram;
        total90d: number;
        recent14d: number;
        surroundingCases14d: number;
    }>,
): SilentFacilityFinding[] {
    const out: SilentFacilityFinding[] = [];
    for (const f of facilities) {
        const avgPer14d90d = Number(((f.total90d / 90) * 14).toFixed(2));
        if (avgPer14d90d < 2) continue;
        const dropPercent = Math.round(
            ((avgPer14d90d - f.recent14d) / avgPer14d90d) * 100,
        );
        if (dropPercent >= 65 && (f.surroundingCases14d >= 3 || f.recent14d === 0)) {
            const severity: AiAlertSeverity =
                f.recent14d === 0 && f.surroundingCases14d >= 5
                    ? 'HIGH'
                    : 'MEDIUM';
            out.push({
                institutionId: f.institutionId,
                institutionName: f.institutionName,
                institutionType: f.institutionType,
                program: f.program,
                avgPer14d90d,
                recent14dCount: f.recent14d,
                dropPercent,
                surroundingCases14d: f.surroundingCases14d,
                severity,
                reason: `Pelaporan ${f.institutionName} turun ${dropPercent}% (${f.recent14d} kasus/14h vs rata-rata ${avgPer14d90d}/14h) sementara wilayah sekitar mencatat ${f.surroundingCases14d} kasus.`,
            });
        }
    }
    return out.sort((a, b) => b.dropPercent - a.dropPercent);
}

// ---------------------------------------------------------------------------
// 2. Early SLA Breach Risk Predictor
// ---------------------------------------------------------------------------
export function predictSlaRisks(
    pendingItems: ReadonlyArray<{
        entityType: AiEntityType;
        entityId: string;
        reportNumber: string;
        program: Exclude<AiProgram, 'ALL'>;
        institutionId: string | null;
        reporterInstitutionId?: string | null;
        institutionName: string | null;
        kelurahan: string | null;
        stage: 'ACCEPT_24H' | 'PE_72H';
        startedAt: Date;
        activeQueueCount: number;
        medianResponseHours30d: number;
    }>,
    now: Date = new Date(),
): SlaRiskFinding[] {
    const out: SlaRiskFinding[] = [];
    for (const item of pendingItems) {
        const limitHours = item.stage === 'ACCEPT_24H' ? 24 : 72;
        const elapsedHours = Math.max(
            0,
            (now.getTime() - item.startedAt.getTime()) / 3_600_000,
        );
        const remainingHours = limitHours - elapsedHours;
        if (remainingHours <= 0) continue; // already breached; handled by SLA job

        // Queue pressure multiplies median response time
        const pressure = 1 + Math.max(0, item.activeQueueCount - 2) * 0.12;
        const predictedTotalHours = Math.max(
            elapsedHours + 1,
            Math.max(item.medianResponseHours30d, elapsedHours * 1.1) * pressure,
        );

        const atRisk =
            predictedTotalHours >= limitHours * 0.9 ||
            remainingHours <= (item.stage === 'ACCEPT_24H' ? 6 : 16);
        if (!atRisk) continue;

        const severity: AiAlertSeverity =
            remainingHours <= (item.stage === 'ACCEPT_24H' ? 4 : 12) ||
            predictedTotalHours > limitHours * 1.15
                ? 'HIGH'
                : 'MEDIUM';

        out.push({
            entityType: item.entityType,
            entityId: item.entityId,
            reportNumber: item.reportNumber,
            program: item.program,
            institutionId: item.institutionId,
            ...(item.reporterInstitutionId !== undefined
                ? { reporterInstitutionId: item.reporterInstitutionId }
                : {}),
            institutionName: item.institutionName,
            kelurahan: item.kelurahan,
            stage: item.stage,
            elapsedHours: Number(elapsedHours.toFixed(1)),
            limitHours,
            predictedTotalHours: Number(predictedTotalHours.toFixed(1)),
            remainingHours: Number(remainingHours.toFixed(1)),
            severity,
            reason: `Sisa ${remainingHours.toFixed(1)} jam menuju SLA ${limitHours}j (antrean aktif: ${item.activeQueueCount}, proyeksi selesai: ${predictedTotalHours.toFixed(1)} jam).`,
        });
    }
    return out.sort((a, b) => a.remainingHours - b.remainingHours);
}

// ---------------------------------------------------------------------------
// 3. Multi-Hazard Environmental Correlation (ABJ < 95% + DBD↑ + Lepto)
// ---------------------------------------------------------------------------
export function detectMultiHazardZones(
    rows: ReadonlyArray<{
        kelurahan: string;
        kecamatan: string | null;
        institutionId: string | null;
        latestAbj: number | null;
        dbdCases30d: number;
        dbdCasesPrev30d: number;
        leptoCases30d: number;
    }>,
): MultiHazardFinding[] {
    const out: MultiHazardFinding[] = [];
    for (const r of rows) {
        if (r.latestAbj === null || r.latestAbj >= 95) continue;
        if (r.dbdCases30d < 1 || r.leptoCases30d < 1) continue;
        const dbdDeltaPercent =
            r.dbdCasesPrev30d > 0
                ? Math.round(
                      ((r.dbdCases30d - r.dbdCasesPrev30d) /
                          r.dbdCasesPrev30d) *
                          100,
                  )
                : 100;
        if (dbdDeltaPercent < 0) continue;

        const severity: AiAlertSeverity =
            r.latestAbj < 85 || r.leptoCases30d >= 2 ? 'CRITICAL' : 'HIGH';
        out.push({
            kelurahan: r.kelurahan,
            kecamatan: r.kecamatan,
            institutionId: r.institutionId,
            latestAbj: r.latestAbj,
            dbdCases30d: r.dbdCases30d,
            dbdDeltaPercent,
            leptoCases30d: r.leptoCases30d,
            severity,
            recommendation:
                'Laksanakan intervensi sanitasi lingkungan, pengendalian tikus, pembersihan saluran genangan, dan PSN 3M Plus terpadu lintas sektor (Dinkes Linsek).',
        });
    }
    return out.sort((a, b) => a.latestAbj - b.latestAbj);
}

// ---------------------------------------------------------------------------
// 4. Fogging Rebound / Ineffective Intervention Detector
// ---------------------------------------------------------------------------
export function detectFoggingRebounds(
    cycles: ReadonlyArray<{
        foggingCycleId: string;
        reportRSId: string;
        kelurahan: string | null;
        institutionId: string | null;
        executedAt: Date;
        latitude: number | null;
        longitude: number | null;
        latestAbj: number | null;
    }>,
    recentDbdCases: ReadonlyArray<{
        id: string;
        kelurahan: string | null;
        createdAt: Date;
        latitude: number | null;
        longitude: number | null;
    }>,
    now: Date = new Date(),
): FoggingReboundFinding[] {
    const out: FoggingReboundFinding[] = [];
    for (const c of cycles) {
        const daysSince = Math.floor(
            (now.getTime() - c.executedAt.getTime()) / 86_400_000,
        );
        if (daysSince < 14 || daysSince > 90) continue;

        const matches = recentDbdCases.filter((d) => {
            if (d.id === c.reportRSId) return false;
            const afterDays =
                (d.createdAt.getTime() - c.executedAt.getTime()) / 86_400_000;
            if (afterDays < 14 || afterDays > 45) return false;

            if (
                c.latitude !== null &&
                c.longitude !== null &&
                d.latitude !== null &&
                d.longitude !== null
            ) {
                return (
                    haversineMeters(
                        c.latitude,
                        c.longitude,
                        d.latitude,
                        d.longitude,
                    ) <= 150
                );
            }
            return (
                Boolean(c.kelurahan) &&
                Boolean(d.kelurahan) &&
                c.kelurahan!.trim().toLowerCase() ===
                    d.kelurahan!.trim().toLowerCase()
            );
        });

        if (matches.length > 0 || (c.latestAbj !== null && c.latestAbj < 85)) {
            out.push({
                reportRSId: c.reportRSId,
                foggingCycleId: c.foggingCycleId,
                kelurahan: c.kelurahan,
                institutionId: c.institutionId,
                executedAt: c.executedAt.toISOString(),
                newCasesAfterFogging: matches.length,
                daysSinceFogging: daysSince,
                latestAbj: c.latestAbj,
                severity: matches.length >= 2 ? 'HIGH' : 'MEDIUM',
                recommendation:
                    'Audit ulang PSN 3M Plus/abatisasi dan evaluasi kemungkinan resistensi insektisida; jangan mengulang fogging tanpa pemberantasan sarang jentik.',
            });
        }
    }
    return out.sort(
        (a, b) => b.newCasesAfterFogging - a.newCasesAfterFogging,
    );
}

// ---------------------------------------------------------------------------
// 5. GHPR VAR Drop-Out Predictor (H7 / H21 / H28)
// ---------------------------------------------------------------------------
export function predictVarDropouts(
    pendingDoses: ReadonlyArray<{
        ghprReportId: string;
        reportNumber: string;
        institutionId: string | null;
        reporterInstitutionId?: string | null;
        assignedPuskesmasId?: string | null;
        kelurahan: string | null;
        exposureCategory: string;
        isHighRiskWound: boolean;
        doseLabel: string;
        scheduledDate: Date;
        previousDoseLateDays: number;
        hasH1Confirmation: boolean;
        isCrossBorder: boolean;
    }>,
    now: Date = new Date(),
): VarDropoutFinding[] {
    const out: VarDropoutFinding[] = [];
    for (const d of pendingDoses) {
        const labelUpper = d.doseLabel.toUpperCase();
        if (
            !labelUpper.includes('7') &&
            !labelUpper.includes('21') &&
            !labelUpper.includes('28')
        ) {
            continue;
        }
        let riskScore = 0;
        const reasons: string[] = [];

        const daysUntil =
            (d.scheduledDate.getTime() - now.getTime()) / 86_400_000;
        if (daysUntil < 0) {
            riskScore += 45;
            reasons.push(
                `Jadwal ${d.doseLabel} terlambat ${Math.ceil(Math.abs(daysUntil))} hari`,
            );
        } else if (daysUntil <= 2 && !d.hasH1Confirmation) {
            riskScore += 25;
            reasons.push(`Belum ada konfirmasi H-1 untuk ${d.doseLabel}`);
        }
        if (d.previousDoseLateDays >= 1) {
            riskScore += 30;
            reasons.push(
                `Dosis sebelumnya terlambat ${d.previousDoseLateDays} hari`,
            );
        }
        if (d.exposureCategory === 'KATEGORI_3' || d.isHighRiskWound) {
            riskScore += 20;
            reasons.push('Kasus Kategori III / luka risiko tinggi');
        }
        if (d.isCrossBorder) {
            riskScore += 15;
            reasons.push('Pasien lintas wilayah (jarak tempuh)');
        }

        if (riskScore < 40) continue;
        out.push({
            ghprReportId: d.ghprReportId,
            reportNumber: d.reportNumber,
            institutionId: d.institutionId,
            ...(d.reporterInstitutionId !== undefined
                ? { reporterInstitutionId: d.reporterInstitutionId }
                : {}),
            ...(d.assignedPuskesmasId !== undefined
                ? { assignedPuskesmasId: d.assignedPuskesmasId }
                : {}),
            kelurahan: d.kelurahan,
            exposureCategory: d.exposureCategory,
            nextDoseLabel: d.doseLabel,
            scheduledDate: d.scheduledDate.toISOString(),
            riskScore: Math.min(100, riskScore),
            severity: riskScore >= 70 ? 'HIGH' : 'MEDIUM',
            reasons,
        });
    }
    return out.sort((a, b) => b.riskScore - a.riskScore);
}

// ---------------------------------------------------------------------------
// 6. Cross-Border / Imported Case Surge Detector
// ---------------------------------------------------------------------------
export function detectCrossBorderSurges(
    cases14d: ReadonlyArray<{
        originCity: string | null;
        program: AiProgram;
        kelurahan: string | null;
    }>,
    threshold = 3,
): CrossBorderSurgeFinding[] {
    const groups = new Map<
        string,
        {
            originCity: string;
            program: AiProgram;
            count: number;
            kelSet: Set<string>;
        }
    >();

    for (const c of cases14d) {
        const city = (c.originCity ?? '').trim();
        if (!city) continue;
        const key = `${c.program}:${city.toLowerCase()}`;
        const g = groups.get(key) ?? {
            originCity: city,
            program: c.program,
            count: 0,
            kelSet: new Set<string>(),
        };
        g.count += 1;
        if (c.kelurahan) g.kelSet.add(c.kelurahan);
        groups.set(key, g);
    }

    const out: CrossBorderSurgeFinding[] = [];
    for (const g of groups.values()) {
        if (g.count < threshold) continue;
        out.push({
            originCity: g.originCity,
            program: g.program,
            cases14d: g.count,
            threshold,
            severity: g.count >= threshold * 2 ? 'CRITICAL' : 'HIGH',
            affectedKelurahan: Array.from(g.kelSet).slice(0, 5),
            recommendation: `Koordinasikan surveilans lintas batas dengan Dinkes ${g.originCity} dan perketat kewaspadaan di kelurahan perbatasan.`,
        });
    }
    return out.sort((a, b) => b.cases14d - a.cases14d);
}

// ---------------------------------------------------------------------------
// 7. Container Breeding Intelligence (ABJ)
// ---------------------------------------------------------------------------
const CONTAINER_LABELS: Record<string, { label: string; location: 'INDOOR' | 'OUTDOOR' | 'MIXED' }> = {
    bak_mandi: { label: 'Bak Mandi', location: 'INDOOR' },
    ember: { label: 'Ember / Penampung Air', location: 'INDOOR' },
    dispenser: { label: 'Tampungan Dispenser', location: 'INDOOR' },
    kulkas: { label: 'Tampungan Kulkas', location: 'INDOOR' },
    vas_bunga: { label: 'Vas Bunga', location: 'INDOOR' },
    drum: { label: 'Drum / Gentong', location: 'MIXED' },
    toren: { label: 'Toren / Tangki Air', location: 'OUTDOOR' },
    ban_bekas: { label: 'Ban Bekas', location: 'OUTDOOR' },
    kaleng_botol: { label: 'Kaleng / Botol Bekas', location: 'OUTDOOR' },
    talang_air: { label: 'Talang Air', location: 'OUTDOOR' },
    pot_tanaman: { label: 'Tatakan Pot Tanaman', location: 'OUTDOOR' },
    barang_bekas: { label: 'Barang Bekas Menampung Air', location: 'OUTDOOR' },
    tempat_minum_hewan: { label: 'Tempat Minum Hewan', location: 'OUTDOOR' },
};

export function analyzeContainerBreeding(
    surveys: ReadonlyArray<{
        kelurahan: string;
        kecamatan: string | null;
        institutionId: string | null;
        containerBreakdown: Record<
            string,
            { inspected?: number; positive?: number; insidePositive?: number; outsidePositive?: number } | number
        > | null;
    }>,
): ContainerBreedingIntel[] {
    const byKel = new Map<
        string,
        {
            kelurahan: string;
            kecamatan: string | null;
            institutionId: string | null;
            surveyCount: number;
            totals: Map<string, number>;
        }
    >();

    for (const s of surveys) {
        if (!s.containerBreakdown || typeof s.containerBreakdown !== 'object') {
            continue;
        }
        const key = s.kelurahan.trim().toLowerCase();
        const entry = byKel.get(key) ?? {
            kelurahan: s.kelurahan,
            kecamatan: s.kecamatan,
            institutionId: s.institutionId,
            surveyCount: 0,
            totals: new Map<string, number>(),
        };
        entry.surveyCount += 1;

        for (const [k, rawVal] of Object.entries(s.containerBreakdown)) {
            let pos = 0;
            if (typeof rawVal === 'number') pos = rawVal;
            else if (rawVal && typeof rawVal === 'object') {
                pos =
                    Number(rawVal.positive ?? 0) ||
                    Number(rawVal.insidePositive ?? 0) +
                        Number(rawVal.outsidePositive ?? 0);
            }
            if (pos > 0) {
                entry.totals.set(k, (entry.totals.get(k) ?? 0) + pos);
            }
        }
        byKel.set(key, entry);
    }

    const out: ContainerBreedingIntel[] = [];
    for (const e of byKel.values()) {
        const sorted = Array.from(e.totals.entries()).sort((a, b) => b[1] - a[1]);
        const grandTotal = sorted.reduce((s, [, v]) => s + v, 0);
        if (grandTotal === 0) continue;

        const topContainers = sorted.slice(0, 3).map(([type, positiveCount]) => {
            const meta = CONTAINER_LABELS[type.toLowerCase()] ?? {
                label: type.replace(/_/g, ' '),
                location: 'MIXED' as const,
            };
            return {
                type,
                label: meta.label,
                positiveCount,
                location: meta.location,
                sharePercent: Math.round((positiveCount / grandTotal) * 100),
            };
        });

        const topLabel = topContainers.map((c) => c.label).join(', ');
        const hasOutdoor = topContainers.some((c) => c.location === 'OUTDOOR');
        const psnAdvice = hasOutdoor
            ? `Fokus PSN 3M Plus di Kel. ${e.kelurahan} pada TPA dominan (${topLabel}), terutama pembersihan barang/wadah di luar rumah.`
            : `Fokus edukasi warga Kel. ${e.kelurahan} untuk menguras dan menutup ${topLabel} di dalam rumah minimal seminggu sekali.`;

        out.push({
            kelurahan: e.kelurahan,
            kecamatan: e.kecamatan,
            institutionId: e.institutionId,
            surveyCount: e.surveyCount,
            topContainers,
            psnAdvice,
        });
    }
    return out;
}

// ---------------------------------------------------------------------------
// 8. Field Data Quality Anomalies (ABJ 100% contradiction & Duplicate GPS)
// ---------------------------------------------------------------------------
export function detectFieldDataQualityAnomalies(input: {
    abjSurveys30d: ReadonlyArray<{
        id: string;
        kelurahan: string;
        institutionId: string | null;
        abj: number;
    }>;
    highRiskKelurahanNames: ReadonlySet<string>;
    geolocatedRecords: ReadonlyArray<{
        entityType: AiEntityType;
        entityId: string;
        kelurahan: string | null;
        institutionId: string | null;
        latitude: number;
        longitude: number;
    }>;
}): FieldDataQualityFinding[] {
    const out: FieldDataQualityFinding[] = [];

    // A. ABJ 100% in HIGH/CRITICAL DBD kelurahan
    for (const s of input.abjSurveys30d) {
        if (
            s.abj >= 99.99 &&
            input.highRiskKelurahanNames.has(s.kelurahan.trim().toLowerCase())
        ) {
            out.push({
                kind: 'ABJ_CONTRADICTION',
                kelurahan: s.kelurahan,
                institutionId: s.institutionId,
                entityType: 'ABJ_SURVEY',
                entityId: s.id,
                severity: 'HIGH',
                title: `ABJ 100% kontradiktif di Kel. ${s.kelurahan}`,
                detail:
                    'Survei melaporkan bebas jentik (100%) pada kelurahan yang sedang berstatus risiko HIGH/CRITICAL DBD dalam 30 hari terakhir.',
            });
        }
    }

    // B. Duplicate / static GPS pin (>= 4 records identical to 5 decimals ~1m)
    const coordGroups = new Map<
        string,
        Array<(typeof input.geolocatedRecords)[number]>
    >();
    for (const r of input.geolocatedRecords) {
        if (!Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) {
            continue;
        }
        const key = `${r.latitude.toFixed(5)},${r.longitude.toFixed(5)}`;
        const list = coordGroups.get(key) ?? [];
        list.push(r);
        coordGroups.set(key, list);
    }

    for (const [coordKey, list] of coordGroups.entries()) {
        if (list.length < 4) continue;
        const first = list[0];
        out.push({
            kind: 'DUPLICATE_GPS',
            kelurahan: first.kelurahan,
            institutionId: first.institutionId,
            entityType: first.entityType,
            entityId: first.entityId,
            severity: list.length >= 6 ? 'HIGH' : 'MEDIUM',
            title: `Titik GPS statis/duplikat (${list.length} laporan)`,
            detail: `${list.length} laporan berbeda memakai koordinat identik (${coordKey}) — indikasi pin default kantor, bukan lokasi lapangan.`,
        });
    }

    return out;
}

// ---------------------------------------------------------------------------
// 9. Facility Input Quality Score (0–100) from Post-Input Errors (0 PII)
// ---------------------------------------------------------------------------
export function computeFacilityQualityScores(
    institutions: ReadonlyArray<{
        institutionId: string;
        institutionName: string;
        totalReports90d: number;
        wrongDataRejections: number;
    }>,
    inputErrors: readonly PostInputErrorFinding[],
): FacilityQualityScore[] {
    const errByInst = new Map<string, number>();
    for (const e of inputErrors) {
        if (!e.institutionId) continue;
        errByInst.set(e.institutionId, (errByInst.get(e.institutionId) ?? 0) + 1);
    }

    return institutions
        .filter((i) => i.totalReports90d > 0 || (errByInst.get(i.institutionId) ?? 0) > 0)
        .map((i) => {
            const errorCount = errByInst.get(i.institutionId) ?? 0;
            const denom = Math.max(1, i.totalReports90d);
            const errorPenalty = Math.min(60, Math.round((errorCount / denom) * 120));
            const rejectPenalty = Math.min(
                40,
                Math.round((i.wrongDataRejections / denom) * 150),
            );
            const score = Math.max(0, 100 - errorPenalty - rejectPenalty);
            return {
                institutionId: i.institutionId,
                institutionName: i.institutionName,
                totalReports90d: i.totalReports90d,
                errorCount,
                wrongDataRejections: i.wrongDataRejections,
                score,
            };
        })
        .sort((a, b) => a.score - b.score);
}

// ---------------------------------------------------------------------------
// 10. Security Behavior Guard (Super Admin only)
// ---------------------------------------------------------------------------
export function detectSecurityAnomalies(input: {
    offHoursPiiAccessByUser: ReadonlyArray<{
        userId: string;
        count: number;
        windowLabel: string;
    }>;
    crossBorderPinFailures: ReadonlyArray<{
        referralId: string;
        reportNumber: string;
        failedPinAttempts: number;
    }>;
    now?: Date;
}): SecurityAnomalyFinding[] {
    const nowIso = (input.now ?? new Date()).toISOString();
    const out: SecurityAnomalyFinding[] = [];

    for (const u of input.offHoursPiiAccessByUser) {
        if (u.count < 25) continue;
        out.push({
            id: `SEC-PII-${u.userId.slice(0, 8)}`,
            kind: 'OFF_HOURS_BULK_PII',
            severity: u.count >= 60 ? 'CRITICAL' : 'HIGH',
            title: 'Akses detail pasien massal di luar jam kerja',
            detail: `Tercatat ${u.count} akses/ekspor PII dalam jendela ${u.windowLabel} di luar jam kerja normal (21.00–05.59 WIB).`,
            count: u.count,
            detectedAt: nowIso,
        });
    }

    for (const r of input.crossBorderPinFailures) {
        if (r.failedPinAttempts < 5) continue;
        out.push({
            id: `SEC-PIN-${r.referralId.slice(0, 8)}`,
            kind: 'CROSS_BORDER_PIN_SPIKE',
            severity: r.failedPinAttempts >= 10 ? 'CRITICAL' : 'HIGH',
            title: 'Lonjakan percobaan PIN gagal rujukan luar wilayah',
            detail: `Rujukan ${r.reportNumber} mencatat ${r.failedPinAttempts} percobaan PIN gagal.`,
            count: r.failedPinAttempts,
            detectedAt: nowIso,
        });
    }

    return out;
}
