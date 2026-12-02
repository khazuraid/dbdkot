import { redirect } from 'next/navigation';

export const instant = false;

/**
 * Unified with `/admin/koreksi-wilayah` (Koreksi & Lintas Wilayah).
 * Kept as a permanent redirect so existing bookmarks and WhatsApp links keep working.
 */
export default function LintasWilayahRedirectPage() {
    redirect('/admin/koreksi-wilayah?tab=cross_border');
}
