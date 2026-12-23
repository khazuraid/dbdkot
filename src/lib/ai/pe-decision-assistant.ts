import type { PeDecisionAdvice } from './types';

export type PeDecisionInput = {
    abj: number;
    houseIndex: number;
    containerIndex: number;
    breteauIndex: number;
    otherFeverCasesCount: number;
    housesInspected: number;
    dominantContainers?: string[];
    kelurahan?: string | null;
};

/**
 * 100% browser-side PE / Fogging decision assistant grounded in Kemenkes RI guidelines.
 * Suggests Fogging Fokus 2 Siklus vs PSN 3M Plus + Abatisasi and drafts formal
 * `conclusion` and `recommendation` text ready for official PDF reports.
 */
export function evaluatePeDecision(input: PeDecisionInput): PeDecisionAdvice {
    const abj = Number.isFinite(input.abj) ? input.abj : 100;
    const hi = Number.isFinite(input.houseIndex) ? input.houseIndex : 0;
    const ci = Number.isFinite(input.containerIndex) ? input.containerIndex : 0;
    const bi = Number.isFinite(input.breteauIndex) ? input.breteauIndex : 0;
    const fever = Math.max(0, Math.round(input.otherFeverCasesCount || 0));
    const houses = Math.max(0, Math.round(input.housesInspected || 0));
    const kelLabel = input.kelurahan?.trim()
        ? `Kelurahan ${input.kelurahan.trim()}`
        : 'lokasi kasus';
    const tpaText =
        input.dominantContainers && input.dominantContainers.length > 0
            ? input.dominantContainers.join(', ')
            : 'penampungan air (TPA) dalam dan luar rumah';

    const reasons: string[] = [];
    // Kemenkes RI fogging fokus criterion:
    // - HI >= 5% (or ABJ <= 95%) AND >= 1 additional fever/suspect case within 100m, OR
    // - >= 3 additional fever cases, OR BI >= 50 with active fever cases
    const foggingNeeded =
        (hi >= 5 && fever >= 1) ||
        fever >= 3 ||
        (bi >= 50 && fever >= 1) ||
        (abj < 85 && fever >= 1);

    if (abj < 95) {
        reasons.push(`ABJ ${abj.toFixed(1)}% berada di bawah target nasional 95%.`);
    } else {
        reasons.push(`ABJ ${abj.toFixed(1)}% memenuhi target nasional (≥ 95%).`);
    }
    if (hi >= 5) {
        reasons.push(`House Index (HI) ${hi.toFixed(1)}% ≥ ambang 5%.`);
    }
    if (bi >= 50) {
        reasons.push(`Breteau Index (BI) ${bi.toFixed(1)} tergolong tinggi (≥ 50).`);
    }
    if (fever >= 3) {
        reasons.push(`Ditemukan ${fever} penderita demam lain (≥ 3 kasus tambahan).`);
    } else if (fever >= 1) {
        reasons.push(`Ditemukan ${fever} penderita demam tanpa sebab jelas di radius 100 m.`);
    } else {
        reasons.push('Tidak ditemukan penderita demam tambahan di sekitar kasus indeks.');
    }

    if (foggingNeeded) {
        const conclusionDraft = `Berdasarkan hasil Penyelidikan Epidemiologi di ${kelLabel} terhadap ${houses} rumah yang diperiksa, diperoleh ABJ ${abj.toFixed(1)}%, HI ${hi.toFixed(1)}%, CI ${ci.toFixed(1)}%, BI ${bi.toFixed(1)}, serta ditemukan ${fever} kasus demam lainnya di radius sekitar pasien. Kondisi ini memenuhi kriteria potensi penularan lokal DBD sehingga direkomendasikan tindakan Fogging Fokus 2 siklus.`;

        const recommendationDraft = [
            `1. Melaksanakan Fogging Fokus 2 siklus (interval 7 hari) pada radius 100–200 meter dari rumah kasus di ${kelLabel}.`,
            `2. Menggerakkan PSN 3M Plus secara serentak bersama kader jumantik, RT/RW, dan kelurahan dengan sasaran utama ${tpaText}.`,
            '3. Melakukan pemberian larvasida (abatisasi) pada TPA yang sulit dikuras.',
            '4. Pemantauan klinis bagi penderita demam sekitar untuk segera dirujuk bila muncul tanda bahaya DBD.',
        ].join('\n');

        return {
            decision: 'FOGGING_FOKUS_2_SIKLUS',
            confidenceLabel: fever >= 3 || (hi >= 5 && fever >= 2) ? 'Tinggi' : 'Sedang',
            reasons,
            conclusionDraft,
            recommendationDraft,
        };
    }

    const conclusionDraft = `Berdasarkan hasil Penyelidikan Epidemiologi di ${kelLabel} terhadap ${houses} rumah yang diperiksa, diperoleh ABJ ${abj.toFixed(1)}%, HI ${hi.toFixed(1)}%, CI ${ci.toFixed(1)}%, BI ${bi.toFixed(1)}, dengan ${fever} kasus demam tambahan. Belum memenuhi kriteria pelaksanaan Fogging Fokus sehingga prioritas pengendalian difokuskan pada PSN 3M Plus dan abatisasi.`;

    const recommendationDraft = [
        `1. Memperkuat kegiatan PSN 3M Plus bersama warga dan kader jumantik di ${kelLabel}, khususnya pada ${tpaText}.`,
        '2. Melakukan abatisasi selektif pada tempat penampungan air yang tidak dapat dikuras rutin.',
        '3. Melakukan penyuluhan DBD kepada masyarakat dan pemantauan jentik berkala 1 minggu ke depan.',
        '4. Segera melaporkan ke Puskesmas apabila muncul penderita demam baru di sekitar rumah pasien.',
    ].join('\n');

    return {
        decision: 'PSN_3M_PLUS_ABATISASI',
        confidenceLabel: abj >= 95 && fever === 0 ? 'Tinggi' : 'Sedang',
        reasons,
        conclusionDraft,
        recommendationDraft,
    };
}
