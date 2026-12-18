'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
    AlertTriangle,
    ArrowRight,
    Building2,
    ChevronDown,
    Loader2,
    LogOut,
    MessageSquare,
    Phone,
    Search,
} from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import {
    isValidIndonesianWhatsAppPhone,
    ROLE_PROFILE_LABEL,
    type InstitutionType,
    type RoleProfile,
} from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
    Field,
    FieldError,
    FieldLabel,
} from '@/components/ui/field';
import { AuthErrorAlert } from '@/components/auth/auth-ui';
import { completeAccountOnboardingAction } from './actions';

export interface OnboardingInstitutionOption {
    id: string;
    name: string;
    type: InstitutionType;
    city: string | null;
}

const GROUP_LABELS: Record<InstitutionType, string> = {
    PUSKESMAS: 'Puskesmas',
    RUMAH_SAKIT: 'Rumah Sakit',
    DINAS_KESEHATAN: 'Dinas Kesehatan',
};

const TYPE_ORDER: InstitutionType[] = [
    'PUSKESMAS',
    'RUMAH_SAKIT',
    'DINAS_KESEHATAN',
];

export function CompleteAccountForm({
    userName,
    userEmail,
    institutionName,
    roleProfiles,
    needsInstitution,
    needsWhatsApp,
    initialWhatsappOptIn,
    allowedTypes,
    institutions,
}: {
    userName: string;
    userEmail: string;
    institutionName: string | null;
    roleProfiles: readonly RoleProfile[];
    needsInstitution: boolean;
    needsWhatsApp: boolean;
    initialWhatsappOptIn: boolean;
    allowedTypes: readonly InstitutionType[];
    institutions: readonly OnboardingInstitutionOption[];
}) {
    const router = useRouter();
    const [search, setSearch] = useState('');
    const [institutionId, setInstitutionId] = useState(
        () => institutions[0]?.id ?? '',
    );
    const [whatsappPhone, setWhatsappPhone] = useState('');
    const [whatsappOptIn, setWhatsappOptIn] = useState(initialWhatsappOptIn);
    const [pending, setPending] = useState(false);
    const [signingOut, setSigningOut] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<{
        institutionId?: string;
        whatsappPhone?: string;
    }>({});

    const filteredInstitutions = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return institutions;
        return institutions.filter(
            (inst) =>
                inst.name.toLowerCase().includes(q) ||
                (inst.city?.toLowerCase().includes(q) ?? false),
        );
    }, [institutions, search]);

    const effectiveInstitutionId = useMemo(() => {
        if (filteredInstitutions.some((i) => i.id === institutionId)) {
            return institutionId;
        }
        return filteredInstitutions[0]?.id ?? '';
    }, [filteredInstitutions, institutionId]);

    const onlyOneType = allowedTypes.length === 1;
    const singleTypeLabel = onlyOneType
        ? GROUP_LABELS[allowedTypes[0]]
        : 'Instansi / Faskes';

    const bannerTitle =
        needsInstitution && needsWhatsApp
            ? 'Data instansi & nomor WhatsApp belum lengkap'
            : needsInstitution
              ? 'Akun belum terhubung ke instansi'
              : 'Nomor WhatsApp petugas belum diisi';

    const bannerDescription =
        needsInstitution && needsWhatsApp
            ? 'Pilih instansi tempat Anda bertugas dan isi nomor WhatsApp aktif sebelum mengakses portal.'
            : needsInstitution
              ? 'Silakan pilih instansi tempat Anda bertugas sebelum mengakses portal.'
              : 'Setiap petugas wajib memiliki nomor WhatsApp aktif untuk menerima notifikasi kasus, penugasan PE, dan peringatan SLA.';

    const submitLabel =
        needsInstitution && needsWhatsApp
            ? 'Simpan Data & Lanjutkan'
            : needsInstitution
              ? 'Simpan Instansi & Lanjutkan'
              : 'Simpan Nomor WA & Lanjutkan';

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);
        setFieldErrors({});

        const nextFieldErrors: {
            institutionId?: string;
            whatsappPhone?: string;
        } = {};

        if (needsInstitution && !effectiveInstitutionId) {
            nextFieldErrors.institutionId =
                'Pilih instansi tempat Anda bertugas terlebih dahulu.';
        }

        if (needsWhatsApp && !isValidIndonesianWhatsAppPhone(whatsappPhone)) {
            nextFieldErrors.whatsappPhone =
                'Nomor WhatsApp wajib diisi dengan format Indonesia yang valid (contoh: 081234567890 atau 6281234567890).';
        }

        if (nextFieldErrors.institutionId || nextFieldErrors.whatsappPhone) {
            setFieldErrors(nextFieldErrors);
            setError(
                nextFieldErrors.institutionId ??
                    nextFieldErrors.whatsappPhone ??
                    'Lengkapi seluruh data yang wajib diisi.',
            );
            return;
        }

        setPending(true);
        try {
            const res = await completeAccountOnboardingAction({
                institutionId: needsInstitution
                    ? effectiveInstitutionId
                    : undefined,
                whatsappPhone: needsWhatsApp ? whatsappPhone.trim() : undefined,
                whatsappOptIn: needsWhatsApp ? whatsappOptIn : undefined,
            });
            if (!res.ok) {
                if (res.field) {
                    setFieldErrors({ [res.field]: res.error });
                }
                setError(res.error);
                setPending(false);
                return;
            }
            toast.success('Data akun berhasil disimpan!');
            router.replace(res.redirectTo);
            router.refresh();
        } catch (err) {
            console.error('completeAccountOnboardingAction error:', err);
            setError('Terjadi kendala saat menyimpan data akun.');
            setPending(false);
        }
    }

    async function handleSignOut() {
        setSigningOut(true);
        try {
            await authClient.signOut();
        } finally {
            router.replace('/masuk');
            router.refresh();
        }
    }

    return (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <AuthErrorAlert message={error} />

            {/* Signed-in identity & explanation */}
            <div className="space-y-2.5 rounded-xl border border-amber-500/35 bg-amber-50/70 px-3.5 py-3 text-[12.5px] dark:bg-amber-950/30">
                <div className="flex items-start gap-2.5">
                    <AlertTriangle
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                    />
                    <div className="min-w-0 space-y-1">
                        <p className="font-semibold text-foreground">
                            {bannerTitle}
                        </p>
                        <p className="text-[12px] leading-relaxed text-muted-foreground">
                            {bannerDescription}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/20 pt-2">
                    <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-semibold text-foreground">
                            {userName}
                        </p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                            {userEmail}
                        </p>
                        {institutionName && (
                            <p className="mt-0.5 truncate text-[11px] font-medium text-foreground/80">
                                {institutionName}
                            </p>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                        {roleProfiles.map((prof) => (
                            <span
                                key={prof}
                                className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--accent)]"
                            >
                                {ROLE_PROFILE_LABEL[prof]}
                            </span>
                        ))}
                    </div>
                </div>
            </div>

            {needsInstitution && (
                <>
                    {institutions.length > 6 && (
                        <Field>
                            <FieldLabel htmlFor="inst-search">
                                Cari {singleTypeLabel}
                            </FieldLabel>
                            <div className="relative">
                                <Search
                                    aria-hidden
                                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                                <Input
                                    id="inst-search"
                                    type="search"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Ketik nama puskesmas, rumah sakit, atau kota..."
                                    disabled={pending || signingOut}
                                    className="h-10 bg-[var(--ground)] pl-10"
                                />
                            </div>
                        </Field>
                    )}

                    <Field data-invalid={!!fieldErrors.institutionId || undefined}>
                        <FieldLabel htmlFor="onboarding-institutionId">
                            Pilih {singleTypeLabel}{' '}
                            <span className="text-rose-500">*</span>
                        </FieldLabel>
                        <div className="relative">
                            <Building2
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                            <select
                                id="onboarding-institutionId"
                                value={effectiveInstitutionId}
                                onChange={(e) => {
                                    setInstitutionId(e.target.value);
                                    setFieldErrors((prev) => ({
                                        ...prev,
                                        institutionId: undefined,
                                    }));
                                    setError(null);
                                }}
                                disabled={
                                    pending ||
                                    signingOut ||
                                    filteredInstitutions.length === 0
                                }
                                aria-invalid={
                                    !!fieldErrors.institutionId || undefined
                                }
                                className={cn(
                                    'h-10.5 w-full min-w-0 appearance-none truncate rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--ground)] pr-9 pl-10 text-[13.5px] font-medium text-foreground transition-colors',
                                    'focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 focus-visible:outline-none',
                                    'aria-invalid:border-[var(--negative)] aria-invalid:ring-2 aria-invalid:ring-[var(--negative)]/20',
                                    'disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:opacity-60',
                                )}
                            >
                                {filteredInstitutions.length === 0 ? (
                                    <option value="">
                                        Tidak ada instansi yang cocok
                                    </option>
                                ) : onlyOneType ? (
                                    filteredInstitutions.map((inst) => (
                                        <option key={inst.id} value={inst.id}>
                                            {inst.name}
                                            {inst.city ? ` (${inst.city})` : ''}
                                        </option>
                                    ))
                                ) : (
                                    TYPE_ORDER.map((t) => {
                                        const groupItems =
                                            filteredInstitutions.filter(
                                                (i) => i.type === t,
                                            );
                                        if (groupItems.length === 0) return null;
                                        return (
                                            <optgroup
                                                key={t}
                                                label={GROUP_LABELS[t]}
                                            >
                                                {groupItems.map((inst) => (
                                                    <option
                                                        key={inst.id}
                                                        value={inst.id}
                                                    >
                                                        {inst.name}
                                                        {inst.city
                                                            ? ` (${inst.city})`
                                                            : ''}
                                                    </option>
                                                ))}
                                            </optgroup>
                                        );
                                    })
                                )}
                            </select>
                            <ChevronDown
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                        </div>
                        {fieldErrors.institutionId && (
                            <FieldError>{fieldErrors.institutionId}</FieldError>
                        )}
                    </Field>
                </>
            )}

            {needsWhatsApp && (
                <>
                    <Field data-invalid={!!fieldErrors.whatsappPhone || undefined}>
                        <FieldLabel htmlFor="onboarding-whatsappPhone">
                            Nomor WhatsApp Aktif{' '}
                            <span className="text-rose-500">*</span>
                        </FieldLabel>
                        <div className="relative">
                            <Phone
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[var(--accent)]"
                            />
                            <Input
                                id="onboarding-whatsappPhone"
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel"
                                value={whatsappPhone}
                                onChange={(e) => {
                                    setWhatsappPhone(e.target.value);
                                    if (fieldErrors.whatsappPhone) {
                                        setFieldErrors((prev) => ({
                                            ...prev,
                                            whatsappPhone: undefined,
                                        }));
                                    }
                                    if (error) setError(null);
                                }}
                                placeholder="Contoh: 081234567890 atau 6281234567890"
                                disabled={pending || signingOut}
                                aria-invalid={
                                    !!fieldErrors.whatsappPhone || undefined
                                }
                                autoFocus={!needsInstitution}
                                className="h-10.5 bg-[var(--ground)] pl-10 font-mono text-[13.5px]"
                            />
                        </div>
                        {fieldErrors.whatsappPhone ? (
                            <FieldError>{fieldErrors.whatsappPhone}</FieldError>
                        ) : (
                            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                                Format Indonesia (08... atau 62...). Digunakan
                                untuk notifikasi kasus, penugasan PE, dan
                                peringatan SLA.
                            </p>
                        )}
                    </Field>

                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--ground)]/70 px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                            <MessageSquare
                                aria-hidden
                                className="size-4 shrink-0 text-[var(--accent)]"
                            />
                            <div className="min-w-0">
                                <Label
                                    htmlFor="onboarding-wa-optin"
                                    className="cursor-pointer text-[12.5px] font-medium text-foreground"
                                >
                                    Aktifkan notifikasi WhatsApp
                                </Label>
                                <p className="text-[11px] text-muted-foreground">
                                    Terima ringkasan kasus dan pengingat SLA
                                    otomatis.
                                </p>
                            </div>
                        </div>
                        <Switch
                            id="onboarding-wa-optin"
                            checked={whatsappOptIn}
                            onCheckedChange={setWhatsappOptIn}
                            disabled={pending || signingOut}
                        />
                    </div>
                </>
            )}

            <div className="flex flex-col gap-2 pt-1">
                <Button
                    type="submit"
                    disabled={
                        pending ||
                        signingOut ||
                        (needsInstitution && !effectiveInstitutionId)
                    }
                    className="h-11 w-full bg-[var(--accent)] text-[14px] font-semibold text-[var(--accent-ink)] shadow-xs transition-all hover:opacity-95"
                >
                    {pending ? (
                        <>
                            <Loader2 className="mr-2 size-4 animate-spin" />
                            Menyimpan data...
                        </>
                    ) : (
                        <>
                            {submitLabel}
                            <ArrowRight className="ml-1.5 size-4" />
                        </>
                    )}
                </Button>

                <Button
                    type="button"
                    variant="ghost"
                    disabled={pending || signingOut}
                    onClick={handleSignOut}
                    className="h-10 w-full text-[13px] font-medium text-muted-foreground hover:text-foreground"
                >
                    <LogOut className="mr-1.5 size-3.5" aria-hidden />
                    {signingOut ? 'Keluar...' : 'Keluar Akun'}
                </Button>
            </div>
        </form>
    );
}
