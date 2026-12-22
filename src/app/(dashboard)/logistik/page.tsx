import { redirect } from 'next/navigation';
import { requirePermission } from '@/lib/session';

export const instant = false;

/**
 * Unified with `/aset` (Logistik & Aset Vektor).
 * Kept as a permanent redirect for existing bookmarks.
 */
export default async function LogistikRedirectPage() {
    await requirePermission(
        'fogging_aset:view',
        'ADMIN',
        'DINKES',
        'PUSKESMAS',
    );
    redirect('/aset');
}
