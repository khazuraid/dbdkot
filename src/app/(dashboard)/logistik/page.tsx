import { redirect } from 'next/navigation';
import { requireProgram } from '@/lib/session';

export const instant = false;

/**
 * Unified with `/aset` (Logistik & Aset Vektor).
 * Kept as a permanent redirect for existing bookmarks.
 */
export default async function LogistikRedirectPage() {
    await requireProgram('DBD', 'ADMIN', 'DINKES', 'PUSKESMAS');
    redirect('/aset');
}
