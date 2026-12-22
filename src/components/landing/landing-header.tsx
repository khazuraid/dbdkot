'use client';

import {
    Activity,
    ArrowRight,
    BookOpen,
    Menu,
    Moon,
    PhoneCall,
    Sun,
} from 'lucide-react';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { useState, useSyncExternalStore } from 'react';
import { SpringSheet } from '@/components/ui/drawer';
import { cn } from '@/lib/utils';
import {
    NAV_LINKS,
    type PublicPortalBranding,
    sanitizeTelHref,
} from './landing-content';

const emptySubscribe = () => () => {};

export function LandingHeader({
    branding,
}: {
    branding: PublicPortalBranding;
}) {
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
    const mounted = useSyncExternalStore(
        emptySubscribe,
        () => true,
        () => false,
    );
    const { resolvedTheme, setTheme } = useTheme();

    const title = branding.title || 'VEKTORIS';
    const tagline =
        branding.tagline || 'Vektor dan Zoonosis Reporting Information System';
    const institutionName = branding.institutionName || 'Dinas Kesehatan Kota';
    const hotline = branding.emergencyHotline || '119';
    const hotlineHref = sanitizeTelHref(hotline);
    const showLogo = Boolean(
        branding.logoUrl && failedLogoUrl !== branding.logoUrl,
    );
    const isDark = mounted && resolvedTheme === 'dark';

    return (
        <header className="sticky top-0 z-40 overflow-x-clip border-b border-[var(--border)] bg-[var(--surface)]/92 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
            <div className="mx-auto flex min-h-14 max-w-[1280px] items-center justify-between gap-2 px-3.5 py-1.5 sm:min-h-16 sm:gap-3 sm:px-6 lg:px-8">
                <Link
                    href="/"
                    className="flex min-w-0 flex-1 items-center gap-2 text-left transition-opacity duration-150 hover:opacity-85 sm:gap-2.5 lg:flex-initial"
                >
                    <span
                        className={cn(
                            'flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)]',
                            showLogo && branding.logoUrl
                                ? 'h-9 w-auto max-w-[56px] min-w-9 border border-[var(--border)] bg-white p-0.5 sm:h-10 sm:max-w-[76px] sm:min-w-10'
                                : 'size-9 bg-[var(--accent)] text-[var(--accent-ink)]',
                        )}
                    >
                        {showLogo && branding.logoUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                                src={branding.logoUrl}
                                alt={`${institutionName} — ${title}`}
                                decoding="async"
                                onError={() =>
                                    setFailedLogoUrl(branding.logoUrl)
                                }
                                className="block h-auto max-h-full w-auto max-w-full object-contain"
                            />
                        ) : (
                            <Activity
                                className="size-4.5"
                                strokeWidth={1.75}
                                aria-hidden
                            />
                        )}
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                        <span
                            title={title}
                            className="block truncate text-[14px] font-semibold tracking-[-0.015em] text-foreground sm:text-[14.5px]"
                        >
                            {title}
                        </span>
                        <span
                            title={tagline}
                            className="block truncate text-[10.5px] leading-snug text-muted-foreground sm:text-[11px]"
                        >
                            {tagline}
                        </span>
                    </span>
                </Link>

                <nav
                    aria-label="Navigasi utama portal publik"
                    className="hidden items-center gap-0.5 lg:flex"
                >
                    {NAV_LINKS.map((item) => (
                        <a
                            key={item.href}
                            href={item.href}
                            className="inline-flex h-9 items-center rounded-[var(--radius-control)] px-2.5 text-[13.5px] font-medium text-muted-foreground transition-colors duration-150 hover:bg-[var(--raised)] hover:text-foreground"
                        >
                            {item.label}
                        </a>
                    ))}
                    <Link
                        href="/panduan"
                        className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[13.5px] font-medium text-muted-foreground transition-colors duration-150 hover:bg-[var(--raised)] hover:text-foreground"
                    >
                        <BookOpen className="size-3.5" aria-hidden />
                        Panduan
                    </Link>
                </nav>

                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                    <button
                        type="button"
                        onClick={() => setTheme(isDark ? 'light' : 'dark')}
                        aria-label={
                            isDark
                                ? 'Beralih ke mode terang'
                                : 'Beralih ke mode gelap'
                        }
                        title={
                            isDark
                                ? 'Beralih ke mode terang'
                                : 'Beralih ke mode gelap'
                        }
                        className="inline-flex size-9 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-muted-foreground transition-colors duration-150 hover:bg-[var(--raised)] hover:text-foreground active:scale-[0.97]"
                    >
                        {mounted ? (
                            isDark ? (
                                <Sun className="size-4" aria-hidden />
                            ) : (
                                <Moon className="size-4" aria-hidden />
                            )
                        ) : (
                            <Sun className="size-4 opacity-50" aria-hidden />
                        )}
                    </button>

                    <Link
                        href="/daftar"
                        className="hidden h-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-foreground transition-colors duration-150 hover:bg-[var(--raised)] sm:inline-flex"
                    >
                        Daftar Faskes
                    </Link>

                    <Link
                        href="/masuk"
                        className="cta-portal inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-[12.5px] font-medium whitespace-nowrap text-[var(--accent-ink)] sm:px-4 sm:text-[13px]"
                    >
                        <span className="sm:hidden">Masuk</span>
                        <span className="hidden sm:inline">Masuk Portal</span>
                        <ArrowRight
                            className="cta-arrow size-3.5"
                            aria-hidden
                        />
                    </Link>

                    <button
                        type="button"
                        onClick={() => setMobileMenuOpen(true)}
                        aria-expanded={mobileMenuOpen}
                        aria-label="Buka menu navigasi"
                        className="inline-flex size-9 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-foreground transition-colors hover:bg-[var(--raised)] active:scale-[0.97] lg:hidden"
                    >
                        <Menu className="size-4.5" aria-hidden />
                    </button>
                </div>
            </div>

            <SpringSheet
                open={mobileMenuOpen}
                onOpenChange={setMobileMenuOpen}
                title={title}
                description={institutionName}
            >
                <div className="space-y-4">
                    <nav aria-label="Navigasi mobile" className="grid gap-1">
                        {NAV_LINKS.map((item) => (
                            <a
                                key={item.href}
                                href={item.href}
                                onClick={() => setMobileMenuOpen(false)}
                                className="flex min-h-11 items-center justify-between rounded-[var(--radius-control)] px-3 text-[14.5px] font-medium text-foreground transition-colors hover:bg-[var(--raised)]"
                            >
                                <span>{item.label}</span>
                                <ArrowRight
                                    className="size-3.5 text-muted-foreground"
                                    aria-hidden
                                />
                            </a>
                        ))}
                        <Link
                            href="/panduan"
                            onClick={() => setMobileMenuOpen(false)}
                            className="flex min-h-11 items-center justify-between rounded-[var(--radius-control)] px-3 text-[14.5px] font-medium text-foreground transition-colors hover:bg-[var(--raised)]"
                        >
                            <span className="inline-flex items-center gap-2">
                                <BookOpen
                                    className="size-4 text-[var(--accent)]"
                                    aria-hidden
                                />
                                Panduan Portal
                            </span>
                            <ArrowRight
                                className="size-3.5 text-muted-foreground"
                                aria-hidden
                            />
                        </Link>
                    </nav>

                    <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-4">
                        <Link
                            href="/daftar"
                            onClick={() => setMobileMenuOpen(false)}
                            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13.5px] font-medium text-foreground"
                        >
                            Daftar Faskes
                        </Link>
                        <Link
                            href="/masuk"
                            onClick={() => setMobileMenuOpen(false)}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-[13.5px] font-medium text-[var(--accent-ink)]"
                        >
                            Masuk Portal
                            <ArrowRight className="size-3.5" aria-hidden />
                        </Link>
                    </div>

                    <a
                        href={hotlineHref}
                        onClick={() => setMobileMenuOpen(false)}
                        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-4 text-[13.5px] font-medium text-[var(--pill-negative-ink)]"
                    >
                        <PhoneCall className="size-4" aria-hidden />
                        Darurat {hotline}
                    </a>
                </div>
            </SpringSheet>
        </header>
    );
}
