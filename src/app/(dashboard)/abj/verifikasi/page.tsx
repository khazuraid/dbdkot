import { redirect } from 'next/navigation';
import { requireProgram } from '@/lib/session';

export const instant = false;

export default async function AbjVerificationRedirectPage() {
    await requireProgram('DBD', 'DINKES', 'ADMIN');
    redirect('/abj?tab=verifikasi');
}
