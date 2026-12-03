import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { listAbjSurveys } from '@/lib/domain/abj';
import { requireRole } from '@/lib/session';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { AbjVerifyQueue } from './abj-verify-queue';

export const instant = false;

export default async function AbjVerificationPage() {
    const actor = await requireRole('DINKES', 'ADMIN');
    const pendingList = await listAbjSurveys(actor, {
        status: 'SUBMITTED',
        page: 1,
        perPage: 100,
    });

    return (
        <PageBody>
            <PageHeader
                title="Antrean Verifikasi ABJ (SILANTOR)"
                context={`${pendingList.total} laporan survei jentik dari Puskesmas menunggu persetujuan Dinas Kesehatan.`}
                aside={
                    <Button asChild variant="ghost" size="sm">
                        <Link href="/abj">
                            <ArrowLeft className="size-3.5" />
                            Kembali ke Modul ABJ
                        </Link>
                    </Button>
                }
            />
            <PageContent>
                <Panel
                    title="Laporan Menunggu Verifikasi"
                    subtitle="Setujui agar data masuk ke capaian terverifikasi publik & rekap resmi, atau kembalikan dengan catatan revisi"
                >
                    <AbjVerifyQueue rows={pendingList.rows} />
                </Panel>
            </PageContent>
        </PageBody>
    );
}
