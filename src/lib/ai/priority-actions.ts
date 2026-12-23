import type { AiRadarSnapshot, PriorityActionItem } from './types';

type RoleBucket = keyof AiRadarSnapshot['rolePriorities'];

const SEV_WEIGHT = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 } as const;

function finalizeTop5(items: Omit<PriorityActionItem, 'rank'>[]): PriorityActionItem[] {
    return items
        .sort((a, b) => SEV_WEIGHT[b.severity] - SEV_WEIGHT[a.severity])
        .slice(0, 5)
        .map((item, idx) => ({ ...item, rank: idx + 1 }));
}

export function buildAllRolePriorities(
    snapshot: Omit<AiRadarSnapshot, 'rolePriorities'>,
): AiRadarSnapshot['rolePriorities'] {
    // --- DINKES ---
    const dinkesItems: Omit<PriorityActionItem, 'rank'>[] = [];
    for (const k of snapshot.kelurahanRisks.filter((r) => r.score >= 55).slice(0, 2)) {
        dinkesItems.push({
            id: `dk-risk-${k.kelurahan}-${k.program}`,
            title: `Tinjau lonjakan ${k.program} di Kel. ${k.kelurahan}`,
            subtitle: `Skor risiko ${k.score}/100 (${k.cases14d} kasus/14h)`,
            severity: k.score >= 75 ? 'CRITICAL' : 'HIGH',
            category: 'KLB_ANOMALY',
            href: '/radar-ai',
            ctaLabel: 'Lihat Radar',
            program: k.program,
        });
    }
    if (snapshot.autoRoutingSuggestions.length > 0) {
        const s = snapshot.autoRoutingSuggestions[0];
        dinkesItems.push({
            id: `dk-route-${s.reportId}`,
            title: `Saran re-assign wilayah ${s.reportNumber}`,
            subtitle: `${s.puskesmasName ?? s.kelurahan} (keyakinan ${s.confidencePercent}%)`,
            severity: 'HIGH',
            category: 'ROUTING',
            href: '/radar-ai?tab=koreksi',
            ctaLabel: 'Disposisi 1-Klik',
            program: s.program,
        });
    }
    if (snapshot.stockReallocations.length > 0) {
        const r = snapshot.stockReallocations[0];
        dinkesItems.push({
            id: `dk-stock-${r.toInstitutionId}-${r.productType}`,
            title: `Realokasi ${r.suggestedQty} ${r.productType} ke ${r.toInstitutionName}`,
            subtitle: `Dari ${r.fromInstitutionName} (DoS penerima ${r.recipientCurrentDos} hari)`,
            severity: r.recipientCurrentDos <= 7 ? 'CRITICAL' : 'HIGH',
            category: 'STOCK_CRITICAL',
            href: '/ghpr/stok',
            ctaLabel: 'Kelola Stok',
            program: r.productType === 'SABU' ? 'PAGHBTB' : 'GHPR',
        });
    }
    if (snapshot.vectorLogistics.lowItemsCount > 0) {
        dinkesItems.push({
            id: 'dk-vec-low',
            title: `${snapshot.vectorLogistics.lowItemsCount} logistik vektor menipis`,
            subtitle: 'Cek stok abate, insektisida & mesin fogger',
            severity: 'HIGH',
            category: 'LOGISTICS_LOW',
            href: '/aset',
            ctaLabel: 'Cek Logistik',
            program: 'DBD',
        });
    }
    if (snapshot.foggingRebounds.length > 0) {
        const f = snapshot.foggingRebounds[0];
        dinkesItems.push({
            id: `dk-reb-${f.foggingCycleId}`,
            title: `Evaluasi rebound fogging Kel. ${f.kelurahan ?? '-'}`,
            subtitle: `${f.newCasesAfterFogging} kasus baru pasca-fogging`,
            severity: f.severity,
            category: 'FOGGING_REBOUND',
            href: '/tindak-lanjut',
            ctaLabel: 'Evaluasi',
            program: 'DBD',
        });
    }
    if (snapshot.dataQualityFindings.length > 0) {
        dinkesItems.push({
            id: 'dk-dq',
            title: `${snapshot.dataQualityFindings.length} anomali kualitas ABJ/GPS`,
            subtitle: snapshot.dataQualityFindings[0].title,
            severity: snapshot.dataQualityFindings[0].severity,
            category: 'DATA_QUALITY',
            href: '/radar-ai',
            ctaLabel: 'Audit Data',
            program: 'DBD',
        });
    }
    if (snapshot.silentFacilities.length > 0) {
        dinkesItems.push({
            id: 'dk-silent',
            title: `${snapshot.silentFacilities.length} faskes silent area`,
            subtitle: snapshot.silentFacilities[0].institutionName,
            severity: snapshot.silentFacilities[0].severity,
            category: 'SILENT_FACILITY',
            href: '/radar-ai',
            ctaLabel: 'Konfirmasi',
            program: 'ALL',
        });
    }

    // --- SUPER ADMIN (includes SECURITY_ANOMALY) ---
    const superAdminItems = [...dinkesItems];
    for (const sec of snapshot.securityAnomalies.slice(0, 2)) {
        superAdminItems.push({
            id: `sa-${sec.id}`,
            title: sec.title,
            subtitle: sec.detail,
            severity: sec.severity,
            category: 'SECURITY_ANOMALY',
            href: '/admin/audit-log',
            ctaLabel: 'Audit Keamanan',
            program: 'ALL',
        });
    }

    // --- DINKES LINSEK ---
    const linsekItems: Omit<PriorityActionItem, 'rank'>[] = [
        ...snapshot.multiHazards.slice(0, 3).map((m) => ({
            id: `ls-mh-${m.kelurahan}`,
            title: `Multi-hazard Kel. ${m.kelurahan}`,
            subtitle: `ABJ ${m.latestAbj.toFixed(1)}% · DBD ${m.dbdCases30d} · Lepto ${m.leptoCases30d}`,
            severity: m.severity,
            category: 'MULTI_HAZARD' as const,
            href: '/radar-ai',
            ctaLabel: 'Koordinasi',
            program: 'ALL' as const,
        })),
        ...snapshot.crossBorderSurges.slice(0, 2).map((cb) => ({
            id: `ls-cb-${cb.originCity}-${cb.program}`,
            title: `Lonjakan lintas batas dari ${cb.originCity}`,
            subtitle: `${cb.cases14d} kasus ${cb.program} dalam 14 hari`,
            severity: cb.severity,
            category: 'CROSS_BORDER_SURGE' as const,
            href: '/radar-ai',
            ctaLabel: 'Tinjau',
            program: cb.program,
        })),
    ];

    // --- DKPPP ---
    const dkpppItems: Omit<PriorityActionItem, 'rank'>[] = [
        ...snapshot.clusters
            .filter((c) => c.program === 'GHPR')
            .slice(0, 3)
            .map((c) => ({
                id: `dkp-cl-${c.clusterId}`,
                title: `Klaster GHPR Kel. ${c.kelurahan ?? '-'}`,
                subtitle: `${c.caseCount} kasus dalam radius ≤500 m`,
                severity: c.severity,
                category: 'CLUSTER_MULTI' as const,
                href: '/ghpr/pemantauan',
                ctaLabel: 'Tindak Lanjut',
                program: 'GHPR' as const,
            })),
        ...snapshot.varDropouts.slice(0, 2).map((v) => ({
            id: `dkp-vd-${v.ghprReportId}`,
            title: `Pantau HPR kasus ${v.reportNumber}`,
            subtitle: `Risiko putus VAR ${v.nextDoseLabel}`,
            severity: v.severity,
            category: 'VAR_DROPOUT' as const,
            href: '/ghpr/pemantauan',
            ctaLabel: 'Buka Kasus',
            program: 'GHPR' as const,
        })),
    ];

    // --- PUSKESMAS ---
    const pkmItems: Omit<PriorityActionItem, 'rank'>[] = [
        ...snapshot.slaRisks.slice(0, 2).map((s) => ({
            id: `pkm-sla-${s.entityId}`,
            title: `Risiko SLA ${s.reportNumber}`,
            subtitle: `Sisa ${s.remainingHours} jam (${s.stage})`,
            severity: s.severity,
            category: 'SLA_RISK' as const,
            href: s.program === 'DBD' ? `/laporan/${s.entityId}` : `/${s.program.toLowerCase()}/${s.entityId}`,
            ctaLabel: 'Proses',
            program: s.program,
        })),
        ...snapshot.inputErrorFindings.slice(0, 2).map((e) => ({
            id: `pkm-err-${e.entityId}`,
            title: `Koreksi input ${e.reportNumber}`,
            subtitle: e.summary,
            severity: e.severity,
            category: 'INPUT_DATA_ERROR' as const,
            href: e.editPath,
            ctaLabel: 'Buka & Perbaiki',
            program: e.program,
        })),
        ...snapshot.varDropouts.slice(0, 2).map((v) => ({
            id: `pkm-vd-${v.ghprReportId}`,
            title: `Ingatkan jadwal ${v.nextDoseLabel} (${v.reportNumber})`,
            subtitle: v.reasons[0] ?? 'Risiko putus dosis VAR',
            severity: v.severity,
            category: 'VAR_DROPOUT' as const,
            href: `/ghpr/${v.ghprReportId}`,
            ctaLabel: 'Kirim WA',
            program: 'GHPR' as const,
        })),
        ...snapshot.foggingRebounds.slice(0, 1).map((f) => ({
            id: `pkm-reb-${f.foggingCycleId}`,
            title: `Rebound fogging Kel. ${f.kelurahan ?? '-'}`,
            subtitle: 'Audit ulang PSN 3M Plus',
            severity: f.severity,
            category: 'FOGGING_REBOUND' as const,
            href: '/tindak-lanjut',
            ctaLabel: 'Evaluasi',
            program: 'DBD' as const,
        })),
    ];

    // --- RUMAH SAKIT ---
    const rsItems: Omit<PriorityActionItem, 'rank'>[] = [
        ...snapshot.inputErrorFindings.slice(0, 3).map((e) => ({
            id: `rs-err-${e.entityId}`,
            title: `Koreksi data ${e.reportNumber}`,
            subtitle: e.summary,
            severity: e.severity,
            category: 'INPUT_DATA_ERROR' as const,
            href: e.editPath,
            ctaLabel: 'Perbaiki',
            program: e.program,
        })),
        ...snapshot.silentFacilities
            .filter((f) => f.institutionType === 'RUMAH_SAKIT')
            .slice(0, 2)
            .map((f) => ({
                id: `rs-sil-${f.institutionId}`,
                title: 'Cek keterlambatan pelaporan',
                subtitle: f.reason,
                severity: f.severity,
                category: 'SILENT_FACILITY' as const,
                href: '/laporan',
                ctaLabel: 'Tinjau Laporan',
                program: f.program,
            })),
    ];

    const result: Record<RoleBucket, PriorityActionItem[]> = {
        SUPER_ADMIN: finalizeTop5(superAdminItems),
        DINKES: finalizeTop5(dinkesItems),
        DINKES_LINSEK: finalizeTop5(linsekItems),
        DKPPP: finalizeTop5(dkpppItems),
        PUSKESMAS: finalizeTop5(pkmItems),
        RUMAH_SAKIT: finalizeTop5(rsItems),
    };

    return result;
}

export function resolveRolePriorityBucket(actor: {
    role: string;
    roleProfile?: string | null;
    roleProfiles?: readonly string[] | null;
    isSuperAdmin?: boolean;
}): RoleBucket {
    if (actor.isSuperAdmin || actor.role === 'ADMIN') return 'SUPER_ADMIN';
    const profiles = new Set([
        ...(actor.roleProfiles ?? []),
        ...(actor.roleProfile ? [actor.roleProfile] : []),
    ]);
    if (profiles.has('SUPER_ADMIN')) return 'SUPER_ADMIN';
    if (profiles.has('DKPPP')) return 'DKPPP';
    if (profiles.has('DINKES_LINSEK')) return 'DINKES_LINSEK';
    if (actor.role === 'DINKES') return 'DINKES';
    if (actor.role === 'RUMAH_SAKIT') return 'RUMAH_SAKIT';
    return 'PUSKESMAS';
}
