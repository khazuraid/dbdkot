import { eq } from 'drizzle-orm';
import { ArrowLeft, Stethoscope } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getDb } from '@/db';
import { users } from '@/db/schema';
import { getGhprReportDetail } from '@/lib/domain/ghpr';
import {
    GHPR_ANIMAL_LABEL,
    GHPR_ANIMAL_OWNERSHIP_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_OBSERVATION_TONE,
} from '@/lib/domain/ghpr-labels';
import { formatDate } from '@/lib/format';
import {
    canInputGhprAnimalMonitoring,
    canViewGhprAnimalMonitoring,
    isDkpppOnlyActor,
} from '@/lib/permissions';
import { requireProgram } from '@/lib/session';
import { DkpppMonitoringDetailClient } from './dkppp-monitoring-detail-client';

export const instant = false;

async function readServerNowMs(): Promise<number> {
    return Date.now();
}

export default async function GhprAnimalMonitoringDetailPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const actor = await requireProgram('GHPR');
    if (!canViewGhprAnimalMonitoring(actor)) {
        redirect('/ghpr?error=unauthorized');
    }

    const { id } = await params;
    const [detail, actorRows, nowMs] = await Promise.all([
        getGhprReportDetail(actor, id),
        getDb()
            .select({ name: users.name })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1),
        readServerNowMs(),
    ]);

    if (!detail) {
        notFound();
    }

    const actorName = actorRows[0]?.name ?? actor.email;
    const isDkpppOnly = isDkpppOnlyActor(actor);
    const canManageAnimalMonitoring =
        detail.status !== 'DRAFT' && canInputGhprAnimalMonitoring(actor);

    const animalLabel =
        detail.animalType === 'LAINNYA' && detail.animalTypeOther?.trim()
            ? `${GHPR_ANIMAL_LABEL[detail.animalType]} (${detail.animalTypeOther.trim()})`
            : GHPR_ANIMAL_LABEL[detail.animalType];
    const ownershipLabel = GHPR_ANIMAL_OWNERSHIP_LABEL[detail.animalOwnership];

    const locKel = detail.incidentKelurahan ?? detail.kelurahan;
    const locKec = detail.incidentKecamatan ?? detail.kecamatan;
    const locCity =
        detail.crossBorderTargetCity ?? detail.incidentKota ?? detail.kota;
    const locationLabel =
        [
            locKel ? `Kel. ${locKel}` : null,
            locKec ? `Kec. ${locKec}` : null,
            locCity,
        ]
            .filter(Boolean)
            .join(', ') || 'Lokasi belum tercatat';
    const isOutsideCity =
        !detail.assignedPuskesmasName ||
        Boolean(detail.crossBorderTargetCity?.trim());

    return (
        <PageBody>
            <PageHeader
                sticky={false}
                title={`${animalLabel} · ${ownershipLabel}`}
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[12px] font-medium text-muted-foreground tabular-nums">
                            {detail.reportNumber}
                        </span>
                        <StatusText
                            tone={
                                GHPR_OBSERVATION_TONE[detail.observationResult]
                            }
                        >
                            {GHPR_OBSERVATION_LABEL[detail.observationResult]}
                        </StatusText>
                        {detail.isKlbAlert && (
                            <Badge variant="destructive">KLB LYSSA</Badge>
                        )}
                        {isOutsideCity && (
                            <Badge
                                variant="outline"
                                className="border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[11px] font-medium text-[var(--pill-warning-ink)]"
                            >
                                Luar Wilayah
                            </Badge>
                        )}
                    </div>
                }
                context={
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>
                            Korban:{' '}
                            <strong className="font-medium text-foreground">
                                {detail.patientName}
                            </strong>
                        </span>
                        <span aria-hidden>·</span>
                        <span>
                            Lokasi:{' '}
                            <strong className="font-medium text-foreground">
                                {locationLabel}
                            </strong>
                        </span>
                        <span aria-hidden>·</span>
                        <span className="tabular-nums">
                            Kejadian: {formatDate(detail.incidentAt)}
                        </span>
                    </span>
                }
            />

            <PageContent className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="active:scale-[0.97]"
                    >
                        <Link href="/ghpr/pemantauan">
                            <ArrowLeft className="size-3.5" aria-hidden />
                            Daftar Pemantauan
                        </Link>
                    </Button>
                    <div className="flex flex-wrap items-center gap-2">
                        {!isDkpppOnly && (
                            <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="active:scale-[0.97]"
                            >
                                <Link href={`/ghpr/${detail.id}`}>
                                    <Stethoscope
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Detail Klinis GHPR
                                </Link>
                            </Button>
                        )}
                    </div>
                </div>
                <DkpppMonitoringDetailClient
                    detail={detail}
                    defaultOfficerName={actorName}
                    canManageAnimalMonitoring={canManageAnimalMonitoring}
                    nowMs={nowMs}
                />
            </PageContent>
        </PageBody>
    );
}
