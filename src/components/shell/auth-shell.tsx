import {
    Activity,
    ArrowUpRight,
    BookOpen,
    Building2,
    Hospital,
    LockKeyhole,
    MailCheck,
    ShieldCheck,
    Stethoscope,
} from 'lucide-react';
import Link from 'next/link';
import { AuthTabNav } from '@/components/auth/auth-ui';
import { getPortalBranding, type PortalBranding } from '@/lib/branding';
import { cn } from '@/lib/utils';

const CHAIN = [
    {
        step: '01',
        role: 'Rumah Sakit',
        desc: 'Mencatat kasus klinis DBD, GHPR & PAGHBTB dan mengirim notifikasi otomatis ke Puskesmas & Dinkes.',
        icon: Hospital,
    },
    {
        step: '02',
        role: 'Puskesmas',
        desc: 'Menerima penugasan wilayah domisili pasien, menjalankan Penyelidikan Epidemiologi, & melapor ke Dinkes.',
        icon: Stethoscope,
    },
    {
        step: '03',
        role: 'Dinas Kesehatan',
        desc: 'Pemantauan lintas program Arbovirosis, Zoonosis, PAGHBTB, dan Linsek beserta verifikasi klaster wilayah.',
        icon: Building2,
    },
] as const;

const ROLE_CHIPS = [
    'Surveilans RS',
    'Surveilans Puskesmas',
    'Dinkes',
    'Arbovirosis',
    'Zoonosis',
    'PAGHBTB',
    'Dinkes Linsek',
] as const;

const SECURITY_BADGES = [
    { icon: LockKeyhole, label: 'PII AES-256-GCM' },
    { icon: MailCheck, label: 'Verifikasi OTP Email' },
    { icon: ShieldCheck, label: 'Multi-Role RBAC' },
] as const;

/**
 * Synchronized split-screen shell for /masuk, /daftar, and /lupa-password.
 */
export async function AuthShell({ children }: { children: React.ReactNode }) {
    const branding = await getPortalBranding();

    return (
        <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-[var(--ground)]">
            <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--accent-ink)]"
            >
                Lewati ke konten autentikasi
            </a>

            <div
                aria-hidden
                className="pointer-events-none fixed inset-0 overflow-hidden"
            >
                <div className="absolute -top-36 -left-32 h-[460px] w-[460px] rounded-full bg-[var(--accent)]/8 blur-3xl" />
                <div className="absolute right-[-10%] bottom-[-18%] h-[420px] w-[420px] rounded-full bg-teal-500/8 blur-3xl" />
            </div>

            <main
                id="main-content"
                className="relative mx-auto grid w-full max-w-[1220px] flex-1 grid-cols-1 items-start gap-8 px-4 py-6 sm:px-6 sm:py-8 lg:grid-cols-[1.06fr_500px] lg:gap-10 lg:px-8 lg:py-10"
            >
                {/* Left command showcase on desktop */}
                <section
                    aria-label="Ringkasan platform surveilans"
                    className="relative hidden overflow-hidden rounded-3xl border border-[#14584E]/45 bg-gradient-to-br from-[#082E29] via-[#0C443D] to-[#072420] p-8 text-white shadow-[0_24px_60px_-24px_rgba(6,44,39,0.55)] lg:block"
                >
                    <div
                        aria-hidden
                        className="pointer-events-none absolute inset-0 opacity-20"
                        style={{
                            backgroundImage:
                                'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.28) 1px, transparent 0)',
                            backgroundSize: '22px 22px',
                        }}
                    />
                    <div
                        aria-hidden
                        className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-emerald-400/15 blur-3xl"
                    />

                    <div className="relative space-y-6">
                        <div className="flex items-start justify-between gap-4">
                            <AuthMark branding={branding} tone="dark" />
                        </div>

                        <div className="space-y-3 pt-1">
                            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-[0.1em] text-emerald-200 uppercase backdrop-blur-xs">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                                Portal Surveilans · {branding.institutionName}
                            </div>

                            <h1 className="text-[28px] leading-[1.2] font-bold tracking-[-0.02em] text-white">
                                Surveilans Vektor & Zoonosis terhubung dari
                                bangsal hingga lapangan.
                            </h1>

                            <p className="max-w-xl text-[14px] leading-relaxed text-emerald-50/80">
                                {branding.title} menyatukan pelaporan kasus
                                klinis{' '}
                                <strong className="font-semibold text-white">
                                    DBD, GHPR (Rabies), dan PAGHBTB
                                </strong>
                                , penugasan Puskesmas per kelurahan, notifikasi
                                WhatsApp berjenjang, serta verifikasi
                                epidemiologi lintas program.
                            </p>
                        </div>

                        <ol className="space-y-2.5">
                            {CHAIN.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <li
                                        key={item.step}
                                        className="flex items-start gap-3.5 rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3 backdrop-blur-xs transition-colors hover:bg-white/[0.09]"
                                    >
                                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-300/25 bg-emerald-400/15 font-mono text-[11px] font-bold text-emerald-200">
                                            {item.step}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-white">
                                                <Icon className="size-3.5 text-emerald-300" />
                                                <span>{item.role}</span>
                                            </div>
                                            <div className="mt-0.5 text-[12px] leading-relaxed text-emerald-50/75">
                                                {item.desc}
                                            </div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ol>

                        <div className="space-y-3 border-t border-white/12 pt-4">
                            <div>
                                <div className="mb-2 text-[10.5px] font-semibold tracking-[0.09em] text-emerald-200/80 uppercase">
                                    Dukungan Multi-Role Petugas
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {ROLE_CHIPS.map((roleLabel) => (
                                        <span
                                            key={roleLabel}
                                            className="inline-flex items-center rounded-full border border-white/15 bg-white/8 px-2.5 py-0.5 text-[11px] font-medium text-emerald-50"
                                        >
                                            {roleLabel}
                                        </span>
                                    ))}
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                                {SECURITY_BADGES.map((badge) => {
                                    const Icon = badge.icon;
                                    return (
                                        <span
                                            key={badge.label}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/20 px-2.5 py-1 text-[11px] font-medium text-emerald-100"
                                        >
                                            <Icon className="size-3.5 text-emerald-300" />
                                            {badge.label}
                                        </span>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </section>

                {/* Right interactive auth column */}
                <section className="mx-auto w-full max-w-[500px]">
                    {/* Mobile top brand bar */}
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 lg:hidden">
                        <AuthMark branding={branding} />
                        <div className="flex shrink-0 items-center gap-3">
                            <Link
                                href="/panduan"
                                className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold whitespace-nowrap text-[var(--accent)] hover:opacity-85"
                            >
                                <BookOpen className="size-3.5" />
                                Panduan
                            </Link>
                            <Link
                                href="/"
                                className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium whitespace-nowrap text-muted-foreground hover:text-foreground"
                            >
                                Beranda
                                <ArrowUpRight className="size-3.5" />
                            </Link>
                        </div>
                    </div>

                    {/* Desktop quick navigation bar above tabs */}
                    <div className="mb-3 hidden items-center justify-end gap-2 lg:flex">
                        <Link
                            href="/panduan"
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-1.5 text-[12px] font-semibold text-[var(--accent)] transition-opacity hover:opacity-90"
                        >
                            <BookOpen className="size-3.5" />
                            Panduan Pemula
                        </Link>
                        <Link
                            href="/"
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                        >
                            Beranda Publik
                            <ArrowUpRight className="size-3.5" />
                        </Link>
                    </div>

                    <AuthTabNav />
                    {children}
                </section>
            </main>

            <footer className="relative border-t border-[var(--rule)] bg-[var(--surface)]/60 px-4 py-3.5 text-center text-[12px] text-muted-foreground sm:px-6">
                {branding.footerText
                    .toLowerCase()
                    .startsWith(branding.title.toLowerCase())
                    ? branding.footerText
                    : `${branding.title} · ${branding.footerText}`}
            </footer>
        </div>
    );
}

export function AuthMark({
    branding,
    tone = 'light',
}: {
    branding?: Pick<PortalBranding, 'title' | 'tagline' | 'logoUrl'>;
    tone?: 'light' | 'dark';
}) {
    const title = branding?.title || 'VEKTORIS';
    const tagline =
        branding?.tagline || 'Vektor dan Zoonosis Reporting Information System';
    const logoUrl = branding?.logoUrl ?? null;
    const isDarkSurface = tone === 'dark';

    return (
        <Link href="/" className="group inline-flex min-w-0 items-center gap-3">
            <span
                className={cn(
                    'flex shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-xs transition-transform group-hover:scale-[1.03]',
                    logoUrl
                        ? isDarkSurface
                            ? 'h-11 w-auto max-w-[92px] min-w-11 border border-white/25 bg-white p-1'
                            : 'h-11 w-auto max-w-[92px] min-w-11 border border-[var(--border)] bg-white p-1'
                        : isDarkSurface
                          ? 'size-10 border border-white/20 bg-white/15 text-emerald-200'
                          : 'size-10 bg-[var(--accent)] text-[var(--accent-ink)]',
                )}
            >
                {logoUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                        src={logoUrl}
                        alt={title}
                        decoding="async"
                        className="block h-auto max-h-full w-auto max-w-full object-contain"
                    />
                ) : (
                    <Activity className="size-[18px]" strokeWidth={2} />
                )}
            </span>
            <span className="flex min-w-0 flex-col leading-tight">
                <span
                    title={title}
                    className={cn(
                        'text-[15px] font-bold tracking-tight',
                        isDarkSurface ? 'text-white' : 'text-foreground',
                    )}
                >
                    {title}
                </span>
                <span
                    title={tagline}
                    className={cn(
                        'mt-0.5 text-[11.5px] leading-snug font-medium',
                        isDarkSurface
                            ? 'text-emerald-100/80'
                            : 'text-muted-foreground',
                    )}
                >
                    {tagline}
                </span>
            </span>
        </Link>
    );
}
