import type {
    AiRadarSnapshot,
    CityAlertStatus,
    ExecutiveSummary,
} from './types';

export function deriveCityAlertStatus(
    snapshot: Pick<
        AiRadarSnapshot,
        | 'kelurahanRisks'
        | 'clusters'
        | 'endemicChannels'
        | 'multiHazards'
        | 'criticalAlertCount'
    >,
): CityAlertStatus {
    const hasKlb =
        snapshot.kelurahanRisks.some((k) => k.ears.level === 'KLB_CANDIDATE') ||
        snapshot.endemicChannels.DBD.endemicZone === 'ABOVE_P90';
    if (hasKlb || snapshot.criticalAlertCount >= 3) return 'KLB / KRITIS';

    const hasSiaga =
        snapshot.kelurahanRisks.some((k) => k.score >= 75) ||
        snapshot.clusters.some((c) => c.severity === 'CRITICAL') ||
        snapshot.multiHazards.some((m) => m.severity === 'CRITICAL');
    if (hasSiaga || snapshot.criticalAlertCount >= 1) return 'SIAGA';

    const hasWaspada =
        snapshot.kelurahanRisks.some((k) => k.score >= 55) ||
        snapshot.clusters.length > 0 ||
        snapshot.endemicChannels.DBD.endemicZone === 'WATCH' ||
        snapshot.endemicChannels.DBD.direction === 'NAIK';
    if (hasWaspada) return 'WASPADA';

    return 'AMAN';
}

/**
 * Deterministic Indonesian Dinas Kesehatan executive summary (Zero PII).
 */
export function generateExecutiveSummary(
    snapshot: Omit<AiRadarSnapshot, 'executiveSummary' | 'rolePriorities'>,
): ExecutiveSummary {
    const cityStatus = deriveCityAlertStatus(snapshot);
    const top3 = snapshot.kelurahanRisks
        .slice()
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

    const dbdTrend = snapshot.endemicChannels.DBD;
    const criticalStocks = snapshot.stockForecasts.filter(
        (s) => s.riskLevel === 'CRITICAL' || s.riskLevel === 'HIGH',
    );
    const zoneLabel =
        dbdTrend.endemicZone === 'ABOVE_P90'
            ? 'di atas ambang siaga P90'
            : dbdTrend.endemicZone === 'WATCH'
              ? 'di pita waspada (P75–P90)'
              : dbdTrend.endemicZone === 'NORMAL'
                ? 'dalam pita normal (P50–P75)'
                : 'di bawah median historis (P50)';

    const headline = `Status Kewaspadaan Kota: ${cityStatus} · ${snapshot.activeAlertCount} peringatan aktif (${snapshot.criticalAlertCount} kritis).`;

    const paragraphs: string[] = [];

    if (top3.length > 0) {
        const list = top3
            .map(
                (k) =>
                    `${k.kelurahan} (skor ${k.score}/100, ${k.cases14d} kasus/14h${k.latestAbj !== null ? `, ABJ ${k.latestAbj.toFixed(1)}%` : ''})`,
            )
            .join('; ');
        paragraphs.push(`Kelurahan prioritas utama: ${list}.`);
    } else {
        paragraphs.push(
            'Tidak ada kelurahan dengan skor risiko meningkat signifikan pada periode ini.',
        );
    }

    paragraphs.push(
        `Posisi Endemic Channel DBD minggu M${dbdTrend.currentEpiWeek} berada ${zoneLabel} dengan arah tren ${dbdTrend.direction} (proyeksi ~${dbdTrend.projectedTotal30d} kasus dalam 4 minggu ke depan).`,
    );

    if (snapshot.clusters.length > 0) {
        const byMod = snapshot.clusters.reduce<Record<string, number>>(
            (acc, c) => {
                acc[c.program] = (acc[c.program] ?? 0) + 1;
                return acc;
            },
            {},
        );
        const modText = Object.entries(byMod)
            .map(([m, n]) => `${n} ${m}`)
            .join(', ');
        paragraphs.push(`Terdeteksi ${snapshot.clusters.length} klaster spasial aktif (${modText}).`);
    }

    if (criticalStocks.length > 0 || snapshot.vectorLogistics.lowItemsCount > 0) {
        paragraphs.push(
            `Stok logistik memerlukan perhatian: ${criticalStocks.length} faskes stok kritis/menipis VAR/SAR/SABU dan ${snapshot.vectorLogistics.lowItemsCount} item logistik vektor (Abate/Insektisida/Fogger) mendekati batas minimum.`,
        );
    }

    if (
        snapshot.silentFacilities.length > 0 ||
        snapshot.foggingRebounds.length > 0 ||
        snapshot.inputErrorFindings.length > 0
    ) {
        const extras: string[] = [];
        if (snapshot.silentFacilities.length > 0) {
            extras.push(`${snapshot.silentFacilities.length} faskes silent area`);
        }
        if (snapshot.foggingRebounds.length > 0) {
            extras.push(`${snapshot.foggingRebounds.length} lokasi rebound pasca-fogging`);
        }
        if (snapshot.inputErrorFindings.length > 0) {
            extras.push(`${snapshot.inputErrorFindings.length} laporan menunggu koreksi input`);
        }
        paragraphs.push(`Pengawasan operasional mencatat: ${extras.join(', ')}.`);
    }

    const recommendations24to72h: string[] = [];
    if (top3[0] && top3[0].score >= 55) {
        recommendations24to72h.push(
            `Perkuat PE, PSN 3M Plus, dan pemantauan jentik di Kel. ${top3[0].kelurahan}.`,
        );
    }
    if (snapshot.clusters.some((c) => c.program === 'GHPR')) {
        recommendations24to72h.push(
            'Koordinasikan klaster GHPR dengan DKPPP untuk penelusuran dan observasi HPR.',
        );
    }
    if (criticalStocks.length > 0) {
        recommendations24to72h.push(
            snapshot.stockReallocations[0]?.reason ??
                'Segera lakukan realokasi atau pengadaan VAR/SAR/SABU pada faskes kritis.',
        );
    }
    if (snapshot.foggingRebounds.length > 0) {
        recommendations24to72h.push(
            'Evaluasi efektivitas PSN & potensi resistensi insektisida pada lokasi rebound pasca-fogging.',
        );
    }
    if (snapshot.slaRisks.length > 0) {
        recommendations24to72h.push(
            `Tindak lanjuti ${snapshot.slaRisks.length} laporan berisiko melewati batas SLA 24/72 jam.`,
        );
    }
    if (recommendations24to72h.length === 0) {
        recommendations24to72h.push(
            'Pertahankan surveilans rutin, ketepatan waktu PE, dan survei ABJ berkala di seluruh Puskesmas.',
        );
    }

    const waBriefingText = [
        `*[VEKTORIS RADAR AI] Ringkasan Kewaspadaan Kota*`,
        `Status: *${cityStatus}*`,
        '',
        ...paragraphs.map((p) => `• ${p}`),
        '',
        '*Rekomendasi 24–72 Jam:*',
        ...recommendations24to72h.slice(0, 4).map((r, i) => `${i + 1}. ${r}`),
        '',
        '_Ringkasan otomatis lokal (0 PII pasien) — Dinas Kesehatan_',
    ].join('\n');

    return {
        cityStatus,
        headline,
        paragraphs,
        recommendations24to72h,
        waBriefingText,
    };
}
