import type {
    AiProgram,
    ClinicalWarningAssessment,
    TriageDuplicateCandidate,
} from './types';

function normalizeName(raw: string): string {
    return raw
        .toLowerCase()
        .replace(/[^a-z\s]/g, ' ')
        .replace(/\b(tn|ny|nn|an|by|sdr|sdri|bpk|ibu|dr|hj|h)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Pure Jaro-Winkler string similarity (0..1) for in-memory fuzzy patient matching.
 * Never persists plaintext names.
 */
export function jaroWinkler(rawA: string, rawB: string): number {
    const a = normalizeName(rawA);
    const b = normalizeName(rawB);
    if (!a || !b) return 0;
    if (a === b) return 1;

    const lenA = a.length;
    const lenB = b.length;
    const matchWindow = Math.max(0, Math.floor(Math.max(lenA, lenB) / 2) - 1);

    const aMatches = new Array<boolean>(lenA).fill(false);
    const bMatches = new Array<boolean>(lenB).fill(false);
    let matches = 0;

    for (let i = 0; i < lenA; i++) {
        const start = Math.max(0, i - matchWindow);
        const end = Math.min(i + matchWindow + 1, lenB);
        for (let j = start; j < end; j++) {
            if (bMatches[j] || a[i] !== b[j]) continue;
            aMatches[i] = true;
            bMatches[j] = true;
            matches++;
            break;
        }
    }
    if (matches === 0) return 0;

    let transpositions = 0;
    let k = 0;
    for (let i = 0; i < lenA; i++) {
        if (!aMatches[i]) continue;
        while (!bMatches[k]) k++;
        if (a[i] !== b[k]) transpositions++;
        k++;
    }

    const jaro =
        (matches / lenA +
            matches / lenB +
            (matches - transpositions / 2) / matches) /
        3;

    let prefix = 0;
    const maxPrefix = Math.min(4, lenA, lenB);
    for (let i = 0; i < maxPrefix; i++) {
        if (a[i] === b[i]) prefix++;
        else break;
    }

    return Number((jaro + prefix * 0.1 * (1 - jaro)).toFixed(4));
}

export function maskReportNumber(reportNumber: string): string {
    const clean = reportNumber.trim();
    if (clean.length <= 6) return '***';
    return `${clean.slice(0, 4)}••••${clean.slice(-3)}`;
}

export type DuplicateCheckCandidate = {
    id: string;
    reportNumber: string;
    institutionId: string;
    patientNikHash: string | null;
    patientNamePlain?: string | null;
    kelurahan: string | null;
    admissionDate: Date | null;
    nikLast4?: string | null;
    phoneLast4?: string | null;
};

/**
 * Finds exact NIK hash or fuzzy name duplicates while enforcing UU PDP:
 * cross-facility matches NEVER expose reportId, full reportNumber, name, NIK, or address.
 */
export function findFuzzyDuplicates(
    input: {
        actorInstitutionId: string | null;
        excludeReportId?: string;
        patientNikHash?: string | null;
        patientName?: string | null;
        kelurahan?: string | null;
        admissionDate?: Date | null;
        nikLast4?: string | null;
        phoneLast4?: string | null;
    },
    candidates: readonly DuplicateCheckCandidate[],
): TriageDuplicateCandidate[] {
    const results: TriageDuplicateCandidate[] = [];
    const targetKel = (input.kelurahan ?? '').trim().toLowerCase();
    const targetDateMs = input.admissionDate?.getTime() ?? null;
    const window14dMs = 14 * 86_400_000;

    for (const c of candidates) {
        if (input.excludeReportId && c.id === input.excludeReportId) continue;

        const isCrossFacility =
            !input.actorInstitutionId ||
            c.institutionId !== input.actorInstitutionId;

        // Priority 1: Exact NIK hash
        if (
            input.patientNikHash &&
            c.patientNikHash &&
            input.patientNikHash === c.patientNikHash
        ) {
            results.push(
                sanitizeDuplicateResult({
                    similarityScore: 1,
                    reportNumber: c.reportNumber,
                    admissionDate: c.admissionDate,
                    isCrossFacility,
                    matchType: 'EXACT_NIK_HASH',
                    reportId: c.id,
                }),
            );
            continue;
        }

        // Priority 2: Fuzzy Jaro-Winkler name + kelurahan/last4 + <=14 days window
        if (!input.patientName || !c.patientNamePlain) continue;
        if (
            targetDateMs !== null &&
            c.admissionDate &&
            Math.abs(targetDateMs - c.admissionDate.getTime()) > window14dMs
        ) {
            continue;
        }

        const sim = jaroWinkler(input.patientName, c.patientNamePlain);
        if (sim < 0.86) continue;

        const kelMatch =
            Boolean(targetKel) &&
            (c.kelurahan ?? '').trim().toLowerCase() === targetKel;
        const last4Match =
            (Boolean(input.nikLast4) && input.nikLast4 === c.nikLast4) ||
            (Boolean(input.phoneLast4) && input.phoneLast4 === c.phoneLast4);

        if (!kelMatch && !last4Match) continue;

        results.push(
            sanitizeDuplicateResult({
                similarityScore: sim,
                reportNumber: c.reportNumber,
                admissionDate: c.admissionDate,
                isCrossFacility,
                matchType: 'FUZZY_NAME',
                reportId: c.id,
            }),
        );
    }

    results.sort((a, b) => b.similarityScore - a.similarityScore);
    return results.slice(0, 5);
}

/**
 * UU PDP sanitizer: cross-facility duplicate matches never leak full reportNumber or ID.
 */
export function sanitizeDuplicateResult(raw: {
    similarityScore: number;
    reportNumber: string;
    admissionDate: Date | null;
    isCrossFacility: boolean;
    matchType: 'EXACT_NIK_HASH' | 'FUZZY_NAME';
    reportId: string;
}): TriageDuplicateCandidate {
    if (raw.isCrossFacility) {
        return {
            similarityScore: raw.similarityScore,
            reportNumberMasked: maskReportNumber(raw.reportNumber),
            admissionDate: raw.admissionDate
                ? raw.admissionDate.toISOString().slice(0, 10)
                : null,
            isCrossFacility: true,
            matchType: raw.matchType,
        };
    }
    return {
        similarityScore: raw.similarityScore,
        reportNumberMasked: raw.reportNumber,
        admissionDate: raw.admissionDate
            ? raw.admissionDate.toISOString().slice(0, 10)
            : null,
        isCrossFacility: false,
        matchType: raw.matchType,
        reportId: raw.reportId,
    };
}

function isTruthyFlag(val: unknown): boolean {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
        const norm = val.trim().toUpperCase();
        return (
            norm === 'YA' ||
            norm === 'YES' ||
            norm === 'POSITIF' ||
            norm === 'TRUE' ||
            norm === '1'
        );
    }
    return false;
}

function toNum(val: unknown): number | null {
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
        const cleaned = val.replace(/\./g, '').replace(',', '.');
        const n = Number(cleaned);
        return Number.isFinite(n) ? n : null;
    }
    return null;
}

/**
 * Evaluates clinical anomalies and WHO/Kemenkes Clinical Warning Signs
 * across all 4 surveillance modules.
 */
export function assessClinicalAnomaliesAndWarnings(
    program: Exclude<AiProgram, 'ALL'>,
    payload: Record<string, unknown>,
): ClinicalWarningAssessment {
    const findings: ClinicalWarningAssessment['findings'] = [];
    const badges: string[] = [];
    let score = 0;

    if (program === 'DBD') {
        const caseType = String(payload.caseType ?? '').toUpperCase();
        const platelet = toNum(payload.plateletCount);
        const hct = toNum(payload.hematocrit);
        const hasBleeding = isTruthyFlag(payload.bleeding);
        const hasShock = isTruthyFlag(payload.shock);
        const hasHepatomegaly = isTruthyFlag(payload.hepatomegaly);

        if (caseType === 'DSS' || hasShock) {
            score += 55;
            badges.push('Risiko Tinggi DSS');
            findings.push({
                code: 'DBD_DSS_PRIORITY',
                severity: 'CRITICAL',
                message: 'Kasus DSS / tanda syok terdeteksi.',
                recommendation:
                    'Prioritaskan verifikasi segera & percepat PE ≤ 24 jam serta koordinasi klinis RS.',
            });
        }

        if (
            platelet !== null &&
            platelet > 0 &&
            platelet < 50_000 &&
            hct !== null &&
            hct >= 45 &&
            (hasBleeding || hasShock || hasHepatomegaly)
        ) {
            score += 55;
            if (!badges.includes('Risiko Tinggi DSS')) {
                badges.push('Risiko Tinggi DSS');
            }
            findings.push({
                code: 'DBD_WARNING_SIGNS_CLUSTER',
                severity: 'CRITICAL',
                message: `Kombinasi tanda bahaya WHO: trombosit rendah (${platelet.toLocaleString('id-ID')}), hematokrit tinggi (${hct}%), disertai perdarahan/syok/hepatomegali.`,
                recommendation:
                    'Tandai prioritas tinggi dan pantau kemungkinan perburukan ke DSS.',
            });
        } else if (platelet !== null && platelet > 0 && platelet < 50_000) {
            score += 25;
            badges.push('Trombosit Kritis');
            findings.push({
                code: 'DBD_PLATELET_CRITICAL',
                severity: 'HIGH',
                message: `Trombosit kritis (${platelet.toLocaleString('id-ID')} /µL).`,
                recommendation:
                    'Pastikan pemantauan ketat & percepat verifikasi laporan.',
            });
        }

        const onset = payload.symptomOnsetDate
            ? new Date(String(payload.symptomOnsetDate))
            : null;
        const admission = payload.admissionDate
            ? new Date(String(payload.admissionDate))
            : null;
        if (
            onset &&
            admission &&
            !Number.isNaN(onset.getTime()) &&
            !Number.isNaN(admission.getTime()) &&
            onset.getTime() > admission.getTime()
        ) {
            findings.push({
                code: 'DBD_ONSET_AFTER_ADMISSION',
                severity: 'MEDIUM',
                message:
                    'Tanggal mulai demam/gejala lebih baru dari tanggal dirawat.',
                recommendation: 'Periksa kembali kronologi tanggal sakit.',
            });
        }
    } else if (program === 'GHPR') {
        const expCat = String(payload.exposureCategory ?? '').toUpperCase();
        const isHighRiskWound = isTruthyFlag(payload.isHighRiskWound);
        const varGiven = isTruthyFlag(payload.varGiven);
        const sarGiven = isTruthyFlag(payload.sarGiven);
        const obs = String(payload.observationResult ?? '').toUpperCase();

        if ((expCat === 'KATEGORI_3' || isHighRiskWound) && (!varGiven || !sarGiven)) {
            score += 45;
            badges.push('Pajanan Risiko Tinggi Belum Lengkap VAR/SAR');
            findings.push({
                code: 'GHPR_CAT3_MISSING_BIO',
                severity: 'CRITICAL',
                message:
                    'Pajanan Kategori III / luka risiko tinggi belum mencatat pemberian VAR dan/atau SAR lengkap.',
                recommendation:
                    'Verifikasi segera indikasi VAR & SAR di Rabies Center sesuai pedoman Kemenkes RI.',
            });
        }

        if (obs === 'DIED' || obs === 'ESCAPED_LOST') {
            score += 35;
            badges.push('Tindak Lanjut DKPPP Diperlukan');
            findings.push({
                code: 'GHPR_HPR_LOST_OR_DIED',
                severity: 'HIGH',
                message:
                    'HPR mati/hilang/kabur — wajib tindak lanjut observasi & koordinasi DKPPP.',
                recommendation:
                    'Pastikan petugas DKPPP menerima notifikasi dan pasien melanjutkan dosis VAR penuh.',
            });
        }
    } else if (program === 'PAGHBTB') {
        const grade = String(payload.envenomationGrade ?? '').toUpperCase();
        const antivenomGiven = isTruthyFlag(payload.antivenomGiven);
        const carePlan = String(payload.carePlan ?? '').toUpperCase();
        const isSevere =
            grade.includes('BERAT') ||
            grade.includes('SISTEMIK') ||
            isTruthyFlag(payload.isSevereAlert);

        if (isSevere && !antivenomGiven && carePlan !== 'RUJUK') {
            score += 50;
            badges.push('Envenomasi Berat / Cek SABU');
            findings.push({
                code: 'PAGHBTB_SEVERE_NO_SABU',
                severity: 'CRITICAL',
                message:
                    'Envenomasi berat/sistemik namun pemberian SABU/antivenom atau rujukan RS belum tercatat.',
                recommendation:
                    'Segera evaluasi indikasi SABU Polivalen (Biosave) atau rujuk ke fasilitas RS dengan ICU.',
            });
        } else if (isSevere) {
            score += 30;
            badges.push('Envenomasi Berat');
        }
    } else if (program === 'LEPTO') {
        const jaundice = isTruthyFlag(payload.symJaundice);
        const anuria = isTruthyFlag(payload.symAnuriaAlogoria);
        const renal = isTruthyFlag(payload.symRenalFailure);
        const coughBlood = isTruthyFlag(payload.symCoughBlood);
        const isKlb = isTruthyFlag(payload.isKlbAlert);
        const floodHistory = isTruthyFlag(payload.floodTwoWeeks);

        if (jaundice && (anuria || renal || coughBlood)) {
            score += 60;
            badges.push("Suspek Weil's Disease");
            findings.push({
                code: 'LEPTO_WEILS_SUSPECT',
                severity: 'CRITICAL',
                message:
                    "Kombinasi ikterik dengan gagal ginjal/anuria/hemoptisis mengarah pada suspek Weil's Disease (Leptospirosis berat).",
                recommendation:
                    'Prioritaskan perawatan intensif & akselerasi PE lingkungan ≤ 24 jam.',
            });
        } else if (jaundice || isKlb || floodHistory) {
            score += 30;
            badges.push('Prioritas PE ≤ 24 Jam');
            findings.push({
                code: 'LEPTO_HIGH_PRIORITY_PE',
                severity: 'HIGH',
                message:
                    'Gejala berat/ikterik/riwayat banjir/status KLB memerlukan PE lingkungan dipercepat.',
                recommendation: 'Tandai prioritas PE ≤ 24 jam.',
            });
        }
    }

    const level: ClinicalWarningAssessment['level'] =
        score >= 50
            ? 'CRITICAL'
            : score >= 30
              ? 'HIGH'
              : score > 0
                ? 'WATCH'
                : 'NONE';

    return {
        level,
        score: Math.min(100, score),
        badges,
        findings,
    };
}
