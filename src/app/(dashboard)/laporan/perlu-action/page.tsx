import { redirect } from 'next/navigation';
import { actorHasPermission, requireProgram } from '@/lib/session';

export const instant = false;

/**
 * Unified with `/laporan?stage=action` (and `/pe?tab=verifikasi` for Dinkes).
 * Kept as a permanent redirect so existing bookmarks and links keep working.
 */
export default async function PerluActionRedirectPage({
    searchParams,
}: {
    searchParams: Promise<{
        search?: string;
        slaOverdueOnly?: string;
    }>;
}) {
    const actor = await requireProgram('DBD');
    const sp = await searchParams;

    if (actor.role === 'DINKES' && actorHasPermission(actor, 'pe:view')) {
        redirect('/pe?tab=verifikasi');
    }

    const params = new URLSearchParams({ stage: 'action' });
    if (sp.search?.trim()) params.set('search', sp.search.trim());
    if (sp.slaOverdueOnly === '1' || sp.slaOverdueOnly === 'true') {
        params.set('slaOverdueOnly', '1');
    }
    redirect(`/laporan?${params.toString()}`);
}
