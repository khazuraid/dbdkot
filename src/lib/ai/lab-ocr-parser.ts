export type ParsedLabOcrResult = {
    nik: string | null;
    patientName: string | null;
    testDateIso: string | null; // YYYY-MM-DD
    plateletCount: number | null;
    hematocrit: number | null;
    leukocyte: number | null;
    ns1Result: 'POSITIF' | 'NEGATIF' | null;
    igmResult: 'POSITIF' | 'NEGATIF' | null;
    iggResult: 'POSITIF' | 'NEGATIF' | null;
    rdtLeptoResult: 'POSITIF' | 'NEGATIF' | null;
    confidenceScore: number; // 0-100
    rawSnippet: string;
};

function parseIndNum(raw: string): number | null {
    const cleaned = raw.trim().replace(/\s+/g, '');
    if (!cleaned) return null;
    // Indonesian lab format: 85.000 or 42,5 or 42.5
    const normalized =
        cleaned.includes(',') && cleaned.includes('.')
            ? cleaned.replace(/\./g, '').replace(',', '.')
            : /^\d{1,3}\.\d{3}$/.test(cleaned)
              ? cleaned.replace('.', '')
              : cleaned.replace(',', '.');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
}

function parsePolarity(
    raw: string | undefined,
): 'POSITIF' | 'NEGATIF' | null {
    if (!raw) return null;
    const norm = raw.toUpperCase();
    if (/(POSITIF|POSITIVE|REAKTIF|REACTIVE|\+)/.test(norm)) return 'POSITIF';
    if (/(NEGATIF|NEGATIVE|NON[\s-]?REAKTIF|\-)/.test(norm)) return 'NEGATIF';
    return null;
}

/**
 * Parses raw Indonesian laboratory / KDRS OCR text purely via local regex/NLP.
 */
export function parseIndonesianLabText(rawText: string): ParsedLabOcrResult {
    const text = (rawText ?? '').replace(/\r\n/g, '\n');
    let hits = 0;

    // NIK 16 digits
    const nikMatch = text.match(/(?:NIK|No\.?\s*KTP)?[^\d\n]{0,8}(\b\d{16}\b)/i);
    const nik = nikMatch?.[1] ?? null;
    if (nik) hits++;

    // Patient name
    const nameMatch = text.match(
        /(?:Nama(?:\s+Pasien)?|Pasien)\s*[:=\-]\s*([A-Za-z][A-Za-z\s.'`]{2,50})/i,
    );
    const patientName = nameMatch?.[1]
        ? nameMatch[1].split('\n')[0].trim().replace(/\s+/g, ' ')
        : null;
    if (patientName) hits++;

    // Date (DD/MM/YYYY or DD-MM-YYYY or YYYY-MM-DD)
    let testDateIso: string | null = null;
    const dmy = text.match(/(\b\d{2})[/\-.](\d{2})[/\-.](20\d{2}\b)/);
    const ymd = text.match(/(\b20\d{2})[/\-.](\d{2})[/\-.](\d{2}\b)/);
    if (ymd) {
        testDateIso = `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
        hits++;
    } else if (dmy) {
        testDateIso = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
        hits++;
    }

    // Platelet / Trombosit
    const pltMatch = text.match(
        /(?:Trombosit|Platelet|PLT)\s*[:=\-]?\s*([0-9][0-9.,]*)/i,
    );
    const plateletCount = pltMatch ? parseIndNum(pltMatch[1]) : null;
    if (plateletCount !== null) hits++;

    // Hematocrit / Ht / HCT
    const hctMatch = text.match(
        /(?:Hematokrit|Hematocrit|HCT|Ht)\s*[:=\-]?\s*([0-9]+(?:[.,][0-9]+)?)/i,
    );
    const hematocrit = hctMatch ? parseIndNum(hctMatch[1]) : null;
    if (hematocrit !== null) hits++;

    // Leukocyte / WBC
    const wbcMatch = text.match(
        /(?:Leukosit|Leucocyte|WBC)\s*[:=\-]?\s*([0-9][0-9.,]*)/i,
    );
    const leukocyte = wbcMatch ? parseIndNum(wbcMatch[1]) : null;
    if (leukocyte !== null) hits++;

    // Serology / RDT
    const ns1Match = text.match(/NS[\s-]?1[^\n]{0,18}(POSITIF|POSITIVE|NEGATIF|NEGATIVE|REAKTIF|NON[\s-]?REAKTIF|\+|\-)/i);
    const ns1Result = parsePolarity(ns1Match?.[1]);
    if (ns1Result) hits++;

    const igmMatch = text.match(/IgM(?:\s+Dengue)?[^\n]{0,18}(POSITIF|POSITIVE|NEGATIF|NEGATIVE|REAKTIF|NON[\s-]?REAKTIF|\+|\-)/i);
    const igmResult = parsePolarity(igmMatch?.[1]);
    if (igmResult) hits++;

    const iggMatch = text.match(/IgG(?:\s+Dengue)?[^\n]{0,18}(POSITIF|POSITIVE|NEGATIF|NEGATIVE|REAKTIF|NON[\s-]?REAKTIF|\+|\-)/i);
    const iggResult = parsePolarity(iggMatch?.[1]);
    if (iggResult) hits++;

    const leptoMatch = text.match(/(?:RDT\s*)?Leptospira[^\n]{0,18}(POSITIF|POSITIVE|NEGATIF|NEGATIVE|REAKTIF|NON[\s-]?REAKTIF|\+|\-)/i);
    const rdtLeptoResult = parsePolarity(leptoMatch?.[1]);
    if (rdtLeptoResult) hits++;

    const confidenceScore = Math.min(100, hits * 18);

    return {
        nik,
        patientName,
        testDateIso,
        plateletCount,
        hematocrit,
        leukocyte,
        ns1Result,
        igmResult,
        iggResult,
        rdtLeptoResult,
        confidenceScore,
        rawSnippet: text.trim().slice(0, 400),
    };
}
