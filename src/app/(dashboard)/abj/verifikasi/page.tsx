import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';

export const instant = false;

export default async function AbjVerificationRedirectPage() {
    await requireRole('DINKES', 'ADMIN');
    redirect('/abj?tab=verifikasi');
}
