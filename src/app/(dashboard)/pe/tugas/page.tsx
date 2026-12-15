import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';

export const instant = false;

export default async function PeTugasRedirectPage({
    searchParams,
}: {
    searchParams: Promise<{ page?: string }>;
}) {
    await requireRole('PUSKESMAS', 'DINKES', 'ADMIN');
    const sp = await searchParams;
    const params = new URLSearchParams({ tab: 'tugas' });
    if (sp.page && sp.page !== '1') params.set('page', sp.page);
    redirect(`/pe?${params.toString()}`);
}
