import { LeptoModuleNav } from '@/components/lepto/lepto-module-nav';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { listLeptoWeeklyMonitorings } from '@/lib/domain/lepto';
import { listActivePuskesmasOptions } from '@/lib/domain/master';
import { actorHasPermission, requireProgram } from '@/lib/session';
import {
    LeptoWeeklyClient,
    type LeptoWeeklyRowView,
} from './lepto-weekly-client';

export const instant = false;

function dateInput(value: Date | null | undefined): string | null {
    if (!value) return null;
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
    }).format(value);
}

export default async function LeptoPemantauanPage() {
    const actor = await requireProgram('LEPTO');
    const canUpdate = actorHasPermission(actor, 'lepto:update');
    const canVerify =
        canUpdate && (actor.role === 'DINKES' || actor.role === 'ADMIN');
    const canInput =
        canUpdate && (actor.role === 'PUSKESMAS' || actor.role === 'ADMIN');
    const canExport =
        actorHasPermission(actor, 'lepto:export') ||
        actorHasPermission(actor, 'rekap:export');

    const [{ rows, total }, puskesmasOptions] = await Promise.all([
        listLeptoWeeklyMonitorings(actor, { page: 1, perPage: 100 }),
        canInput && actor.role === 'ADMIN'
            ? listActivePuskesmasOptions()
            : Promise.resolve([]),
    ]);

    const viewRows: LeptoWeeklyRowView[] = rows.map((r) => ({
        id: r.id,
        institutionId: r.institutionId,
        institutionName: r.institutionName,
        year: r.year,
        weekNumber: r.weekNumber,
        reportDate: dateInput(r.reportDate) ?? '',
        entries: r.entries as LeptoWeeklyRowView['entries'],
        isNil: r.isNil,
        riskNote: r.riskNote ?? '',
        status: r.status,
        officerName: r.officerName,
        verifiedAt: r.verifiedAt ? dateInput(r.verifiedAt) : null,
        rejectionReason: r.rejectionReason,
    }));

    return (
        <PageBody>
            <PageHeader
                title="Laporan Mingguan Leptospirosis"
                context="Lampiran 6 — Pemantauan mingguan kasus Leptospirosis per Puskesmas/Pustu."
            >
                <LeptoModuleNav active="pemantauan" role={actor.role} />
            </PageHeader>
            <PageContent>
                <Panel>
                    <div className="border-b border-[var(--rule)] px-4 py-3">
                        <p className="text-[13px] font-semibold">
                            Pemantauan Mingguan Puskesmas
                            <span className="ml-2 font-normal text-muted-foreground">
                                {total} laporan
                            </span>
                        </p>
                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                            {canInput
                                ? 'Puskesmas mengisi daftar kasus Leptospirosis mingguan atau menandai NIHIL, lalu mengirim untuk verifikasi Dinkes.'
                                : 'Daftar laporan mingguan Puskesmas. Dinkes/Admin dapat memverifikasi atau mengembalikan laporan.'}
                        </p>
                    </div>
                    <div className="p-4">
                        <LeptoWeeklyClient
                            rows={viewRows}
                            canInput={canInput}
                            canVerify={canVerify}
                            canExport={canExport}
                            canSelectInstitution={
                                canInput && actor.role === 'ADMIN'
                            }
                            puskesmasOptions={puskesmasOptions}
                            defaultInstitutionId={
                                actor.role === 'PUSKESMAS'
                                    ? actor.institutionId
                                    : null
                            }
                        />
                    </div>
                </Panel>
            </PageContent>
        </PageBody>
    );
}
