import { redirect } from 'next/navigation';
import { requirePermission } from '@/lib/session';

export const instant = false;

export default async function AnalitikPeRedirectPage() {
    await requirePermission('pe:view', 'DINKES', 'ADMIN');
    redirect('/pe?tab=analitik');
}
