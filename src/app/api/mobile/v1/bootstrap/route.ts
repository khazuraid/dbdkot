import { apiJson, requireApiActor } from '@/lib/api-auth';
import { getPortalBranding } from '@/lib/branding';
import { listAbjSurveys } from '@/lib/domain/abj';
import { listManagedAccounts } from '@/lib/domain/accounts';
import { getGhprStats } from '@/lib/domain/ghpr';
import { getLeptoStats } from '@/lib/domain/lepto';
import { getPaghbtbStats } from '@/lib/domain/paghbtb';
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
    const perms = actor.permissions ?? [];

    const canDbd = hasPermission(perms, 'dbd:view');
    const canAbj = hasPermission(perms, 'abj:view');
    const canGhpr = hasPermission(perms, 'ghpr:view');
    const canDkppp = hasPermission(perms, 'ghpr_hewan:view');
    const canLepto = hasPermission(perms, 'lepto:view');
    const canPaghbtb = hasPermission(perms, 'paghbtb:view');
    const canAdmin = hasPermission(perms, 'admin:view');

    const [
        branding,
        unread,
        counts,
        abjPending,
        ghprStats,
        leptoStats,
        paghbtbStats,
        pendingUsersCount,
    ] = await Promise.all([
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
        canDbd ? queueCounts(actor).catch(() => null) : Promise.resolve(null),
        canAbj
            ? listAbjSurveys(actor, { status: 'SUBMITTED', page: 1, perPage: 1 })
                  .then((res) => res.total)
                  .catch(() => 0)
            : Promise.resolve(0),
        canGhpr || canDkppp
            ? getGhprStats(actor).catch(() => null)
            : Promise.resolve(null),
        canLepto ? getLeptoStats(actor).catch(() => null) : Promise.resolve(null),
        canPaghbtb
            ? getPaghbtbStats(actor).catch(() => null)
            : Promise.resolve(null),
        canAdmin
            ? listManagedAccounts({ filter: 'PENDING', page: 1, perPage: 1 })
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
        badgeCounts['/admin/koreksi-wilayah'] = counts.crossBorderPending;
        badgeCounts['/pe'] = counts.peActive + counts.peCompleted;
        badgeCounts['/tindak-lanjut'] = counts.foggingRequired;
    }
    if (abjPending > 0) {
        badgeCounts['/abj'] = abjPending;
    }
    if (ghprStats) {
        if (canGhpr) badgeCounts['/ghpr'] = ghprStats.needAction;
        if (canDkppp) badgeCounts['/ghpr/pemantauan'] = ghprStats.observing14d;
    }
    if (leptoStats) {
        badgeCounts['/lepto'] = leptoStats.needAction;
    }
    if (paghbtbStats) {
        badgeCounts['/paghbtb'] = paghbtbStats.needAction;
    }
    if (pendingUsersCount > 0) {
        badgeCounts['/admin/pengguna'] = pendingUsersCount;
    }

    const programPendingCounts: Partial<Record<MobileProgramKey, number>> = {
        DBD: dbdPending + abjPending,
        ZOONOSIS: (ghprStats?.needAction ?? 0) + (leptoStats?.needAction ?? 0),
        PAGHBTB: paghbtbStats?.needAction ?? 0,
        DKPPP: ghprStats?.observing14d ?? 0,
        ADMIN: pendingUsersCount,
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
        permissions: perms,
        unreadNotifications: unread,
        badgeCounts,
        programPendingCounts,
    });

    return apiJson(payload);
}
