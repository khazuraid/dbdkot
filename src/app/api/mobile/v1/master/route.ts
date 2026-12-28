import { apiJson, requireApiActor } from '@/lib/api-auth';
import {
    listActivePuskesmasOptions,
    listHospitalOptions,
    listKelurahanOptions,
} from '@/lib/domain/master';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request, {
        allowMissingInstitution: true,
        allowMissingWhatsApp: true,
    });
    if (!authResult.ok) return authResult.response;

    const [kelurahan, puskesmas, hospitals] = await Promise.all([
        listKelurahanOptions().catch(() => []),
        listActivePuskesmasOptions().catch(() => []),
        listHospitalOptions().catch(() => []),
    ]);

    return apiJson({
        kelurahan,
        puskesmas,
        hospitals,
        syncedAt: new Date().toISOString(),
    });
}
