import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/session';

export const instant = false;

export default async function AnalitikPeRedirectPage() {
    await requireRole('DINKES', 'ADMIN');
    redirect('/pe?tab=analitik');
}
