import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { institutions, users } from '@/db/schema';
import { requireActor } from '@/lib/session';
import { listSettings } from '@/lib/domain/admin';
import { getPuskesmasRtRwStatus } from '@/lib/domain/master';
import { getWilayahDbStats } from '@/lib/services/sumopod';
import { resolveAppOrigin } from '@/lib/domain/wa-templates';
import {
    getUserWaWarmthInfo,
    getWhatsAppWebhookDashboardData,
} from '@/lib/openwa-webhook';
import { listAiWebhookEndpoints } from '@/lib/domain/ai-webhook';
import { getWhatsAppGatewaySummary } from '@/lib/whatsapp';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { SettingsClient } from './settings-client';
import type { SettingRow } from './settings-editor';

// Data pasien / sesi: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

export default async function PengaturanPage({
    searchParams,
}: {
    searchParams: Promise<{ tab?: string; wajib?: string }>;
}) {
    const sp = await searchParams;
    const actor = await requireActor();
    await ensureDatabaseSchema();
    const isAdmin = actor.role === 'ADMIN';
    const canManageSystem = actor.role === 'ADMIN';

    const db = getDb();

    const [
        userRows,
        settingsData,
        whatsappGateway,
        waWebhookDashboard,
        wilayahKotaStats,
        aiWebhooks,
    ] = await Promise.all([
        db
            .select({
                id: users.id,
                name: users.name,
                email: users.email,
                role: users.role,
                actAsDinkes: users.actAsDinkes,
                status: users.status,
                institutionId: users.institutionId,
                whatsappPhone: users.whatsappPhone,
                whatsappOptIn: users.whatsappOptIn,
                createdAt: users.createdAt,
            })
            .from(users)
            .where(eq(users.id, actor.userId))
            .limit(1),
        canManageSystem
            ? listSettings(!isAdmin)
            : Promise.resolve({ rows: [] as SettingRow[], total: 0 }),
        canManageSystem
            ? getWhatsAppGatewaySummary()
            : Promise.resolve(undefined),
        canManageSystem
            ? getWhatsAppWebhookDashboardData()
            : Promise.resolve(undefined),
        canManageSystem
            ? getWilayahDbStats()
            : Promise.resolve(undefined),
        canManageSystem
            ? listAiWebhookEndpoints().catch(() => [])
            : Promise.resolve([]),
    ]);

    const me = userRows[0];
    const resolvedInstitutionId = me?.institutionId ?? actor.institutionId;
    const [institutionRow, userWaWarmth] = await Promise.all([
        resolvedInstitutionId
            ? db
                  .select({
                      name: institutions.name,
                      type: institutions.type,
                  })
                  .from(institutions)
                  .where(eq(institutions.id, resolvedInstitutionId))
                  .limit(1)
            : Promise.resolve([]),
        getUserWaWarmthInfo(me?.whatsappPhone),
    ]);
    const institutionName = institutionRow[0]?.name ?? null;
    const isPuskesmasAccount =
        actor.role === 'PUSKESMAS' ||
        institutionRow[0]?.type === 'PUSKESMAS';
    const puskesmasRtRw = isPuskesmasAccount
        ? await getPuskesmasRtRwStatus(resolvedInstitutionId)
        : undefined;

    const { rows: rawSystemSettings, total: totalSettings } = settingsData;
    const SECRET_KEYS = new Set([
        'SMTP_PASS',
        'REGIONAL_API_KEY',
        'whatsapp_gateway',
        'WHATSAPP_WEBHOOK_SECRET',
    ]);
    const appOrigin = resolveAppOrigin();
    const systemSettings = rawSystemSettings.map((row) =>
        SECRET_KEYS.has(row.key) && row.value
            ? { ...row, value: '••••••••' }
            : row,
    );
    const categorySet = new Set<string>();
    for (const s of systemSettings) {
        if (s.category) categorySet.add(s.category);
    }
    const categories = Array.from(categorySet).sort();

    return (
        <PageBody>
            <PageHeader
                title="Pengaturan"
                context="Pusat konfigurasi akun, preferensi notifikasi, keamanan, dan parameter operasional surveilans."
            />

            <PageContent>
                <SettingsClient
                    user={{
                        id: actor.userId,
                        name: me?.name ?? 'Petugas Surveilans',
                        email: actor.email,
                        role: actor.role,
                        roleProfiles: actor.roleProfiles,
                        actAsDinkes: me?.actAsDinkes ?? false,
                        status: me?.status ?? 'APPROVED',
                        institution: institutionName,
                        whatsappPhone: me?.whatsappPhone ?? '',
                        whatsappOptIn: me?.whatsappOptIn ?? true,
                        createdAt: me?.createdAt,
                    }}
                    systemSettings={systemSettings as SettingRow[]}
                    totalSettings={totalSettings}
                    categories={categories}
                    canManageSystem={canManageSystem}
                    isAdmin={isAdmin}
                    whatsappGateway={whatsappGateway}
                    waWebhookDashboard={waWebhookDashboard}
                    aiWebhooks={aiWebhooks}
                    appOrigin={appOrigin}
                    userWaWarmth={userWaWarmth}
                    puskesmasRtRw={puskesmasRtRw}
                    wilayahKotaStats={wilayahKotaStats}
                    initialTab={sp.tab}
                    fromRtRwGate={sp.wajib === '1'}
                />
            </PageContent>
        </PageBody>
    );
}
