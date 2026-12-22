import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getPortalBranding } from '@/lib/branding';
import {
    CROSS_BORDER_UNLOCK_COOKIE,
    getPublicReferralMeta,
    getUnlockedPublicReferralSnapshot,
} from '@/lib/domain/cross-border-referral';
import { RujukanPublicClient } from './rujukan-public-client';

export const metadata: Metadata = {
    title: 'Rujukan Surveilans Lintas Wilayah',
    robots: { index: false, follow: false, nocache: true },
};

export const instant = false;

export default async function PublicRujukanPage({
    params,
}: {
    params: Promise<{ token: string }>;
}) {
    const { token } = await params;
    const cookieStore = await cookies();
    const cookieVal = cookieStore.get(CROSS_BORDER_UNLOCK_COOKIE)?.value;

    const [branding, meta, unlocked] = await Promise.all([
        getPortalBranding(),
        getPublicReferralMeta(token),
        getUnlockedPublicReferralSnapshot(token, cookieVal),
    ]);

    return (
        <RujukanPublicClient
            token={token}
            branding={{
                title: branding.title || 'VEKTORIS',
                institutionName:
                    branding.institutionName || 'Dinas Kesehatan Kota',
                logoUrl: branding.logoUrl,
            }}
            meta={{
                valid: meta.valid,
                status: meta.status,
                program: meta.program,
                programLabel: meta.programLabel,
                reportNumber: meta.reportNumber,
                targetCity: meta.targetCity,
                verifiedByName: meta.verifiedByName,
                verifiedAt: meta.verifiedAt,
                expiresAt: meta.expiresAt,
                pinLockedUntil: meta.pinLockedUntil,
                acknowledgedAt: meta.acknowledgedAt,
                acknowledgedInstitution: meta.acknowledgedInstitution,
            }}
            initialUnlocked={
                unlocked
                    ? {
                          snapshot: unlocked.snapshot,
                          acknowledgedAt: unlocked.acknowledgedAt,
                          acknowledgedByName: unlocked.acknowledgedByName,
                          acknowledgedInstitution:
                              unlocked.acknowledgedInstitution,
                      }
                    : null
            }
        />
    );
}
