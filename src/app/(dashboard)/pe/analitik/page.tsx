import { redirect } from 'next/navigation';
import { requireProgram } from '@/lib/session';

export const instant = false;

export default async function AnalitikPeRedirectPage() {
    await requireProgram('DBD', 'DINKES', 'ADMIN');
    redirect('/pe?tab=analitik');
}
