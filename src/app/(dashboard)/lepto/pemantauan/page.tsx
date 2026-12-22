import {
    CalendarCheck,
    CheckCircle2,
    Clock,
    FileSpreadsheet,
} from 'lucide-react';
import {
    PageBody,
    PageContent,
    PageHeader,
} from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { listLeptoWeeklyMonitorings } from '@/lib/domain/lepto';
import { currentWeekWib } from '@/lib/domain/lepto-labels';
import { listActivePuskesmasOptions } from '@/lib/domain/master';
import { formatNumber } from '@/lib/format';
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

    const cur = currentWeekWib();
    const curWeekSubmitted = viewRows.filter(
        (r) =>
            r.year === cur.year &&
            r.weekNumber === cur.weekNumber &&
            (r.status === 'SUBMITTED' || r.status === 'VERIFIED'),
    ).length;
    const verifiedCount = viewRows.filter((r) => r.status === 'VERIFIED').length;
    const pendingCount = viewRows.filter((r) => r.status === 'SUBMITTED').length;
    const rejectedCount = viewRows.filter((r) => r.status === 'REJECTED').length;

    return (
        <PageBody>
            <PageHeader
                title="Laporan Mingguan Leptospirosis"
                context={`Lampiran 6 · Minggu berjalan M${cur.weekNumber} (${cur.year}) · ${formatNumber(total)} laporan tercatat`}
            />
            <PageContent className="space-y-5">
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total Laporan"
                        value={total}
                        icon={FileSpreadsheet}
                        hint="Seluruh periode tersimpan"
                    />
                    <Stat
                        label={`Minggu M${cur.weekNumber} · ${cur.year}`}
                        value={curWeekSubmitted}
                        icon={CalendarCheck}
                        signal={curWeekSubmitted > 0 ? 'good' : 'warn'}
                        hint={
                            curWeekSubmitted > 0
                                ? 'Laporan minggu ini masuk'
                                : 'Belum ada kiriman minggu ini'
                        }
                    />
                    <Stat
                        label="Terverifikasi"
                        value={verifiedCount}
                        icon={CheckCircle2}
                        signal="good"
                        hint="Validasi Dinkes selesai"
                    />
                    <Stat
                        label="Antrean / Revisi"
                        value={pendingCount + rejectedCount}
                        icon={Clock}
                        signal={
                            pendingCount + rejectedCount > 0 ? 'warn' : 'good'
                        }
                        hint={`${pendingCount} menunggu · ${rejectedCount} revisi`}
                    />
                </StatRow>

                <LeptoWeeklyClient
                    rows={viewRows}
                    canInput={canInput}
                    canVerify={canVerify}
                    canExport={canExport}
                    canSelectInstitution={canInput && actor.role === 'ADMIN'}
                    puskesmasOptions={puskesmasOptions}
                    defaultInstitutionId={
                        actor.role === 'PUSKESMAS' ? actor.institutionId : null
                    }
                />
            </PageContent>
        </PageBody>
    );
}
