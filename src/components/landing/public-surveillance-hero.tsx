'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
    Activity,
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    Mail,
    Menu,
    PhoneCall,
    ShieldCheck,
    X,
} from 'lucide-react';
import type {
    PublicCaseGeoPoint,
    PublicKelurahanZone,
} from '@/lib/domain/map-data';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    PublicCaseMap,
    type PublicMapFocusMode,
} from '@/components/landing/public-case-map';

export type PublicSurveillanceSummary = {
    totalThisMonth: number;
    peCompleted: number;
    foggingActive: number;
    closedCases: number;
    topKecamatan: { kecamatan: string; count: number }[];
    abjSummary?: {
        abjPercent: number | null;
        zone: 'AMAN' | 'WASPADA' | 'RAWAN' | 'NO_DATA';
        kelurahanReported: number;
        kelurahanTotal: number;
        housesInspected: number;
        periodLabel: string;
    };
};

export type PublicPortalBranding = {
    title: string;
    tagline: string;
    logoUrl: string | null;
    institutionName: string;
    emergencyHotline: string;
    supportEmail: string;
};

type MetricKey = 'total' | 'pe' | 'fogging' | 'closed';

const NAV_LINKS = [
    { href: '#sebaran', label: 'Sebaran & ABJ' },
    { href: '#alur', label: 'Alur 3 Pilar' },
    { href: '#edukasi', label: 'Edukasi 3M+' },
    { href: '#darurat', label: 'Darurat' },
] as const;

const PILLARS = [
    {
        num: '01',
        role: 'Rumah Sakit & Klinik',
        title: 'Deteksi dini & laporan KDRS',
        sla: 'SLA ≤ 24 jam',
        desc: 'Mencatat diagnosis klinis lab (trombosit & hematokrit) dengan validasi alamat domisili otomatis tanpa penundaan rekap manual.',
        deliverables: [
            'Entri formulir KDRS lengkap beserta tanggal onset demam',
            'Validasi kelurahan domisili & koordinat GPS untuk disposisi wilayah',
            'Enkripsi AES-256 untuk seluruh identitas pribadi pasien (PII)',
        ],
        handoff: 'Disposisi otomatis ke Puskesmas wilayah domisili',
    },
    {
        num: '02',
        role: 'Puskesmas Wilayah',
        title: 'Penyelidikan epidemiologi',
        sla: 'SLA ≤ 72 jam · 100 rumah',
        desc: 'Menerima disposisi kasus, memeriksa jentik pada radius 100 meter sekitar rumah pasien, dan menghitung indeks vektor lapangan.',
        deliverables: [
            'Pemeriksaan jentik terhadap 100 rumah di sekitar titik kasus',
            'Kalkulasi otomatis ABJ, House Index, Container Index & Breteau Index',
            'Pencatatan penderita demam tambahan & unggah berkas PE terverifikasi',
        ],
        handoff: 'Pengiriman berkas PE ke Dinas Kesehatan untuk verifikasi',
    },
    {
        num: '03',
        role: 'Dinas Kesehatan Kota',
        title: 'Verifikasi & kendali wabah',
        sla: 'Klaster 100 m · 2 siklus',
        desc: 'Memvalidasi temuan PE, memetakan klaster spasial lintas kelurahan, dan menggerakkan fogging fokus 2 siklus terukur.',
        deliverables: [
            'Verifikasi epidemiologi & disposisi kasus domisili lintas wilayah',
            'Deteksi klaster spasial 100 m untuk penentuan prioritas intervensi',
            'Penjadwalan fogging Siklus 1 (H0), Siklus 2 (H+7) & evaluasi logistik',
        ],
        handoff: 'Kasus ditutup dengan rekam jejak teraudit lintas faskes',
    },
] as const;

const PREVENTION_3M = [
    {
        id: 'menguras',
        num: '01',
        title: 'Menguras',
        cadence: '1× seminggu',
        focusArea: 'Bak mandi, toren, tatakan dispenser & vas bunga',
        points: [
            'Sikat dinding dalam penampungan air untuk melepas telur nyamuk yang menempel.',
            'Kosongkan tatakan pot tanaman, kulkas, dan tempat minum hewan peliharaan.',
        ],
    },
    {
        id: 'menutup',
        num: '02',
        title: 'Menutup',
        cadence: 'Setiap selesai pakai',
        focusArea: 'Toren, gentong, drum air & ember cadangan',
        points: [
            'Pastikan penutup rapat, tidak retak, dan tidak menyisakan celah nyamuk.',
            'Balikkan ember atau wadah luar ruangan saat tidak terisi air.',
        ],
    },
    {
        id: 'mendaur-ulang',
        num: '03',
        title: 'Mendaur Ulang',
        cadence: 'Audit mingguan',
        focusArea: 'Botol bekas, ban luar, kaleng & talang hujan',
        points: [
            'Singkirkan atau daur ulang wadah bekas di halaman dan atap rumah.',
            'Bersihkan talang air dari daun kering agar air hujan tidak menggenang.',
        ],
    },
    {
        id: 'plus',
        num: '04',
        title: 'Plus Proteksi',
        cadence: 'Perlindungan harian',
        focusArea: 'Kamar tidur, ventilasi & penampungan sulit dikuras',
        points: [
            'Taburkan larvasida (abate) sesuai takaran pada penampungan sulit dikuras.',
            'Pasang kasa ventilasi, gunakan kelambu, serta lotion antinyamuk pagi & sore.',
        ],
    },
] as const;

const WARNING_SIGNS = [
    'Nyeri perut hebat atau terasa menetap',
    'Muntah terus-menerus dan tidak dapat minum',
    'Perdarahan gusi, mimisan, atau muntah darah',
    'Lemas luar biasa, gelisah, atau ujung jari terasa dingin',
] as const;

const EMERGENCY_PREP = [
    'Catat hari keberapa demam mulai muncul (fase kritis umumnya hari ke-3 hingga ke-6).',
    'Siapkan hasil lab darah terakhir (trombosit & hematokrit) bila sudah diperiksa.',
    'Sampaikan alamat domisili lengkap beserta kelurahan/RT untuk koordinasi ambulans & PE.',
] as const;

const ABJ_ZONE_META: Record<
    'AMAN' | 'WASPADA' | 'RAWAN' | 'NO_DATA',
    { label: string; badgeCls: string; barCls: string }
> = {
    AMAN: {
        label: 'Zona Aman (≥ 95%)',
        badgeCls:
            'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
        barCls: 'bg-[var(--positive)]',
    },
    WASPADA: {
        label: 'Zona Waspada (90–94,9%)',
        badgeCls:
            'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
        barCls: 'bg-[var(--warning)]',
    },
    RAWAN: {
        label: 'Zona Rawan (< 90%)',
        badgeCls:
            'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
        barCls: 'bg-[var(--negative)]',
    },
    NO_DATA: {
        label: 'Belum ada survei periode ini',
        badgeCls:
            'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
        barCls: 'bg-[var(--control)]',
    },
};

function sanitizeTelHref(raw: string): string {
    const cleaned = raw.replace(/[^+\d]/g, '');
    return cleaned ? `tel:${cleaned}` : 'tel:119';
}

export function PublicSurveillanceHero({
    cases,
    zones = [],
    summary,
    branding,
}: {
    cases: PublicCaseGeoPoint[];
    zones?: PublicKelurahanZone[];
    summary: PublicSurveillanceSummary;
    branding: PublicPortalBranding;
}) {
    const [selectedMetric, setSelectedMetric] = useState<MetricKey | null>(
        null,
    );
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

    const title = branding.title || 'VEKTORIS';
    const tagline =
        branding.tagline ||
        'Vektor dan Zoonosis Reporting Information System';
    const institutionName = branding.institutionName || 'Dinas Kesehatan Kota';
    const hotline = branding.emergencyHotline || '119';
    const hotlineHref = sanitizeTelHref(hotline);
    const showLogo = Boolean(
        branding.logoUrl && failedLogoUrl !== branding.logoUrl,
    );

    const metrics: readonly {
        key: MetricKey;
        label: string;
        value: number;
        hint: string;
        focusMode: PublicMapFocusMode;
        focusLabel: string;
        dotCls: string;
    }[] = [
        {
            key: 'total',
            label: 'Kasus bulan ini',
            value: summary.totalThisMonth,
            hint: 'Laporan KDRS tervalidasi',
            focusMode: 'all',
            focusLabel: 'Semua sebaran kasus',
            dotCls: 'bg-[var(--accent)]',
        },
        {
            key: 'pe',
            label: 'PE selesai',
            value: summary.peCompleted,
            hint: 'Sorot kasus sporadis',
            focusMode: 'sporadic',
            focusLabel: 'Kasus sporadis',
            dotCls: 'bg-[var(--info)]',
        },
        {
            key: 'fogging',
            label: 'Fogging aktif',
            value: summary.foggingActive,
            hint: 'Sorot klaster radius 100 m',
            focusMode: 'cluster',
            focusLabel: 'Klaster radius 100 m',
            dotCls: 'bg-[var(--warning)]',
        },
        {
            key: 'closed',
            label: 'Kasus tuntas',
            value: summary.closedCases,
            hint: 'Siklus pemantauan selesai',
            focusMode: 'all',
            focusLabel: 'Semua sebaran kasus',
            dotCls: 'bg-[var(--positive)]',
        },
    ];

    const activeMetric =
        metrics.find((m) => m.key === selectedMetric) ?? null;
    const activeFocusMode: PublicMapFocusMode =
        activeMetric?.focusMode ?? 'all';

    const topKecamatan = summary.topKecamatan.slice(0, 6);
    const maxKecCount = Math.max(...topKecamatan.map((k) => k.count), 1);
    const totalTopCount = Math.max(
        summary.totalThisMonth,
        topKecamatan.reduce((acc, k) => acc + k.count, 0),
        1,
    );

    const abj = summary.abjSummary;
    const abjZone = abj?.zone ?? 'NO_DATA';
    const abjMeta = ABJ_ZONE_META[abjZone];
    const abjPct = abj?.abjPercent ?? null;

    return (
        <div className="flex min-h-dvh flex-col bg-[var(--ground)] text-foreground">
            {/* Top Editorial Navigation */}
            <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/92 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
                <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
                    <Link
                        href="/"
                        className="flex max-w-[320px] min-w-0 items-center gap-2.5 text-left transition-opacity duration-150 hover:opacity-85"
                    >
                        <span
                            className={cn(
                                'flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)]',
                                showLogo && branding.logoUrl
                                    ? 'h-10 w-auto min-w-10 max-w-[82px] border border-[var(--border)] bg-white p-1 shadow-2xs'
                                    : 'size-9 bg-[var(--accent)] text-[var(--accent-ink)]',
                            )}
                        >
                            {showLogo && branding.logoUrl ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                    src={branding.logoUrl}
                                    alt={title}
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
                        <span className="min-w-0 leading-tight">
                            <span
                                title={title}
                                className="block truncate text-[14.5px] font-semibold tracking-[-0.015em] text-foreground"
                            >
                                {title}
                            </span>
                            <span
                                title={tagline}
                                className="block truncate font-mono text-[11px] text-muted-foreground"
                            >
                                {tagline}
                            </span>
                        </span>
                    </Link>

                    <nav
                        aria-label="Navigasi utama portal publik"
                        className="hidden items-center gap-1 md:flex"
                    >
                        {NAV_LINKS.map((item) => (
                            <a
                                key={item.href}
                                href={item.href}
                                className="inline-flex h-10 items-center rounded-[var(--radius-control)] px-3 text-[13.5px] font-medium text-muted-foreground transition-colors duration-150 hover:bg-[var(--raised)] hover:text-foreground"
                            >
                                {item.label}
                            </a>
                        ))}
                    </nav>

                    <div className="hidden items-center gap-2 sm:flex">
                        <Link
                            href="/daftar"
                            className="inline-flex h-10 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-foreground transition-colors duration-150 hover:bg-[var(--raised)]"
                        >
                            Daftar Faskes
                        </Link>
                        <Link
                            href="/masuk"
                            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[13px] font-medium text-[var(--accent-ink)] transition-opacity duration-150 hover:opacity-92"
                        >
                            Masuk Portal
                            <ArrowRight className="size-3.5" aria-hidden />
                        </Link>
                    </div>

                    <button
                        type="button"
                        onClick={() => setMobileMenuOpen((v) => !v)}
                        aria-expanded={mobileMenuOpen}
                        aria-controls="landing-mobile-nav"
                        aria-label={
                            mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'
                        }
                        className="inline-flex size-10 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-foreground sm:hidden"
                    >
                        {mobileMenuOpen ? (
                            <X className="size-4.5" aria-hidden />
                        ) : (
                            <Menu className="size-4.5" aria-hidden />
                        )}
                    </button>
                </div>

                {/* Inline collapsible mobile navigation (no backdrop/focus-trap modal) */}
                {mobileMenuOpen ? (
                    <div
                        id="landing-mobile-nav"
                        className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:hidden"
                    >
                        <nav
                            aria-label="Navigasi mobile"
                            className="flex flex-col gap-1"
                        >
                            {NAV_LINKS.map((item) => (
                                <a
                                    key={item.href}
                                    href={item.href}
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="flex h-11 items-center rounded-[var(--radius-control)] px-3 text-[14px] font-medium text-foreground hover:bg-[var(--raised)]"
                                >
                                    {item.label}
                                </a>
                            ))}
                        </nav>
                        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--rule)] pt-3">
                            <Link
                                href="/daftar"
                                onClick={() => setMobileMenuOpen(false)}
                                className="inline-flex h-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13.5px] font-medium text-foreground"
                            >
                                Daftar Faskes
                            </Link>
                            <Link
                                href="/masuk"
                                onClick={() => setMobileMenuOpen(false)}
                                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-[13.5px] font-medium text-[var(--accent-ink)]"
                            >
                                Masuk Portal
                                <ArrowRight className="size-3.5" aria-hidden />
                            </Link>
                        </div>
                    </div>
                ) : null}
            </header>

            <main className="flex-1">
                {/* SECTION 1 — SPLIT HERO (GENEROUS BREATHING ROOM + LIVE MAP) */}
                <section className="border-b border-[var(--border)] bg-[var(--surface)]">
                    <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
                        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-10 xl:gap-12">
                            {/* Left Editorial Column */}
                            <div className="min-w-0 lg:col-span-5">
                                <div className="flex flex-wrap items-center gap-3">
                                    <span className="flex h-11 w-auto min-w-11 max-w-[100px] shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-white px-2 py-1 shadow-2xs">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src="/logo-p2-cirebon.png"
                                            alt={`${institutionName} — Logo P2`}
                                            decoding="async"
                                            className="block h-auto max-h-full w-auto max-w-full object-contain"
                                        />
                                    </span>
                                    <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--ground)] px-3 py-1 text-[12px] font-medium text-muted-foreground">
                                        <span
                                            aria-hidden
                                            className="size-1.5 shrink-0 rounded-full bg-[var(--positive)]"
                                        />
                                        <span className="truncate">
                                            {institutionName} · Surveilans Aktif
                                        </span>
                                    </div>
                                </div>

                                <h1 className="mt-5 text-[30px] leading-[1.1] font-semibold tracking-[-0.03em] text-balance text-foreground sm:text-[38px] lg:text-[42px]">
                                    Pantau sebaran DBD dan gerak respons lintas
                                    fasilitas kesehatan.
                                </h1>

                                <p className="mt-4 max-w-[46ch] text-[15px] leading-[1.65] text-pretty text-muted-foreground">
                                    Portal publik untuk memantau situasi kasus
                                    Demam Berdarah Dengue, capaian Angka Bebas
                                    Jentik (ABJ), dan status tindak lanjut PE
                                    serta fogging secara transparan.
                                </p>

                                {/* Primary CTAs */}
                                <div className="mt-7 flex flex-wrap items-center gap-2.5">
                                    <Link
                                        href="/masuk"
                                        className="inline-flex h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-5 text-[14px] font-medium text-[var(--accent-ink)] transition-opacity duration-150 hover:opacity-92"
                                    >
                                        Masuk Portal Faskes
                                        <ArrowRight
                                            className="size-4"
                                            aria-hidden
                                        />
                                    </Link>
                                    <Link
                                        href="/daftar"
                                        className="inline-flex h-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-4 text-[14px] font-medium text-foreground transition-colors duration-150 hover:bg-[var(--raised)]"
                                    >
                                        Daftar Akun
                                    </Link>
                                    <a
                                        href="#darurat"
                                        className="inline-flex h-11 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[13.5px] font-medium text-[var(--negative)] transition-colors duration-150 hover:bg-[var(--pill-negative-bg)]"
                                    >
                                        <PhoneCall
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Darurat {hotline}
                                    </a>
                                </div>

                                {/* Live Monthly Ledger Strip (interactive map filter) */}
                                <div className="mt-9 border-t border-[var(--border)] pt-6">
                                    <div className="mb-3 flex min-h-6 items-center justify-between gap-2">
                                        <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
                                            Ringkasan Bulan Ini · Klik untuk
                                            sorot peta
                                        </p>
                                        {selectedMetric ? (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setSelectedMetric(null)
                                                }
                                                className="inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[12px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--active)]"
                                            >
                                                <X
                                                    className="size-3"
                                                    aria-hidden
                                                />
                                                Reset
                                            </button>
                                        ) : null}
                                    </div>

                                    <dl className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)]">
                                        {metrics.map((m) => {
                                            const active =
                                                selectedMetric === m.key;
                                            return (
                                                <div
                                                    key={m.key}
                                                    className="min-w-0"
                                                >
                                                    <button
                                                        type="button"
                                                        aria-pressed={active}
                                                        onClick={() =>
                                                            setSelectedMetric(
                                                                (prev) =>
                                                                    prev ===
                                                                    m.key
                                                                        ? null
                                                                        : m.key,
                                                            )
                                                        }
                                                        className={cn(
                                                            'flex w-full cursor-pointer flex-col items-start p-4 text-left transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none focus-visible:ring-inset',
                                                            active
                                                                ? 'bg-[var(--active)]'
                                                                : 'bg-[var(--surface)] hover:bg-[var(--raised)]/60',
                                                        )}
                                                    >
                                                        <dt className="flex w-full items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                                                            <span
                                                                aria-hidden
                                                                className={cn(
                                                                    'size-1.5 shrink-0 rounded-full',
                                                                    m.dotCls,
                                                                )}
                                                            />
                                                            <span className="truncate">
                                                                {m.label}
                                                            </span>
                                                        </dt>
                                                        <dd
                                                            data-numeric
                                                            className="mt-1.5 font-mono text-[26px] leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                                        >
                                                            {formatNumber(
                                                                m.value,
                                                            )}
                                                        </dd>
                                                        <span className="mt-1.5 line-clamp-1 text-[11.5px] text-muted-foreground">
                                                            {m.hint}
                                                        </span>
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </dl>
                                </div>
                            </div>

                            {/* Right Live Surveillance Map */}
                            <div className="min-w-0 lg:col-span-7">
                                <div className="h-[440px] sm:h-[520px] lg:h-[580px]">
                                    <PublicCaseMap
                                        cases={cases}
                                        zones={zones}
                                        fill
                                        focusMode={activeFocusMode}
                                        focusLabel={activeMetric?.focusLabel}
                                        onResetFocus={() =>
                                            setSelectedMetric(null)
                                        }
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* SECTION 2 — RINGKASAN WILAYAH & INDEKS ABJ */}
                <section
                    id="sebaran"
                    className="scroll-mt-20 border-b border-[var(--border)] bg-[var(--ground)]"
                >
                    <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
                        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
                            {/* Top Kecamatan Breakdown */}
                            <div className="min-w-0 lg:col-span-7">
                                <p className="font-mono text-[11px] font-semibold tracking-[0.1em] text-[var(--accent)] uppercase">
                                    01 · Distribusi Wilayah
                                </p>
                                <h2 className="mt-2 text-[24px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[28px]">
                                    Kecamatan dengan laporan terbanyak bulan ini
                                </h2>
                                <p className="mt-2 max-w-[54ch] text-[14px] leading-relaxed text-muted-foreground">
                                    Rekapitulasi berdasarkan alamat domisili
                                    kasus terverifikasi untuk membantu prioritas
                                    kewaspadaan PSN 3M Plus warga.
                                </p>

                                <div className="mt-6 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                                    {topKecamatan.length === 0 ? (
                                        <p className="py-8 text-center text-[13.5px] text-muted-foreground">
                                            Belum ada laporan kasus DBD tercatat
                                            pada bulan berjalan.
                                        </p>
                                    ) : (
                                        <ul className="space-y-4">
                                            {topKecamatan.map((row, idx) => {
                                                const widthPct = Math.max(
                                                    4,
                                                    Math.round(
                                                        (row.count /
                                                            maxKecCount) *
                                                            100,
                                                    ),
                                                );
                                                const sharePct = Math.round(
                                                    (row.count /
                                                        totalTopCount) *
                                                        100,
                                                );
                                                return (
                                                    <li
                                                        key={row.kecamatan}
                                                        className="min-w-0"
                                                    >
                                                        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13.5px]">
                                                            <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                                                                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                                    0{idx + 1}
                                                                </span>
                                                                <span className="truncate">
                                                                    Kec.{' '}
                                                                    {
                                                                        row.kecamatan
                                                                    }
                                                                </span>
                                                            </span>
                                                            <span
                                                                data-numeric
                                                                className="shrink-0 font-mono text-[13px] text-foreground tabular-nums"
                                                            >
                                                                {formatNumber(
                                                                    row.count,
                                                                )}{' '}
                                                                <span className="text-[11.5px] text-muted-foreground">
                                                                    ({sharePct}
                                                                    %)
                                                                </span>
                                                            </span>
                                                        </div>
                                                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                                            <div
                                                                className="h-full rounded-full bg-[var(--accent)]"
                                                                style={{
                                                                    width: `${widthPct}%`,
                                                                }}
                                                                aria-hidden
                                                            />
                                                        </div>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                </div>
                            </div>

                            {/* ABJ Public Index Card */}
                            <div className="min-w-0 lg:col-span-5">
                                <p className="font-mono text-[11px] font-semibold tracking-[0.1em] text-[var(--accent)] uppercase">
                                    Indeks Vektor SILANTOR
                                </p>
                                <h2 className="mt-2 text-[24px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[28px]">
                                    Angka Bebas Jentik (ABJ)
                                </h2>
                                <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
                                    Standar baku mutu Kemenkes RI menetapkan ABJ
                                    minimal{' '}
                                    <span className="font-mono font-medium text-foreground tabular-nums">
                                        95%
                                    </span>{' '}
                                    untuk menekan penularan lokal.
                                </p>

                                <div className="mt-6 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-mono text-[11.5px] text-muted-foreground">
                                            {abj?.periodLabel || 'Periode aktif'}
                                        </span>
                                        <span
                                            className={cn(
                                                'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium',
                                                abjMeta.badgeCls,
                                            )}
                                        >
                                            {abjMeta.label}
                                        </span>
                                    </div>

                                    <p
                                        data-numeric
                                        className="mt-4 font-mono text-[44px] leading-none font-semibold tracking-[-0.03em] text-foreground tabular-nums"
                                    >
                                        {abjPct !== null
                                            ? `${abjPct.toFixed(1)}%`
                                            : '—'}
                                    </p>

                                    {/* Gauge bar with 95% threshold marker */}
                                    <div className="mt-4">
                                        <div className="relative h-3 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                            <div
                                                className={cn(
                                                    'h-full rounded-full',
                                                    abjMeta.barCls,
                                                )}
                                                style={{
                                                    width:
                                                        abjPct !== null
                                                            ? `${Math.min(100, Math.max(0, abjPct))}%`
                                                            : '0%',
                                                }}
                                                aria-hidden
                                            />
                                            <span
                                                aria-hidden
                                                title="Target nasional 95%"
                                                className="absolute inset-y-0 left-[95%] w-0.5 bg-foreground/70"
                                            />
                                        </div>
                                        <div className="mt-1.5 flex justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
                                            <span>0%</span>
                                            <span>Target 95%</span>
                                            <span>100%</span>
                                        </div>
                                    </div>

                                    <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-[var(--rule)] pt-4">
                                        <div>
                                            <dt className="text-[12px] text-muted-foreground">
                                                Kelurahan terlapor
                                            </dt>
                                            <dd
                                                data-numeric
                                                className="mt-1 font-mono text-[18px] font-semibold text-foreground tabular-nums"
                                            >
                                                {formatNumber(
                                                    abj?.kelurahanReported ?? 0,
                                                )}
                                                <span className="text-[13px] font-normal text-muted-foreground">
                                                    {' '}
                                                    /{' '}
                                                    {formatNumber(
                                                        abj?.kelurahanTotal ??
                                                            0,
                                                    )}
                                                </span>
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-[12px] text-muted-foreground">
                                                Rumah diperiksa
                                            </dt>
                                            <dd
                                                data-numeric
                                                className="mt-1 font-mono text-[18px] font-semibold text-foreground tabular-nums"
                                            >
                                                {formatNumber(
                                                    abj?.housesInspected ?? 0,
                                                )}
                                            </dd>
                                        </div>
                                    </dl>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* SECTION 3 — ALUR 3 PILAR PENGENDALIAN DBD */}
                <section
                    id="alur"
                    className="scroll-mt-20 border-b border-[var(--border)] bg-[var(--surface)]"
                >
                    <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
                        <div className="max-w-2xl">
                            <p className="font-mono text-[11px] font-semibold tracking-[0.1em] text-[var(--accent)] uppercase">
                                02 · Alur Kolaborasi 3 Pilar
                            </p>
                            <h2 className="mt-2 text-[24px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[30px]">
                                Tiga tahap respons dengan batas waktu terukur
                            </h2>
                            <p className="mt-2.5 text-[14.5px] leading-relaxed text-muted-foreground">
                                Setiap laporan klinis dari rumah sakit langsung
                                terhubung ke penyelidikan lapangan Puskesmas dan
                                verifikasi Dinas Kesehatan dalam satu rekam
                                jejak.
                            </p>
                        </div>

                        <ol className="mt-10 grid grid-cols-1 divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] md:grid-cols-3 md:divide-x md:divide-y-0">
                            {PILLARS.map((pillar) => (
                                <li
                                    key={pillar.num}
                                    className="flex flex-col justify-between bg-[var(--surface)] p-6"
                                >
                                    <div>
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono text-[12px] font-semibold text-[var(--accent)] tabular-nums">
                                                TAHAP {pillar.num}
                                            </span>
                                            <span className="rounded-full border border-[var(--border)] bg-[var(--raised)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                                                {pillar.sla}
                                            </span>
                                        </div>

                                        <p className="mt-4 text-[12.5px] font-medium text-muted-foreground">
                                            {pillar.role}
                                        </p>
                                        <h3 className="mt-1 text-[18px] leading-snug font-semibold tracking-[-0.015em] text-foreground">
                                            {pillar.title}
                                        </h3>
                                        <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
                                            {pillar.desc}
                                        </p>

                                        <ul className="mt-5 space-y-2 border-t border-[var(--rule)] pt-4">
                                            {pillar.deliverables.map((item) => (
                                                <li
                                                    key={item}
                                                    className="flex items-start gap-2 text-[13px] leading-snug text-foreground/90"
                                                >
                                                    <CheckCircle2
                                                        className="mt-0.5 size-3.5 shrink-0 text-[var(--accent)]"
                                                        aria-hidden
                                                    />
                                                    <span>{item}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>

                                    <p className="mt-6 flex items-center gap-1.5 border-t border-[var(--rule)] pt-3.5 text-[12px] font-medium text-muted-foreground">
                                        <ArrowRight
                                            className="size-3.5 shrink-0 text-[var(--accent)]"
                                            aria-hidden
                                        />
                                        <span>{pillar.handoff}</span>
                                    </p>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                {/* SECTION 4 — EDUKASI 3M PLUS & TANDA BAHAYA KLINIS */}
                <section
                    id="edukasi"
                    className="scroll-mt-20 border-b border-[var(--border)] bg-[var(--ground)]"
                >
                    <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
                        <div className="max-w-2xl">
                            <p className="font-mono text-[11px] font-semibold tracking-[0.1em] text-[var(--accent)] uppercase">
                                03 · Pencegahan &amp; Kewaspadaan Dini
                            </p>
                            <h2 className="mt-2 text-[24px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[30px]">
                                Langkah 3M Plus dan tanda bahaya klinis
                            </h2>
                            <p className="mt-2.5 text-[14.5px] leading-relaxed text-muted-foreground">
                                Pemutusan siklus nyamuk{' '}
                                <em className="italic">Aedes aegypti</em> di
                                lingkungan rumah serta gejala klinis yang wajib
                                segera dirujuk ke IGD.
                            </p>
                        </div>

                        <div className="mt-10 grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
                            {/* 3M Plus 2x2 Hairline Grid */}
                            <div className="grid grid-cols-1 divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] sm:grid-cols-2 sm:divide-x lg:col-span-7">
                                {PREVENTION_3M.map((step) => (
                                    <div key={step.id} className="p-5 sm:p-6">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono text-[11.5px] font-semibold text-[var(--accent)] tabular-nums">
                                                {step.num}
                                            </span>
                                            <span className="font-mono text-[11px] text-muted-foreground">
                                                {step.cadence}
                                            </span>
                                        </div>
                                        <h3 className="mt-2 text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                                            {step.title}
                                        </h3>
                                        <p className="mt-1 text-[12.5px] font-medium text-muted-foreground">
                                            Fokus: {step.focusArea}
                                        </p>
                                        <ul className="mt-3.5 space-y-2 border-t border-[var(--rule)] pt-3.5">
                                            {step.points.map((pt) => (
                                                <li
                                                    key={pt}
                                                    className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/90"
                                                >
                                                    <ShieldCheck
                                                        className="mt-0.5 size-3.5 shrink-0 text-[var(--accent)]"
                                                        aria-hidden
                                                    />
                                                    <span>{pt}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}
                            </div>

                            {/* Clinical Warning Signs Panel */}
                            <aside className="rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--surface)] p-6 lg:col-span-5">
                                <div className="flex items-start gap-3">
                                    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--pill-negative-bg)] text-[var(--negative)]">
                                        <AlertTriangle
                                            className="size-4.5"
                                            aria-hidden
                                        />
                                    </span>
                                    <div>
                                        <p className="font-mono text-[11px] font-semibold tracking-[0.08em] text-[var(--negative)] uppercase">
                                            Segera ke IGD
                                        </p>
                                        <h3 className="mt-0.5 text-[18px] leading-snug font-semibold text-foreground">
                                            Tanda bahaya klinis DBD
                                        </h3>
                                    </div>
                                </div>

                                <p className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground">
                                    Demam yang mendadak turun pada hari ke-3
                                    hingga ke-6 bukan berarti sembuh. Segera
                                    bawa pasien ke fasilitas gawat darurat bila
                                    muncul salah satu tanda berikut:
                                </p>

                                <ul className="mt-5 space-y-2.5">
                                    {WARNING_SIGNS.map((sign) => (
                                        <li
                                            key={sign}
                                            className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--pill-negative-border)]/70 bg-[var(--pill-negative-bg)]/55 px-3.5 py-2.5 text-[13.5px] font-medium text-[var(--pill-negative-ink)]"
                                        >
                                            <span
                                                aria-hidden
                                                className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--negative)]"
                                            />
                                            <span>{sign}</span>
                                        </li>
                                    ))}
                                </ul>

                                <div className="mt-5 border-t border-[var(--rule)] pt-4">
                                    <a
                                        href={hotlineHref}
                                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--negative)] px-4 text-[13.5px] font-medium text-white transition-opacity duration-150 hover:opacity-92"
                                    >
                                        <PhoneCall
                                            className="size-4"
                                            aria-hidden
                                        />
                                        Hubungi Darurat {hotline}
                                    </a>
                                </div>
                            </aside>
                        </div>
                    </div>
                </section>

                {/* SECTION 5 — LAYANAN DARURAT 119 */}
                <section
                    id="darurat"
                    className="scroll-mt-20 border-b border-[var(--border)] bg-[var(--surface)]"
                >
                    <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
                        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
                            <div className="lg:col-span-7">
                                <p className="font-mono text-[11px] font-semibold tracking-[0.1em] text-[var(--negative)] uppercase">
                                    04 · Layanan Gawat Darurat 24 Jam
                                </p>
                                <h2 className="mt-2 text-[24px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[28px]">
                                    Kontak darurat &amp; persiapan rujukan cepat
                                </h2>
                                <p className="mt-2 max-w-[56ch] text-[14px] leading-relaxed text-muted-foreground">
                                    Sebelum menghubungi layanan darurat atau
                                    menuju IGD terdekat, siapkan tiga informasi
                                    singkat ini agar penanganan lebih cepat:
                                </p>

                                <ol className="mt-5 space-y-2.5">
                                    {EMERGENCY_PREP.map((item, idx) => (
                                        <li
                                            key={item}
                                            className="flex items-start gap-3 text-[13.5px] leading-relaxed text-foreground/90"
                                        >
                                            <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--raised)] font-mono text-[11px] font-semibold text-foreground tabular-nums">
                                                {idx + 1}
                                            </span>
                                            <span>{item}</span>
                                        </li>
                                    ))}
                                </ol>
                            </div>

                            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-6 lg:col-span-5">
                                <p className="text-[12.5px] font-medium text-muted-foreground">
                                    Kanal darurat medis resmi
                                </p>
                                <p
                                    data-numeric
                                    className="mt-1 font-mono text-[32px] leading-tight font-semibold tracking-[-0.02em] text-foreground tabular-nums"
                                >
                                    {hotline}
                                </p>
                                <p className="mt-1 text-[13px] text-muted-foreground">
                                    {institutionName} · Siaga rujukan &amp;
                                    ambulans 24 jam
                                </p>

                                <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                                    <a
                                        href={hotlineHref}
                                        className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--negative)] px-4 text-[13.5px] font-medium text-white transition-opacity duration-150 hover:opacity-92"
                                    >
                                        <PhoneCall
                                            className="size-4"
                                            aria-hidden
                                        />
                                        Panggil {hotline}
                                    </a>
                                    {branding.supportEmail ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                window.location.href = `mailto:${branding.supportEmail}`;
                                            }}
                                            className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-4 text-[13.5px] font-medium text-foreground transition-colors duration-150 hover:bg-[var(--raised)]"
                                        >
                                            <Mail
                                                className="size-4 text-muted-foreground"
                                                aria-hidden
                                            />
                                            Email Posko
                                        </button>
                                    ) : null}
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            {/* Institutional Footer */}
            <footer className="bg-[var(--ground)]">
                <div className="mx-auto flex max-w-[1280px] flex-col justify-between gap-6 px-4 py-8 sm:px-6 md:flex-row md:items-center lg:px-8">
                    <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-3">
                            {showLogo && branding.logoUrl ? (
                                <span className="flex h-10 w-auto min-w-10 max-w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-white p-1 shadow-2xs">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={branding.logoUrl}
                                        alt={title}
                                        loading="lazy"
                                        decoding="async"
                                        className="block h-auto max-h-full w-auto max-w-full object-contain"
                                    />
                                </span>
                            ) : null}
                            {branding.logoUrl !== '/logo-p2-cirebon.png' ? (
                                <span className="flex h-10 w-auto min-w-10 max-w-[82px] shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-white px-1.5 py-1 shadow-2xs">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src="/logo-p2-cirebon.png"
                                        alt={`${institutionName} — Logo P2`}
                                        loading="lazy"
                                        decoding="async"
                                        className="block h-auto max-h-full w-auto max-w-full object-contain"
                                    />
                                </span>
                            ) : null}
                            <p className="text-[13.5px] font-semibold text-foreground">
                                {title} · {institutionName}
                            </p>
                        </div>
                        <p className="max-w-[62ch] text-[12px] leading-relaxed text-muted-foreground">
                            Koordinat publik dianonimkan ke tingkat kelurahan.
                            Seluruh identitas pasien terenkripsi dan hanya dapat
                            diakses petugas faskes serta Dinas Kesehatan
                            berwenang.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] font-medium text-muted-foreground">
                        <a href="#sebaran" className="hover:text-foreground">
                            Sebaran
                        </a>
                        <a href="#alur" className="hover:text-foreground">
                            Alur 3 Pilar
                        </a>
                        <a href="#edukasi" className="hover:text-foreground">
                            Edukasi 3M+
                        </a>
                        <Link href="/masuk" className="hover:text-foreground">
                            Masuk Portal
                        </Link>
                        <Link href="/daftar" className="hover:text-foreground">
                            Daftar Faskes
                        </Link>
                    </div>
                </div>
            </footer>
        </div>
    );
}
