import type { Role } from '../roles';
import type { AbjZoneOrEmpty } from '../abj-calculator';
import type { StatusTone } from './account-labels';

export type AbjSurveyCategory =
    | 'PJB_RUTIN'
    | 'G1R1J'
    | 'TTU'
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
    PJB_RUTIN: 'PJB Rutin / Jumantik',
    G1R1J: 'Gerakan 1 Rumah 1 Jumantik (G1R1J)',
    TTU: 'Tempat-Tempat Umum (TTU/TPT)',
    SURVEI_KHUSUS: 'Survei Khusus / Pasca-Intervensi',
};

export const ABJ_CATEGORY_SHORT: Record<AbjSurveyCategory, string> = {
    PJB_RUTIN: 'PJB Rutin',
    G1R1J: 'G1R1J',
    TTU: 'TTU/TPT',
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
    KANTOR: 'Perkantoran',
    FASYANKES: 'Fasilitas Kesehatan',
    TTU_LAINNYA: 'TTU / TPT Lainnya',
};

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
