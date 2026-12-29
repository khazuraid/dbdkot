import { apiJson, requireApiActor } from '@/lib/api-auth';
import {
    institutionChoices,
    listActivePuskesmasWithCoverageOptions,
    listActiveRabiesCenters,
    listHospitalOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';
import {
    PERMISSION_MENUS,
    ROLE_PROFILES,
    ROLE_PROFILE_DESC,
    ROLE_PROFILE_LABEL,
} from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request, {
        allowMissingInstitution: true,
        allowMissingWhatsApp: true,
    });
    if (!authResult.ok) return authResult.response;

    const [kelurahan, puskesmas, hospitals, rabiesCenters, institutions] =
        await Promise.all([
            listKelurahanOptions().catch(() => []),
            listActivePuskesmasWithCoverageOptions().catch(() => []),
            listHospitalOptions().catch(() => []),
            listActiveRabiesCenters().catch(() => []),
            institutionChoices().catch(() => []),
        ]);

    const roleProfiles = ROLE_PROFILES.map((key) => ({
        key,
        label: ROLE_PROFILE_LABEL[key],
        description: ROLE_PROFILE_DESC[key],
    }));

    return apiJson({
        kelurahan,
        puskesmas,
        hospitals,
        rabiesCenters,
        institutions,
        roleProfiles,
        permissionMenus: PERMISSION_MENUS,
        syncedAt: new Date().toISOString(),
    });
}
