'use client';

import { useState, useTransition } from 'react';
import { useTheme } from 'next-themes';
import { TanStackDataTable } from '@/components/shell/tanstack-table-client';
import {
    Building2,
    Clock,
    Eye,
    EyeOff,
    KeyRound,
    Laptop,
    Lock,
    Moon,
    Phone,
    Save,
    Settings,
    Shield,
    ShieldAlert,
    ShieldCheck,
    Smartphone,
    Sparkles,
    Sun,
    User,
    Globe2,
    Mail,
    MapPin,
    MessageSquare,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Panel } from '@/components/shell/page';
import { ROLE_LABEL } from '@/lib/nav';
import {
    formatRoleProfilesLabel,
    isValidIndonesianWhatsAppPhone,
    type RoleProfile,
} from '@/lib/permissions';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { changeUserPasswordAction, updateUserProfileAction } from './actions';
import {
    CreateSettingButton,
    SettingRowActions,
    type SettingRow,
} from './settings-editor';
import { RegionalApiSettings } from './regional-api-settings';
import { BrandingSettings } from './branding-settings';
import { SmtpSettings } from './smtp-settings';
import { WhatsAppSettings } from './whatsapp-settings';
import { AiWebhookSettings } from './ai-webhook-settings';
import { PuskesmasRtRwSettings } from './puskesmas-rtrw-settings';
import type { AiWebhookEndpointView } from '@/lib/domain/ai-webhook';
import type { PuskesmasRtRwStatus } from '@/lib/domain/master';
import type { WilayahDbStats } from '@/lib/services/sumopod';
import type { WaWebhookDashboardData } from '@/lib/openwa-webhook';
import type { WhatsAppGatewaySummary } from '@/lib/whatsapp';

type UserProfileData = {
    id: string;
    name: string;
    email: string;
    role: Role;
    roleProfiles?: RoleProfile[];
    actAsDinkes?: boolean;
    status: string;
    institution: string | null;
    whatsappPhone: string;
    whatsappOptIn: boolean;
    createdAt?: Date | string | null;
};

const profileClientSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, 'Nama lengkap minimal 2 karakter')
        .max(100, 'Nama lengkap maksimal 100 karakter'),
    whatsappPhone: z
        .string()
        .trim()
        .min(1, 'Nomor WhatsApp wajib diisi')
        .refine(
            (val) => isValidIndonesianWhatsAppPhone(val),
            'Nomor HP/WhatsApp tidak valid (contoh: 081234567890 atau 6281234567890)',
        ),
    whatsappOptIn: z.boolean(),
});

const passwordClientSchema = z
    .object({
        currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi'),
        newPassword: z
            .string()
            .min(8, 'Kata sandi baru minimal 8 karakter')
            .regex(
                /[^a-zA-Z0-9]/,
                'Kata sandi baru wajib mengandung minimal 1 simbol (contoh: @, #, $, !, %, &)',
            )
            .max(100, 'Kata sandi baru maksimal 100 karakter'),
        confirmPassword: z
            .string()
            .min(1, 'Konfirmasi kata sandi baru wajib diisi'),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
        message: 'Konfirmasi kata sandi baru tidak cocok',
        path: ['confirmPassword'],
    });

export function SettingsClient({
    user,
    systemSettings = [],
    totalSettings = 0,
    categories = [],
    canManageSystem = false,
    isAdmin = false,
    whatsappGateway,
    waWebhookDashboard,
    aiWebhooks = [],
    appOrigin = '',
    userWaWarmth,
    puskesmasRtRw,
    wilayahKotaStats,
    initialTab,
    fromRtRwGate = false,
}: {
    user: UserProfileData;
    systemSettings?: SettingRow[];
    totalSettings?: number;
    categories?: string[];
    canManageSystem?: boolean;
    isAdmin?: boolean;
    whatsappGateway?: WhatsAppGatewaySummary;
    waWebhookDashboard?: WaWebhookDashboardData;
    aiWebhooks?: AiWebhookEndpointView[];
    appOrigin?: string;
    userWaWarmth?: {
        isWarm: boolean;
        lastInboundAt: string | null;
        isSuppressed: boolean;
        gatewayPhone: string;
    };
    puskesmasRtRw?: PuskesmasRtRwStatus;
    wilayahKotaStats?: WilayahDbStats;
    initialTab?: string;
    fromRtRwGate?: boolean;
}) {
    const { theme, setTheme } = useTheme();

    // Profile state & Zod errors
    const [name, setName] = useState(user.name);
    const [phone, setPhone] = useState(user.whatsappPhone);
    const [optIn, setOptIn] = useState(user.whatsappOptIn);
    const [actAsDinkes, setActAsDinkes] = useState(Boolean(user.actAsDinkes));
    const [profileErrors, setProfileErrors] = useState<Record<string, string>>(
        {},
    );
    const [savingProfile, startProfileTransition] = useTransition();

    // Password state & Zod errors
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [passwordErrors, setPasswordErrors] = useState<
        Record<string, string>
    >({});
    const [showPassword, setShowPassword] = useState(false);
    const [savingPassword, startPasswordTransition] = useTransition();

    // Notification toggles
    const [alertCase, setAlertCase] = useState(true);
    const [alertSla, setAlertSla] = useState(true);
    const [alertTask, setAlertTask] = useState(true);

    const handleSaveProfile = (e: React.FormEvent) => {
        e.preventDefault();
        setProfileErrors({});

        const parsed = profileClientSchema.safeParse({
            name,
            whatsappPhone: phone,
            whatsappOptIn: optIn,
        });

        if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
                if (issue.path[0]) errs[String(issue.path[0])] = issue.message;
            }
            setProfileErrors(errs);
            toast.error(
                parsed.error.issues[0]?.message ??
                    'Format data profil tidak valid.',
            );
            return;
        }

        startProfileTransition(async () => {
            const res = await updateUserProfileAction({
                ...parsed.data,
                actAsDinkes: user.role === 'ADMIN' ? actAsDinkes : undefined,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success('Profil berhasil diperbarui');
        });
    };

    const handleChangePassword = (e: React.FormEvent) => {
        e.preventDefault();
        setPasswordErrors({});

        const parsed = passwordClientSchema.safeParse({
            currentPassword,
            newPassword,
            confirmPassword,
        });

        if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
                if (issue.path[0]) errs[String(issue.path[0])] = issue.message;
            }
            setPasswordErrors(errs);
            toast.error(
                parsed.error.issues[0]?.message ??
                    'Format kata sandi tidak valid.',
            );
            return;
        }

        startPasswordTransition(async () => {
            const res = await changeUserPasswordAction(parsed.data);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success('Kata sandi berhasil diperbarui');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        });
    };

    // Group system settings by category
    const groupedSettings = new Map<string, SettingRow[]>();
    for (const row of systemSettings) {
        const cat = row.category ?? 'Lainnya';
        const list = groupedSettings.get(cat) ?? [];
        list.push(row);
        groupedSettings.set(cat, list);
    }

    const initials = (name || user.email || 'U')
        .split(' ')
        .map((p) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

    const tabTriggerClass =
        'flex h-9 flex-none shrink-0 items-center gap-2 px-3 py-2 text-[13px] font-medium whitespace-nowrap group-data-horizontal/tabs:after:bottom-0';

    const allowedTabs = new Set([
        'profil',
        'keamanan',
        'preferensi',
        ...(puskesmasRtRw ? ['rt-rw'] : []),
        ...(canManageSystem
            ? ['branding', 'wilayah', 'smtp', 'whatsapp', 'sistem']
            : []),
    ]);
    const resolvedDefaultTab =
        initialTab && allowedTabs.has(initialTab) ? initialTab : 'profil';

    return (
        <div className="space-y-6">
            <Tabs
                defaultValue={resolvedDefaultTab}
                className="flex w-full flex-col space-y-6"
            >
                {/* Horizontal Tab Navigation */}
                <div className="overflow-x-auto border-b border-[var(--border)]">
                    <TabsList
                        variant="line"
                        className="h-auto w-max min-w-full flex-nowrap justify-start gap-x-1 p-0 group-data-horizontal/tabs:h-auto"
                    >
                        <TabsTrigger value="profil" className={tabTriggerClass}>
                            <User className="size-4" />
                            Profil & Akun
                        </TabsTrigger>
                        {puskesmasRtRw && (
                            <TabsTrigger
                                value="rt-rw"
                                className={tabTriggerClass}
                            >
                                <MapPin className="size-4" />
                                Wilayah RT/RW
                                {!puskesmasRtRw.isComplete && (
                                    <span className="rounded-full bg-[var(--pill-warning-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pill-warning-ink)]">
                                        Wajib
                                    </span>
                                )}
                            </TabsTrigger>
                        )}
                        <TabsTrigger
                            value="keamanan"
                            className={tabTriggerClass}
                        >
                            <Shield className="size-4" />
                            Keamanan
                        </TabsTrigger>
                        <TabsTrigger
                            value="preferensi"
                            className={tabTriggerClass}
                        >
                            <Smartphone className="size-4" />
                            Notifikasi & Tampilan
                        </TabsTrigger>
                        {canManageSystem && (
                            <>
                                <TabsTrigger
                                    value="branding"
                                    className={tabTriggerClass}
                                >
                                    <Sparkles className="size-4" />
                                    Identitas & Logo
                                </TabsTrigger>
                                <TabsTrigger
                                    value="wilayah"
                                    className={tabTriggerClass}
                                >
                                    <Globe2 className="size-4" />
                                    API Wilayah
                                </TabsTrigger>
                                <TabsTrigger
                                    value="smtp"
                                    className={tabTriggerClass}
                                >
                                    <Mail className="size-4" />
                                    Email & SMTP
                                </TabsTrigger>
                                <TabsTrigger
                                    value="whatsapp"
                                    className={tabTriggerClass}
                                >
                                    <MessageSquare className="size-4" />
                                    WhatsApp
                                </TabsTrigger>
                                <TabsTrigger
                                    value="sistem"
                                    className={tabTriggerClass}
                                >
                                    <Settings className="size-4" />
                                    Parameter SLA & DB
                                </TabsTrigger>
                            </>
                        )}
                    </TabsList>
                </div>

                {/* 1. Profil Pengguna */}
                <TabsContent value="profil" className="space-y-6 pt-4">
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                        {/* Profile Summary Card */}
                        <Panel padded className="space-y-4 lg:col-span-1">
                            <div className="flex flex-col items-center text-center">
                                <div className="grid size-20 place-items-center rounded-2xl bg-[var(--accent)]/15 text-2xl font-bold text-[var(--accent)] shadow-xs">
                                    {initials}
                                </div>
                                <h2 className="mt-3 text-base font-semibold text-foreground">
                                    {name}
                                </h2>
                                <p className="text-[12.5px] text-muted-foreground">
                                    {user.email}
                                </p>
                                <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-1 text-[11.5px] font-medium">
                                    <span className="size-2 rounded-full bg-[var(--positive)]" />
                                    <span>
                                        {user.roleProfiles?.length
                                            ? formatRoleProfilesLabel(
                                                  user.roleProfiles,
                                              )
                                            : (ROLE_LABEL[user.role] ??
                                              user.role)}
                                    </span>
                                </div>
                            </div>

                            <div className="space-y-2.5 border-t border-[var(--rule)] pt-4 text-[12.5px]">
                                <div className="flex items-center justify-between text-muted-foreground">
                                    <span>Instansi:</span>
                                    <span className="font-medium text-foreground">
                                        {user.institution ?? 'Dinas Kesehatan'}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between text-muted-foreground">
                                    <span>Status Akun:</span>
                                    <span className="font-semibold text-[var(--positive)]">
                                        {user.status === 'APPROVED'
                                            ? 'Terverifikasi'
                                            : user.status}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between text-muted-foreground">
                                    <span>Otorisasi:</span>
                                    <span className="font-mono text-[11.5px] text-foreground">
                                        {user.roleProfiles?.length
                                            ? user.roleProfiles.join(', ')
                                            : user.role}
                                    </span>
                                </div>
                            </div>
                        </Panel>

                        {/* Profile Edit Form */}
                        <Panel
                            padded
                            title="Informasi Pribadi & Kontak"
                            subtitle="Perbarui nama lengkap dan nomor kontak WhatsApp untuk koordinasi kedaruratan DBD"
                            className="lg:col-span-2"
                        >
                            <form
                                onSubmit={handleSaveProfile}
                                className="space-y-4"
                            >
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div>
                                        <Label htmlFor="prof-name">
                                            Nama Lengkap
                                        </Label>
                                        <Input
                                            id="prof-name"
                                            value={name}
                                            onChange={(e) => {
                                                setName(e.target.value);
                                                if (profileErrors.name)
                                                    setProfileErrors(
                                                        (prev) => ({
                                                            ...prev,
                                                            name: '',
                                                        }),
                                                    );
                                            }}
                                            placeholder="Nama lengkap petugas"
                                            aria-invalid={Boolean(
                                                profileErrors.name,
                                            )}
                                            className="mt-1.5"
                                            required
                                        />
                                        {profileErrors.name && (
                                            <p className="mt-1 text-[12px] text-[var(--negative)]">
                                                {profileErrors.name}
                                            </p>
                                        )}
                                    </div>
                                    <div>
                                        <Label htmlFor="prof-email">
                                            Alamat Email (Akun)
                                        </Label>
                                        <div className="relative mt-1.5">
                                            <Input
                                                id="prof-email"
                                                value={user.email}
                                                readOnly
                                                aria-readonly="true"
                                                className="bg-[var(--raised)] pr-8 text-muted-foreground"
                                            />
                                            <Lock className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground/60" />
                                        </div>
                                        <p className="mt-1 text-[11px] text-muted-foreground">
                                            Email dikunci demi kepatuhan audit
                                            sistem
                                        </p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div>
                                        <Label htmlFor="prof-role">
                                            Peran & Tanggung Jawab
                                        </Label>
                                        <Input
                                            id="prof-role"
                                            value={
                                                user.role === 'ADMIN' &&
                                                actAsDinkes
                                                    ? 'Super Admin · Rangkap Dinkes'
                                                    : user.roleProfiles?.length
                                                      ? formatRoleProfilesLabel(
                                                            user.roleProfiles,
                                                        )
                                                      : (ROLE_LABEL[
                                                            user.role
                                                        ] ?? user.role)
                                            }
                                            readOnly
                                            aria-readonly="true"
                                            className="mt-1.5 bg-[var(--raised)] text-muted-foreground"
                                        />
                                    </div>
                                    <div>
                                        <Label htmlFor="prof-inst">
                                            Fasilitas / Instansi
                                        </Label>
                                        <Input
                                            id="prof-inst"
                                            value={
                                                user.institution ??
                                                'Dinas Kesehatan'
                                            }
                                            readOnly
                                            aria-readonly="true"
                                            className="mt-1.5 bg-[var(--raised)] text-muted-foreground"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-3 border-t border-[var(--rule)] pt-4">
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="prof-wa"
                                            className="text-[13px] font-medium"
                                        >
                                            Nomor WhatsApp Petugas{' '}
                                            <span className="text-rose-500">*</span>
                                        </Label>
                                        <div className="relative">
                                            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                                                <Phone
                                                    className="size-4 text-[var(--accent)]"
                                                    aria-hidden
                                                />
                                            </div>
                                            <Input
                                                id="prof-wa"
                                                type="tel"
                                                inputMode="tel"
                                                value={phone}
                                                onChange={(e) => {
                                                    setPhone(e.target.value);
                                                    if (
                                                        profileErrors.whatsappPhone
                                                    ) {
                                                        setProfileErrors(
                                                            (prev) => ({
                                                                ...prev,
                                                                whatsappPhone:
                                                                    '',
                                                            }),
                                                        );
                                                    }
                                                }}
                                                placeholder="Contoh: 0812-3456-7890 atau +6281234567890"
                                                aria-invalid={Boolean(
                                                    profileErrors.whatsappPhone,
                                                )}
                                                className={cn(
                                                    'pl-9 font-mono text-[13px]',
                                                    profileErrors.whatsappPhone &&
                                                        'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                                                )}
                                            />
                                        </div>
                                        {profileErrors.whatsappPhone ? (
                                            <p className="text-[11.5px] font-medium text-[var(--negative)]">
                                                {profileErrors.whatsappPhone}
                                            </p>
                                        ) : (
                                            <p className="text-[11.5px] text-muted-foreground">
                                                Format Indonesia (08... atau
                                                +62...). Nomor ini menerima
                                                ringkasan penugasan PE dan
                                                peringatan SLA kritis dari
                                                sistem.
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--raised)]/40 p-3">
                                        <div className="space-y-0.5">
                                            <Label
                                                htmlFor="prof-optin"
                                                className="cursor-pointer text-[13px] font-medium text-foreground"
                                            >
                                                Aktifkan Notifikasi WhatsApp
                                                Otomatis
                                            </Label>
                                            <p className="text-[11.5px] text-muted-foreground">
                                                Kirim pesan instan saat ada
                                                laporan masuk atau batas waktu
                                                SLA mendekati kedaluwarsa.
                                            </p>
                                        </div>
                                        <Switch
                                            id="prof-optin"
                                            checked={optIn}
                                            onCheckedChange={setOptIn}
                                        />
                                    </div>

                                    {user.role === 'ADMIN' && (
                                        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--raised)]/40 p-3">
                                            <div className="space-y-0.5">
                                                <Label
                                                    htmlFor="prof-act-as-dinkes"
                                                    className="cursor-pointer text-[13px] font-medium text-foreground"
                                                >
                                                    Rangkap Peran Dinas
                                                    Kesehatan (Dinkes)
                                                </Label>
                                                <p className="text-[11.5px] text-muted-foreground">
                                                    Aktifkan agar akun Admin ini
                                                    juga menerima seluruh
                                                    notifikasi aplikasi &amp;
                                                    alert WhatsApp milik Dinas
                                                    Kesehatan (laporan masuk,
                                                    verifikasi PE, SLA, dan
                                                    lintas wilayah).
                                                </p>
                                            </div>
                                            <Switch
                                                id="prof-act-as-dinkes"
                                                checked={actAsDinkes}
                                                onCheckedChange={setActAsDinkes}
                                            />
                                        </div>
                                    )}

                                    {userWaWarmth && phone.trim() && (
                                        <div
                                            className={cn(
                                                'flex flex-wrap items-center justify-between gap-2.5 rounded-lg border px-3 py-2.5 text-[12px]',
                                                userWaWarmth.isSuppressed
                                                    ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                    : userWaWarmth.isWarm
                                                      ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                      : 'border-[var(--border)] bg-[var(--raised)]/50 text-muted-foreground',
                                            )}
                                        >
                                            <div className="min-w-0 flex-1">
                                                <p className="font-semibold">
                                                    {userWaWarmth.isSuppressed
                                                        ? 'Nomor Ditangguhkan (Gagal Berulang)'
                                                        : userWaWarmth.isWarm
                                                          ? 'Terverifikasi 2-Arah (Kontak Hangat Anti-Blokir)'
                                                          : 'Belum Terverifikasi 2-Arah (Kontak Dingin)'}
                                                </p>
                                                <p className="mt-0.5 text-[11.5px] opacity-90">
                                                    {userWaWarmth.isSuppressed
                                                        ? 'Pengiriman WA ke nomor ini dijeda otomatis setelah 3× gagal. Hubungi Admin untuk reset.'
                                                        : userWaWarmth.isWarm
                                                          ? 'Nomor Anda sudah pernah menyapa gateway — prioritas kirim aman & tidak dibatasi kuota kontak dingin.'
                                                          : userWaWarmth.gatewayPhone
                                                            ? 'Kirim 1 pesan sapaan ke nomor gateway agar chat menjadi 2-arah dan aman dari blokir WhatsApp.'
                                                            : 'Simpan nomor gateway WA di HP Anda lalu kirim 1 pesan sapaan agar chat tercatat 2-arah.'}
                                                </p>
                                            </div>
                                            {!userWaWarmth.isWarm &&
                                                userWaWarmth.gatewayPhone && (
                                                    <Button
                                                        asChild
                                                        type="button"
                                                        size="xs"
                                                        variant="outline"
                                                        className="shrink-0"
                                                    >
                                                        <a
                                                            href={`https://wa.me/${userWaWarmth.gatewayPhone}?text=${encodeURIComponent('Halo VEKTORIS, aktifkan notifikasi petugas.')}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                        >
                                                            Sapa Gateway WA
                                                        </a>
                                                    </Button>
                                                )}
                                        </div>
                                    )}
                                </div>

                                <div className="flex justify-end pt-2">
                                    <Button
                                        type="submit"
                                        disabled={savingProfile}
                                        className="gap-2 font-medium"
                                    >
                                        <Save className="size-4" />
                                        {savingProfile
                                            ? 'Menyimpan Profil…'
                                            : 'Simpan Perubahan Profil'}
                                    </Button>
                                </div>
                            </form>
                        </Panel>
                    </div>
                </TabsContent>

                {/* 2. Keamanan & Kata Sandi */}
                <TabsContent value="keamanan" className="space-y-6 pt-4">
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                        <Panel
                            padded
                            title="Ganti Kata Sandi"
                            subtitle="Pastikan kata sandi baru Anda minimal 8 karakter dan sulit ditebak"
                            className="lg:col-span-2"
                        >
                            <form
                                onSubmit={handleChangePassword}
                                className="space-y-4"
                            >
                                <div>
                                    <Label htmlFor="pwd-current">
                                        Kata Sandi Saat Ini
                                    </Label>
                                    <div className="relative mt-1.5">
                                        <Input
                                            id="pwd-current"
                                            type={
                                                showPassword
                                                    ? 'text'
                                                    : 'password'
                                            }
                                            value={currentPassword}
                                            onChange={(e) => {
                                                setCurrentPassword(
                                                    e.target.value,
                                                );
                                                if (
                                                    passwordErrors.currentPassword
                                                )
                                                    setPasswordErrors(
                                                        (prev) => ({
                                                            ...prev,
                                                            currentPassword: '',
                                                        }),
                                                    );
                                            }}
                                            placeholder="Masukkan kata sandi lama Anda"
                                            aria-invalid={Boolean(
                                                passwordErrors.currentPassword,
                                            )}
                                            required
                                            className="pr-10"
                                        />
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setShowPassword(!showPassword)
                                            }
                                            className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        >
                                            {showPassword ? (
                                                <EyeOff className="size-4" />
                                            ) : (
                                                <Eye className="size-4" />
                                            )}
                                        </button>
                                    </div>
                                    {passwordErrors.currentPassword && (
                                        <p className="mt-1 text-[12px] text-[var(--negative)]">
                                            {passwordErrors.currentPassword}
                                        </p>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div>
                                        <Label htmlFor="pwd-new">
                                            Kata Sandi Baru
                                        </Label>
                                        <Input
                                            id="pwd-new"
                                            type={
                                                showPassword
                                                    ? 'text'
                                                    : 'password'
                                            }
                                            value={newPassword}
                                            onChange={(e) => {
                                                setNewPassword(e.target.value);
                                                if (passwordErrors.newPassword)
                                                    setPasswordErrors(
                                                        (prev) => ({
                                                            ...prev,
                                                            newPassword: '',
                                                        }),
                                                    );
                                            }}
                                            placeholder="Minimal 8 karakter"
                                            aria-invalid={Boolean(
                                                passwordErrors.newPassword,
                                            )}
                                            required
                                            className="mt-1.5"
                                        />
                                        {passwordErrors.newPassword && (
                                            <p className="mt-1 text-[12px] text-[var(--negative)]">
                                                {passwordErrors.newPassword}
                                            </p>
                                        )}
                                    </div>
                                    <div>
                                        <Label htmlFor="pwd-confirm">
                                            Konfirmasi Kata Sandi Baru
                                        </Label>
                                        <Input
                                            id="pwd-confirm"
                                            type={
                                                showPassword
                                                    ? 'text'
                                                    : 'password'
                                            }
                                            value={confirmPassword}
                                            onChange={(e) => {
                                                setConfirmPassword(
                                                    e.target.value,
                                                );
                                                if (
                                                    passwordErrors.confirmPassword
                                                )
                                                    setPasswordErrors(
                                                        (prev) => ({
                                                            ...prev,
                                                            confirmPassword: '',
                                                        }),
                                                    );
                                            }}
                                            placeholder="Ulangi kata sandi baru"
                                            aria-invalid={Boolean(
                                                passwordErrors.confirmPassword,
                                            )}
                                            required
                                            className="mt-1.5"
                                        />
                                        {passwordErrors.confirmPassword && (
                                            <p className="mt-1 text-[12px] text-[var(--negative)]">
                                                {passwordErrors.confirmPassword}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="space-y-1 rounded-lg border border-[var(--border)] bg-[var(--raised)]/40 p-3 text-[12px] text-muted-foreground">
                                    <p className="font-medium text-foreground">
                                        Ketentuan Kata Sandi yang Baik:
                                    </p>
                                    <ul className="list-inside list-disc space-y-0.5">
                                        <li>
                                            Minimal 8 karakter sesuai standar
                                            sistem Better-Auth
                                        </li>
                                        <li>
                                            Kombinasikan huruf besar, huruf
                                            kecil, angka, dan simbol khusus
                                        </li>
                                        <li>
                                            Hindari penggunaan nama lengkap atau
                                            tanggal lahir
                                        </li>
                                    </ul>
                                </div>

                                <div className="flex justify-end pt-2">
                                    <Button
                                        type="submit"
                                        disabled={savingPassword}
                                        className="gap-2 font-medium"
                                    >
                                        <KeyRound className="size-4" />
                                        {savingPassword
                                            ? 'Memperbarui Kata Sandi…'
                                            : 'Perbarui Kata Sandi'}
                                    </Button>
                                </div>
                            </form>
                        </Panel>

                        {/* Security Features Overview */}
                        <div className="space-y-4">
                            <Panel padded title="Standar Enkripsi Medis">
                                <div className="space-y-3 text-[12.5px] text-muted-foreground">
                                    <div className="flex items-start gap-2.5 rounded-lg border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] p-3 text-[var(--positive)]">
                                        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
                                        <div>
                                            <p className="font-semibold text-foreground">
                                                AES-256-GCM Terpasang
                                            </p>
                                            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                                                Seluruh data NIK, nama pasien,
                                                dan rekam medis klinis
                                                dienkripsi saat disimpan di
                                                basis data.
                                            </p>
                                        </div>
                                    </div>
                                    <p className="leading-relaxed">
                                        Kunci enkripsi dikelola secara
                                        independen di lingkungan server tertutup
                                        untuk menjamin kerahasiaan pasien sesuai
                                        UU Perlindungan Data Pribadi (UU PDP).
                                    </p>
                                </div>
                            </Panel>

                            <Panel padded title="Sesi & Audit Akses">
                                <div className="space-y-2.5 text-[12.5px]">
                                    <div className="flex items-center gap-2 font-medium text-foreground">
                                        <Laptop className="size-4 text-[var(--accent)]" />
                                        <span>Perangkat Saat Ini</span>
                                    </div>
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Akses aktif melalui peramban
                                        terautentikasi. Semua riwayat penambahan
                                        atau modifikasi data tercatat di Audit
                                        Log sistem.
                                    </p>
                                </div>
                            </Panel>
                        </div>
                    </div>
                </TabsContent>

                {/* 3. Notifikasi & Preferensi Tampilan */}
                <TabsContent value="preferensi" className="space-y-6 pt-4">
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        {/* Theme Preferences */}
                        <Panel
                            padded
                            title="Preferensi Tampilan Antarmuka"
                            subtitle="Pilih tema tampilan yang paling nyaman untuk workstation atau perangkat lapangan Anda"
                        >
                            <div className="grid grid-cols-3 gap-3">
                                {[
                                    {
                                        value: 'light',
                                        label: 'Terang (Light)',
                                        icon: Sun,
                                        desc: 'Kontras tinggi untuk siang hari',
                                    },
                                    {
                                        value: 'dark',
                                        label: 'Gelap (Dark)',
                                        icon: Moon,
                                        desc: 'Mengurangi kelelahan mata di ruang redup',
                                    },
                                    {
                                        value: 'system',
                                        label: 'Sistem',
                                        icon: Laptop,
                                        desc: 'Mengikuti pengaturan OS perangkat',
                                    },
                                ].map((item) => {
                                    const active = theme === item.value;
                                    return (
                                        <button
                                            key={item.value}
                                            type="button"
                                            onClick={() => {
                                                setTheme(item.value);
                                                toast.success(
                                                    `Tema diubah ke ${item.label}`,
                                                );
                                            }}
                                            className={cn(
                                                'flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border p-4 text-center transition-all select-none',
                                                active
                                                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 shadow-xs ring-2 ring-[var(--accent)]'
                                                    : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]/50',
                                            )}
                                        >
                                            <item.icon
                                                className={cn(
                                                    'size-5',
                                                    active
                                                        ? 'text-[var(--accent)]'
                                                        : 'text-muted-foreground',
                                                )}
                                            />
                                            <span className="text-[13px] font-semibold text-foreground">
                                                {item.label}
                                            </span>
                                            <span className="text-[11px] leading-tight text-muted-foreground">
                                                {item.desc}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </Panel>

                        {/* Notification Subscriptions */}
                        <Panel
                            padded
                            title="Langganan Notifikasi Operasional"
                            subtitle="Kustomisasi jenis peringatan surveilans yang ingin Anda terima"
                        >
                            <div className="space-y-4">
                                <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
                                    <div className="space-y-0.5">
                                        <Label
                                            htmlFor="alert-case"
                                            className="cursor-pointer text-[13px] font-medium text-foreground"
                                        >
                                            Laporan Kasus Masuk Baru
                                        </Label>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            Pemberitahuan instan saat ada faskes
                                            yang menginput kasus DBD baru di
                                            wilayah kerja Anda.
                                        </p>
                                    </div>
                                    <Switch
                                        id="alert-case"
                                        checked={alertCase}
                                        onCheckedChange={setAlertCase}
                                    />
                                </div>

                                <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
                                    <div className="space-y-0.5">
                                        <Label
                                            htmlFor="alert-sla"
                                            className="cursor-pointer text-[13px] font-medium text-foreground"
                                        >
                                            Peringatan Batas SLA Kritis (24j /
                                            72j)
                                        </Label>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            Peringatan darurat saat kasus belum
                                            direspon mendekati batas waktu SLA
                                            operasional.
                                        </p>
                                    </div>
                                    <Switch
                                        id="alert-sla"
                                        checked={alertSla}
                                        onCheckedChange={setAlertSla}
                                    />
                                </div>

                                <div className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
                                    <div className="space-y-0.5">
                                        <Label
                                            htmlFor="alert-task"
                                            className="cursor-pointer text-[13px] font-medium text-foreground"
                                        >
                                            Tugas Penyelidikan Epidemiologi (PE)
                                        </Label>
                                        <p className="text-[11.5px] text-muted-foreground">
                                            Instruksi investigasi lapangan dan
                                            jadwal fogging fokus siklus 1 & 2.
                                        </p>
                                    </div>
                                    <Switch
                                        id="alert-task"
                                        checked={alertTask}
                                        onCheckedChange={setAlertTask}
                                    />
                                </div>
                            </div>
                        </Panel>
                    </div>
                </TabsContent>

                {/* 4. Identitas & Branding Portal (Dinkes / Admin) */}
                {canManageSystem && (
                    <TabsContent value="branding" className="space-y-6 pt-4">
                        <BrandingSettings
                            settings={systemSettings}
                            canManage={canManageSystem}
                        />
                    </TabsContent>
                )}

                {/* 5. Konfigurasi API Wilayah / Sumopod (Dinkes / Admin) */}
                {canManageSystem && (
                    <TabsContent value="wilayah" className="space-y-6 pt-4">
                        <RegionalApiSettings
                            settings={systemSettings}
                            canManage={canManageSystem}
                            wilayahKotaStats={wilayahKotaStats}
                        />
                    </TabsContent>
                )}

                {/* 6. Layanan Email & SMTP Sumopod (Dinkes / Admin) */}
                {canManageSystem && (
                    <TabsContent value="smtp" className="space-y-6 pt-4">
                        <SmtpSettings
                            settings={systemSettings}
                            canManage={canManageSystem}
                        />
                    </TabsContent>
                )}

                {/* 6b. Gateway WhatsApp (OpenWA / Webhook) */}
                {canManageSystem && (
                    <TabsContent value="whatsapp" className="space-y-6 pt-4">
                        <WhatsAppSettings
                            initial={whatsappGateway}
                            webhookDashboard={waWebhookDashboard}
                            appOrigin={appOrigin}
                            canManage={canManageSystem}
                        />
                        <AiWebhookSettings initialEndpoints={aiWebhooks} />
                    </TabsContent>
                )}

                {/* 7. Parameter Sistem & SLA (Dinkes / Admin) */}
                {canManageSystem && (
                    <TabsContent value="sistem" className="space-y-6 pt-4">
                        {/* SLA Standard Reference Cards */}
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs">
                                <div className="mb-1 flex items-center gap-2 text-[var(--accent)]">
                                    <Clock className="size-4" />
                                    <span className="text-[12px] font-semibold tracking-wider uppercase">
                                        SLA Respon Puskesmas
                                    </span>
                                </div>
                                <p className="text-xl font-bold text-foreground">
                                    ≤ 24 Jam
                                </p>
                                <p className="mt-1 text-[11.5px] text-muted-foreground">
                                    Waktu maksimal respon puskesmas setelah KDRS
                                    diterima
                                </p>
                            </div>

                            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs">
                                <div className="mb-1 flex items-center gap-2 text-[var(--positive)]">
                                    <ShieldCheck className="size-4" />
                                    <span className="text-[12px] font-semibold tracking-wider uppercase">
                                        SLA Verifikasi Dinkes
                                    </span>
                                </div>
                                <p className="text-xl font-bold text-foreground">
                                    ≤ 72 Jam
                                </p>
                                <p className="mt-1 text-[11.5px] text-muted-foreground">
                                    Verifikasi berkas laporan PE lengkap oleh
                                    tim surveilans
                                </p>
                            </div>

                            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs">
                                <div className="mb-1 flex items-center gap-2 text-[var(--warning)]">
                                    <ShieldAlert className="size-4" />
                                    <span className="text-[12px] font-semibold tracking-wider uppercase">
                                        Trombosit Kritis
                                    </span>
                                </div>
                                <p className="text-xl font-bold text-foreground">
                                    &lt; 100.000 /µL
                                </p>
                                <p className="mt-1 text-[11.5px] text-muted-foreground">
                                    Ambang batas kriteria trombositopenia DBD
                                </p>
                            </div>

                            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs">
                                <div className="mb-1 flex items-center gap-2 text-[var(--info)]">
                                    <Building2 className="size-4" />
                                    <span className="text-[12px] font-semibold tracking-wider uppercase">
                                        Target Bebas Jentik
                                    </span>
                                </div>
                                <p className="text-xl font-bold text-foreground">
                                    ABJ ≥ 95%
                                </p>
                                <p className="mt-1 text-[11.5px] text-muted-foreground">
                                    Target standar Angka Bebas Jentik tingkat
                                    kelurahan
                                </p>
                            </div>
                        </div>

                        {/* System Settings Database Table */}
                        <div className="space-y-4">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-base font-semibold text-foreground">
                                        Parameter Konfigurasi Basis Data
                                    </h3>
                                    <p className="text-[12.5px] text-muted-foreground">
                                        Menampilkan {systemSettings.length} dari{' '}
                                        {totalSettings} pengaturan sistem aktif.
                                    </p>
                                </div>
                                {isAdmin && (
                                    <CreateSettingButton
                                        categories={categories}
                                    />
                                )}
                            </div>

                            {categories.map((category) => {
                                const items =
                                    groupedSettings.get(category) ?? [];
                                if (items.length === 0) return null;

                                return (
                                    <Panel
                                        key={category}
                                        title={`Kategori: ${category}`}
                                        subtitle={`${items.length} parameter terkonfigurasi`}
                                    >
                                        <TanStackDataTable
                                            rows={items}
                                            getRowId={(setting) => setting.id}
                                            borderless
                                            minWidth={700}
                                            empty="Belum ada parameter."
                                            columns={[
                                                {
                                                    key: 'key',
                                                    header: 'Kunci Parameter',
                                                    headerClassName: 'w-[30%]',
                                                    sortBy: (setting) =>
                                                        setting.key,
                                                    cell: (setting) => (
                                                        <div>
                                                            <span className="font-mono text-[12.5px] font-medium text-foreground">
                                                                {setting.key}
                                                            </span>
                                                            <span className="ml-2 rounded bg-[var(--raised)] px-1.5 py-0.5 text-[10.5px] text-muted-foreground uppercase">
                                                                {setting.type}
                                                            </span>
                                                        </div>
                                                    ),
                                                },
                                                {
                                                    key: 'value',
                                                    header: 'Nilai Saat Ini',
                                                    headerClassName: 'w-[30%]',
                                                    className:
                                                        'font-mono text-[12.5px] text-foreground',
                                                    sortBy: (setting) =>
                                                        setting.value,
                                                    cell: (setting) =>
                                                        setting.value,
                                                },
                                                {
                                                    key: 'description',
                                                    header: 'Deskripsi',
                                                    headerClassName: 'w-[25%]',
                                                    className:
                                                        'text-[12px] text-muted-foreground',
                                                    sortBy: (setting) =>
                                                        setting.description ??
                                                        '',
                                                    cell: (setting) =>
                                                        setting.description ??
                                                        '—',
                                                },
                                                ...(isAdmin
                                                    ? [
                                                          {
                                                              key: 'aksi',
                                                              header: 'Aksi',
                                                              align: 'right' as const,
                                                              headerClassName:
                                                                  'w-[15%]',
                                                              sortable: false,
                                                              cell: (
                                                                  setting: (typeof items)[number],
                                                              ) => (
                                                                  <SettingRowActions
                                                                      row={
                                                                          setting
                                                                      }
                                                                      categories={
                                                                          categories
                                                                      }
                                                                  />
                                                              ),
                                                          },
                                                      ]
                                                    : []),
                                            ]}
                                        />
                                    </Panel>
                                );
                            })}
                        </div>
                    </TabsContent>
                )}

                {puskesmasRtRw && (
                    <TabsContent value="rt-rw" className="space-y-6 pt-4">
                        <PuskesmasRtRwSettings
                            initialStatus={puskesmasRtRw}
                            fromGate={fromRtRwGate}
                        />
                    </TabsContent>
                )}
            </Tabs>
        </div>
    );
}
