import { redirect } from 'next/navigation';
import { requirePermission } from '@/lib/session';

export const instant = false;

export default async function AbjVerificationRedirectPage() {
    await requirePermission('abj:update', 'DINKES', 'ADMIN');
    redirect('/abj?tab=verifikasi');
}
