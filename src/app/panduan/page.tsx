import { headers } from 'next/headers';
import type { Metadata } from 'next';
import { auth } from '@/lib/auth';
import { getPortalBranding } from '@/lib/branding';
import type { GuideRoleFilter } from '@/lib/guide-content';
import { PanduanView } from '@/components/guide/panduan-view';

export const metadata: Metadata = {
    title: 'Panduan Pemula',
    description:
        'Panduan resmi pengisian aplikasi VEKTORIS langkah demi langkah untuk Rumah Sakit, Puskesmas, dan Dinas Kesehatan.',
};

export const instant = false;

function mapRoleToGuideFilter(role?: string | null): GuideRoleFilter {
    if (role === 'RUMAH_SAKIT' || role === 'PUSKESMAS' || role === 'DINKES') {
        return role;
    }
    return 'ALL';
}

export default async function PanduanPage() {
    let isAuthenticated = false;
    let role: string | null = null;
    let userName: string | null = null;
    try {
        const session = await auth.api.getSession({
            headers: await headers(),
        });
        if (session?.user) {
            isAuthenticated = true;
            role = (session.user as { role?: string | null }).role ?? null;
            userName = session.user.name ?? null;
        }
    } catch {
        isAuthenticated = false;
    }

    const branding = await getPortalBranding();
    const initialRole = mapRoleToGuideFilter(role);

    return (
        <PanduanView
            branding={{
                title: branding.title,
                tagline: branding.tagline,
                logoUrl: branding.logoUrl,
                institutionName: branding.institutionName,
            }}
            isAuthenticated={isAuthenticated}
            initialRole={initialRole}
            userName={userName}
        />
    );
}
