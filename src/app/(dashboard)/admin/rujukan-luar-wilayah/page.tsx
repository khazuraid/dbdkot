import { redirect } from 'next/navigation';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import {
    listCrossBorderReferralsDashboard,
    listCrossBorderWaContacts,
} from '@/lib/domain/cross-border-referral';
import { requireActor } from '@/lib/session';
import { RujukanLuarWilayahClient } from './rujukan-luar-wilayah-client';

export const instant = false;

export default async function RujukanLuarWilayahPage() {
    const actor = await requireActor();
    if (actor.role !== 'ADMIN' && actor.role !== 'DINKES') {
        redirect('/dasbor');
    }

    const [contacts, dashboard] = await Promise.all([
        listCrossBorderWaContacts(actor),
        listCrossBorderReferralsDashboard(actor),
    ]);

    return (
        <PageBody>
            <PageHeader
                title="Rujukan Luar Wilayah & Kontak WA"
                context="Khusus Super Admin & Dinas Kesehatan. Kasus luar wilayah yang telah diverifikasi Dinkes otomatis dikirim ke nomor WA daerah tujuan beserta PDF resmi, tautan terenkripsi, dan PIN 6 digit (berlaku 3 hari)."
            />
            <PageContent>
                <RujukanLuarWilayahClient
                    serverNowMs={dashboard.serverNowMs}
                    contacts={contacts.map((c) => ({
                        ...c,
                        createdAt: c.createdAt.toISOString(),
                        updatedAt: c.updatedAt.toISOString(),
                    }))}
                    referrals={dashboard.referrals.map((r) => ({
                        ...r,
                        verifiedAt: r.verifiedAt
                            ? r.verifiedAt.toISOString()
                            : null,
                        pinLockedUntil: r.pinLockedUntil
                            ? r.pinLockedUntil.toISOString()
                            : null,
                        expiresAt: r.expiresAt.toISOString(),
                        revokedAt: r.revokedAt
                            ? r.revokedAt.toISOString()
                            : null,
                        lastAccessedAt: r.lastAccessedAt
                            ? r.lastAccessedAt.toISOString()
                            : null,
                        acknowledgedAt: r.acknowledgedAt
                            ? r.acknowledgedAt.toISOString()
                            : null,
                        waLastSentAt: r.waLastSentAt
                            ? r.waLastSentAt.toISOString()
                            : null,
                        createdAt: r.createdAt.toISOString(),
                    }))}
                    unreferredArchivedCases={dashboard.unreferredArchivedCases.map(
                        (u) => ({
                            ...u,
                            updatedAt: u.updatedAt.toISOString(),
                        }),
                    )}
                />
            </PageContent>
        </PageBody>
    );
}
