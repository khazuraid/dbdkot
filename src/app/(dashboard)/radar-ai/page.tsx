import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import {
    getAiRadarSnapshotForActor,
    listAiAlertsForActor,
} from '@/lib/domain/ai-radar';
import { isSuperAdminAccount } from '@/lib/permissions';
import { resolveRolePriorityBucket } from '@/lib/ai/priority-actions';
import { actorHasPermission, requireActor } from '@/lib/session';
import { RadarAiWorkspace } from './radar-ai-workspace';

// Data dinamis berbasis session & snapshot tenant: render per request.
export const instant = false;

export default async function RadarAiPage({
    searchParams,
}: {
    searchParams: Promise<{ tab?: string }>;
}) {
    const sp = await searchParams;
    const actor = await requireActor();
    const isSuperAdmin = isSuperAdminAccount(actor);
    const canSendWaBriefing = isSuperAdmin || actor.role === 'DINKES';
    const canReassignWilayah =
        isSuperAdmin ||
        (actor.role === 'DINKES' && actorHasPermission(actor, 'dbd:update'));

    const [snapshot, alerts] = await Promise.all([
        getAiRadarSnapshotForActor(actor),
        listAiAlertsForActor(actor, { limit: 100 }),
    ]);

    const priorityBucket = resolveRolePriorityBucket({
        role: actor.role,
        roleProfile: actor.roleProfile,
        roleProfiles: actor.roleProfiles,
        isSuperAdmin,
    });

    return (
        <PageBody>
            <PageHeader
                title="VEKTORIS Radar AI & EWS"
                context="Deteksi dini epidemiologi, proyeksi tren, kualitas input, logistik vektor, dan tanya data 100% lokal (0 PII)."
            />
            <PageContent>
                <RadarAiWorkspace
                    snapshot={snapshot}
                    initialAlerts={alerts}
                    priorities={snapshot.rolePriorities[priorityBucket] ?? []}
                    isSuperAdmin={isSuperAdmin}
                    canSendWaBriefing={canSendWaBriefing}
                    canReassignWilayah={canReassignWilayah}
                    initialTab={sp.tab}
                />
            </PageContent>
        </PageBody>
    );
}
