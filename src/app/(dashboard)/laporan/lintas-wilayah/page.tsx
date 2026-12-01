import { and, asc, eq } from 'drizzle-orm';
import { requireRole } from '@/lib/session';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { listCrossBorderReports } from '@/lib/domain/reports';
import {
    PageBody,
    PageContent,
    PageHeader,
} from '@/components/shell/page';
import { LintasWilayahView } from './lintas-wilayah-view';

export const instant = false;

export default async function LintasWilayahPage() {
    const actor = await requireRole('ADMIN', 'DINKES');
    const db = getDb();

    const [rows, puskesmasOptions] = await Promise.all([
        listCrossBorderReports(actor),
        db
            .select({ id: institutions.id, name: institutions.name })
            .from(institutions)
            .where(
                and(
                    eq(institutions.type, 'PUSKESMAS'),
                    eq(institutions.isActive, true),
                ),
            )
            .orderBy(asc(institutions.name)),
    ]);

    return (
        <PageBody>
            <PageHeader
                title="Kasus Lintas Wilayah"
                context="Kelola laporan pasien luar kota/kabupaten serta kasus ditolak atau lintas wilayah kerja Puskesmas."
            />

            <PageContent>
                <LintasWilayahView
                    rows={rows}
                    puskesmasOptions={puskesmasOptions}
                />
            </PageContent>
        </PageBody>
    );
}
