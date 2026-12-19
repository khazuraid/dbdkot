'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
    ArrowLeft,
    ArrowRight,
    AtSign,
    Building2,
    CheckCircle2,
    ChevronDown,
    Hospital,
    Landmark,
    Stethoscope,
    Clock,
    Eye,
    EyeOff,
    Loader2,
    MailCheck,
    RefreshCw,
    ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Field,
    FieldError,
    FieldGroup,
    FieldLabel,
} from '@/components/ui/field';
import { cn } from '@/lib/utils';
import {
    registerSchema,
    verifyRegisterOtpSchema,
    type RegisterInput,
} from '@/lib/auth-schemas';
import {
    deriveBaseRoleFromProfiles,
    ROLE_PROFILE_LABEL,
    roleProfilesNeedInstitution,
    type RoleProfile,
} from '@/lib/permissions';
import { PROGRAM_SCOPE_LABEL, type ProgramScope } from '@/lib/roles';
import { sendRegisterOtpAction, verifyAndRegisterAction } from './actions';
import {
    AuthCardFooter,
    AuthErrorAlert,
    AuthSteps,
    OtpCodeInput,
    PasswordRequirements,
} from '@/components/auth/auth-ui';

interface Inst {
    id: string;
    name: string;
    type: 'PUSKESMAS' | 'RUMAH_SAKIT' | 'DINAS_KESEHATAN';
    city: string | null;
}

interface Props {
    institutions?: Inst[];
    institutionName?: string;
}

const STEPS = ['Data Instansi', 'Verifikasi OTP', 'Selesai'] as const;

const SELECT_CLASS =
    'h-10.5 w-full min-w-0 appearance-none truncate rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--ground)] text-[13.5px] font-medium text-foreground transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 focus-visible:outline-none aria-invalid:border-[var(--negative)] aria-invalid:ring-2 aria-invalid:ring-[var(--negative)]/20 disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:opacity-60';

type Group = 'PUSKESMAS' | 'RUMAH_SAKIT' | 'DINKES';

const GROUP_OPTIONS: {
    id: Group;
    title: string;
    hint: string;
    icon: typeof Stethoscope;
}[] = [
    {
        id: 'PUSKESMAS',
        title: 'Puskesmas',
        hint: 'Surveilans wilayah',
        icon: Stethoscope,
    },
    {
        id: 'RUMAH_SAKIT',
        title: 'Rumah Sakit',
        hint: 'Pelaporan kasus',
        icon: Hospital,
    },
    {
        id: 'DINKES',
        title: 'Dinkes',
        hint: 'Program tingkat kota',
        icon: Landmark,
    },
];

const GROUP_DEFAULT_PROFILE: Record<Group, RoleProfile> = {
    PUSKESMAS: 'SURVEILANS_PUSKESMAS',
    RUMAH_SAKIT: 'SURVEILANS_RS',
    DINKES: 'DINKES',
};

/** Pilihan "Kategori Petugas": program lama (ALL/DBD/GHPR) atau profil role. */
type Kategori = ProgramScope | RoleProfile;

function kategoriOptions(group: Group): { value: Kategori; label: string }[] {
    if (group === 'DINKES') {
        return [
            { value: 'DINKES', label: 'Dinkes P2' },
            { value: 'DINKES_LINSEK', label: ROLE_PROFILE_LABEL.DINKES_LINSEK },
            { value: 'DKPPP', label: ROLE_PROFILE_LABEL.DKPPP },
        ];
    }
    if (group === 'RUMAH_SAKIT') {
        return [
            {
                value: 'SURVEILANS_RS',
                label: ROLE_PROFILE_LABEL.SURVEILANS_RS,
            },
        ];
    }
    const scopes = (['ALL', 'ARBOVIROSIS', 'ZOONOSIS'] as const).map((v) => ({
        value: v as Kategori,
        label: PROGRAM_SCOPE_LABEL[v],
    }));
    return [
        ...scopes,
        {
            value: 'SURVEILANS_PUSKESMAS',
            label: ROLE_PROFILE_LABEL.SURVEILANS_PUSKESMAS,
        },
    ];
}

function defaultKategori(group: Group): Kategori {
    if (group === 'DINKES') return 'DINKES';
    if (group === 'RUMAH_SAKIT') return 'SURVEILANS_RS';
    return 'ALL';
}

function isScope(k: Kategori): k is ProgramScope {
    return k === 'ALL' || k === 'ARBOVIROSIS' || k === 'ZOONOSIS';
}

export function RegisterForm({
    institutions = [],
    institutionName = 'Dinas Kesehatan',
}: Props) {
    const router = useRouter();

    const [step, setStep] = useState<'FORM' | 'OTP' | 'SUCCESS'>('FORM');
    const [group, setGroup] = useState<Group>('PUSKESMAS');
    const [kategori, setKategori] = useState<Kategori>(
        defaultKategori('PUSKESMAS'),
    );
    const [institutionId, setInstitutionId] = useState<string>(
        () => institutions.find((i) => i.type === 'PUSKESMAS')?.id || '',
    );

    const [name, setName] = useState('');
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [otp, setOtp] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    const [pending, setPending] = useState(false);
    const [countdown, setCountdown] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    const roleProfiles: RoleProfile[] = isScope(kategori)
        ? [GROUP_DEFAULT_PROFILE[group]]
        : [kategori];
    const derivedRole = deriveBaseRoleFromProfiles(roleProfiles);
    const needsInstitution = roleProfilesNeedInstitution(roleProfiles);
    const filteredInstitutions = needsInstitution
        ? institutions.filter((inst) => inst.type === derivedRole)
        : [];

    useEffect(() => {
        if (countdown <= 0) return;
        const timer = setInterval(() => {
            setCountdown((c) => Math.max(0, c - 1));
        }, 1000);
        return () => clearInterval(timer);
    }, [countdown]);

    const clearFieldError = (key: string) => {
        setFieldErrors((prev) => {
            if (!prev[key]) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
        });
    };

    const handleGroupChange = (next: Group) => {
        if (next === group) return;
        setGroup(next);
        setKategori(defaultKategori(next));
        if (next === 'DINKES') {
            setInstitutionId('');
        } else {
            const type = next === 'RUMAH_SAKIT' ? 'RUMAH_SAKIT' : 'PUSKESMAS';
            setInstitutionId(
                institutions.find((i) => i.type === type)?.id || '',
            );
        }
        setError(null);
        setFieldErrors((prev) => ({
            ...prev,
            roleProfiles: '',
            institutionId: '',
        }));
    };

    const buildRegistrationPayload = (): RegisterInput => ({
        name,
        username: username.trim().toLowerCase(),
        email,
        role: derivedRole === 'ADMIN' ? 'DINKES' : derivedRole,
        ...(isScope(kategori)
            ? { programScope: kategori }
            : { roleProfiles: roleProfiles as RegisterInput['roleProfiles'] }),
        institutionId: needsInstitution ? institutionId : undefined,
        password,
        confirm,
    });

    const mapZodIssues = (
        issues: { path: PropertyKey[]; message: string }[],
    ): Record<string, string> => {
        const errs: Record<string, string> = {};
        for (const issue of issues) {
            const key = String(issue.path[0] || 'form');
            if (!errs[key]) errs[key] = issue.message;
        }
        return errs;
    };

    const handleSendOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setFieldErrors({});

        const payload = buildRegistrationPayload();
        const parsed = registerSchema.safeParse(payload);
        if (!parsed.success) {
            setFieldErrors(mapZodIssues(parsed.error.issues));
            setError(
                parsed.error.issues[0]?.message ||
                    'Periksa kembali kolom formulir yang masih belum sesuai.',
            );
            return;
        }

        setPending(true);
        try {
            const res = await sendRegisterOtpAction(parsed.data);
            if (!res.ok) {
                setError(res.error || 'Gagal mengirim OTP');
                if (res.fieldErrors) setFieldErrors(res.fieldErrors);
                setPending(false);
                return;
            }
            toast.success('Kode OTP 6 digit telah dikirim ke email Anda!');
            setStep('OTP');
            setCountdown(60);
        } catch (err) {
            console.error('sendRegisterOtpAction exception:', err);
            setError('Terjadi kendala saat menghubungi server.');
        } finally {
            setPending(false);
        }
    };

    const handleResendOtp = async () => {
        if (countdown > 0 || pending) return;
        setError(null);
        const parsed = registerSchema.safeParse(buildRegistrationPayload());
        if (!parsed.success) {
            setFieldErrors(mapZodIssues(parsed.error.issues));
            setError(
                parsed.error.issues[0]?.message ||
                    'Data pendaftaran belum valid.',
            );
            return;
        }

        setPending(true);
        try {
            const res = await sendRegisterOtpAction(parsed.data);
            if (!res.ok) {
                setError(res.error || 'Gagal mengirim ulang OTP');
            } else {
                toast.success('Kode OTP baru dikirim ulang ke email.');
                setCountdown(60);
            }
        } catch {
            setError('Gagal mengirim ulang OTP.');
        } finally {
            setPending(false);
        }
    };

    const handleVerifyAndRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setFieldErrors({});

        const parsedOtp = verifyRegisterOtpSchema.safeParse({
            ...buildRegistrationPayload(),
            otp: otp.trim(),
        });
        if (!parsedOtp.success) {
            const errs = mapZodIssues(parsedOtp.error.issues);
            setFieldErrors(errs);
            setError(
                errs.otp ||
                    parsedOtp.error.issues[0]?.message ||
                    'Kode OTP harus terdiri dari 6 digit angka.',
            );
            return;
        }

        setPending(true);
        try {
            const res = await verifyAndRegisterAction(parsedOtp.data);
            if (!res.ok) {
                setError(res.error || 'Verifikasi gagal');
                setPending(false);
                return;
            }
            toast.success('Email terverifikasi! Permohonan akun terkirim.');
            setStep('SUCCESS');
        } catch (err) {
            console.error('verifyAndRegisterAction exception:', err);
            setError('Gagal menyelesaikan verifikasi pendaftaran.');
        } finally {
            setPending(false);
        }
    };

    const currentStepIndex = step === 'FORM' ? 0 : step === 'OTP' ? 1 : 2;
    const selectedInstitution = institutions.find(
        (i) => i.id === institutionId,
    );

    if (step === 'SUCCESS') {
        return (
            <div className="space-y-4">
                <AuthSteps steps={STEPS} currentIndex={2} />
                <div className="space-y-4 py-3 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-500/25 dark:text-emerald-400">
                        <CheckCircle2 className="size-7" />
                    </div>
                    <div className="space-y-1.5">
                        <h3 className="text-[17px] font-bold tracking-tight text-foreground">
                            Email Terverifikasi & Permohonan Terkirim
                        </h3>
                        <p className="mx-auto max-w-sm text-[12.5px] leading-relaxed text-muted-foreground">
                            Akun{' '}
                            <strong className="font-medium text-foreground">
                                {email}
                            </strong>{' '}
                            telah tercatat dan menunggu persetujuan{' '}
                            {institutionName} sebelum dapat login ke portal.
                        </p>
                    </div>

                    <div className="mx-auto max-w-sm space-y-2 rounded-xl border border-[var(--border)] bg-[var(--ground)] px-4 py-3 text-left text-[12px]">
                        <div className="flex flex-wrap gap-1">
                            {roleProfiles.map((profile) => (
                                <span
                                    key={profile}
                                    className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]"
                                >
                                    {ROLE_PROFILE_LABEL[profile]}
                                </span>
                            ))}
                        </div>
                        {selectedInstitution && (
                            <div className="text-[11.5px] text-muted-foreground">
                                Instansi:{' '}
                                <span className="font-medium text-foreground">
                                    {selectedInstitution.name}
                                </span>
                            </div>
                        )}
                        <div className="flex items-start gap-2.5 border-t border-[var(--rule)] pt-2">
                            <Clock className="mt-0.5 size-4 shrink-0 text-amber-500" />
                            <span>
                                Anda akan menerima notifikasi email saat akun
                                disetujui oleh administrator.
                            </span>
                        </div>
                    </div>

                    <div className="pt-2">
                        <Button
                            onClick={() => router.push('/masuk')}
                            className="h-11 w-full bg-[var(--accent)] text-[14px] font-semibold text-[var(--accent-ink)]"
                        >
                            Kembali ke Halaman Masuk
                            <ArrowRight className="ml-1.5 size-4" />
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    if (step === 'OTP') {
        return (
            <form
                onSubmit={handleVerifyAndRegister}
                noValidate
                className="space-y-4"
            >
                <AuthSteps steps={STEPS} currentIndex={1} />
                <AuthErrorAlert message={error} />

                <div className="flex items-start gap-3 rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)]/50 px-3.5 py-3 text-[12.5px]">
                    <MailCheck className="mt-0.5 size-4 shrink-0 text-[var(--accent)]" />
                    <div className="min-w-0">
                        <div className="font-semibold text-foreground">
                            Kode OTP 6 digit telah dikirim
                        </div>
                        <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                            Periksa kotak masuk atau folder spam{' '}
                            <strong className="font-medium text-foreground">
                                {email}
                            </strong>
                            . Kode berlaku 10 menit.
                        </p>
                    </div>
                </div>

                <Field data-invalid={!!fieldErrors.otp || undefined}>
                    <FieldLabel
                        htmlFor="otp"
                        className="justify-center text-center"
                    >
                        Masukkan Kode OTP Verifikasi
                    </FieldLabel>
                    <OtpCodeInput
                        id="otp"
                        value={otp}
                        onChange={(next) => {
                            setOtp(next);
                            clearFieldError('otp');
                        }}
                        disabled={pending}
                        invalid={!!fieldErrors.otp || undefined}
                    />
                    {fieldErrors.otp && (
                        <FieldError className="text-center">
                            {fieldErrors.otp}
                        </FieldError>
                    )}
                </Field>

                <div className="flex flex-col gap-2 pt-1">
                    <Button
                        type="submit"
                        disabled={pending || otp.length !== 6}
                        className="h-11 w-full bg-[var(--accent)] text-[14px] font-semibold text-[var(--accent-ink)]"
                    >
                        {pending ? (
                            <>
                                <Loader2 className="mr-2 size-4 animate-spin" />
                                Memverifikasi OTP...
                            </>
                        ) : (
                            <>
                                <ShieldCheck className="mr-1.5 size-4" />
                                Verifikasi & Ajukan Akun
                            </>
                        )}
                    </Button>

                    <div className="flex items-center justify-between pt-1 text-[12px]">
                        <button
                            type="button"
                            onClick={() => {
                                setStep('FORM');
                                setError(null);
                            }}
                            disabled={pending}
                            className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
                        >
                            <ArrowLeft className="size-3.5" />
                            Ubah Data
                        </button>

                        <button
                            type="button"
                            onClick={handleResendOtp}
                            disabled={countdown > 0 || pending}
                            className={cn(
                                'inline-flex items-center gap-1.5 font-semibold transition-colors',
                                countdown > 0
                                    ? 'cursor-not-allowed text-muted-foreground'
                                    : 'text-[var(--accent)] hover:underline',
                            )}
                        >
                            <RefreshCw className="size-3" />
                            {countdown > 0
                                ? `Kirim ulang (${countdown}d)`
                                : 'Kirim Ulang OTP'}
                        </button>
                    </div>
                </div>
            </form>
        );
    }

    return (
        <form onSubmit={handleSendOtp} noValidate className="space-y-5">
            <AuthSteps steps={STEPS} currentIndex={currentStepIndex} />
            <AuthErrorAlert message={error} />

            {/* Instansi & peran */}
            <fieldset className="space-y-3">
                <legend className="text-[14px] font-semibold text-foreground">
                    Instansi dan peran
                </legend>
                <div
                    role="radiogroup"
                    aria-label="Jenis instansi"
                    className="grid grid-cols-3 gap-2"
                >
                    {GROUP_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = group === opt.id;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                disabled={pending}
                                onClick={() => handleGroupChange(opt.id)}
                                className={cn(
                                    'relative flex min-h-[84px] flex-col items-center justify-center gap-1 rounded-[var(--radius-control)] border px-2 py-3 text-center transition-colors duration-150 active:scale-[0.97]',
                                    'focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none',
                                    active
                                        ? 'border-[var(--accent)] bg-[var(--active)]'
                                        : 'border-[var(--control)] bg-[var(--surface)] [@media(hover:hover)]:hover:border-[var(--accent)]/60',
                                )}
                            >
                                {active && (
                                    <CheckCircle2
                                        aria-hidden
                                        className="absolute top-1.5 right-1.5 size-4 text-[var(--accent)]"
                                    />
                                )}
                                <Icon
                                    aria-hidden
                                    className={cn(
                                        'size-5',
                                        active
                                            ? 'text-[var(--accent)]'
                                            : 'text-muted-foreground',
                                    )}
                                />
                                <span className="text-[13px] leading-tight font-semibold text-foreground">
                                    {opt.title}
                                </span>
                                <span className="hidden text-[12px] leading-tight text-muted-foreground sm:block">
                                    {opt.hint}
                                </span>
                            </button>
                        );
                    })}
                </div>
                {fieldErrors.roleProfiles && (
                    <FieldError>{fieldErrors.roleProfiles}</FieldError>
                )}

                <div className="grid grid-cols-1 gap-3.5">
                    {/* Facility picker rendered only for Puskesmas or RS profiles */}
                    {needsInstitution && (
                        <Field
                            data-invalid={
                                !!fieldErrors.institutionId || undefined
                            }
                        >
                            <FieldLabel htmlFor="institutionId">
                                {derivedRole === 'RUMAH_SAKIT'
                                    ? 'Nama Rumah Sakit'
                                    : 'Nama Puskesmas'}{' '}
                                <span className="text-rose-500">*</span>
                            </FieldLabel>
                            <div className="relative">
                                <Building2
                                    aria-hidden
                                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                                <select
                                    id="institutionId"
                                    value={institutionId}
                                    onChange={(e) => {
                                        setInstitutionId(e.target.value);
                                        clearFieldError('institutionId');
                                    }}
                                    disabled={pending}
                                    aria-invalid={
                                        !!fieldErrors.institutionId || undefined
                                    }
                                    className={cn(SELECT_CLASS, 'pr-9 pl-10')}
                                >
                                    <option value="">
                                        -- Pilih{' '}
                                        {derivedRole === 'RUMAH_SAKIT'
                                            ? 'Rumah Sakit'
                                            : 'Puskesmas'}{' '}
                                        --
                                    </option>
                                    {filteredInstitutions.map((inst) => (
                                        <option key={inst.id} value={inst.id}>
                                            {inst.name}
                                            {inst.city ? ` (${inst.city})` : ''}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown
                                    aria-hidden
                                    className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                            </div>
                            {fieldErrors.institutionId && (
                                <FieldError>
                                    {fieldErrors.institutionId}
                                </FieldError>
                            )}
                        </Field>
                    )}

                    {/* Kategori Petugas */}
                    <Field>
                        <FieldLabel htmlFor="kategori-petugas">
                            Kategori Petugas
                        </FieldLabel>
                        <div className="relative">
                            <select
                                id="kategori-petugas"
                                value={kategori}
                                onChange={(e) =>
                                    setKategori(e.target.value as Kategori)
                                }
                                disabled={pending}
                                className={cn(SELECT_CLASS, 'pr-9 pl-3')}
                            >
                                {kategoriOptions(group).map((o) => (
                                    <option key={o.value} value={o.value}>
                                        {o.label}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                        </div>
                    </Field>
                </div>
            </fieldset>

            <div className="border-t border-[var(--rule)] pt-5">
                <h2 className="text-[14px] font-semibold text-foreground">
                    Data akun
                </h2>
            </div>

            <FieldGroup className="gap-3.5">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <Field data-invalid={!!fieldErrors.name || undefined}>
                        <FieldLabel htmlFor="name">
                            Nama Lengkap{' '}
                            <span className="text-rose-500">*</span>
                        </FieldLabel>
                        <Input
                            id="name"
                            value={name}
                            onChange={(e) => {
                                setName(e.target.value);
                                clearFieldError('name');
                            }}
                            placeholder="dr. Sari Wulandari"
                            disabled={pending}
                            aria-invalid={!!fieldErrors.name || undefined}
                            className="h-10.5 bg-[var(--ground)]"
                        />
                        {fieldErrors.name && (
                            <FieldError>{fieldErrors.name}</FieldError>
                        )}
                    </Field>

                    <Field data-invalid={!!fieldErrors.username || undefined}>
                        <FieldLabel htmlFor="username">
                            Username{' '}
                            <span className="text-[11px] font-normal text-muted-foreground">
                                (opsional)
                            </span>
                        </FieldLabel>
                        <div className="relative">
                            <AtSign
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                            />
                            <Input
                                id="username"
                                value={username}
                                onChange={(e) => {
                                    setUsername(e.target.value.toLowerCase());
                                    clearFieldError('username');
                                }}
                                placeholder="sari.surveilans"
                                disabled={pending}
                                aria-invalid={
                                    !!fieldErrors.username || undefined
                                }
                                className="h-10.5 bg-[var(--ground)] pl-9 font-mono text-[12.5px]"
                            />
                        </div>
                        {fieldErrors.username && (
                            <FieldError>{fieldErrors.username}</FieldError>
                        )}
                    </Field>
                </div>

                <Field data-invalid={!!fieldErrors.email || undefined}>
                    <FieldLabel htmlFor="email">
                        Email Instansi Aktif{' '}
                        <span className="text-rose-500">*</span>
                    </FieldLabel>
                    <Input
                        id="email"
                        type="email"
                        value={email}
                        onChange={(e) => {
                            setEmail(e.target.value);
                            clearFieldError('email');
                        }}
                        placeholder="nama@instansi.go.id"
                        disabled={pending}
                        aria-invalid={!!fieldErrors.email || undefined}
                        className="h-10.5 bg-[var(--ground)]"
                    />
                    {fieldErrors.email && (
                        <FieldError>{fieldErrors.email}</FieldError>
                    )}
                </Field>

                <Field data-invalid={!!fieldErrors.password || undefined}>
                    <FieldLabel htmlFor="password">
                        Kata Sandi <span className="text-rose-500">*</span>
                    </FieldLabel>
                    <div className="relative">
                        <Input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => {
                                setPassword(e.target.value);
                                clearFieldError('password');
                            }}
                            placeholder="Minimal 8 karakter + simbol"
                            disabled={pending}
                            aria-invalid={!!fieldErrors.password || undefined}
                            aria-describedby="password-rules password-error"
                            className="h-10.5 bg-[var(--ground)] pr-11"
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                                showPassword
                                    ? 'Sembunyikan kata sandi'
                                    : 'Tampilkan kata sandi'
                            }
                            className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--raised)] hover:text-foreground"
                        >
                            {showPassword ? (
                                <EyeOff className="size-4" />
                            ) : (
                                <Eye className="size-4" />
                            )}
                        </button>
                    </div>
                    <PasswordRequirements
                        id="password-rules"
                        password={password}
                    />
                    {fieldErrors.password && (
                        <FieldError id="password-error">
                            {fieldErrors.password}
                        </FieldError>
                    )}
                </Field>

                <Field data-invalid={!!fieldErrors.confirm || undefined}>
                    <FieldLabel htmlFor="confirm">
                        Konfirmasi Kata Sandi{' '}
                        <span className="text-rose-500">*</span>
                    </FieldLabel>
                    <Input
                        id="confirm"
                        type={showPassword ? 'text' : 'password'}
                        value={confirm}
                        onChange={(e) => {
                            setConfirm(e.target.value);
                            clearFieldError('confirm');
                        }}
                        placeholder="Ulangi kata sandi"
                        disabled={pending}
                        aria-invalid={!!fieldErrors.confirm || undefined}
                        className="h-10.5 bg-[var(--ground)]"
                    />
                    {fieldErrors.confirm && (
                        <FieldError>{fieldErrors.confirm}</FieldError>
                    )}
                </Field>
            </FieldGroup>

            <Button
                type="submit"
                disabled={pending}
                className="h-11 w-full bg-[var(--accent)] text-[14px] font-semibold text-[var(--accent-ink)] shadow-xs transition-all hover:opacity-95"
            >
                {pending ? (
                    <>
                        <Loader2 className="mr-2 size-4 animate-spin" />
                        Mengirim OTP ke email...
                    </>
                ) : (
                    <>
                        Kirim Kode OTP Verifikasi
                        <ArrowRight className="ml-1.5 size-4" />
                    </>
                )}
            </Button>

            <div className="-mx-6 -mb-6 pt-1">
                <AuthCardFooter>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>Sudah memiliki akun aktif?</span>
                        <Link
                            href="/masuk"
                            className="font-semibold text-[var(--accent)] hover:underline"
                        >
                            Masuk ke ruang kerja
                        </Link>
                    </div>
                </AuthCardFooter>
            </div>
        </form>
    );
}
