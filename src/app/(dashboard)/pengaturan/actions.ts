'use server';

import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { systemSettings, users } from '@/db/schema';
import { audit } from '@/lib/audit';
import { auth } from '@/lib/auth';
import { puskesmasKelurahanRtRwSchema } from '@/lib/domain/form-contracts';
import { savePuskesmasRtRwConfig } from '@/lib/domain/master';
import { handleInboundWaReplyCommand } from '@/lib/domain/wa-reply-handler';
import {
    clearGatewayCooldown,
    OPENWA_RECOMMENDED_EVENTS,
    readWebhookSecret,
    registerOpenWaWebhookWithGateway,
    resetSuppressedContact,
    saveAntiBanConfig,
    saveWebhookSecret,
    type WaAntiBanConfig,
} from '@/lib/openwa-webhook';
import {
    isValidIndonesianWhatsAppPhone,
    normalizeWhatsAppPhoneInput,
} from '@/lib/permissions';
import {
    isSafeBrandingUrl,
    isSecretSettingKey,
    MASKED_SECRET,
} from '@/lib/security';
import {
    assertSafeExternalUrl,
    assertSafeSmtpHost,
    decryptSettingValue,
    encryptSettingValue,
    getTrustedSmtpHosts,
    getTrustedWhatsAppOrigins,
    safeFetch,
} from '@/lib/security-server';
import {
    getSumopodConfig,
    isSumopodProvider,
    normalizeSumopodApiKey,
    normalizeSumopodBaseUrl,
    parseSumopodListResponse,
    syncAllWilayahKotaToDb,
} from '@/lib/services/sumopod';
import { requireActor, requireRole } from '@/lib/session';
import {
    dispatchWhatsApp,
    normalizeIndonesianPhone,
    resolveConfiguredGatewayForAdmin,
    resolveOpenWaSessionId,
} from '@/lib/whatsapp';

const profileUpdateSchema = z.object({
    name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(100),
    whatsappPhone: z
        .string()
        .trim()
        .min(1, 'Nomor WhatsApp wajib diisi')
        .refine(
            (val) => isValidIndonesianWhatsAppPhone(val),
            'Nomor HP/WhatsApp tidak valid (contoh: 081234567890 atau 6281234567890)',
        ),
    whatsappOptIn: z.boolean(),
    actAsDinkes: z.boolean().optional(),
});

export async function updateUserProfileAction(input: {
    name: string;
    whatsappPhone: string;
    whatsappOptIn: boolean;
    actAsDinkes?: boolean;
}) {
    const parsed = profileUpdateSchema.safeParse(input);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ?? 'Data profil tidak valid.',
        };
    }

    await ensureDatabaseSchema();
    const actor = await requireActor();
    const actAsDinkesUpdate =
        actor.role === 'ADMIN'
            ? parsed.data.actAsDinkes !== undefined
                ? { actAsDinkes: parsed.data.actAsDinkes }
                : {}
            : { actAsDinkes: false };

    await getDb()
        .update(users)
        .set({
            name: parsed.data.name,
            whatsappPhone: normalizeWhatsAppPhoneInput(
                parsed.data.whatsappPhone,
            ),
            whatsappOptIn: parsed.data.whatsappOptIn,
            ...actAsDinkesUpdate,
            updatedAt: new Date(),
        })
        .where(eq(users.id, actor.userId));

    revalidatePath('/pengaturan');
    revalidatePath('/(dashboard)', 'layout');
    return { ok: true as const };
}

const whatsappProfileSchema = profileUpdateSchema.pick({
    whatsappPhone: true,
    whatsappOptIn: true,
});

export async function saveWhatsAppProfileAction(input: {
    whatsappPhone: string;
    whatsappOptIn: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
    const parsed = whatsappProfileSchema.safeParse(input);
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Format nomor WhatsApp tidak valid.',
        };
    }

    try {
        const actor = await requireActor();
        await getDb()
            .update(users)
            .set({
                whatsappPhone: normalizeWhatsAppPhoneInput(
                    parsed.data.whatsappPhone,
                ),
                whatsappOptIn: parsed.data.whatsappOptIn,
                updatedAt: new Date(),
            })
            .where(eq(users.id, actor.userId));

        revalidatePath('/pengaturan');
        revalidatePath('/(dashboard)', 'layout');
        return { ok: true };
    } catch (err: unknown) {
        return {
            ok: false,
            error:
                err instanceof Error
                    ? err.message
                    : 'Gagal menyimpan preferensi WhatsApp.',
        };
    }
}

const changePasswordSchema = z
    .object({
        currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi'),
        newPassword: z
            .string()
            .min(8, 'Kata sandi baru minimal 8 karakter')
            .regex(
                /[^a-zA-Z0-9]/,
                'Kata sandi baru wajib mengandung minimal 1 simbol (contoh: @, #, $, !, %, &)',
            )
            .max(100),
        confirmPassword: z.string().min(1, 'Konfirmasi kata sandi wajib diisi'),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
        message: 'Konfirmasi kata sandi baru tidak cocok',
        path: ['confirmPassword'],
    });

export async function changeUserPasswordAction(input: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
}) {
    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Format kata sandi tidak valid.',
        };
    }

    const actor = await requireActor();

    try {
        await auth.api.changePassword({
            body: {
                currentPassword: parsed.data.currentPassword,
                newPassword: parsed.data.newPassword,
                revokeOtherSessions: true,
            },
            headers: await headers(),
        });
        await audit({
            actor,
            action: 'UPDATE',
            entityType: 'USER',
            entityId: actor.userId,
            changes: { password: { from: 'redacted', to: 'updated' } },
        });
        return { ok: true as const };
    } catch (err: unknown) {
        const message =
            err instanceof Error
                ? err.message
                : 'Gagal memperbarui kata sandi.';
        return {
            ok: false as const,
            error:
                message.includes('password') || message.includes('credential')
                    ? 'Kata sandi saat ini tidak tepat atau tidak sesuai.'
                    : message,
        };
    }
}

export type RegionalApiConfig = {
    provider: string;
    baseUrl: string;
    apiKey?: string;
    cityCode: string;
    autoSync: boolean;
    centerLat: number;
    centerLng: number;
    defaultZoom: number;
    clusterRadiusMeters: number;
};

const regionalConfigSchema = z.object({
    provider: z.string().min(1, 'Provider API wajib dipilih'),
    baseUrl: z.string().url('Format URL API Wilayah tidak valid'),
    apiKey: z.string().optional(),
    cityCode: z.string().min(2, 'Kode Wilayah wajib diisi (contoh: 32.74)'),
    autoSync: z.boolean(),
    centerLat: z.number().min(-90).max(90),
    centerLng: z.number().min(-180).max(180),
    defaultZoom: z.number().min(1).max(20),
    clusterRadiusMeters: z.number().min(10).max(5000),
});

export async function saveRegionalApiSettingsAction(input: RegionalApiConfig) {
    const actor = await requireRole('ADMIN');

    const parsed = regionalConfigSchema.safeParse(input);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Data konfigurasi wilayah tidak valid.',
        };
    }

    try {
        await assertSafeExternalUrl(parsed.data.baseUrl);
    } catch (err: unknown) {
        return {
            ok: false as const,
            error:
                err instanceof Error
                    ? err.message
                    : 'Base URL API Wilayah tidak aman.',
        };
    }

    const db = getDb();
    const now = new Date();
    const preserveApiKey = parsed.data.apiKey === MASKED_SECRET;

    const keysToUpsert: Array<{
        key: string;
        value: string;
        type: string;
        description: string;
    }> = [
        {
            key: 'REGIONAL_API_PROVIDER',
            value: parsed.data.provider,
            type: 'string',
            description: 'Provider layanan data wilayah administratif',
        },
        {
            key: 'REGIONAL_API_BASE_URL',
            value: parsed.data.baseUrl,
            type: 'string',
            description: 'Base URL API wilayah Kemendagri / BPS / SatuData',
        },
        ...(preserveApiKey
            ? []
            : [
                  {
                      key: 'REGIONAL_API_KEY',
                      value: parsed.data.apiKey ?? '',
                      type: 'string',
                      description: 'API Key / Token integrasi data wilayah',
                  },
              ]),
        {
            key: 'REGIONAL_CODE_CITY',
            value: parsed.data.cityCode,
            type: 'string',
            description: 'Kode wilayah administratif Kota Cirebon',
        },
        {
            key: 'REGIONAL_SYNC_AUTO',
            value: String(parsed.data.autoSync),
            type: 'boolean',
            description: 'Sinkronisasi otomatis poligon batas kelurahan',
        },
        {
            key: 'MAP_CENTER_LAT',
            value: String(parsed.data.centerLat),
            type: 'number',
            description: 'Latitude pusat peta wilayah',
        },
        {
            key: 'MAP_CENTER_LNG',
            value: String(parsed.data.centerLng),
            type: 'number',
            description: 'Longitude pusat peta wilayah',
        },
        {
            key: 'MAP_DEFAULT_ZOOM',
            value: String(parsed.data.defaultZoom),
            type: 'number',
            description: 'Level zoom default peta wilayah',
        },
        {
            key: 'EPIDEMIOLOGY_CLUSTER_RADIUS_METERS',
            value: String(parsed.data.clusterRadiusMeters),
            type: 'number',
            description: 'Radius buffer klaster epidemiologi DBD (meter)',
        },
    ];

    for (const item of keysToUpsert) {
        const secret = isSecretSettingKey(item.key);
        const storedValue = secret
            ? encryptSettingValue(item.value)
            : item.value;
        await db
            .insert(systemSettings)
            .values({
                key: item.key,
                value: storedValue,
                type: item.type,
                category: 'REGIONAL_API',
                description: item.description,
                isPublic: !secret,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: systemSettings.key,
                set: {
                    value: storedValue,
                    category: 'REGIONAL_API',
                    description: item.description,
                    isPublic: !secret,
                    updatedAt: now,
                },
            });
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            regionalApiSettings: {
                from: null,
                to: {
                    provider: parsed.data.provider,
                    baseUrl: parsed.data.baseUrl,
                },
            },
        },
    });

    revalidatePath('/pengaturan');
    revalidatePath('/admin/kelurahan');
    revalidatePath('/laporan/analitik');
    return { ok: true as const };
}

export async function testRegionalApiConnectionAction(
    url: string,
    apiKeyInput?: string,
) {
    await requireRole('ADMIN');

    try {
        const parsed = z.string().url().safeParse(url);
        if (!parsed.success) {
            return { ok: false as const, error: 'Format URL API tidak valid' };
        }

        const cleanUrl = parsed.data.replace(/\/+$/, '');
        await assertSafeExternalUrl(cleanUrl);

        const isSumopod = isSumopodProvider('', cleanUrl);
        const isWilayahId =
            !isSumopod &&
            cleanUrl.toLowerCase().includes('wilayah.id') &&
            !cleanUrl.endsWith('.json');

        let cleanSumopodKey = '';
        if (isSumopod) {
            const rawKey = apiKeyInput?.trim();
            const resolved =
                rawKey && rawKey !== MASKED_SECRET
                    ? rawKey
                    : (await getSumopodConfig()).apiKey;
            cleanSumopodKey = normalizeSumopodApiKey(resolved);
            if (!cleanSumopodKey) {
                return {
                    ok: false as const,
                    error: 'Token / API Key JWT Sumopod wajib diisi (raw JWT tanpa prefix "Bearer ").',
                };
            }
        }

        const probeUrl = isSumopod
            ? `${normalizeSumopodBaseUrl(cleanUrl)}/api/v1/wilayah/provinsi?page=1&per_page=5`
            : isWilayahId
              ? `${cleanUrl}/provinces.json`
              : cleanUrl;

        const start = Date.now();
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);

        const headers: Record<string, string> = {
            Accept: 'application/json',
            'User-Agent': 'VEKTORIS-Surveillance/1.0',
        };
        if (isSumopod) {
            headers['x-api-key'] = cleanSumopodKey;
        }

        const res = await safeFetch(probeUrl, {
            method: 'GET',
            signal: controller.signal,
            headers,
        });
        clearTimeout(timeoutId);

        const latency = Date.now() - start;

        if (isSumopod) {
            const json: unknown = await res.json().catch(() => null);
            if (res.ok) {
                const parsedList = parseSumopodListResponse(json);
                return {
                    ok: true as const,
                    latency,
                    status: res.status,
                    message: `Terhubung ke Sumopod API Services (${parsedList.total} provinsi tersedia) dalam ${latency}ms`,
                };
            }
            const detail =
                json && typeof json === 'object'
                    ? String(
                          (json as { message?: unknown }).message ??
                              (json as { error?: unknown }).error ??
                              res.statusText,
                      )
                    : res.statusText;
            if (res.status === 401 || res.status === 403) {
                return {
                    ok: false as const,
                    error: `Autentikasi Sumopod ditolak (HTTP ${res.status}): ${detail}. Pastikan mengirim raw JWT tanpa prefix "Bearer ".`,
                };
            }
            return {
                ok: false as const,
                error: `Server Sumopod mengembalikan HTTP ${res.status}: ${detail}`,
            };
        }

        if (isWilayahId && res.ok) {
            const json: unknown = await res.json().catch(() => null);
            const list =
                json && typeof json === 'object' && 'data' in json
                    ? (json as { data?: unknown }).data
                    : json;
            if (Array.isArray(list) && list.length > 0) {
                return {
                    ok: true as const,
                    latency,
                    status: res.status,
                    message: `Terhubung ke wilayah.id (${list.length} provinsi terdeteksi) dalam ${latency}ms`,
                };
            }
        }

        if (
            res.ok ||
            res.status === 404 ||
            res.status === 401 ||
            res.status === 403
        ) {
            return {
                ok: true as const,
                latency,
                status: res.status,
                message: `Server merespon dalam ${latency}ms (HTTP ${res.status} ${res.statusText})`,
            };
        }

        return {
            ok: false as const,
            error: `Server mengembalikan status HTTP ${res.status} ${res.statusText}`,
        };
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Koneksi gagal';
        return {
            ok: false as const,
            error: msg.includes('aborted')
                ? 'Koneksi timeout (>6 detik)'
                : `Gagal menghubungi endpoint: ${msg}`,
        };
    }
}

export async function syncWilayahKotaAction(override?: {
    provider?: string;
    baseUrl?: string;
    apiKey?: string;
}) {
    const actor = await requireRole('ADMIN');
    if (override?.baseUrl?.trim()) {
        try {
            await assertSafeExternalUrl(override.baseUrl.trim());
        } catch (err: unknown) {
            return {
                ok: false as const,
                error:
                    err instanceof Error
                        ? err.message
                        : 'Base URL API Wilayah tidak valid.',
                totalProvinces: 0,
                totalCities: 0,
                failedProvinces: 0,
            };
        }
    }

    const res = await syncAllWilayahKotaToDb(override);
    if (!res.ok) {
        return res;
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            wilayahKotaSync: {
                from: null,
                to: {
                    totalProvinces: res.totalProvinces,
                    totalCities: res.totalCities,
                    failedProvinces: res.failedProvinces,
                },
            },
        },
    });

    revalidatePath('/pengaturan');
    return res;
}

export type BrandingConfig = {
    appTitle: string;
    appTagline: string;
    institutionName: string;
    logoUrl?: string;
    faviconUrl?: string;
    footerText: string;
    emergencyHotline: string;
    supportEmail: string;
};

const brandingSchema = z.object({
    appTitle: z
        .string()
        .trim()
        .min(2, 'Judul aplikasi minimal 2 karakter')
        .max(100),
    appTagline: z.string().trim().min(3, 'Tagline minimal 3 karakter').max(200),
    institutionName: z
        .string()
        .trim()
        .min(3, 'Nama instansi minimal 3 karakter')
        .max(150),
    logoUrl: z
        .string()
        .trim()
        .refine(
            (v) => isSafeBrandingUrl(v),
            'URL logo hanya boleh path lokal (/...) atau HTTPS yang valid.',
        )
        .optional(),
    faviconUrl: z
        .string()
        .trim()
        .refine(
            (v) => isSafeBrandingUrl(v),
            'URL favicon hanya boleh path lokal (/...) atau HTTPS yang valid.',
        )
        .optional(),
    footerText: z
        .string()
        .trim()
        .min(3, 'Teks footer minimal 3 karakter')
        .max(200),
    emergencyHotline: z
        .string()
        .trim()
        .min(3, 'Nomor darurat wajib diisi')
        .max(50),
    supportEmail: z
        .string()
        .trim()
        .refine(
            (v) => v === '' || z.email().safeParse(v).success,
            'Email dukungan tidak valid',
        ),
});

export async function saveBrandingSettingsAction(input: BrandingConfig) {
    const actor = await requireRole('ADMIN');

    const parsed = brandingSchema.safeParse(input);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ?? 'Data branding tidak valid.',
        };
    }

    const db = getDb();
    const now = new Date();

    const items: Array<{ key: string; value: string; description: string }> = [
        {
            key: 'APP_TITLE',
            value: parsed.data.appTitle,
            description: 'Judul aplikasi / nama portal surveilans',
        },
        {
            key: 'APP_TAGLINE',
            value: parsed.data.appTagline,
            description: 'Subjudul atau tagline sistem',
        },
        {
            key: 'INSTITUTION_NAME',
            value: parsed.data.institutionName,
            description: 'Nama instansi pembina utama',
        },
        {
            key: 'APP_LOGO_URL',
            value: parsed.data.logoUrl ?? '',
            description: 'URL gambar logo utama aplikasi',
        },
        {
            key: 'APP_FAVICON_URL',
            value: parsed.data.faviconUrl ?? '',
            description: 'URL favicon tab browser',
        },
        {
            key: 'APP_FOOTER_TEXT',
            value: parsed.data.footerText,
            description: 'Teks hak cipta / footer portal',
        },
        {
            key: 'EMERGENCY_HOTLINE',
            value: parsed.data.emergencyHotline,
            description: 'Nomor hotline darurat respon DBD',
        },
        {
            key: 'SUPPORT_EMAIL',
            value: parsed.data.supportEmail,
            description: 'Alamat email bantuan teknis',
        },
    ];

    for (const item of items) {
        await db
            .insert(systemSettings)
            .values({
                key: item.key,
                value: item.value,
                type: 'string',
                category: 'BRANDING',
                description: item.description,
                isPublic: true,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: systemSettings.key,
                set: {
                    value: item.value,
                    category: 'BRANDING',
                    description: item.description,
                    updatedAt: now,
                },
            });
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: { brandingSettings: { from: null, to: parsed.data.appTitle } },
    });

    revalidateTag('portal-branding', 'max');
    revalidatePath('/pengaturan');
    revalidatePath('/(dashboard)', 'layout');
    revalidatePath('/');
    return { ok: true as const };
}

const smtpSettingsSchema = z.object({
    host: z.string().trim().min(1, 'Host SMTP wajib diisi'),
    port: z.coerce.number().int().min(1).max(65535),
    secure: z.boolean(),
    user: z.string().trim().min(1, 'Username SMTP wajib diisi'),
    pass: z.string().optional().default(''),
    fromEmail: z.string().trim().email('Email pengirim tidak valid'),
    fromName: z.string().trim().min(1, 'Nama pengirim wajib diisi'),
});

export async function saveSmtpSettingsAction(formData: FormData) {
    const actor = await requireRole('ADMIN');

    const parsed = smtpSettingsSchema.safeParse({
        host: formData.get('host'),
        port: formData.get('port'),
        secure:
            formData.get('secure') === 'true' ||
            formData.get('secure') === 'on',
        user: formData.get('user'),
        pass: formData.get('pass') ?? '',
        fromEmail: formData.get('fromEmail'),
        fromName: formData.get('fromName'),
    });

    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ||
                'Input pengaturan SMTP tidak valid',
        };
    }

    try {
        await assertSafeSmtpHost(parsed.data.host, {
            allowedInternalHosts: getTrustedSmtpHosts(),
        });
    } catch (err: unknown) {
        return {
            ok: false as const,
            error:
                err instanceof Error
                    ? err.message
                    : 'Host server SMTP tidak diizinkan.',
        };
    }

    const db = getDb();
    const now = new Date();
    const submittedPass = parsed.data.pass ?? '';
    const isMaskedOrBlank =
        submittedPass === '' || submittedPass === '••••••••';

    let finalPass = submittedPass;
    if (isMaskedOrBlank) {
        const [existingPass] = await db
            .select({ value: systemSettings.value })
            .from(systemSettings)
            .where(eq(systemSettings.key, 'SMTP_PASS'))
            .limit(1);
        finalPass = existingPass?.value || process.env.SMTP_PASS || '';
        if (!finalPass) {
            return {
                ok: false as const,
                error: 'Password SMTP wajib diisi untuk konfigurasi awal.',
            };
        }
    }

    const items = [
        {
            key: 'SMTP_HOST',
            value: parsed.data.host,
            description: 'Host server SMTP (contoh: smtp.sumopod.com)',
        },
        {
            key: 'SMTP_PORT',
            value: String(parsed.data.port),
            description: 'Port server SMTP (465 SSL / 587 TLS)',
        },
        {
            key: 'SMTP_SECURE',
            value: String(parsed.data.secure),
            description: 'Apakah menggunakan SSL langsung',
        },
        {
            key: 'SMTP_USER',
            value: parsed.data.user,
            description: 'Username autentikasi SMTP',
        },
        ...(isMaskedOrBlank
            ? []
            : [
                  {
                      key: 'SMTP_PASS',
                      value: encryptSettingValue(finalPass),
                      description: 'Password autentikasi SMTP',
                  },
              ]),
        {
            key: 'SMTP_FROM_EMAIL',
            value: parsed.data.fromEmail,
            description: 'Alamat email pengirim default',
        },
        {
            key: 'SMTP_FROM_NAME',
            value: parsed.data.fromName,
            description: 'Nama tampilan pengirim email',
        },
    ];

    for (const item of items) {
        await db
            .insert(systemSettings)
            .values({
                key: item.key,
                value: item.value,
                type: 'string',
                category: 'SMTP',
                description: item.description,
                isPublic: false,
                createdAt: now,
                updatedAt: now,
            })
            .onConflictDoUpdate({
                target: systemSettings.key,
                set: {
                    value: item.value,
                    category: 'SMTP',
                    description: item.description,
                    updatedAt: now,
                },
            });
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            smtpSettings: {
                from: null,
                to: { host: parsed.data.host, port: parsed.data.port },
            },
        },
    });

    revalidatePath('/pengaturan');
    return { ok: true as const };
}

export async function testSmtpConnectionAction(targetEmail?: string) {
    const actor = await requireRole('ADMIN');

    try {
        const { createTransporter, sendEmail } = await import('@/lib/email');
        const transporter = await createTransporter();
        await transporter.verify();

        const recipient = targetEmail?.trim() || actor.userId;
        // Find recipient email if recipient is userId or email
        let to = recipient;
        if (!to.includes('@')) {
            const db = getDb();
            const [u] = await db
                .select({ email: users.email })
                .from(users)
                .where(eq(users.id, actor.userId))
                .limit(1);
            to = u?.email || '';
        }

        if (to?.includes('@')) {
            await sendEmail({
                to,
                subject:
                    '[VEKTORIS] Uji Coba Pengiriman Email SMTP Sumopod Berhasil',
                text: 'Koneksi ke server SMTP Sumopod berhasil! Layanan pengiriman email siap digunakan untuk verifikasi OTP pendaftaran dan reset kata sandi.',
                html: `
                    <div style="font-family: sans-serif; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
                        <h2 style="color: #0d9488; margin-top: 0;">Uji Coba SMTP Sumopod Berhasil!</h2>
                        <p>Koneksi server SMTP berjalan normal dan siap mengirim email verifikasi OTP serta notifikasi sistem VEKTORIS.</p>
                        <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
                        <small style="color: #64748b;">VEKTORIS &bull; Layanan Email Sumopod</small>
                    </div>
                `,
            });
        }

        return { ok: true as const, recipient: to };
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : '';
        const isSafeValidationMsg =
            message.includes('Host SMTP') ||
            message.includes('Host server SMTP') ||
            message.includes('Alamat IP') ||
            message.includes('Kredensial SMTP');
        return {
            ok: false as const,
            error: isSafeValidationMsg
                ? message
                : 'Gagal menghubungkan ke server SMTP. Periksa host, port, TLS, dan kredensial.',
        };
    }
}

const whatsappGatewaySchema = z.object({
    provider: z.enum(['openwa', 'generic']),
    baseUrl: z.string().trim().max(500),
    sessionId: z.string().trim().max(64).optional().default(''),
    token: z.string().trim().max(500).optional().default(''),
    enabled: z.boolean(),
});

export async function saveWhatsAppGatewayAction(input: {
    provider: 'openwa' | 'generic';
    baseUrl: string;
    sessionId?: string;
    token?: string;
    enabled: boolean;
}) {
    const actor = await requireRole('ADMIN');

    const parsed = whatsappGatewaySchema.safeParse(input);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Konfigurasi WhatsApp Gateway tidak valid.',
        };
    }

    const { provider, baseUrl, sessionId, token, enabled } = parsed.data;

    if (enabled && !baseUrl) {
        return {
            ok: false as const,
            error: 'URL gateway WhatsApp wajib diisi saat diaktifkan.',
        };
    }

    if (baseUrl) {
        try {
            await assertSafeExternalUrl(baseUrl, {
                allowedInternalOrigins: getTrustedWhatsAppOrigins(),
            });
        } catch (err: unknown) {
            return {
                ok: false as const,
                error:
                    err instanceof Error
                        ? err.message
                        : 'URL gateway WhatsApp tidak valid.',
            };
        }
    }

    if (
        (enabled &&
            provider === 'openwa' &&
            !/^[a-zA-Z0-9_-]{1,64}$/.test(sessionId)) ||
        (sessionId && !/^[a-zA-Z0-9_-]{1,64}$/.test(sessionId))
    ) {
        return {
            ok: false as const,
            error: 'Session ID OpenWA wajib berupa huruf, angka, tanda hubung (-), atau garis bawah (_).',
        };
    }

    const db = getDb();
    let finalToken: string | undefined;
    if (token === MASKED_SECRET || token === '') {
        const [existing] = await db
            .select({ value: systemSettings.value })
            .from(systemSettings)
            .where(eq(systemSettings.key, 'whatsapp_gateway'))
            .limit(1);
        const rawStored = decryptSettingValue(existing?.value);
        if (rawStored) {
            try {
                const prev = JSON.parse(rawStored) as { token?: string };
                finalToken = prev.token?.trim() || undefined;
            } catch {
                finalToken = undefined;
            }
        }
    } else {
        finalToken = token || undefined;
    }

    const encrypted = encryptSettingValue(
        JSON.stringify({
            provider,
            baseUrl,
            sessionId: sessionId || undefined,
            token: finalToken,
            enabled,
        }),
    );

    const now = new Date();
    await db
        .insert(systemSettings)
        .values({
            key: 'whatsapp_gateway',
            value: encrypted,
            type: 'json',
            category: 'WHATSAPP',
            description: 'Konfigurasi gateway WhatsApp (OpenWA / Webhook)',
            isPublic: false,
            createdAt: now,
            updatedAt: now,
        })
        .onConflictDoUpdate({
            target: systemSettings.key,
            set: {
                value: encrypted,
                type: 'json',
                category: 'WHATSAPP',
                isPublic: false,
                updatedAt: now,
            },
        });

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            whatsappGateway: {
                from: null,
                to: { provider, enabled, hasBaseUrl: Boolean(baseUrl) },
            },
        },
    });

    revalidatePath('/pengaturan');
    return { ok: true as const };
}

export async function testWhatsAppGatewayAction(targetPhone: string) {
    const actor = await requireRole('ADMIN');
    const phone = normalizeIndonesianPhone(targetPhone);
    if (!phone || phone.length < 8 || phone.length > 16) {
        return {
            ok: false as const,
            error: 'Nomor WhatsApp tujuan tidak valid (contoh: 081234567890).',
        };
    }

    const res = await dispatchWhatsApp({
        recipientPhone: phone,
        recipientRole: actor.role,
        eventKind: 'TEST',
        message:
            '[VEKTORIS] Tes koneksi WhatsApp Gateway berhasil. Notifikasi surveilans siap dikirim.',
    });

    return {
        ok:
            res.deliveryStatus === 'SENT' ||
            res.deliveryStatus === 'DELIVERED' ||
            res.deliveryStatus === 'READ',
        deliveryStatus: res.deliveryStatus,
        providerMode: res.providerMode,
        detail: res.detail,
    };
}

const webhookSecretSchema = z.object({
    secret: z
        .string()
        .trim()
        .min(16, 'Webhook Secret minimal 16 karakter agar aman.')
        .max(256, 'Webhook Secret maksimal 256 karakter.'),
});

export async function saveWhatsAppWebhookSecretAction(secret: string) {
    const actor = await requireRole('ADMIN');
    const parsed = webhookSecretSchema.safeParse({ secret });
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Format Webhook Secret tidak valid.',
        };
    }

    await saveWebhookSecret(parsed.data.secret);
    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            whatsappWebhookSecret: { from: 'redacted', to: 'updated' },
        },
    });
    revalidatePath('/pengaturan');
    return { ok: true as const };
}

const antiBanSchema = z.object({
    gatewayPhone: z.string().trim().max(32).optional().default(''),
    dailyLimit: z.coerce.number().int().min(5).max(2000),
    dailyColdLimit: z.coerce.number().int().min(1).max(500),
    quietHoursEnabled: z.boolean(),
    quietStartHourWib: z.coerce.number().int().min(0).max(23),
    quietEndHourWib: z.coerce.number().int().min(0).max(23),
    autoSuppressEnabled: z.boolean(),
    suppressAfterFailures: z.coerce.number().int().min(2).max(10),
});

export async function saveWhatsAppAntiBanSettingsAction(
    input: WaAntiBanConfig,
) {
    const actor = await requireRole('ADMIN');
    const parsed = antiBanSchema.safeParse(input);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ??
                'Pengaturan anti-blokir tidak valid.',
        };
    }

    await saveAntiBanConfig(parsed.data);
    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            whatsappAntiBan: {
                from: null,
                to: {
                    dailyLimit: parsed.data.dailyLimit,
                    dailyColdLimit: parsed.data.dailyColdLimit,
                    quietHoursEnabled: parsed.data.quietHoursEnabled,
                    autoSuppressEnabled: parsed.data.autoSuppressEnabled,
                },
            },
        },
    });
    revalidatePath('/pengaturan');
    return { ok: true as const };
}

export async function registerOpenWaWebhookAction(input: {
    callbackUrl: string;
}) {
    const actor = await requireRole('ADMIN');
    const url = input.callbackUrl.trim();
    if (!/^https?:\/\/[^/\s]+/i.test(url)) {
        return {
            ok: false as const,
            error: 'Callback URL harus diawali http:// atau https://.',
        };
    }

    const rawGateway = await resolveConfiguredGatewayForAdmin();
    const gateway = await resolveOpenWaSessionId(rawGateway);
    if (gateway.provider !== 'openwa' || !gateway.url || !gateway.sessionId) {
        return {
            ok: false as const,
            error: 'Simpan Base URL dan Session ID OpenWA terlebih dahulu sebelum mendaftarkan webhook.',
        };
    }

    const secretState = await readWebhookSecret();
    let secret = secretState.secret;
    let secretAutoCreated = false;
    if ((!secret || secret.length < 16) && !secretState.envManaged) {
        secret = crypto.randomBytes(32).toString('hex');
        await saveWebhookSecret(secret);
        secretAutoCreated = true;
    }

    if (!secret || secret.length < 16) {
        return {
            ok: false as const,
            error: 'Buat dan simpan Webhook Secret (minimal 16 karakter) terlebih dahulu.',
        };
    }

    const res = await registerOpenWaWebhookWithGateway({
        baseUrl: gateway.url,
        sessionId: gateway.sessionId,
        apiKey: gateway.token,
        callbackUrl: url,
        secret,
        events: OPENWA_RECOMMENDED_EVENTS,
    });

    if (res.ok) {
        await audit({
            actor,
            action: 'UPDATE',
            entityType: 'USER',
            entityId: actor.userId,
            changes: {
                openWaWebhookRegistered: {
                    from: null,
                    to: { callbackUrl: url, events: OPENWA_RECOMMENDED_EVENTS },
                },
            },
        });
        revalidatePath('/pengaturan');
        return {
            ok: true as const,
            detail: secretAutoCreated
                ? `${res.detail} Secret HMAC otomatis dibuat & disimpan.`
                : res.detail,
        };
    }

    return res;
}

export async function simulateWaReplyAction(input: {
    senderPhone: string;
    text: string;
}) {
    const actor = await requireRole('ADMIN');
    const senderPhone = normalizeIndonesianPhone(input.senderPhone ?? '');
    const text = (input.text ?? '').trim();

    if (!senderPhone || senderPhone.length < 9) {
        return {
            ok: false as const,
            error: 'Masukkan nomor WA petugas yang valid (contoh: 0812xxxx atau 62812xxxx).',
        };
    }
    if (!text) {
        return {
            ok: false as const,
            error: 'Masukkan teks balasan WA (contoh: TERIMA RS-20261214-0001).',
        };
    }

    const res = await handleInboundWaReplyCommand({ senderPhone, text });
    if (!res.handled) {
        return {
            ok: false as const,
            error:
                res.summary ||
                'Pesan tidak dikenali sebagai perintah TERIMA/TOLAK atau nomor belum terdaftar pada akun petugas aktif.',
        };
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: {
            waReplySimulated: {
                from: senderPhone,
                to: res.summary ?? text,
            },
        },
    });

    revalidatePath('/laporan');
    revalidatePath('/ghpr');
    revalidatePath('/pengaturan');
    return {
        ok: true as const,
        summary: res.summary ?? 'Perintah balasan WA berhasil diproses.',
    };
}

export async function resetSuppressedWaContactAction(phone: string) {
    const actor = await requireRole('ADMIN');
    const clean = normalizeIndonesianPhone(phone);
    if (!clean) {
        return { ok: false as const, error: 'Nomor WhatsApp tidak valid.' };
    }
    await resetSuppressedContact(clean);
    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: { waContactUnsuppressed: { from: 'suppressed', to: clean } },
    });
    revalidatePath('/pengaturan');
    return { ok: true as const };
}

export async function clearWaGatewayCooldownAction() {
    const actor = await requireRole('ADMIN');
    await clearGatewayCooldown();
    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'USER',
        entityId: actor.userId,
        changes: { waGatewayCooldown: { from: 'active', to: 'cleared' } },
    });
    revalidatePath('/pengaturan');
    return { ok: true as const };
}

export async function savePuskesmasRtRwAction(input: {
    items: { kelurahanId: string; rtCountsByRw: number[] }[];
}): Promise<{ ok: true } | { ok: false; error: string }> {
    const parsed = puskesmasKelurahanRtRwSchema.safeParse(input);
    if (!parsed.success) {
        return {
            ok: false,
            error:
                parsed.error.issues[0]?.message ??
                'Format jumlah RW/RT tidak valid.',
        };
    }

    try {
        const actor = await requireActor();
        const result = await savePuskesmasRtRwConfig(actor, parsed.data);
        if (!result.ok) {
            return result;
        }
        revalidatePath('/pengaturan');
        revalidatePath('/laporan/baru');
        revalidatePath('/laporan/rekap');
        return { ok: true };
    } catch {
        return {
            ok: false,
            error: 'Gagal menyimpan konfigurasi RT/RW. Silakan coba lagi.',
        };
    }
}

// ---------------------------------------------------------------------------
// Outbound AI Webhook Endpoints (ADMIN only)
// ---------------------------------------------------------------------------
const aiWebhookCreateSchema = z.object({
    name: z.string().trim().min(2, 'Nama integrasi minimal 2 karakter').max(80),
    url: z.string().trim().url('URL webhook tidak valid').max(500),
    secret: z.string().trim().max(256).optional().default(''),
    events: z.array(z.string()).max(20).optional().default([]),
    minSeverity: z.enum(['MEDIUM', 'HIGH', 'CRITICAL']).default('HIGH'),
});

export async function createAiWebhookAction(input: {
    name: string;
    url: string;
    secret?: string;
    events?: string[];
    minSeverity?: 'MEDIUM' | 'HIGH' | 'CRITICAL';
}) {
    const actor = await requireRole('ADMIN');
    const parsed = aiWebhookCreateSchema.safeParse(input);
    if (!parsed.success) {
        return {
            ok: false as const,
            error:
                parsed.error.issues[0]?.message ?? 'Input webhook tidak valid.',
        };
    }
    const { createAiWebhookEndpoint } = await import('@/lib/domain/ai-webhook');
    const res = await createAiWebhookEndpoint({
        name: parsed.data.name,
        url: parsed.data.url,
        secret: parsed.data.secret,
        events: parsed.data.events,
        minSeverity: parsed.data.minSeverity,
        createdById: actor.userId,
    });
    if (!res.ok) return res;
    await audit({
        actor,
        action: 'CREATE',
        entityType: 'AI_WEBHOOK',
        entityId: res.endpoint.id,
        changes: { name: { from: null, to: res.endpoint.name } },
    });
    revalidatePath('/pengaturan');
    return res;
}

export async function toggleOrResetAiWebhookAction(input: {
    id: string;
    isActive?: boolean;
    resetCircuitBreaker?: boolean;
}) {
    const actor = await requireRole('ADMIN');
    const { updateAiWebhookEndpoint } = await import('@/lib/domain/ai-webhook');
    const res = await updateAiWebhookEndpoint(input.id, {
        isActive: input.isActive,
        resetCircuitBreaker: input.resetCircuitBreaker,
    });
    if (!res.ok) return res;
    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'AI_WEBHOOK',
        entityId: res.endpoint.id,
        changes: {
            isActive: { from: null, to: res.endpoint.isActive },
            resetCircuitBreaker: { from: null, to: Boolean(input.resetCircuitBreaker) },
        },
    });
    revalidatePath('/pengaturan');
    return res;
}

export async function deleteAiWebhookAction(id: string) {
    const actor = await requireRole('ADMIN');
    const { deleteAiWebhookEndpoint } = await import('@/lib/domain/ai-webhook');
    const ok = await deleteAiWebhookEndpoint(id);
    if (!ok) {
        return { ok: false as const, error: 'Endpoint webhook tidak ditemukan.' };
    }
    await audit({
        actor,
        action: 'DELETE',
        entityType: 'AI_WEBHOOK',
        entityId: id,
    });
    revalidatePath('/pengaturan');
    return { ok: true as const };
}

export async function testAiWebhookAction(id: string) {
    await requireRole('ADMIN');
    const { sendTestAiWebhook } = await import('@/lib/domain/ai-webhook');
    const delivery = await sendTestAiWebhook(id);
    revalidatePath('/pengaturan');
    return { ok: true as const, delivery };
}
