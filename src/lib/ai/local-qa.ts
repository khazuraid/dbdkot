import { detailPathForEntity, safeHrefForEntity } from './module-warnings';
import type { AiRadarSnapshot } from './types';

export type LocalQaItem = {
    title: string;
    badge?: string;
    detail: string;
    href?: string;
    actionLabel?: string;
};

export type LocalQaResult = {
    intent: string;
    answer: string;
    bullets: string[];
    items?: LocalQaItem[];
    links: Array<{ label: string; href: string }>;
};

export type LocalQaOptions = {
    isSuperAdmin?: boolean;
    canEditPrograms?: Partial<
        Record<'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO', boolean>
    >;
};

function normalizeQuestion(raw: string): string {
    return raw
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Deterministic Indonesian Intent & Entity Parser ("Tanya Data VEKTORIS").
 * Operates strictly on the caller's tenant-filtered snapshot (< 10 ms, 0 hallucination, 0 PII).
 */
export function answerLocalQa(
    rawQuestion: string,
    snapshot: AiRadarSnapshot,
    opts?: LocalQaOptions,
): LocalQaResult {
    const q = normalizeQuestion(rawQuestion);
    const isSuperAdmin = Boolean(opts?.isSuperAdmin);
    const canEdit = (program: 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO') =>
        Boolean(opts?.canEditPrograms?.[program]);

    if (!q) {
        return {
            intent: 'HELP',
            answer:
                'Silakan ketik pertanyaan seputar data surveilans lokal VEKTORIS (contoh: kelurahan paling rawan DBD, proyeksi tren, stok VAR/SABU/abate, atau laporan salah input).',
            bullets: [],
            links: [{ label: 'Buka Radar AI', href: '/radar-ai' }],
        };
    }

    // 1. Security anomalies (strictly Super Admin)
    if (
        /(keamanan|security|pin gagal|akses pii|anomali akses|audit)/.test(q)
    ) {
        if (!isSuperAdmin) {
            return {
                intent: 'SECURITY_RESTRICTED',
                answer:
                    'Informasi anomali keamanan & akses PII hanya tersedia untuk Super Admin.',
                bullets: [],
                links: [],
            };
        }
        if (snapshot.securityAnomalies.length === 0) {
            return {
                intent: 'SECURITY_ANOMALY',
                answer: 'Tidak ditemukan anomali akses PII maupun lonjakan percobaan PIN gagal.',
                bullets: [],
                links: [{ label: 'Buka Audit Log', href: '/admin/audit-log' }],
            };
        }
        return {
            intent: 'SECURITY_ANOMALY',
            answer: `Terdeteksi ${snapshot.securityAnomalies.length} anomali keamanan yang perlu ditinjau Super Admin:`,
            bullets: snapshot.securityAnomalies
                .slice(0, 5)
                .map((s) => `[${s.severity}] ${s.title} — ${s.detail}`),
            links: [{ label: 'Buka Audit Log', href: '/admin/audit-log' }],
        };
    }

    // 2. Input errors / facility quality
    if (
        /(salah input|kesalahan input|error input|perlu diperbaiki|koreksi|kualitas input|kualitas data)/.test(
            q,
        )
    ) {
        if (/faskes|puskesmas|rs|rumah sakit|paling banyak/.test(q)) {
            const worst = snapshot.facilityQualityScores.slice(0, 5);
            if (worst.length === 0) {
                return {
                    intent: 'FACILITY_QUALITY',
                    answer: 'Belum ada catatan kesalahan input pada faskes di lingkup Anda.',
                    bullets: [],
                    links: [{ label: 'Tab Koreksi', href: '/radar-ai' }],
                };
            }
            return {
                intent: 'FACILITY_QUALITY',
                answer: 'Peringkat skor kualitas input faskes (terendah ke tertinggi):',
                bullets: worst.map(
                    (f) =>
                        `${f.institutionName}: skor ${f.score}/100 (${f.errorCount} error input, ${f.wrongDataRejections} penolakan data)`,
                ),
                links: [{ label: 'Tinjau Antrean Koreksi', href: '/radar-ai' }],
            };
        }
        if (snapshot.inputErrorFindings.length === 0) {
            return {
                intent: 'INPUT_ERROR',
                answer: 'Tidak ada laporan dengan kesalahan input aktif yang menunggu koreksi.',
                bullets: [],
                links: [],
            };
        }
        const topErrs = snapshot.inputErrorFindings.slice(0, 5);
        return {
            intent: 'INPUT_ERROR',
            answer: `Terdapat ${snapshot.inputErrorFindings.length} laporan yang memiliki temuan kesalahan input menunggu perbaikan:`,
            bullets: topErrs.map(
                (e) => `${e.reportNumber} (${e.program}): ${e.summary}`,
            ),
            items: topErrs.map((e) => {
                const prog =
                    e.program === 'ALL' ? 'DBD' : e.program;
                const allowEdit = canEdit(prog);
                return {
                    title: e.reportNumber,
                    badge: e.program,
                    detail: e.summary,
                    href: safeHrefForEntity(
                        e.entityType,
                        e.entityId,
                        allowEdit,
                        true,
                    ),
                    actionLabel: allowEdit ? 'Perbaiki' : 'Buka',
                };
            }),
            links: [{ label: 'Buka Antrean Koreksi', href: '/radar-ai' }],
        };
    }

    // 3. Container breeding / sarang jentik ABJ
    if (/(sarang jentik|jentik|tpa|kontainer|wadah|nyamuk|abj)/.test(q)) {
        const matchedIntel = snapshot.containerIntel.find((c) =>
            q.includes(c.kelurahan.toLowerCase()),
        );
        if (matchedIntel) {
            return {
                intent: 'CONTAINER_BREEDING',
                answer: `Top sarang jentik dominan di Kel. ${matchedIntel.kelurahan}:`,
                bullets: [
                    ...matchedIntel.topContainers.map(
                        (t) => `${t.label}: ${t.positiveCount} positif (${t.sharePercent}%, ${t.location})`,
                    ),
                    `Saran: ${matchedIntel.psnAdvice}`,
                ],
                links: [{ label: 'Buka Survei ABJ', href: '/abj' }],
            };
        }
        if (snapshot.containerIntel.length === 0) {
            return {
                intent: 'CONTAINER_BREEDING',
                answer: 'Belum ada data rincian kontainer positif ABJ pada periode ini.',
                bullets: [],
                links: [{ label: 'Buka Survei ABJ', href: '/abj' }],
            };
        }
        return {
            intent: 'CONTAINER_BREEDING',
            answer: `Pemetaan sarang jentik tersedia untuk ${snapshot.containerIntel.length} kelurahan:`,
            bullets: snapshot.containerIntel
                .slice(0, 5)
                .map(
                    (c) =>
                        `${c.kelurahan}: dominan ${c.topContainers.map((t) => `${t.label} (${t.sharePercent}%)`).join(', ')}`,
                ),
            links: [{ label: 'Buka Survei ABJ', href: '/abj' }],
        };
    }

    // 4. Stock (VAR/SAR/SABU) & vector logistics (Abate/insektisida/fogger)
    if (
        /(stok|var|sar|sabu|serum|vaksin|abate|insektisida|fogger|logistik|anggaran fogging|habis)/.test(
            q,
        )
    ) {
        const bullets: string[] = [];
        const lowSerum = snapshot.stockForecasts.filter(
            (s) => s.riskLevel !== 'NORMAL',
        );
        for (const s of lowSerum.slice(0, 4)) {
            bullets.push(
                `[${s.riskLevel}] ${s.productType} di ${s.institutionName}: sisa ${s.currentStock} (DoS ${s.daysOfSupply ?? '-'} hari)`,
            );
        }
        const lowVec = snapshot.vectorLogistics.items.filter(
            (i) => i.riskLevel !== 'NORMAL',
        );
        for (const v of lowVec.slice(0, 4)) {
            bullets.push(
                `[${v.riskLevel}] ${v.name} (${v.institutionName}): sisa ${v.currentStock} ${v.unit} (DoS ${v.daysOfSupply ?? '-'} hari)`,
            );
        }
        bullets.push(
            `Proyeksi kebutuhan fogging 30 hari: ${snapshot.vectorLogistics.estimatedMonthlyAbateKg} kg abate, ${snapshot.vectorLogistics.estimatedMonthlyInsecticideLiter} L insektisida (~Rp ${snapshot.vectorLogistics.estimatedNextMonthBudgetIdr.toLocaleString('id-ID')}).`,
        );

        const stockItems: LocalQaItem[] = [
            ...lowSerum.slice(0, 4).map((s) => ({
                title: s.productType,
                badge: s.riskLevel,
                detail: `${s.institutionName}: sisa ${s.currentStock} (DoS ${s.daysOfSupply ?? '-'} hari)`,
                href: '/ghpr/stok',
                actionLabel: 'Stok',
            })),
            ...lowVec.slice(0, 4).map((v) => ({
                title: v.name,
                badge: v.riskLevel,
                detail: `${v.institutionName}: sisa ${v.currentStock} ${v.unit} (DoS ${v.daysOfSupply ?? '-'} hari)`,
                href: '/aset',
                actionLabel: 'Aset',
            })),
        ];

        return {
            intent: 'STOCK_AND_LOGISTICS',
            answer:
                lowSerum.length + lowVec.length > 0
                    ? `Terdapat ${lowSerum.length} stok serum/vaksin dan ${lowVec.length} item logistik vektor yang perlu perhatian:`
                    : 'Seluruh stok VAR/SAR/SABU dan logistik vektor berada pada level aman.',
            bullets,
            ...(stockItems.length > 0 ? { items: stockItems } : {}),
            links: [
                { label: 'Stok SAR/VAR/SABU', href: '/ghpr/stok' },
                { label: 'Logistik Vektor', href: '/aset' },
            ],
        };
    }

    // 5. Trend forecast / Endemic Channel
    if (/(proyeksi|tren|prediksi|endemic|minggu depan|bulan depan|naik|turun)/.test(q)) {
        const mod = q.includes('ghpr') || q.includes('rabies')
            ? 'GHPR'
            : q.includes('lepto')
              ? 'LEPTO'
              : q.includes('paghbtb') || q.includes('ular')
                ? 'PAGHBTB'
                : 'DBD';
        const ch = snapshot.endemicChannels[mod];
        return {
            intent: 'TREND_FORECAST',
            answer: `Proyeksi tren ${mod} minggu M${ch.currentEpiWeek}: zona ${ch.endemicZone}, arah ${ch.direction}, estimasi total 4 minggu ke depan ~${ch.projectedTotal30d} kasus.`,
            bullets: ch.forecastWeeks.map(
                (w) =>
                    `${w.label} (+${w.weekOffset} mgg): proyeksi ${w.predicted} kasus (rentang ${w.low}–${w.high})`,
            ),
            links: [{ label: 'Lihat Kurva Endemic Channel', href: '/radar-ai' }],
        };
    }

    // 6. Fogging rebound
    if (/(rebound|fogging ulang|tidak efektif|muncul lagi)/.test(q)) {
        if (snapshot.foggingRebounds.length === 0) {
            return {
                intent: 'FOGGING_REBOUND',
                answer: 'Tidak ditemukan indikasi rebound kasus DBD pasca-fogging.',
                bullets: [],
                links: [{ label: 'Buka Fogging', href: '/tindak-lanjut' }],
            };
        }
        const topRebound = snapshot.foggingRebounds.slice(0, 5);
        return {
            intent: 'FOGGING_REBOUND',
            answer: `Terdeteksi ${snapshot.foggingRebounds.length} lokasi yang masih memunculkan kasus pasca-fogging:`,
            bullets: topRebound.map(
                (f) =>
                    `Kel. ${f.kelurahan ?? '-'}: ${f.newCasesAfterFogging} kasus baru (${f.daysSinceFogging} hari pasca-fogging) — ${f.recommendation}`,
            ),
            items: topRebound.map((f) => ({
                title: `Kel. ${f.kelurahan ?? '-'}`,
                badge: `${f.newCasesAfterFogging} kasus baru`,
                detail: `${f.daysSinceFogging} hari pasca-fogging — ${f.recommendation}`,
                href: detailPathForEntity('REPORT_RS', f.reportRSId),
                actionLabel: 'Lihat Kasus',
            })),
            links: [{ label: 'Evaluasi Fogging', href: '/tindak-lanjut' }],
        };
    }

    // 7. VAR drop-out
    if (/(putus var|drop out|dropout|telat var|jadwal var)/.test(q)) {
        if (snapshot.varDropouts.length === 0) {
            return {
                intent: 'VAR_DROPOUT',
                answer: 'Tidak ada pasien GHPR berisiko tinggi putus dosis VAR saat ini.',
                bullets: [],
                links: [{ label: 'Buka Kasus GHPR', href: '/ghpr' }],
            };
        }
        const topDropouts = snapshot.varDropouts.slice(0, 5);
        return {
            intent: 'VAR_DROPOUT',
            answer: `Ada ${snapshot.varDropouts.length} kasus GHPR berisiko putus dosis VAR:`,
            bullets: topDropouts.map(
                (d) =>
                    `${d.reportNumber} (${d.nextDoseLabel}): skor risiko ${d.riskScore}/100 — ${d.reasons.join('; ')}`,
            ),
            items: topDropouts.map((d) => ({
                title: d.reportNumber,
                badge: d.nextDoseLabel,
                detail: `Skor risiko ${d.riskScore}/100 — ${d.reasons.join('; ')}`,
                href: detailPathForEntity('GHPR_REPORT', d.ghprReportId),
                actionLabel: 'Buka Kasus',
            })),
            links: [{ label: 'Tindak Lanjut GHPR', href: '/ghpr' }],
        };
    }

    // 8. SLA risk
    if (/(sla|telat|terlambat|keterlambatan|antrean)/.test(q)) {
        if (snapshot.slaRisks.length === 0) {
            return {
                intent: 'SLA_RISK',
                answer: 'Tidak ada laporan yang diprediksi berisiko melewati batas SLA 24/72 jam saat ini.',
                bullets: [],
                links: [{ label: 'Buka Kasus DBD', href: '/laporan' }],
            };
        }
        const topSla = snapshot.slaRisks.slice(0, 5);
        return {
            intent: 'SLA_RISK',
            answer: `Ada ${snapshot.slaRisks.length} laporan yang berisiko melewati batas SLA:`,
            bullets: topSla.map(
                (r) =>
                    `${r.reportNumber} (${r.institutionName ?? '-'}): sisa ${r.remainingHours} jam (${r.stage})`,
            ),
            items: topSla.map((r) => ({
                title: r.reportNumber,
                badge: `Sisa ${Math.max(0, Math.round(r.remainingHours))}j`,
                detail: `${r.institutionName ?? '-'} · ${r.stage === 'ACCEPT_24H' ? 'SLA Terima 24j' : 'SLA PE 72j'}`,
                href: detailPathForEntity(r.entityType, r.entityId),
                actionLabel: 'Buka',
            })),
            links: [{ label: 'Percepat Tindak Lanjut', href: '/laporan' }],
        };
    }

    // 9. Clusters (GHPR/Rabies, Lepto, PAGHBTB, DBD)
    if (/(klaster|cluster|rabies|ghpr|lepto|paghbtb|ular|gigitan)/.test(q)) {
        const mod =
            q.includes('rabies') || q.includes('ghpr')
                ? 'GHPR'
                : q.includes('lepto')
                  ? 'LEPTO'
                  : q.includes('paghbtb') || q.includes('ular')
                    ? 'PAGHBTB'
                    : null;
        const filtered = mod
            ? snapshot.clusters.filter((c) => c.program === mod)
            : snapshot.clusters;
        if (filtered.length === 0) {
            return {
                intent: 'CLUSTERS',
                answer: `Tidak ada klaster aktif${mod ? ` untuk modul ${mod}` : ''} saat ini.`,
                bullets: [],
                links: [{ label: 'Buka Radar AI', href: '/radar-ai' }],
            };
        }
        const topClusters = filtered.slice(0, 5);
        return {
            intent: 'CLUSTERS',
            answer: `Ditemukan ${filtered.length} klaster aktif${mod ? ` (${mod})` : ''}:`,
            bullets: topClusters.map(
                (c) =>
                    `[${c.program} · ${c.severity}] Kel. ${c.kelurahan ?? '-'}: ${c.caseCount} kasus dalam radius ≤${c.radiusMeters} m`,
            ),
            items: topClusters.map((c) => {
                const modHref =
                    c.program === 'GHPR'
                        ? `/ghpr${c.kelurahan ? `?q=${encodeURIComponent(c.kelurahan)}` : ''}`
                        : c.program === 'PAGHBTB'
                          ? `/paghbtb${c.kelurahan ? `?q=${encodeURIComponent(c.kelurahan)}` : ''}`
                          : c.program === 'LEPTO'
                            ? `/lepto${c.kelurahan ? `?q=${encodeURIComponent(c.kelurahan)}` : ''}`
                            : `/laporan?clusterOnly=1${c.kelurahan ? `&search=${encodeURIComponent(c.kelurahan)}` : ''}`;
                return {
                    title: `Kel. ${c.kelurahan ?? '-'}`,
                    badge: `${c.program} · ${c.severity}`,
                    detail: `${c.caseCount} kasus dalam radius ≤${c.radiusMeters} m`,
                    href: modHref,
                    actionLabel: 'Lihat Daftar',
                };
            }),
            links: [{ label: 'Lihat Detail Klaster', href: '/radar-ai' }],
        };
    }

    // 10. Highest-risk kelurahan / DBD
    if (/(rawan|risiko|tinggi|prioritas|kelurahan|dbd|bahaya|klb)/.test(q)) {
        const top = snapshot.kelurahanRisks
            .slice()
            .sort((a, b) => b.score - a.score)
            .slice(0, 5);
        if (top.length === 0) {
            return {
                intent: 'TOP_RISK',
                answer: 'Belum ada data skor risiko kelurahan pada lingkup akses Anda.',
                bullets: [],
                links: [{ label: 'Buka Dasbor', href: '/dasbor' }],
            };
        }
        return {
            intent: 'TOP_RISK',
            answer: 'Daftar kelurahan dengan skor risiko tertinggi saat ini:',
            bullets: top.map(
                (k) =>
                    `${k.kelurahan} (${k.program}): skor ${k.score}/100 [${k.category}] · ${k.cases14d} kasus/14h${k.latestAbj !== null ? `, ABJ ${k.latestAbj.toFixed(1)}%` : ''}`,
            ),
            items: top.map((k) => ({
                title: k.kelurahan,
                badge: `${k.score}/100 · ${k.category}`,
                detail: `${k.cases14d} kasus/14h${k.latestAbj !== null ? ` · ABJ ${k.latestAbj.toFixed(1)}%` : ''}`,
                href: `/laporan?search=${encodeURIComponent(k.kelurahan)}`,
                actionLabel: 'Lihat Kasus',
            })),
            links: [{ label: 'Buka Peta & Radar AI', href: '/radar-ai' }],
        };
    }

    // Default: Executive summary
    return {
        intent: 'SUMMARY',
        answer: snapshot.executiveSummary.headline,
        bullets: [
            ...snapshot.executiveSummary.paragraphs,
            ...snapshot.executiveSummary.recommendations24to72h.slice(0, 2),
        ],
        links: [{ label: 'Buka Radar AI Lengkap', href: '/radar-ai' }],
    };
}
