import type { Role } from '../roles';
import type { AbjZoneOrEmpty } from '../abj-calculator';
import type { StatusTone } from './account-labels';

export type AbjSurveyCategory =
    | 'PJB_RUTIN'
    | 'G1R1J'
    | 'TTU'
    | 'PT'
    | 'TPP'
    | 'SURVEI_KHUSUS';

export type AbjInputMode = 'REKAP' | 'DETAIL';

export type AbjSurveyStatus = 'DRAFT' | 'SUBMITTED' | 'VERIFIED' | 'REJECTED';

export type AbjBuildingType =
    | 'RUMAH'
    | 'SEKOLAH'
    | 'TEMPAT_IBADAH'
    | 'PASAR'
    | 'KANTOR'
    | 'FASYANKES'
    | 'HOTEL_PENGINAPAN'
    | 'TERMINAL_STASIUN'
    | 'PERUSAHAAN_PT'
    | 'PABRIK_INDUSTRI'
    | 'GUDANG_WORKSHOP'
    | 'RESTORAN_RM'
    | 'DEPOT_AIR'
    | 'KANTIN_TPP'
    | 'KATERING_TPP'
    | 'TTU_LAINNYA';

export const ABJ_STATUS_LABEL: Record<AbjSurveyStatus, string> = {
    DRAFT: 'Draft',
    SUBMITTED: 'Menunggu Verifikasi',
    VERIFIED: 'Terverifikasi',
    REJECTED: 'Perlu Revisi',
};

export const ABJ_STATUS_TONE: Record<AbjSurveyStatus, StatusTone> = {
    DRAFT: 'neutral',
    SUBMITTED: 'warn',
    VERIFIED: 'good',
    REJECTED: 'bad',
};

export const ABJ_CATEGORY_LABEL: Record<AbjSurveyCategory, string> = {
    PJB_RUTIN: 'Pemukiman — PJB Rutin / Jumantik',
    G1R1J: 'Pemukiman — Gerakan 1 Rumah 1 Jumantik (G1R1J)',
    TTU: 'TTU / TFU — Tempat & Fasilitas Umum',
    PT: 'PT — Perusahaan, Perkantoran & Tempat Kerja',
    TPP: 'TPP — Tempat Pengelolaan Pangan',
    SURVEI_KHUSUS: 'Survei Khusus / Pasca-Intervensi',
};

export const ABJ_CATEGORY_SHORT: Record<AbjSurveyCategory, string> = {
    PJB_RUTIN: 'PJB Rutin',
    G1R1J: 'G1R1J',
    TTU: 'TTU / TFU',
    PT: 'PT / Tempat Kerja',
    TPP: 'TPP / Pangan',
    SURVEI_KHUSUS: 'Survei Khusus',
};

export const ABJ_INPUT_MODE_LABEL: Record<AbjInputMode, string> = {
    REKAP: 'Rekap Wilayah (Catpor)',
    DETAIL: 'Rinci Per Bangunan / TPA',
};

export const ABJ_BUILDING_TYPE_LABEL: Record<AbjBuildingType, string> = {
    RUMAH: 'Rumah Tinggal',
    SEKOLAH: 'Sekolah / Pendidikan',
    TEMPAT_IBADAH: 'Tempat Ibadah',
    PASAR: 'Pasar / Pertokoan',
    KANTOR: 'Perkantoran / Instansi',
    FASYANKES: 'Fasilitas Kesehatan',
    HOTEL_PENGINAPAN: 'Hotel / Penginapan',
    TERMINAL_STASIUN: 'Terminal / Stasiun / Pelabuhan',
    PERUSAHAAN_PT: 'Perusahaan Swasta / PT',
    PABRIK_INDUSTRI: 'Pabrik / Industri',
    GUDANG_WORKSHOP: 'Gudang / Workshop / Bengkel',
    RESTORAN_RM: 'Restoran / Rumah Makan',
    DEPOT_AIR: 'Depot Air Minum (DAM)',
    KANTIN_TPP: 'Kantin / Sentra Pangan',
    KATERING_TPP: 'Katering / Jasa Boga',
    TTU_LAINNYA: 'Fasilitas / Lokasi Lainnya',
};

/**
 * True for non-residential Kesling categories (TTU/TFU, PT/Workplace, TPP/Food)
 * which identify locations by Place Name + Subtype instead of RW/RT.
 */
export function isNonResidentialCategory(
    category: AbjSurveyCategory,
): boolean {
    return category === 'TTU' || category === 'PT' || category === 'TPP';
}

export const ABJ_LOCATION_NAME_LABEL: Record<AbjSurveyCategory, string> = {
    PJB_RUTIN: 'Nama Lokasi / Klaster (Opsional)',
    G1R1J: 'Nama Lokasi / Klaster (Opsional)',
    TTU: 'Nama Tempat / Fasilitas Umum (TTU)',
    PT: 'Nama Perusahaan / PT / Perkantoran',
    TPP: 'Nama Usaha / Pengelolaan Pangan (TPP)',
    SURVEI_KHUSUS: 'Nama Lokasi / Fokus Survei (Opsional)',
};

export const ABJ_LOCATION_PLACEHOLDER: Record<AbjSurveyCategory, string> = {
    PJB_RUTIN: 'Mis. Perumahan Griya Asri',
    G1R1J: 'Mis. Kompleks Melati',
    TTU: 'Mis. SDN 01 Kejaksan, Masjid At-Taqwa, Pasar Pagi',
    PT: 'Mis. PT Indofood Cirebon, Kantor Kecamatan, Bank BJB',
    TPP: 'Mis. RM Empal Gentong, Depot Air Tirta, Kantin Sekolah',
    SURVEI_KHUSUS: 'Mis. Fokus Kasus Jl. Kartini / SDN 02',
};

export const ABJ_SUBTYPES_BY_CATEGORY: Record<
    AbjSurveyCategory,
    readonly AbjBuildingType[]
> = {
    PJB_RUTIN: ['RUMAH'],
    G1R1J: ['RUMAH'],
    TTU: [
        'SEKOLAH',
        'TEMPAT_IBADAH',
        'PASAR',
        'FASYANKES',
        'HOTEL_PENGINAPAN',
        'TERMINAL_STASIUN',
        'TTU_LAINNYA',
    ],
    PT: [
        'PERUSAHAAN_PT',
        'KANTOR',
        'PABRIK_INDUSTRI',
        'GUDANG_WORKSHOP',
        'TTU_LAINNYA',
    ],
    TPP: [
        'RESTORAN_RM',
        'DEPOT_AIR',
        'KANTIN_TPP',
        'KATERING_TPP',
        'TTU_LAINNYA',
    ],
    SURVEI_KHUSUS: [
        'RUMAH',
        'SEKOLAH',
        'TEMPAT_IBADAH',
        'PASAR',
        'KANTOR',
        'FASYANKES',
        'PERUSAHAAN_PT',
        'PABRIK_INDUSTRI',
        'RESTORAN_RM',
        'TTU_LAINNYA',
    ],
};

export function defaultBuildingTypeForCategory(
    category: AbjSurveyCategory,
): AbjBuildingType {
    return ABJ_SUBTYPES_BY_CATEGORY[category][0] ?? 'RUMAH';
}

export function getSubtypeLabel(subtype: string | null | undefined): string | null {
    if (!subtype) return null;
    return (
        ABJ_BUILDING_TYPE_LABEL[subtype as AbjBuildingType] ?? subtype
    );
}

/** Formats concise location detail for tables, PDF, Excel, and headers. */
export function formatAbjLocationDetail(row: {
    category: AbjSurveyCategory;
    locationName?: string | null;
    locationSubtype?: string | null;
    rw?: string | null;
    rt?: string | null;
}): string {
    if (isNonResidentialCategory(row.category)) {
        const name = row.locationName?.trim();
        const sub = getSubtypeLabel(row.locationSubtype);
        if (name && sub) return `${name} (${sub})`;
        if (name) return name;
        if (sub) return sub;
        return ABJ_CATEGORY_SHORT[row.category];
    }

    const parts: string[] = [];
    if (row.locationName?.trim()) parts.push(row.locationName.trim());
    if (row.rw || row.rt) {
        parts.push(`RW ${row.rw ?? '-'} / RT ${row.rt ?? '-'}`);
    }
    return parts.length > 0 ? parts.join(' · ') : 'Tingkat Kelurahan';
}

export const ABJ_ZONE_LABEL: Record<AbjZoneOrEmpty, string> = {
    AMAN: 'Aman (≥ 95%)',
    WASPADA: 'Waspada (85–94,9%)',
    RAWAN: 'Rawan (< 85%)',
    NO_DATA: 'Belum Ada Data',
};

export const ABJ_ZONE_TONE: Record<AbjZoneOrEmpty, StatusTone> = {
    AMAN: 'good',
    WASPADA: 'warn',
    RAWAN: 'bad',
    NO_DATA: 'neutral',
};

/**
 * RBAC access guards for ABJ (SILANTOR) module.
 * RUMAH_SAKIT is completely isolated from vector surveillance / ABJ workflows.
 */
export function canAccessAbjModule(role: Role): boolean {
    return role === 'ADMIN' || role === 'DINKES' || role === 'PUSKESMAS';
}

export function canCreateAbjSurvey(role: Role): boolean {
    return role === 'ADMIN' || role === 'PUSKESMAS';
}

export function canVerifyAbjSurvey(role: Role): boolean {
    return role === 'ADMIN' || role === 'DINKES';
}

/**
 * Row-level edit/delete permission:
 * - RUMAH_SAKIT & DINKES: never (Dinkes monitors and verifies/rejects only)
 * - ADMIN: always allowed (audited)
 * - PUSKESMAS: only own institution's rows while still DRAFT or REJECTED
 *   (once SUBMITTED or VERIFIED, locked until Dinkes returns it for revision)
 */
export function canManageAbjSurveyRow(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    surveyInstitutionId: string;
    status: AbjSurveyStatus;
}): boolean {
    if (params.actorRole === 'RUMAH_SAKIT' || params.actorRole === 'DINKES') {
        return false;
    }
    if (params.actorRole === 'ADMIN') {
        return true;
    }
    if (!params.actorInstitutionId) return false;
    if (params.actorInstitutionId !== params.surveyInstitutionId) return false;
    return params.status === 'DRAFT' || params.status === 'REJECTED';
}

export function canSubmitAbjSurveyRow(params: {
    actorRole: Role;
    actorInstitutionId: string | null;
    surveyInstitutionId: string;
    status: AbjSurveyStatus;
}): boolean {
    if (!canManageAbjSurveyRow(params)) return false;
    return params.status === 'DRAFT' || params.status === 'REJECTED';
}
