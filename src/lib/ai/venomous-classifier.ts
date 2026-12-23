export type ColorHint = 'GREEN' | 'BROWN_TAN' | 'BLACK' | 'BANDED_BLACK_WHITE' | 'YELLOW_ORANGE' | 'OTHER';
export type PatternHint = 'SOLID' | 'STRIPED' | 'DIAMOND_BLOTCH' | 'SPOTTED' | 'UNKNOWN';
export type HabitatHint = 'TREE_BUSH' | 'RICEFIELD_BUSH' | 'HOUSE_YARD' | 'WATER_EDGE' | 'UNKNOWN';
export type SyndromeHint = 'HEMOTOXIC' | 'NEUROTOXIC' | 'LOCAL_CYTOTOXIC' | 'NONE';

export type VenomousSpeciesCandidate = {
    species: string;
    commonNameId: string;
    agentType: string;
    probabilityPercent: number;
    sabuBiosaveCovered: boolean;
    firstAid: string;
};

export type VenomousClassificationResult = {
    candidates: VenomousSpeciesCandidate[];
    disclaimer: string;
};

type SpeciesRule = {
    species: string;
    commonNameId: string;
    agentType: string;
    colors: ColorHint[];
    patterns: PatternHint[];
    habitats: HabitatHint[];
    syndromes: SyndromeHint[];
    sabuBiosaveCovered: boolean;
    firstAid: string;
};

const SPECIES_DB: readonly SpeciesRule[] = [
    {
        species: 'Trimeresurus albolabris',
        commonNameId: 'Ular Viper Hijau Ekor Merah',
        agentType: 'ULAR_BERBISA',
        colors: ['GREEN'],
        patterns: ['SOLID'],
        habitats: ['TREE_BUSH', 'HOUSE_YARD'],
        syndromes: ['HEMOTOXIC', 'LOCAL_CYTOTOXIC'],
        sabuBiosaveCovered: false,
        firstAid:
            'Imobilisasi ekstremitas (tanpa torniket ketat/insisi), pantau pembengkakan & koagulopati, segera rujuk ke RS.',
    },
    {
        species: 'Calloselasma rhodostoma',
        commonNameId: 'Ular Tanah (Malayan Pit Viper)',
        agentType: 'ULAR_BERBISA',
        colors: ['BROWN_TAN'],
        patterns: ['DIAMOND_BLOTCH', 'SPOTTED'],
        habitats: ['RICEFIELD_BUSH', 'HOUSE_YARD'],
        syndromes: ['HEMOTOXIC', 'LOCAL_CYTOTOXIC'],
        sabuBiosaveCovered: true,
        firstAid:
            'Imobilisasi total, evaluasi bengkak progresif & tanda perdarahan, SABU Polivalen (Biosave) sesuai indikasi dokter.',
    },
    {
        species: 'Naja sputatrix',
        commonNameId: 'Ular Kobra Jawa (Sendok)',
        agentType: 'ULAR_BERBISA',
        colors: ['BLACK', 'BROWN_TAN'],
        patterns: ['SOLID'],
        habitats: ['HOUSE_YARD', 'RICEFIELD_BUSH'],
        syndromes: ['NEUROTOXIC', 'LOCAL_CYTOTOXIC'],
        sabuBiosaveCovered: true,
        firstAid:
            'Imobilisasi, cuci mata dengan air mengalir jika terkena semburan, siapkan SABU Polivalen & pantau jalan napas.',
    },
    {
        species: 'Bungarus candidus',
        commonNameId: 'Ular Weling',
        agentType: 'ULAR_BERBISA',
        colors: ['BANDED_BLACK_WHITE'],
        patterns: ['STRIPED'],
        habitats: ['WATER_EDGE', 'RICEFIELD_BUSH', 'HOUSE_YARD'],
        syndromes: ['NEUROTOXIC'],
        sabuBiosaveCovered: true,
        firstAid:
            'Risiko tinggi kelumpuhan napas meski luka minimal — imobilisasi & rujuk segera ke RS dengan fasilitas ventilator.',
    },
    {
        species: 'Kalajengking',
        commonNameId: 'Kalajengking',
        agentType: 'KALAJENGKING',
        colors: ['BLACK', 'BROWN_TAN', 'YELLOW_ORANGE'],
        patterns: ['SOLID'],
        habitats: ['HOUSE_YARD'],
        syndromes: ['LOCAL_CYTOTOXIC', 'NONE'],
        sabuBiosaveCovered: false,
        firstAid:
            'Kompres dingin lokal, analgesik sesuai indikasi, observasi gejala sistemik (nyeri hebat/muntah/takikardia).',
    },
    {
        species: 'Scolopendra spp.',
        commonNameId: 'Kelabang / Lipan',
        agentType: 'KELABANG',
        colors: ['BROWN_TAN', 'YELLOW_ORANGE', 'BLACK'],
        patterns: ['STRIPED', 'SOLID'],
        habitats: ['HOUSE_YARD', 'WATER_EDGE'],
        syndromes: ['LOCAL_CYTOTOXIC'],
        sabuBiosaveCovered: false,
        firstAid:
            'Cuci luka dengan sabun & air mengalir, kompres hangat/dingin, observasi reaksi alergi.',
    },
    {
        species: 'Vespa / Apis spp.',
        commonNameId: 'Tawon / Lebah',
        agentType: 'TAWON_LEBAH',
        colors: ['YELLOW_ORANGE', 'BLACK'],
        patterns: ['STRIPED'],
        habitats: ['TREE_BUSH', 'HOUSE_YARD'],
        syndromes: ['LOCAL_CYTOTOXIC'],
        sabuBiosaveCovered: false,
        firstAid:
            'Cabut sengat tanpa memencet kantung bisa, kompres dingin, waspadai tanda anafilaksis.',
    },
];

/**
 * Pure TS transparent Bayesian-weighted visual + clinical classifier for West Java/Cirebon PAGHBTB.
 */
export function classifyVenomousAnimal(input: {
    dominantColor: ColorHint;
    pattern: PatternHint;
    habitat: HabitatHint;
    syndrome: SyndromeHint;
}): VenomousClassificationResult {
    const scored = SPECIES_DB.map((sp) => {
        let weight = 1;
        if (sp.colors.includes(input.dominantColor)) weight += 3.0;
        if (sp.patterns.includes(input.pattern)) weight += 2.5;
        if (sp.habitats.includes(input.habitat)) weight += 1.5;
        if (sp.syndromes.includes(input.syndrome)) weight += 3.5;
        return { sp, weight };
    });

    const totalWeight = scored.reduce((s, x) => s + x.weight, 0);
    scored.sort((a, b) => b.weight - a.weight);

    const candidates: VenomousSpeciesCandidate[] = scored
        .slice(0, 3)
        .map(({ sp, weight }) => ({
            species: sp.species,
            commonNameId: sp.commonNameId,
            agentType: sp.agentType,
            probabilityPercent: Math.round((weight / totalWeight) * 100),
            sabuBiosaveCovered: sp.sabuBiosaveCovered,
            firstAid: sp.firstAid,
        }));

    return {
        candidates,
        disclaimer:
            'Disclaimer Medis: Klasifikasi ini adalah alat bantu keputusan awal berbasis aturan visual-klinis lokal, BUKAN diagnosis definitif. Penentuan tatalaksana & pemberian SABU wajib dilakukan oleh dokter penanggung jawab.',
    };
}

/**
 * Maps an average RGB sample from an HTML5 Canvas to a simple ColorHint.
 */
export function inferDominantColorHint(
    avgR: number,
    avgG: number,
    avgB: number,
    hasHighContrast: boolean,
): ColorHint {
    if (hasHighContrast && Math.abs(avgR - avgG) < 25 && Math.abs(avgG - avgB) < 25) {
        return 'BANDED_BLACK_WHITE';
    }
    if (avgR < 60 && avgG < 60 && avgB < 60) return 'BLACK';
    if (avgG > avgR * 1.15 && avgG > avgB * 1.15) return 'GREEN';
    if (avgR > 160 && avgG > 110 && avgB < 90) return 'YELLOW_ORANGE';
    if (avgR > avgB * 1.2 && avgG >= avgB) return 'BROWN_TAN';
    return 'OTHER';
}
