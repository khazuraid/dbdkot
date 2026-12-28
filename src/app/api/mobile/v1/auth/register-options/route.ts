import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions } from '@/db/schema';
import { apiJson } from '@/lib/api-auth';
import { getPortalBranding } from '@/lib/branding';
import {
    ROLE_PROFILE_BASE_ROLE,
    ROLE_PROFILE_DESC,
    ROLE_PROFILE_LABEL,
    roleProfileNeedsInstitution,
    SELF_REGISTER_ROLE_PROFILES,
} from '@/lib/permissions';

export async function GET() {
    await ensureDatabaseSchema();
    const db = getDb();

    const [instList, branding] = await Promise.all([
        db
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
                city: institutions.city,
            })
            .from(institutions)
            .where(eq(institutions.isActive, true))
            .orderBy(institutions.name),
        getPortalBranding().catch(() => ({
            title: 'WALI-EPI',
            tagline: 'Sistem Surveilans Epidemiologi Terpadu',
            institutionName: 'Dinas Kesehatan',
            logoUrl: null,
            faviconUrl: null,
            footerText: '',
            emergencyHotline: '119',
            supportEmail: '',
        })),
    ]);

    return apiJson({
        branding: {
            appTitle: branding.title,
            appTagline: branding.tagline,
            institutionName: branding.institutionName,
            logoUrl: branding.logoUrl,
        },
        roleProfiles: SELF_REGISTER_ROLE_PROFILES.map((id) => ({
            id,
            label: ROLE_PROFILE_LABEL[id],
            description: ROLE_PROFILE_DESC[id],
            baseRole: ROLE_PROFILE_BASE_ROLE[id],
            needsInstitution: roleProfileNeedsInstitution(id),
        })),
        institutions: instList,
    });
}
