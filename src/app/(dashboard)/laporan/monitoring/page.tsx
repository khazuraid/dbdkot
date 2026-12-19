import { redirect } from 'next/navigation';
import { requireProgram } from '@/lib/session';

export const instant = false;

/**
 * The old standalone monitoring feed is folded into the dashboard's case
 * queues, which carry no `#monitoring` anchor — redirecting to a fragment that
 * does not exist just lands the user at the top of the page.
 */
export default async function MonitoringRedirectPage({
    searchParams,
}: {
    searchParams: Promise<{ page?: string }>;
}) {
    await requireProgram('DBD');
    const sp = await searchParams;
    const page = sp.page;
    redirect(
        page && page !== '1'
            ? `/dasbor?page=${encodeURIComponent(page)}`
            : '/dasbor',
    );
}
