'use client';

import { Activity, ArrowRight, BookOpen, Mail, PhoneCall } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import {
    EMERGENCY_PREP,
    NAV_LINKS,
    type PublicPortalBranding,
    sanitizeTelHref,
} from './landing-content';

export function EmergencyAndFooter({
    branding,
}: {
    branding: PublicPortalBranding;
}) {
    const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

    const title = branding.title || 'VEKTORIS';
    const institutionName = branding.institutionName || 'Dinas Kesehatan Kota';
    const hotline = branding.emergencyHotline || '119';
    const hotlineHref = sanitizeTelHref(hotline);
    const showLogo = Boolean(
        branding.logoUrl && failedLogoUrl !== branding.logoUrl,
    );

    return (
        <>
            <section
                id="darurat"
                className="scroll-mt-16 border-b border-[var(--border)] bg-[var(--raised)]/65"
            >
                <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6 sm:py-14 lg:px-8">
                    <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
                        <div className="min-w-0 lg:col-span-7">
                            <h2 className="text-[22px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[26px]">
                                Kontak darurat &amp; persiapan rujukan cepat
                            </h2>
                            <p className="mt-2 max-w-[58ch] text-[14px] leading-relaxed text-muted-foreground">
                                Sebelum menghubungi layanan gawat darurat atau
                                menuju IGD terdekat, siapkan informasi singkat
                                berikut agar triase lebih cepat:
                            </p>

                            <ol className="mt-5 space-y-2.5">
                                {EMERGENCY_PREP.map((item, idx) => (
                                    <li
                                        key={item}
                                        className="flex items-start gap-3 text-[13.5px] leading-relaxed text-foreground/90"
                                    >
                                        <span
                                            data-numeric
                                            className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] font-mono text-[11px] font-semibold text-foreground tabular-nums"
                                        >
                                            {idx + 1}
                                        </span>
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ol>

                            <div className="mt-6">
                                <Link
                                    href="/panduan"
                                    className="inline-flex items-center gap-2 text-[13.5px] font-medium text-[var(--accent)] hover:underline"
                                >
                                    <BookOpen className="size-4" aria-hidden />
                                    Buka panduan penggunaan portal untuk RS,
                                    Puskesmas &amp; Dinkes
                                    <ArrowRight
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                </Link>
                            </div>
                        </div>

                        <div className="rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--surface)] p-6 lg:col-span-5">
                            <p className="text-[12.5px] font-medium text-muted-foreground">
                                Kanal darurat medis resmi
                            </p>
                            <p
                                data-numeric
                                className="mt-1 font-mono text-[28px] leading-tight font-semibold tracking-[-0.02em] [overflow-wrap:anywhere] text-foreground tabular-nums sm:text-[32px]"
                            >
                                {hotline}
                            </p>
                            <p className="mt-1 text-[13px] [overflow-wrap:anywhere] text-muted-foreground">
                                {institutionName} · Siaga rujukan &amp; ambulans
                                24 jam
                            </p>

                            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                                <a
                                    href={hotlineHref}
                                    data-variant="solid"
                                    className="cta-emergency inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--negative)] px-4 text-[13.5px] font-medium text-white"
                                >
                                    <PhoneCall
                                        className="cta-phone size-4"
                                        aria-hidden
                                    />
                                    <span>Panggil {hotline}</span>
                                </a>
                                {branding.supportEmail ? (
                                    <a
                                        href={`mailto:${branding.supportEmail}`}
                                        className="inline-flex h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-4 text-[13.5px] font-medium text-foreground transition-colors duration-150 hover:bg-[var(--raised)]"
                                    >
                                        <Mail
                                            className="size-4 text-muted-foreground"
                                            aria-hidden
                                        />
                                        Email Posko
                                    </a>
                                ) : null}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <footer className="bg-[var(--surface)]">
                <div className="mx-auto flex max-w-[1280px] flex-col justify-between gap-6 px-4 py-8 sm:px-6 md:flex-row md:items-center lg:px-8">
                    <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <span
                                className={cn(
                                    'flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)]',
                                    showLogo && branding.logoUrl
                                        ? 'h-9 w-auto max-w-[84px] min-w-9 border border-[var(--border)] bg-white p-1'
                                        : 'size-9 bg-[var(--accent)] text-[var(--accent-ink)]',
                                )}
                            >
                                {showLogo && branding.logoUrl ? (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                        src={branding.logoUrl}
                                        alt={`${institutionName} — ${title}`}
                                        loading="lazy"
                                        decoding="async"
                                        onError={() =>
                                            setFailedLogoUrl(branding.logoUrl)
                                        }
                                        className="block h-auto max-h-full w-auto max-w-full object-contain"
                                    />
                                ) : (
                                    <Activity
                                        className="size-4"
                                        strokeWidth={1.75}
                                        aria-hidden
                                    />
                                )}
                            </span>
                            <p className="text-[13.5px] font-semibold [overflow-wrap:anywhere] text-foreground">
                                {title} · {institutionName}
                            </p>
                        </div>
                        <p className="max-w-[64ch] text-[12px] leading-relaxed text-muted-foreground">
                            Koordinat publik dianonimkan (~330 m / tingkat
                            kelurahan). Seluruh identitas pasien DBD, GHPR,
                            PAGHBTB, maupun Leptospirosis terenkripsi dan hanya
                            dapat diakses petugas faskes serta Dinas Kesehatan
                            berwenang.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] font-medium text-muted-foreground">
                        {NAV_LINKS.map((item) => (
                            <a
                                key={item.href}
                                href={item.href}
                                className="hover:text-foreground"
                            >
                                {item.label}
                            </a>
                        ))}
                        <Link href="/panduan" className="hover:text-foreground">
                            Panduan
                        </Link>
                        <Link href="/masuk" className="hover:text-foreground">
                            Masuk Portal
                        </Link>
                        <Link href="/daftar" className="hover:text-foreground">
                            Daftar Faskes
                        </Link>
                    </div>
                </div>
            </footer>
        </>
    );
}
