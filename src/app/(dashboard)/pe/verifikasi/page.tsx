import { redirect } from 'next/navigation';
import { requireProgram } from '@/lib/session';

export const instant = false;

export default async function VerifikasiPeRedirectPage({
    searchParams,
}: {
    searchParams: Promise<{ page?: string }>;
}) {
    await requireProgram('DBD', 'DINKES', 'ADMIN');
    const sp = await searchParams;
    const params = new URLSearchParams({ tab: 'verifikasi' });
    if (sp.page && sp.page !== '1') params.set('page', sp.page);
    redirect(`/pe?${params.toString()}`);
}
