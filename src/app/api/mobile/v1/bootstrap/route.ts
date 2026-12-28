import { apiJson, requireApiActor } from '@/lib/api-auth';
import { getPortalBranding } from '@/lib/branding';
import { listAbjSurveys } from '@/lib/domain/abj';
import { queueCounts, unreadNotifications } from '@/lib/domain/queries';
import {
    buildMobileBootstrapPayload,
    type MobileProgramKey,
} from '@/lib/mobile-contracts/schemas';
import { hasPermission } from '@/lib/permissions';

export async function GET(request: Request) {
    const authResult = await requireApiActor(request);
    if (!authResult.ok) return authResult.response;

    const { actor, userName, username, institutionName } = authResult.context;

    const [branding, unread, counts, abjPending] = await Promise.all([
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
        unreadNotifications(actor.userId).catch(() => 0),
        hasPermission(actor.permissions, 'dbd:view')
            ? queueCounts(actor).catch(() => null)
            : Promise.resolve(null),
        hasPermission(actor.permissions, 'abj:view')
            ? listAbjSurveys(actor, { status: 'SUBMITTED', page: 1, perPage: 1 })
                  .then((res) => res.total)
                  .catch(() => 0)
            : Promise.resolve(0),
    ]);

    const dbdPending = counts
        ? counts.assigned +
          counts.submitted +
          counts.crossBorderPending +
          counts.peActive
        : 0;

    const badgeCounts: Partial<Record<string, number>> = {};
    if (counts) {
        badgeCounts['/laporan'] =
            counts.assigned + counts.submitted + counts.crossBorderPending;
        badgeCounts['/pe'] = counts.peActive + counts.peCompleted;
        badgeCounts['/tindak-lanjut'] = counts.foggingRequired;
    }
    if (abjPending > 0) {
        badgeCounts['/abj'] = abjPending;
    }

    const programPendingCounts: Partial<Record<MobileProgramKey, number>> = {
        DBD: dbdPending + abjPending,
    };

    const payload = buildMobileBootstrapPayload({
        branding: {
            appTitle: branding.title,
            appTagline: branding.tagline,
            institutionName: branding.institutionName,
            logoUrl: branding.logoUrl,
            hotline: branding.emergencyHotline,
            supportEmail: branding.supportEmail || null,
        },
        userId: actor.userId,
        name: userName,
        email: actor.email,
        username,
        role: actor.role,
        roleProfiles: actor.roleProfiles ?? [],
        programScope: actor.programScope,
        institutionId: actor.institutionId,
        institutionName,
        isReadOnly: Boolean(actor.isReadOnly),
        permissions: actor.permissions ?? [],
        unreadNotifications: unread,
        badgeCounts,
        programPendingCounts,
    });

    return apiJson(payload);
}
