import type { BoundaryGeoJson } from '@/lib/geo/boundary-schema';
import { validateCoordinates } from './spatial-cluster';
import type { AiAlertFactor, InputErrorFinding } from './types';

export type NikDecodeResult = {
    validFormat: boolean;
    isPlaceholder: boolean;
    isCirebonCityCode: boolean;
    provinceDistrictCode: string | null;
    birthDateIso: string | null; // YYYY-MM-DD (in-memory only!)
    gender: 'L' | 'P' | null;
    ageYears: number | null;
    error: string | null;
};

const DUMMY_TEXT_PATTERNS = [
    /^(test|tes|testing|coba|dummy|sample|anonim|anonymous|pasien|null|undefined|n\/a|na)$/i,
    /^([a-z0-9])\1{2,}$/i,
    /^[-_.*x0-9\s/]+$/i,
];

const REPEATING_DIGITS_RE = /^(\d)\1{6,}$/;

/**
 * Decodes Indonesian 16-digit NIK structure (Permendagri) strictly in memory.
 * CALLERS MUST NEVER PERSIST decoded birthdate, gender, or raw NIK.
 */
export function decodeIndonesianNik(
    rawNik: string | null | undefined,
    referenceDate: Date = new Date(),
): NikDecodeResult {
    const empty: NikDecodeResult = {
        validFormat: false,
        isPlaceholder: false,
        isCirebonCityCode: false,
        provinceDistrictCode: null,
        birthDateIso: null,
        gender: null,
        ageYears: null,
        error: null,
    };
    if (!rawNik) return empty;
    const digits = rawNik.replace(/\D/g, '');
    if (!digits) return empty;

    if (digits.length !== 16) {
        return {
            ...empty,
            error: `NIK harus 16 digit (saat ini ${digits.length} digit).`,
        };
    }

    const isPlaceholder =
        /^(\d)\1{15}$/.test(digits) ||
        digits === '1234567890123456' ||
        digits.startsWith('000000') ||
        digits.endsWith('0000000000');

    if (isPlaceholder) {
        return {
            ...empty,
            validFormat: true,
            isPlaceholder: true,
            error: 'NIK terdeteksi sebagai angka placeholder / tidak valid.',
        };
    }

    const areaCode = digits.slice(0, 6);
    const isCirebonCityCode = digits.startsWith('3274');

    const rawDd = Number(digits.slice(6, 8));
    const rawMm = Number(digits.slice(8, 10));
    const rawYy = Number(digits.slice(10, 12));

    const isFemale = rawDd > 40;
    const dd = isFemale ? rawDd - 40 : rawDd;
    const gender: 'L' | 'P' = isFemale ? 'P' : 'L';

    if (dd < 1 || dd > 31 || rawMm < 1 || rawMm > 12) {
        return {
            ...empty,
            validFormat: true,
            isCirebonCityCode,
            provinceDistrictCode: areaCode,
            error: 'Kode tanggal lahir pada NIK tidak valid (bukan tanggal kalender).',
        };
    }

    const currentTwoDigit = referenceDate.getUTCFullYear() % 100;
    const fullYear = rawYy <= currentTwoDigit ? 2000 + rawYy : 1900 + rawYy;
    const candidate = new Date(Date.UTC(fullYear, rawMm - 1, dd));
    if (
        candidate.getUTCFullYear() !== fullYear ||
        candidate.getUTCMonth() !== rawMm - 1 ||
        candidate.getUTCDate() !== dd ||
        candidate.getTime() > referenceDate.getTime()
    ) {
        return {
            ...empty,
            validFormat: true,
            isCirebonCityCode,
            provinceDistrictCode: areaCode,
            error: 'Tanggal lahir hasil dekode NIK tidak valid atau di masa depan.',
        };
    }

    let ageYears = referenceDate.getUTCFullYear() - fullYear;
    const mDiff = referenceDate.getUTCMonth() - (rawMm - 1);
    if (
        mDiff < 0 ||
        (mDiff === 0 && referenceDate.getUTCDate() < dd)
    ) {
        ageYears -= 1;
    }

    const birthDateIso = `${fullYear}-${String(rawMm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;

    return {
        validFormat: true,
        isPlaceholder: false,
        isCirebonCityCode,
        provinceDistrictCode: areaCode,
        birthDateIso,
        gender,
        ageYears: Math.max(0, ageYears),
        error: null,
    };
}

function parseDate(raw: unknown): Date | null {
    if (!raw) return null;
    if (raw instanceof Date) {
        return Number.isNaN(raw.getTime()) ? null : raw;
    }
    const d = new Date(String(raw));
    return Number.isNaN(d.getTime()) ? null : d;
}

function parseNum(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
    const s = String(raw).trim();
    if (!s) return null;
    // Handle Indonesian thousands/decimal safely
    const normalized =
        s.includes(',') && s.includes('.')
            ? s.replace(/\./g, '').replace(',', '.')
            : s.includes(',')
              ? s.replace(',', '.')
              : s;
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
}

function isDummyText(raw: unknown): boolean {
    if (typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    if (!trimmed) return false;
    if (trimmed.length <= 1) return true;
    return DUMMY_TEXT_PATTERNS.some((re) => re.test(trimmed));
}

function isAdultOccupation(occ: unknown): boolean {
    if (typeof occ !== 'string') return false;
    const norm = occ.trim().toLowerCase();
    if (!norm) return false;
    return /(pns|asn|tni|polri|guru|dosen|petani|nelayan|sopir|supir|karyawan|pegawai|wiraswasta|dokter|perawat|bidan|buruh|pedagang|veterinarian|peternak)/.test(
        norm,
    );
}

function diffDays(a: Date, b: Date): number {
    return (a.getTime() - b.getTime()) / 86_400_000;
}

function normArea(val: unknown): string {
    return String(val ?? '')
        .trim()
        .toLowerCase()
        .replace(/^(kelurahan|kel\.?|desa|ds\.?|kecamatan|kec\.?|kota|kabupaten|kab\.?)\s+/, '')
        .replace(/\s+/g, ' ');
}

export type InputErrorGuardModule =
    | 'DBD'
    | 'GHPR'
    | 'PAGHBTB'
    | 'LEPTO'
    | 'PE'
    | 'ABJ'
    | 'FOGGING'
    | 'SERUM_STOCK';

export type InputErrorGuardContext = {
    module: InputErrorGuardModule;
    values: Record<string, unknown>;
    now?: Date;
    kelurahanOptions?: ReadonlyArray<{
        name: string;
        kecamatan: string;
        kota?: string | null;
        rtCountsByRw?: number[] | null;
        boundaryGeojson?: BoundaryGeoJson | null;
    }>;
    historicalMedianMovement?: number | null;
    isNewBatch?: boolean;
};

/**
 * Isomorphic Pure TS real-time input error guard (< 5 ms, zero PII persisted).
 * Returns CRITICAL_ERROR (Soft-Block with 1-click autofix or audited override)
 * and WARNING (non-blocking inline hint).
 */
export function evaluateInputErrors(
    ctx: InputErrorGuardContext,
): InputErrorFinding[] {
    const findings: InputErrorFinding[] = [];
    const v = ctx.values;
    const now = ctx.now ?? new Date();
    const currentYear = now.getUTCFullYear();

    // -----------------------------------------------------------------------
    // 1. NIK Structure Cross-Check (in-memory only, 0 PII stored)
    // -----------------------------------------------------------------------
    if (
        ctx.module === 'DBD' ||
        ctx.module === 'GHPR' ||
        ctx.module === 'PAGHBTB' ||
        ctx.module === 'LEPTO'
    ) {
        const rawNik = typeof v.patientNik === 'string' ? v.patientNik.trim() : '';
        if (rawNik) {
            const decoded = decodeIndonesianNik(rawNik, now);
            if (decoded.error) {
                findings.push({
                    code: decoded.isPlaceholder
                        ? 'NIK_PLACEHOLDER'
                        : 'NIK_INVALID_STRUCTURE',
                    severity: 'CRITICAL_ERROR',
                    field: 'patientNik',
                    message: decoded.error,
                    suggestion:
                        'Periksa kembali 16 digit NIK sesuai KTP/KK pasien atau kosongkan sementara jika pasien tanpa identitas.',
                });
            } else {
                const inputGender = String(v.patientGender ?? '').toUpperCase();
                if (
                    decoded.gender &&
                    (inputGender === 'L' || inputGender === 'P') &&
                    decoded.gender !== inputGender
                ) {
                    findings.push({
                        code: 'NIK_GENDER_MISMATCH',
                        severity: 'CRITICAL_ERROR',
                        field: 'patientGender',
                        message: `Jenis kelamin pada formulir (${inputGender}) berbeda dengan kode tanggal lahir NIK (${decoded.gender}).`,
                        suggestion:
                            'Cocokkan jenis kelamin dan NIK dengan dokumen identitas pasien.',
                        autoFix: {
                            field: 'patientGender',
                            value: decoded.gender,
                            label: `Sesuaikan JK ke ${decoded.gender === 'P' ? 'Perempuan (P)' : 'Laki-laki (L)'}`,
                        },
                    });
                }

                const birthDate = parseDate(v.patientBirthDate);
                if (decoded.birthDateIso && birthDate) {
                    const formIso = birthDate.toISOString().slice(0, 10);
                    if (formIso !== decoded.birthDateIso) {
                        findings.push({
                            code: 'NIK_BIRTHDATE_MISMATCH',
                            severity: 'WARNING',
                            field: 'patientBirthDate',
                            message:
                                'Tanggal lahir pada formulir tidak cocok dengan kode DDMMYY pada NIK.',
                            suggestion:
                                'Pastikan tanggal lahir sesuai KTP/KK (atau sesuaikan jika memang terdapat kesalahan administrasi Dukcapil).',
                        });
                    }
                }

                const age = parseNum(v.patientAge);
                if (
                    decoded.ageYears !== null &&
                    age !== null &&
                    Math.abs(decoded.ageYears - age) > 1
                ) {
                    findings.push({
                        code: 'NIK_AGE_MISMATCH',
                        severity: 'WARNING',
                        field: 'patientAge',
                        message: `Umur yang diinput (${age} th) berbeda > 1 tahun dari perkiraan umur NIK (${decoded.ageYears} th).`,
                        suggestion: 'Periksa kembali kolom umur atau NIK.',
                        autoFix: {
                            field: 'patientAge',
                            value: decoded.ageYears,
                            label: `Sesuaikan umur ke ${decoded.ageYears} th`,
                        },
                    });
                }

                const kotaNorm = normArea(v.kota);
                if (
                    !decoded.isCirebonCityCode &&
                    (!kotaNorm || kotaNorm.includes('cirebon'))
                ) {
                    findings.push({
                        code: 'NIK_NON_CIREBON_CODE',
                        severity: 'WARNING',
                        field: 'patientNik',
                        message: `Kode wilayah NIK bukan 3274xx (Kota Cirebon).`,
                        suggestion:
                            'Pastikan apakah alamat domisili aktual pasien di Kota Cirebon atau perlu jalur Lintas Wilayah (CROSS_BORDER).',
                    });
                }
            }
        }

        // -------------------------------------------------------------------
        // 2. Placeholder & Demographic Reasonableness
        // -------------------------------------------------------------------
        if (isDummyText(v.patientName)) {
            findings.push({
                code: 'NAME_PLACEHOLDER',
                severity: 'CRITICAL_ERROR',
                field: 'patientName',
                message: 'Nama pasien terdeteksi sebagai teks placeholder / tidak wajar.',
                suggestion: 'Isi nama lengkap pasien sesuai rekam medis.',
            });
        }
        if (isDummyText(v.patientAddress)) {
            findings.push({
                code: 'ADDRESS_PLACEHOLDER',
                severity: 'WARNING',
                field: 'patientAddress',
                message: 'Alamat pasien tampak terlalu singkat atau berupa placeholder.',
                suggestion: 'Lengkapi nama jalan/gang, nomor rumah, dan RT/RW.',
            });
        }

        const rawPhone = String(v.phoneNumber ?? v.phonePrimary ?? '').replace(
            /\D/g,
            '',
        );
        if (rawPhone && REPEATING_DIGITS_RE.test(rawPhone)) {
            findings.push({
                code: 'PHONE_REPEATING_DIGITS',
                severity: 'WARNING',
                field: v.phonePrimary !== undefined ? 'phonePrimary' : 'phoneNumber',
                message: 'Nomor telepon tampak berupa digit berulang (placeholder).',
                suggestion: 'Masukkan nomor aktif pasien/keluarga atau kosongkan bila tidak tersedia.',
            });
        }

        const age = parseNum(v.patientAge);
        const birthDate = parseDate(v.patientBirthDate);
        if (age !== null && (age < 0 || age > 110)) {
            findings.push({
                code: 'AGE_EXTREME',
                severity: 'CRITICAL_ERROR',
                field: 'patientAge',
                message: `Umur pasien (${age} tahun) berada di luar batas wajar (0–110 tahun).`,
                suggestion: 'Periksa kembali tanggal lahir atau kolom umur.',
            });
        }
        if (age !== null && birthDate) {
            let calcAge = now.getUTCFullYear() - birthDate.getUTCFullYear();
            const mDiff = now.getUTCMonth() - birthDate.getUTCMonth();
            if (
                mDiff < 0 ||
                (mDiff === 0 && now.getUTCDate() < birthDate.getUTCDate())
            ) {
                calcAge -= 1;
            }
            if (Math.abs(calcAge - age) > 1) {
                findings.push({
                    code: 'AGE_BIRTHDATE_MISMATCH',
                    severity: 'WARNING',
                    field: 'patientAge',
                    message: `Selisih umur (${age} th) dengan tanggal lahir (${Math.max(0, calcAge)} th) lebih dari 1 tahun.`,
                    suggestion: 'Gunakan umur hasil kalkulasi tanggal lahir.',
                    autoFix: {
                        field: 'patientAge',
                        value: Math.max(0, calcAge),
                        label: `Gunakan ${Math.max(0, calcAge)} th`,
                    },
                });
            }
        }
        if (
            age !== null &&
            age < 5 &&
            isAdultOccupation(v.patientOccupation ?? v.occupation)
        ) {
            findings.push({
                code: 'CHILD_ADULT_OCCUPATION',
                severity: 'WARNING',
                field: v.patientOccupation !== undefined ? 'patientOccupation' : 'occupation',
                message: 'Usia pasien < 5 tahun namun tercatat memiliki pekerjaan dewasa.',
                suggestion:
                    'Pastikan umur/tanggal lahir pasien tidak tertukar dengan data orang tua.',
            });
        }
    }

    // -----------------------------------------------------------------------
    // 3. Module-Specific Chronology, Unit Errors & Contradictions
    // -----------------------------------------------------------------------
    if (ctx.module === 'DBD') {
        const onset = parseDate(v.symptomOnsetDate);
        const admission = parseDate(v.admissionDate);
        const diagnosis = parseDate(v.diagnosisDate);
        const discharge = parseDate(v.dischargeDate);
        const peDate = parseDate(v.peDate);

        if (onset && admission) {
            if (onset.getTime() > admission.getTime()) {
                findings.push({
                    code: 'DBD_CHRONOLOGY_ONSET_ADMISSION',
                    severity: 'CRITICAL_ERROR',
                    field: 'symptomOnsetDate',
                    message: 'Tanggal mulai sakit lebih baru daripada tanggal dirawat/masuk RS.',
                    suggestion: 'Periksa kembali apakah tanggal mulai sakit dan dirawat tertukar.',
                });
            } else if (diffDays(admission, onset) > 30) {
                findings.push({
                    code: 'DBD_EXTREME_GAP_ONSET_ADMISSION',
                    severity: 'WARNING',
                    field: 'symptomOnsetDate',
                    message: `Jeda mulai sakit ke dirawat sangat panjang (${Math.round(diffDays(admission, onset))} hari).`,
                    suggestion: 'Pastikan tidak terjadi salah ketik tahun atau bulan.',
                });
            }
        }
        if (onset && diagnosis && diagnosis.getTime() < onset.getTime()) {
            findings.push({
                code: 'DBD_CHRONOLOGY_DIAGNOSIS_ONSET',
                severity: 'CRITICAL_ERROR',
                field: 'diagnosisDate',
                message: 'Tanggal diagnosis lebih awal dari tanggal mulai sakit.',
                suggestion: 'Periksa kembali urutan tanggal sakit dan diagnosis.',
            });
        }
        if (diagnosis && discharge && discharge.getTime() < diagnosis.getTime()) {
            findings.push({
                code: 'DBD_CHRONOLOGY_DISCHARGE_DIAGNOSIS',
                severity: 'CRITICAL_ERROR',
                field: 'dischargeDate',
                message: 'Tanggal pulang lebih awal dari tanggal diagnosis.',
                suggestion: 'Periksa kembali tanggal pulang pasien.',
            });
        }
        if (admission && peDate && peDate.getTime() < admission.getTime()) {
            findings.push({
                code: 'DBD_CHRONOLOGY_PE_ADMISSION',
                severity: 'WARNING',
                field: 'peDate',
                message: 'Tanggal PE lebih awal dari tanggal dirawat.',
                suggestion: 'Pastikan tanggal PE sesuai pelaksanaan lapangan.',
            });
        }

        // Typo year check on admissionDate
        if (admission && admission.getUTCFullYear() < currentYear - 5) {
            findings.push({
                code: 'DBD_YEAR_TYPO',
                severity: 'WARNING',
                field: 'admissionDate',
                message: `Tahun masuk (${admission.getUTCFullYear()}) terpaut > 5 tahun dari tahun berjalan.`,
                suggestion: 'Periksa kemungkinan salah ketik tahun.',
            });
        }

        // Platelet unit error (1-999 -> offer 1-click x1000)
        const platelet = parseNum(v.plateletCount);
        if (platelet !== null) {
            if (platelet >= 1 && platelet <= 999) {
                const fixed = Math.round(platelet * 1000);
                findings.push({
                    code: 'UNIT_PLATELET_THOUSANDS',
                    severity: 'CRITICAL_ERROR',
                    field: 'plateletCount',
                    message: `Nilai trombosit (${platelet}) tampak dalam satuan ribuan, bukan /µL penuh.`,
                    suggestion: `Kalikan 1.000 menjadi ${fixed.toLocaleString('id-ID')} /µL.`,
                    autoFix: {
                        field: 'plateletCount',
                        value: fixed,
                        label: `Kalikan ×1.000 (${fixed.toLocaleString('id-ID')})`,
                    },
                });
            } else if (platelet > 1_000_000) {
                findings.push({
                    code: 'UNIT_PLATELET_TOO_HIGH',
                    severity: 'WARNING',
                    field: 'plateletCount',
                    message: `Nilai trombosit (${platelet.toLocaleString('id-ID')}) sangat tinggi — kemungkinan kelebihan angka nol.`,
                    suggestion: 'Periksa kembali lembar hasil laboratorium.',
                });
            }
        }

        // Hematocrit unit error (<10 or >75)
        const hct = parseNum(v.hematocrit);
        if (hct !== null) {
            if (hct > 0 && hct < 10) {
                const fixed = Number((hct * 10).toFixed(1));
                findings.push({
                    code: 'UNIT_HEMATOCRIT_DECIMAL',
                    severity: 'CRITICAL_ERROR',
                    field: 'hematocrit',
                    message: `Hematokrit (${hct}%) terlalu rendah — kemungkinan koma bergeser.`,
                    suggestion: `Ubah ke ${fixed}% bila hasil lab sebenarnya ${fixed}%.`,
                    autoFix: {
                        field: 'hematocrit',
                        value: fixed,
                        label: `Ubah ke ${fixed}%`,
                    },
                });
            } else if (hct > 75) {
                findings.push({
                    code: 'UNIT_HEMATOCRIT_TOO_HIGH',
                    severity: 'CRITICAL_ERROR',
                    field: 'hematocrit',
                    message: `Hematokrit (${hct}%) melebihi rentang fisiologis wajar (10–75%).`,
                    suggestion: 'Periksa kembali desimal/satuan pada hasil laboratorium.',
                });
            }
        }
    } else if (ctx.module === 'GHPR') {
        const incidentAt = parseDate(v.incidentAt);
        const treatmentDate = parseDate(v.treatmentDate);
        const sarDate = parseDate(v.sarDate);
        const varH0 = parseDate(v.varH0Date);
        const varH7 = parseDate(v.varH7Date);

        if (incidentAt && treatmentDate && treatmentDate.getTime() < incidentAt.getTime()) {
            findings.push({
                code: 'GHPR_CHRONOLOGY_TREATMENT',
                severity: 'CRITICAL_ERROR',
                field: 'treatmentDate',
                message: 'Tanggal tatalaksana/berobat lebih awal dari waktu kejadian gigitan.',
                suggestion: 'Periksa kembali tanggal kejadian dan tanggal berobat.',
            });
        }
        if (incidentAt && sarDate && sarDate.getTime() < incidentAt.getTime()) {
            findings.push({
                code: 'GHPR_CHRONOLOGY_SAR',
                severity: 'CRITICAL_ERROR',
                field: 'sarDate',
                message: 'Tanggal pemberian SAR lebih awal dari waktu kejadian gigitan.',
                suggestion: 'Sesuaikan tanggal pemberian SAR.',
            });
        }
        if (varH0 && varH7 && varH7.getTime() < varH0.getTime()) {
            findings.push({
                code: 'GHPR_CHRONOLOGY_VAR_H7',
                severity: 'CRITICAL_ERROR',
                field: 'varH7Date',
                message: 'Jadwal/pemberian dosis VAR H7 lebih awal dari dosis H0.',
                suggestion: 'Periksa kembali urutan tanggal dosis VAR.',
            });
        }

        const varGiven = Boolean(v.varGiven);
        const varRegimen = String(v.varRegimen ?? '').toUpperCase();
        if (varGiven && varRegimen === 'NONE') {
            findings.push({
                code: 'GHPR_VAR_REGIMEN_NONE',
                severity: 'CRITICAL_ERROR',
                field: 'varRegimen',
                message: 'VAR ditandai diberikan, tetapi regimen tercatat NONE.',
                suggestion: 'Pilih regimen VAR yang sesuai (mis. ZAGREB_211 atau ESSEN_5).',
            });
        }

        const sarGiven = Boolean(v.sarGiven);
        const expCat = String(v.exposureCategory ?? '').toUpperCase();
        if (sarGiven && (!v.sarType || !v.sarDose)) {
            findings.push({
                code: 'GHPR_SAR_INCOMPLETE',
                severity: 'WARNING',
                field: !v.sarType ? 'sarType' : 'sarDose',
                message: 'SAR ditandai diberikan, namun detail jenis/dosis SAR belum lengkap.',
                suggestion: 'Lengkapi jenis, tanggal, dan dosis SAR.',
            });
        }
        if (expCat === 'KATEGORI_1' && sarGiven) {
            findings.push({
                code: 'GHPR_CAT1_WITH_SAR',
                severity: 'WARNING',
                field: 'sarGiven',
                message: 'Pajanan Kategori I umumnya tidak memerlukan SAR.',
                suggestion: 'Verifikasi kembali kategori pajanan atau indikasi pemberian SAR.',
            });
        }
        if (
            String(v.animalType ?? '').toUpperCase() === 'LAINNYA' &&
            !String(v.animalTypeOther ?? '').trim()
        ) {
            findings.push({
                code: 'GHPR_ANIMAL_OTHER_EMPTY',
                severity: 'WARNING',
                field: 'animalTypeOther',
                message: 'Jenis hewan dipilih LAINNYA tetapi keterangan jenis hewan kosong.',
                suggestion: 'Sebutkan jenis HPR pada kolom keterangan.',
            });
        }
    } else if (ctx.module === 'PAGHBTB') {
        const incidentAt = parseDate(v.incidentAt);
        const treatmentDate = parseDate(v.treatmentDate);
        const antivenomAt = parseDate(v.antivenomAdministeredAt);

        if (incidentAt && treatmentDate && treatmentDate.getTime() < incidentAt.getTime()) {
            findings.push({
                code: 'PAGHBTB_CHRONOLOGY_TREATMENT',
                severity: 'CRITICAL_ERROR',
                field: 'treatmentDate',
                message: 'Tanggal berobat lebih awal dari waktu kejadian pajanan.',
                suggestion: 'Periksa kembali tanggal kejadian dan tanggal berobat.',
            });
        }
        if (incidentAt && antivenomAt && antivenomAt.getTime() < incidentAt.getTime()) {
            findings.push({
                code: 'PAGHBTB_CHRONOLOGY_SABU',
                severity: 'CRITICAL_ERROR',
                field: 'antivenomAdministeredAt',
                message: 'Waktu pemberian SABU/antivenom lebih awal dari waktu kejadian.',
                suggestion: 'Sesuaikan waktu pemberian SABU.',
            });
        }

        const antivenomGiven = Boolean(v.antivenomGiven);
        const vialCount = parseNum(v.antivenomVialCount);
        const totalVials = parseNum(v.antivenomTotalVials);
        if (antivenomGiven && (vialCount === null || vialCount <= 0)) {
            findings.push({
                code: 'PAGHBTB_SABU_VIAL_ZERO',
                severity: 'CRITICAL_ERROR',
                field: 'antivenomVialCount',
                message: 'SABU/antivenom ditandai diberikan, tetapi jumlah vial kosong atau 0.',
                suggestion: 'Masukkan jumlah vial awal yang diberikan (≥ 1).',
            });
        } else if (vialCount !== null && vialCount > 20) {
            findings.push({
                code: 'PAGHBTB_SABU_VIAL_HIGH',
                severity: 'WARNING',
                field: 'antivenomVialCount',
                message: `Jumlah vial antivenom awal (${vialCount} vial) sangat tinggi.`,
                suggestion: 'Pastikan tidak terjadi kesalahan pengetikan jumlah vial.',
            });
        }
        if (
            vialCount !== null &&
            totalVials !== null &&
            totalVials < vialCount
        ) {
            findings.push({
                code: 'PAGHBTB_TOTAL_VIAL_LESS',
                severity: 'CRITICAL_ERROR',
                field: 'antivenomTotalVials',
                message: `Total vial (${totalVials}) lebih kecil dari vial dosis awal (${vialCount}).`,
                suggestion: 'Total vial harus minimal sama dengan jumlah vial dosis awal.',
                autoFix: {
                    field: 'antivenomTotalVials',
                    value: vialCount,
                    label: `Samakan ke ${vialCount} vial`,
                },
            });
        }
        const biteCount = parseNum(v.biteCount);
        if (biteCount !== null && biteCount > 20) {
            findings.push({
                code: 'PAGHBTB_BITE_COUNT_HIGH',
                severity: 'WARNING',
                field: 'biteCount',
                message: `Jumlah gigitan/sengatan (${biteCount}) di luar batas lazim.`,
                suggestion: 'Periksa kembali jumlah gigitan.',
            });
        }
    } else if (ctx.module === 'LEPTO') {
        const onset = parseDate(v.onsetDate);
        const admission = parseDate(v.admissionDate);
        const outcomeDate = parseDate(v.outcomeDate);
        const medicationDate = parseDate(v.medicationDate);
        const peDate = parseDate(v.peDate);

        if (onset && admission && admission.getTime() < onset.getTime()) {
            findings.push({
                code: 'LEPTO_CHRONOLOGY_ADMISSION',
                severity: 'CRITICAL_ERROR',
                field: 'admissionDate',
                message: 'Tanggal masuk RS lebih awal dari tanggal onset gejala.',
                suggestion: 'Periksa kembali urutan tanggal onset dan tanggal masuk.',
            });
        }
        if (onset && outcomeDate && outcomeDate.getTime() < onset.getTime()) {
            findings.push({
                code: 'LEPTO_CHRONOLOGY_OUTCOME',
                severity: 'CRITICAL_ERROR',
                field: 'outcomeDate',
                message: 'Tanggal hasil akhir (outcome) lebih awal dari onset.',
                suggestion: 'Sesuaikan tanggal outcome.',
            });
        }
        if (onset && medicationDate && medicationDate.getTime() < onset.getTime()) {
            findings.push({
                code: 'LEPTO_CHRONOLOGY_MEDICATION',
                severity: 'WARNING',
                field: 'medicationDate',
                message: 'Tanggal pengobatan lebih awal dari onset gejala.',
                suggestion: 'Pastikan tanggal pengobatan sesuai catatan klinis.',
            });
        }
        if (onset && peDate && peDate.getTime() < onset.getTime()) {
            findings.push({
                code: 'LEPTO_CHRONOLOGY_PE',
                severity: 'WARNING',
                field: 'peDate',
                message: 'Tanggal PE Leptospirosis lebih awal dari onset kasus.',
                suggestion: 'Periksa kembali tanggal pelaksanaan PE.',
            });
        }

        // Lab physiological ranges
        const plt = parseNum(v.labPlateletMin);
        if (plt !== null && plt >= 1 && plt <= 999) {
            const fixed = Math.round(plt * 1000);
            findings.push({
                code: 'LEPTO_PLATELET_THOUSANDS',
                severity: 'CRITICAL_ERROR',
                field: 'labPlateletMin',
                message: `Trombosit (${plt}) tampak dalam satuan ribuan.`,
                suggestion: `Konversi ke ${fixed.toLocaleString('id-ID')} /µL.`,
                autoFix: {
                    field: 'labPlateletMin',
                    value: String(fixed),
                    label: `Kalikan ×1.000 (${fixed.toLocaleString('id-ID')})`,
                },
            });
        }
        const leuko = parseNum(v.labLeukocyte);
        if (leuko !== null && (leuko < 500 || leuko > 150_000)) {
            findings.push({
                code: 'LEPTO_LEUKOCYTE_RANGE',
                severity: 'WARNING',
                field: 'labLeukocyte',
                message: `Leukosit (${leuko}) di luar rentang lazim (500–150.000 /µL).`,
                suggestion: 'Periksa satuan leukosit (mis. ribu/µL vs /µL).',
            });
        }
        const bili = parseNum(v.labBilirubin);
        if (bili !== null && (bili < 0 || bili > 60)) {
            findings.push({
                code: 'LEPTO_BILIRUBIN_RANGE',
                severity: 'WARNING',
                field: 'labBilirubin',
                message: `Bilirubin (${bili}) di luar rentang fisiologis lazim (0–60 mg/dL).`,
                suggestion: 'Periksa kembali tanda desimal bilirubin.',
            });
        }
        const creat = parseNum(v.labCreatinine);
        if (creat !== null && (creat < 0 || creat > 30)) {
            findings.push({
                code: 'LEPTO_CREATININE_RANGE',
                severity: 'WARNING',
                field: 'labCreatinine',
                message: `Kreatinin (${creat}) di luar rentang lazim (0–30 mg/dL).`,
                suggestion: 'Periksa satuan/desimal kreatinin.',
            });
        }
        const sgot = parseNum(v.labSgotSgptMax);
        if (sgot !== null && (sgot < 0 || sgot > 15_000)) {
            findings.push({
                code: 'LEPTO_SGOT_RANGE',
                severity: 'WARNING',
                field: 'labSgotSgptMax',
                message: `SGOT/SGPT (${sgot}) di luar rentang lazim.`,
                suggestion: 'Periksa kembali lembar hasil laboratorium.',
            });
        }
    } else if (ctx.module === 'PE' || ctx.module === 'ABJ') {
        const hi = parseNum(v.housesInspected) ?? 0;
        const hp = parseNum(v.housesPositive) ?? 0;
        const ci = parseNum(v.containersInspected) ?? 0;
        const cp = parseNum(v.containersPositive) ?? 0;

        if (hp > hi && hi > 0) {
            findings.push({
                code: `${ctx.module}_HOUSES_POS_GT_INSPECTED`,
                severity: 'CRITICAL_ERROR',
                field: 'housesPositive',
                message: `Rumah positif (${hp}) lebih banyak dari rumah diperiksa (${hi}).`,
                suggestion: 'Pastikan rumah positif ≤ rumah diperiksa.',
            });
        }
        if (cp > ci && ci > 0) {
            findings.push({
                code: `${ctx.module}_CONTAINERS_POS_GT_INSPECTED`,
                severity: 'CRITICAL_ERROR',
                field: 'containersPositive',
                message: `Kontainer positif (${cp}) lebih banyak dari kontainer diperiksa (${ci}).`,
                suggestion: 'Pastikan kontainer positif ≤ kontainer diperiksa.',
            });
        }
        if (hp > 0 && cp === 0) {
            findings.push({
                code: `${ctx.module}_POS_HOUSE_ZERO_CONTAINER`,
                severity: 'CRITICAL_ERROR',
                field: 'containersPositive',
                message: `Tercatat ${hp} rumah positif jentik, tetapi kontainer positif = 0.`,
                suggestion: 'Masukkan minimal 1 kontainer positif untuk setiap rumah positif.',
            });
        } else if (cp > 0 && hp === 0) {
            findings.push({
                code: `${ctx.module}_POS_CONTAINER_ZERO_HOUSE`,
                severity: 'CRITICAL_ERROR',
                field: 'housesPositive',
                message: `Tercatat ${cp} kontainer positif jentik, tetapi rumah positif = 0.`,
                suggestion: 'Perbarui jumlah rumah positif jentik (minimal 1).',
            });
        }
        if (ctx.module === 'PE' && hi > 500) {
            findings.push({
                code: 'PE_HOUSES_TOO_MANY',
                severity: 'WARNING',
                field: 'housesInspected',
                message: `Jumlah rumah diperiksa (${hi}) sangat besar untuk 1 kegiatan PE fokus.`,
                suggestion: 'Periksa kemungkinan kelebihan angka nol.',
            });
        }
        if (ctx.module === 'ABJ') {
            const abateDist = Boolean(v.abateDistributed);
            const abateGram = parseNum(v.abateGram) ?? 0;
            if (abateDist && (abateGram <= 0 || abateGram > 50_000)) {
                findings.push({
                    code: 'ABJ_ABATE_GRAM_INVALID',
                    severity: abateGram <= 0 ? 'CRITICAL_ERROR' : 'WARNING',
                    field: 'abateGram',
                    message:
                        abateGram <= 0
                            ? 'Abate ditandai didistribusikan tetapi jumlah gram = 0.'
                            : `Jumlah abate (${abateGram.toLocaleString('id-ID')} g) melebihi 50 kg.`,
                    suggestion: 'Isi jumlah abate aktual dalam satuan gram.',
                });
            }
        }
    } else if (ctx.module === 'FOGGING') {
        const status = String(v.status ?? '').toUpperCase();
        const executedAt = parseDate(v.executedAt);
        const admissionDate = parseDate(v.admissionDate);
        const ins = parseNum(v.insecticideUsedLiter) ?? 0;
        const abate = parseNum(v.abateUsedKg) ?? 0;

        if (status === 'DONE' && !executedAt) {
            findings.push({
                code: 'FOGGING_DONE_NO_DATE',
                severity: 'CRITICAL_ERROR',
                field: 'executedAt',
                message: 'Status fogging DONE tetapi tanggal pelaksanaan belum diisi.',
                suggestion: 'Isi tanggal pelaksanaan fogging.',
            });
        }
        if (executedAt && admissionDate && executedAt.getTime() < admissionDate.getTime()) {
            findings.push({
                code: 'FOGGING_EXECUTED_BEFORE_ADMISSION',
                severity: 'CRITICAL_ERROR',
                field: 'executedAt',
                message: 'Tanggal pelaksanaan fogging lebih awal dari tanggal masuk kasus.',
                suggestion: 'Periksa kembali tanggal pelaksanaan fogging.',
            });
        }
        if (status === 'DONE' && (ins <= 0 || ins > 100)) {
            findings.push({
                code: 'FOGGING_INSECTICIDE_INVALID',
                severity: ins <= 0 ? 'WARNING' : 'CRITICAL_ERROR',
                field: 'insecticideUsedLiter',
                message:
                    ins <= 0
                        ? 'Fogging selesai tetapi pemakaian insektisida masih 0 L.'
                        : `Pemakaian insektisida (${ins} L) sangat ekstrem (> 100 L).`,
                suggestion: 'Pastikan satuan dalam Liter.',
            });
        }
        if (abate > 50) {
            findings.push({
                code: 'FOGGING_ABATE_HIGH',
                severity: 'WARNING',
                field: 'abateUsedKg',
                message: `Pemakaian abate (${abate} kg) melebihi 50 kg dalam 1 siklus.`,
                suggestion: 'Pastikan satuan dalam kilogram (kg), bukan gram.',
            });
        }
    } else if (ctx.module === 'SERUM_STOCK') {
        const expiry = parseDate(v.expiryDate);
        const productType = String(v.productType ?? '').toUpperCase();
        const sarSubtype = String(v.sarSubtype ?? '').trim();
        const qty = parseNum(v.quantity);

        if (expiry) {
            if (ctx.isNewBatch && expiry.getTime() < now.getTime()) {
                findings.push({
                    code: 'STOCK_EXPIRED_ON_CREATE',
                    severity: 'CRITICAL_ERROR',
                    field: 'expiryDate',
                    message: 'Tanggal kadaluarsa sudah lewat saat menambahkan batch baru.',
                    suggestion: 'Periksa kembali tanggal kadaluarsa pada kemasan.',
                });
            } else if (expiry.getUTCFullYear() > currentYear + 10) {
                findings.push({
                    code: 'STOCK_EXPIRY_YEAR_TYPO',
                    severity: 'CRITICAL_ERROR',
                    field: 'expiryDate',
                    message: `Tahun kadaluarsa (${expiry.getUTCFullYear()}) > 10 tahun ke depan.`,
                    suggestion: 'Periksa kemungkinan salah ketik tahun kadaluarsa.',
                });
            }
        }
        if (productType === 'SAR' && !sarSubtype) {
            findings.push({
                code: 'STOCK_SAR_MISSING_SUBTYPE',
                severity: 'WARNING',
                field: 'sarSubtype',
                message: 'Produk SAR belum memiliki subtipe (HRIG/ERIG).',
                suggestion: 'Lengkapi subtipe SAR untuk akurasi pelaporan.',
            });
        } else if (productType !== 'SAR' && productType !== '' && sarSubtype) {
            findings.push({
                code: 'STOCK_NON_SAR_HAS_SUBTYPE',
                severity: 'WARNING',
                field: 'sarSubtype',
                message: `Produk ${productType} tidak seharusnya memiliki subtipe SAR.`,
                suggestion: 'Kosongkan kolom subtipe SAR.',
            });
        }
        if (
            qty !== null &&
            ctx.historicalMedianMovement &&
            ctx.historicalMedianMovement > 0 &&
            qty > ctx.historicalMedianMovement * 10
        ) {
            findings.push({
                code: 'STOCK_MOVEMENT_SPIKE',
                severity: 'WARNING',
                field: 'quantity',
                message: `Jumlah mutasi (${qty}) > 10× median historis (${ctx.historicalMedianMovement}).`,
                suggestion: 'Pastikan tidak terjadi kelebihan angka nol.',
            });
        }
    }

    // -----------------------------------------------------------------------
    // 4. Coordinate, Wilayah Hierarchy & RT/RW Bounds
    // -----------------------------------------------------------------------
    if (ctx.kelurahanOptions && ctx.kelurahanOptions.length > 0) {
        const lat = parseNum(v.latitude);
        const lng = parseNum(v.longitude);
        const kel = typeof v.kelurahan === 'string' ? v.kelurahan : null;
        const kec = typeof v.kecamatan === 'string' ? v.kecamatan : null;
        const kota = typeof v.kota === 'string' ? v.kota : null;

        if (kel && kec) {
            const matched = ctx.kelurahanOptions.find(
                (o) => normArea(o.name) === normArea(kel),
            );
            if (matched) {
                if (normArea(matched.kecamatan) !== normArea(kec)) {
                    findings.push({
                        code: 'WILAYAH_KECAMATAN_MISMATCH',
                        severity: 'CRITICAL_ERROR',
                        field: 'kecamatan',
                        message: `Kel. ${matched.name} berada di Kec. ${matched.kecamatan}, bukan Kec. ${kec}.`,
                        suggestion: 'Sesuaikan kecamatan sesuai master kelurahan.',
                        autoFix: {
                            field: 'kecamatan',
                            value: matched.kecamatan,
                            label: `Ubah ke Kec. ${matched.kecamatan}`,
                        },
                    });
                }
                if (
                    kota &&
                    matched.kota &&
                    normArea(matched.kota) !== normArea(kota)
                ) {
                    findings.push({
                        code: 'WILAYAH_KOTA_MISMATCH',
                        severity: 'WARNING',
                        field: 'kota',
                        message: `Pasangan Kel. ${matched.name} tidak sesuai dengan Kota/Kab. ${kota}.`,
                        suggestion: `Pastikan wilayah sesuai (${matched.kota}).`,
                    });
                }

                // RT/RW bounds check
                const rwNum = parseNum(v.rw);
                const rtNum = parseNum(v.rt);
                if (
                    Array.isArray(matched.rtCountsByRw) &&
                    matched.rtCountsByRw.length > 0 &&
                    rwNum !== null
                ) {
                    if (rwNum < 1 || rwNum > matched.rtCountsByRw.length) {
                        findings.push({
                            code: 'WILAYAH_RW_OUT_OF_RANGE',
                            severity: 'WARNING',
                            field: 'rw',
                            message: `RW ${rwNum} di luar rentang master Kel. ${matched.name} (1–${matched.rtCountsByRw.length}).`,
                            suggestion: 'Periksa kembali nomor RW.',
                        });
                    } else if (rtNum !== null) {
                        const maxRt = matched.rtCountsByRw[Math.round(rwNum) - 1] ?? 0;
                        if (maxRt > 0 && (rtNum < 1 || rtNum > maxRt)) {
                            findings.push({
                                code: 'WILAYAH_RT_OUT_OF_RANGE',
                                severity: 'WARNING',
                                field: 'rt',
                                message: `RT ${rtNum} di RW ${rwNum} Kel. ${matched.name} di luar rentang master (1–${maxRt}).`,
                                suggestion: 'Periksa kembali nomor RT.',
                            });
                        }
                    }
                }
            }
        }

        if (lat !== null && lng !== null) {
            const coord = validateCoordinates(
                lat,
                lng,
                kel,
                ctx.kelurahanOptions.map((o) => ({
                    name: o.name,
                    kecamatan: o.kecamatan,
                    boundaryGeojson: o.boundaryGeojson ?? null,
                })),
            );
            if (coord && !coord.isValid && coord.message) {
                findings.push({
                    code: `GPS_${coord.issue}`,
                    severity:
                        coord.issue === 'SWAPPED_LAT_LNG' ||
                        coord.issue === 'MISSING_MINUS_SIGN' ||
                        coord.issue === 'NULL_ISLAND'
                            ? 'CRITICAL_ERROR'
                            : 'WARNING',
                    field: 'latitude',
                    message: coord.message,
                    suggestion: coord.detectedKelurahan
                        ? `Sesuaikan titik GPS atau pindah ke Kel. ${coord.detectedKelurahan}.`
                        : 'Periksa kembali pin koordinat pada peta.',
                    ...(coord.autoFixLat !== undefined &&
                    coord.autoFixLng !== undefined &&
                    coord.autoFixLabel
                        ? {
                              autoFix: {
                                  field: 'coordinates',
                                  value: {
                                      latitude: coord.autoFixLat,
                                      longitude: coord.autoFixLng,
                                  },
                                  label: coord.autoFixLabel,
                              },
                          }
                        : {}),
                });
            }
        }
    }

    return findings;
}

/**
 * Strips any potential PII before writing input-error metadata into `ai_alerts.factors_json`.
 * Only rule codes, generic field names, labels, and generic suggestions are permitted.
 */
export function sanitizeErrorFactorsForStorage(
    findings: readonly InputErrorFinding[],
): AiAlertFactor[] {
    return findings.map((f) => ({
        code: f.code,
        field: f.field,
        label: f.severity === 'CRITICAL_ERROR' ? 'Kesalahan Kritis' : 'Peringatan Input',
        detail: f.message
            .replace(/\b\d{16}\b/g, '[NIK]')
            .replace(/\b(?:\+?62|08)\d{7,12}\b/g, '[HP]'),
        suggestion: f.suggestion,
    }));
}
