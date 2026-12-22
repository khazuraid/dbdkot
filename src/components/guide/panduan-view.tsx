'use client';

import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    BookOpen,
    Building2,
    Check,
    CheckCircle2,
    ChevronDown,
    Download,
    ExternalLink,
    FileText,
    Hospital,
    Lightbulb,
    Printer,
    Search,
    ShieldAlert,
    Stethoscope,
    X,
    ZoomIn,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { PortalBranding } from '@/lib/branding';
import {
    GUIDE_CHAPTERS,
    GUIDE_FAQS,
    GUIDE_GLOSSARY,
    type GuideChapter,
    type GuideImage,
    type GuideRoleFilter,
    PDF_PANDUAN_URL,
    ROLE_QUICK_START,
} from '@/lib/guide-content';
import { cn } from '@/lib/utils';

type Props = {
    branding: Pick<
        PortalBranding,
        'title' | 'tagline' | 'logoUrl' | 'institutionName'
    >;
    isAuthenticated: boolean;
    initialRole: GuideRoleFilter;
    userName?: string | null;
};

const ROLE_TABS: Array<{
    id: GuideRoleFilter;
    label: string;
    short: string;
    icon: typeof BookOpen;
}> = [
    { id: 'ALL', label: 'Semua Peran', short: 'Semua', icon: BookOpen },
    { id: 'RUMAH_SAKIT', label: 'Rumah Sakit', short: 'RS', icon: Hospital },
    {
        id: 'PUSKESMAS',
        label: 'Puskesmas',
        short: 'Puskesmas',
        icon: Stethoscope,
    },
    {
        id: 'DINKES',
        label: 'Dinas Kesehatan',
        short: 'Dinkes',
        icon: Building2,
    },
];

function chapterMatchesQuery(c: GuideChapter, q: string): boolean {
    if (!q) return true;
    const hay = [
        c.number,
        c.title,
        c.subtitle,
        c.siapa,
        c.lokasiMenu,
        c.intro,
        ...(c.steps ?? []).map((s) => `${s.title} ${s.desc}`),
        ...(c.fields ?? []).map(
            (f) => `${f.field} ${f.hint} ${f.example ?? ''}`,
        ),
        ...(c.callouts ?? []).map((cl) => `${cl.title} ${cl.points.join(' ')}`),
        ...(c.checklist ?? []),
    ]
        .join(' ')
        .toLowerCase();
    return hay.includes(q);
}

export function PanduanView({
    branding,
    isAuthenticated,
    initialRole,
    userName,
}: Props) {
    const [roleFilter, setRoleFilter] = useState<GuideRoleFilter>(initialRole);
    const [searchQuery, setSearchQuery] = useState('');
    const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>(
        {},
    );
    const [openFaqs, setOpenFaqs] = useState<Record<string, boolean>>({
        'faq-1': true,
        'faq-6': true,
    });
    const [zoomedImg, setZoomedImg] = useState<GuideImage | null>(null);

    const q = searchQuery.trim().toLowerCase();

    const visibleChapters = useMemo(
        () =>
            GUIDE_CHAPTERS.filter((c) => {
                const roleOk =
                    roleFilter === 'ALL' || c.roles.includes(roleFilter);
                return roleOk && chapterMatchesQuery(c, q);
            }),
        [roleFilter, q],
    );

    const visibleQuickStarts = useMemo(
        () =>
            roleFilter === 'ALL'
                ? ROLE_QUICK_START
                : ROLE_QUICK_START.filter((qs) => qs.role === roleFilter),
        [roleFilter],
    );

    const visibleGlossary = useMemo(() => {
        if (!q) return GUIDE_GLOSSARY;
        return GUIDE_GLOSSARY.filter((g) =>
            `${g.term} ${g.fullName} ${g.meaning}`.toLowerCase().includes(q),
        );
    }, [q]);

    const visibleFaqs = useMemo(
        () =>
            GUIDE_FAQS.filter((f) => {
                const roleOk =
                    roleFilter === 'ALL' || f.roles.includes(roleFilter);
                const textOk =
                    !q ||
                    `${f.question} ${f.cause} ${f.solution}`
                        .toLowerCase()
                        .includes(q);
                return roleOk && textOk;
            }),
        [roleFilter, q],
    );

    function toggleChecklist(key: string) {
        setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }));
    }

    function toggleFaq(id: string) {
        setOpenFaqs((prev) => ({ ...prev, [id]: !prev[id] }));
    }

    return (
        <div className="min-h-dvh bg-[var(--ground)] text-foreground">
            {/* Sticky Top Bar */}
            <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-sm print:hidden">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link
                            href={isAuthenticated ? '/dasbor' : '/'}
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-[var(--raised)]"
                        >
                            <ArrowLeft className="size-3.5" aria-hidden />
                            <span>
                                {isAuthenticated ? 'Dasbor' : 'Beranda'}
                            </span>
                        </Link>
                        <div className="flex min-w-0 items-center gap-2.5">
                            {branding.logoUrl ? (
                                <span className="hidden h-9 w-auto shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-white p-1 sm:flex">
                                    <Image
                                        src={branding.logoUrl}
                                        alt={branding.title}
                                        width={72}
                                        height={36}
                                        unoptimized
                                        className="h-7 w-auto object-contain"
                                    />
                                </span>
                            ) : null}
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-foreground">
                                    Panduan Pemula {branding.title}
                                </p>
                                <p className="truncate text-[11px] text-muted-foreground">
                                    {branding.institutionName}
                                    {userName ? ` · ${userName}` : ''}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <a
                            href={PDF_PANDUAN_URL}
                            download="Panduan_Resmi_Pengisian_VEKTORIS_DBD_Pemula.pdf"
                            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-ink)] shadow-2xs transition-opacity hover:opacity-90"
                        >
                            <Download className="size-3.5" aria-hidden />
                            <span>Unduh PDF</span>
                        </a>
                        <a
                            href={PDF_PANDUAN_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hidden h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-[var(--raised)] sm:inline-flex"
                        >
                            <ExternalLink className="size-3.5" aria-hidden />
                            <span>Buka PDF</span>
                        </a>
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="hidden h-9 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-foreground transition-colors hover:bg-[var(--raised)] md:inline-flex"
                        >
                            <Printer className="size-3.5" aria-hidden />
                            <span>Cetak</span>
                        </button>
                        {!isAuthenticated && (
                            <Link
                                href="/masuk"
                                className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent)] transition-colors hover:opacity-90"
                            >
                                <span>Masuk Aplikasi</span>
                                <ArrowRight className="size-3.5" aria-hidden />
                            </Link>
                        )}
                    </div>
                </div>
            </header>

            {/* Hero + Role Filter + Search */}
            <section className="border-b border-[var(--border)] bg-[var(--surface)]">
                <div className="mx-auto max-w-6xl space-y-5 px-4 py-7 sm:px-6">
                    <div className="space-y-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-semibold tracking-wide text-[var(--accent)] uppercase">
                            <BookOpen className="size-3.5" aria-hidden />
                            Panduan Resmi · Mudah untuk Pemula
                        </span>
                        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                            Tutorial Lengkap Pengisian Aplikasi {branding.title}
                        </h1>
                        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                            Pilih peran Anda di bawah ini agar panduan langsung
                            menampilkan langkah-langkah yang paling relevan:
                            dari login pertama, input pasien DBD (KDRS),
                            Penyelidikan Epidemiologi (PE), Fogging 2 siklus,
                            Survei ABJ, hingga cetak surat SRIKANDI dan Rekap
                            Format Dinas.
                        </p>
                    </div>

                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between print:hidden">
                        <div
                            role="tablist"
                            aria-label="Filter panduan berdasarkan peran petugas"
                            className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)] p-1"
                        >
                            {ROLE_TABS.map((tab) => {
                                const Icon = tab.icon;
                                const active = roleFilter === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setRoleFilter(tab.id)}
                                        className={cn(
                                            'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--radius-control)] px-3.5 text-xs font-medium transition-all active:scale-[0.98]',
                                            active
                                                ? 'bg-[var(--surface)] font-semibold text-foreground shadow-xs ring-1 ring-[var(--border)]'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        <Icon
                                            className={cn(
                                                'size-3.5',
                                                active
                                                    ? 'text-[var(--accent)]'
                                                    : 'opacity-70',
                                            )}
                                            aria-hidden
                                        />
                                        <span>{tab.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="relative w-full md:w-80">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                aria-hidden
                            />
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Cari topik: fogging, RW/RT, SRIKANDI..."
                                aria-label="Cari materi panduan"
                                className="h-10 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] pr-8 pl-9 text-sm text-foreground transition-colors outline-none placeholder:text-muted-foreground focus:border-[var(--accent)]"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Hapus pencarian"
                                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                                >
                                    <X className="size-4" />
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </section>

            {/* Quick Start Cards ("Mulai dari Sini") */}
            {!q && (
                <section className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
                    <div className="mb-3 flex items-center justify-between gap-2">
                        <h2 className="text-sm font-bold tracking-wide text-foreground uppercase">
                            Mulai dari Sini — 3 Langkah Pertama Pemula
                        </h2>
                        <span className="text-xs text-muted-foreground">
                            Klik tombol di kartu untuk langsung menuju halaman
                            terkait
                        </span>
                    </div>
                    <div
                        className={cn(
                            'grid gap-4',
                            visibleQuickStarts.length === 1
                                ? 'grid-cols-1'
                                : 'grid-cols-1 lg:grid-cols-3',
                        )}
                    >
                        {visibleQuickStarts.map((qs) => (
                            <div
                                key={qs.role}
                                className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--elev-soft)]"
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="text-base font-bold text-foreground">
                                            {qs.label}
                                        </h3>
                                        <span className="rounded-full border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                                            {qs.badge}
                                        </span>
                                    </div>
                                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                                        {qs.summary}
                                    </p>

                                    <ol className="mt-4 space-y-2.5">
                                        {qs.firstThreeSteps.map((s) => (
                                            <li
                                                key={s.step}
                                                className="flex items-start justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/70 p-2.5"
                                            >
                                                <div className="flex min-w-0 items-start gap-2.5">
                                                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[11px] font-bold text-[var(--accent-ink)]">
                                                        {s.step}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold text-foreground">
                                                            {s.title}
                                                        </p>
                                                        <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                                                            {s.detail}
                                                        </p>
                                                    </div>
                                                </div>
                                                <Link
                                                    href={s.href}
                                                    className="shrink-0 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)] print:hidden"
                                                >
                                                    {s.cta}
                                                </Link>
                                            </li>
                                        ))}
                                    </ol>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {/* Main 2-Column Content */}
            <main className="mx-auto flex max-w-6xl gap-8 px-4 py-7 sm:px-6">
                {/* Sticky Left TOC */}
                <aside className="hidden w-64 shrink-0 lg:block print:hidden">
                    <div className="sticky top-20 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--elev-soft)]">
                        <p className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                            Daftar Materi ({visibleChapters.length} Bab)
                        </p>
                        <nav
                            aria-label="Daftar bab panduan"
                            className="space-y-1"
                        >
                            {visibleChapters.map((c) => (
                                <a
                                    key={c.id}
                                    href={`#${c.id}`}
                                    className="block rounded-[var(--radius-control)] px-2.5 py-2 text-xs transition-colors hover:bg-[var(--raised)]"
                                >
                                    <span className="block font-mono text-[10px] font-bold text-[var(--accent)]">
                                        {c.number}
                                    </span>
                                    <span className="line-clamp-2 font-medium text-foreground">
                                        {c.title}
                                    </span>
                                </a>
                            ))}
                            <a
                                href="#kamus-istilah"
                                className="block rounded-[var(--radius-control)] px-2.5 py-2 text-xs font-medium text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground"
                            >
                                Kamus Istilah Pemula
                            </a>
                            <a
                                href="#faq-pemula"
                                className="block rounded-[var(--radius-control)] px-2.5 py-2 text-xs font-medium text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground"
                            >
                                Tanya Jawab (FAQ)
                            </a>
                        </nav>

                        <div className="border-t border-[var(--border)] pt-3">
                            <a
                                href={PDF_PANDUAN_URL}
                                download="Panduan_Resmi_Pengisian_VEKTORIS_DBD_Pemula.pdf"
                                className="flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)] transition-opacity hover:opacity-90"
                            >
                                <FileText className="size-3.5" aria-hidden />
                                <span>Simpan Versi PDF</span>
                            </a>
                        </div>
                    </div>
                </aside>

                {/* Chapters Column */}
                <div className="min-w-0 flex-1 space-y-6">
                    {visibleChapters.length === 0 &&
                        visibleGlossary.length === 0 &&
                        visibleFaqs.length === 0 && (
                            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
                                <p className="text-sm font-semibold text-foreground">
                                    Topik &ldquo;{searchQuery}&rdquo; tidak
                                    ditemukan.
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    Coba kata kunci lain seperti <b>KDRS</b>,{' '}
                                    <b>PE</b>, <b>Fogging</b>, <b>ABJ</b>, atau{' '}
                                    <b>Format Dinas</b>.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearchQuery('');
                                        setRoleFilter('ALL');
                                    }}
                                    className="mt-4 cursor-pointer rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)]"
                                >
                                    Tampilkan Semua Panduan
                                </button>
                            </div>
                        )}

                    {visibleChapters.map((chap) => (
                        <article
                            key={chap.id}
                            id={chap.id}
                            className="scroll-mt-24 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]"
                        >
                            {/* Chapter Header */}
                            <div className="border-b border-[var(--border)] bg-[var(--raised)] px-5 py-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[var(--accent-ink)]">
                                        {chap.number}
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {chap.roles.map((r) => (
                                            <span
                                                key={r}
                                                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground"
                                            >
                                                {r === 'RUMAH_SAKIT'
                                                    ? 'Rumah Sakit'
                                                    : r === 'PUSKESMAS'
                                                      ? 'Puskesmas'
                                                      : 'Dinas Kesehatan'}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                                <h2 className="mt-2 text-lg font-bold tracking-tight text-foreground sm:text-xl">
                                    {chap.title}
                                </h2>
                                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                                    {chap.subtitle}
                                </p>
                            </div>

                            <div className="space-y-5 p-5">
                                {/* Siapa / Kapan / Lokasi Menu strip */}
                                <div className="grid gap-2.5 rounded-[var(--radius-control)] border border-[var(--accent)]/25 bg-[var(--accent-soft)]/50 p-3.5 text-xs sm:grid-cols-3">
                                    <div>
                                        <p className="font-bold text-[var(--accent)] uppercase">
                                            Siapa yang Mengisi?
                                        </p>
                                        <p className="mt-0.5 font-medium text-foreground">
                                            {chap.siapa}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-bold text-[var(--accent)] uppercase">
                                            Kapan Diisi?
                                        </p>
                                        <p className="mt-0.5 font-medium text-foreground">
                                            {chap.kapan}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-bold text-[var(--accent)] uppercase">
                                            Lokasi Menu
                                        </p>
                                        <p className="mt-0.5 font-medium text-foreground">
                                            {chap.lokasiMenu}
                                        </p>
                                    </div>
                                </div>

                                <p className="text-sm leading-relaxed text-foreground/90">
                                    {chap.intro}
                                </p>

                                {/* Numbered Steps */}
                                {chap.steps && chap.steps.length > 0 && (
                                    <div className="space-y-2.5">
                                        <h3 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                                            Langkah demi Langkah
                                        </h3>
                                        <ol className="space-y-2">
                                            {chap.steps.map((s, idx) => (
                                                <li
                                                    key={s.title}
                                                    className="flex items-start gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/60 px-3.5 py-2.5"
                                                >
                                                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] font-mono text-xs font-bold text-[var(--accent-ink)]">
                                                        {idx + 1}
                                                    </span>
                                                    <div className="min-w-0 text-sm">
                                                        <p className="font-semibold text-foreground">
                                                            {s.title}
                                                        </p>
                                                        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                                                            {s.desc}
                                                        </p>
                                                    </div>
                                                </li>
                                            ))}
                                        </ol>
                                    </div>
                                )}

                                {/* Figures */}
                                {chap.images && chap.images.length > 0 && (
                                    <div className="space-y-4">
                                        {chap.images.map((img) => (
                                            <figure
                                                key={img.src}
                                                className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-2.5"
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setZoomedImg(img)
                                                    }
                                                    className="group relative block w-full cursor-zoom-in overflow-hidden rounded-[6px] bg-white"
                                                    title="Klik untuk memperbesar gambar"
                                                >
                                                    <Image
                                                        src={img.src}
                                                        alt={img.caption}
                                                        width={img.width}
                                                        height={img.height}
                                                        unoptimized
                                                        className="h-auto w-full object-contain"
                                                    />
                                                    <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-white opacity-90 transition-opacity group-hover:opacity-100 print:hidden">
                                                        <ZoomIn
                                                            className="size-3"
                                                            aria-hidden
                                                        />
                                                        Perbesar
                                                    </span>
                                                </button>
                                                <figcaption className="mt-2 text-center text-xs text-muted-foreground italic">
                                                    {img.caption}
                                                </figcaption>

                                                {img.markers &&
                                                    img.markers.length > 0 && (
                                                        <div className="mt-3 grid gap-2 border-t border-[var(--border)] pt-3 sm:grid-cols-2">
                                                            {img.markers.map(
                                                                (m) => (
                                                                    <div
                                                                        key={
                                                                            m.num
                                                                        }
                                                                        className="flex items-start gap-2 text-xs"
                                                                    >
                                                                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[11px] font-bold text-[var(--accent-ink)]">
                                                                            {
                                                                                m.num
                                                                            }
                                                                        </span>
                                                                        <div>
                                                                            <p className="font-semibold text-foreground">
                                                                                {
                                                                                    m.title
                                                                                }
                                                                            </p>
                                                                            <p className="text-muted-foreground">
                                                                                {
                                                                                    m.desc
                                                                                }
                                                                            </p>
                                                                        </div>
                                                                    </div>
                                                                ),
                                                            )}
                                                        </div>
                                                    )}
                                            </figure>
                                        ))}
                                    </div>
                                )}

                                {/* Field Table */}
                                {chap.fields && chap.fields.length > 0 && (
                                    <div className="space-y-2">
                                        <h3 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                                            Panduan Kolom Pengisian
                                        </h3>
                                        <div className="overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)]">
                                            <table className="w-full border-collapse text-left text-xs">
                                                <thead>
                                                    <tr className="border-b border-[var(--border)] bg-[var(--raised)] text-[11px] font-bold text-foreground uppercase">
                                                        <th className="px-3 py-2.5">
                                                            Nama Kolom
                                                        </th>
                                                        <th className="px-3 py-2.5 whitespace-nowrap">
                                                            Status
                                                        </th>
                                                        <th className="px-3 py-2.5">
                                                            Cara Mengisi &amp;
                                                            Contoh Benar
                                                        </th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {chap.fields.map(
                                                        (f, idx) => (
                                                            <tr
                                                                key={f.field}
                                                                className={cn(
                                                                    'border-b border-[var(--border)] last:border-b-0',
                                                                    idx % 2 ===
                                                                        1 &&
                                                                        'bg-[var(--ground)]/50',
                                                                )}
                                                            >
                                                                <td className="px-3 py-2.5 align-top font-semibold text-foreground">
                                                                    {f.field}
                                                                </td>
                                                                <td className="px-3 py-2.5 align-top whitespace-nowrap">
                                                                    <span
                                                                        className={cn(
                                                                            'inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold',
                                                                            f.required
                                                                                ? 'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                                                                : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground',
                                                                        )}
                                                                    >
                                                                        {f.required
                                                                            ? 'Wajib'
                                                                            : 'Opsional'}
                                                                    </span>
                                                                </td>
                                                                <td className="px-3 py-2.5 align-top text-muted-foreground">
                                                                    <p className="leading-relaxed text-foreground/90">
                                                                        {f.hint}
                                                                    </p>
                                                                    {f.example && (
                                                                        <p className="mt-1 font-mono text-[11px] text-[var(--accent)]">
                                                                            Contoh:{' '}
                                                                            {
                                                                                f.example
                                                                            }
                                                                        </p>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        ),
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* Callouts */}
                                {chap.callouts?.map((cl) => {
                                    const Icon =
                                        cl.kind === 'danger'
                                            ? ShieldAlert
                                            : cl.kind === 'warn'
                                              ? AlertTriangle
                                              : Lightbulb;
                                    return (
                                        <div
                                            key={cl.title}
                                            className={cn(
                                                'rounded-[var(--radius-control)] border border-l-4 p-3.5 text-xs',
                                                cl.kind === 'danger'
                                                    ? 'border-[var(--pill-negative-border)] border-l-[var(--negative)] bg-[var(--pill-negative-bg)]/60'
                                                    : cl.kind === 'warn'
                                                      ? 'border-[var(--pill-warning-border)] border-l-[var(--warning)] bg-[var(--pill-warning-bg)]/60'
                                                      : 'border-[var(--accent)]/30 border-l-[var(--accent)] bg-[var(--accent-soft)]/45',
                                            )}
                                        >
                                            <div className="flex items-center gap-2 font-bold text-foreground">
                                                <Icon
                                                    className="size-4 shrink-0"
                                                    aria-hidden
                                                />
                                                <span>{cl.title}</span>
                                            </div>
                                            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-foreground/90">
                                                {cl.points.map((pt) => (
                                                    <li key={pt}>{pt}</li>
                                                ))}
                                            </ul>
                                        </div>
                                    );
                                })}

                                {/* Interactive Checklist */}
                                {chap.checklist &&
                                    chap.checklist.length > 0 && (
                                        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-3.5">
                                            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent)] uppercase">
                                                <CheckCircle2
                                                    className="size-4"
                                                    aria-hidden
                                                />
                                                Checklist Sebelum Selesai
                                            </p>
                                            <ul className="mt-2.5 space-y-1.5">
                                                {chap.checklist.map(
                                                    (item, idx) => {
                                                        const key = `${chap.id}-ck-${idx}`;
                                                        const checked = Boolean(
                                                            checkedItems[key],
                                                        );
                                                        return (
                                                            <li key={key}>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        toggleChecklist(
                                                                            key,
                                                                        )
                                                                    }
                                                                    className="flex w-full cursor-pointer items-start gap-2.5 rounded px-1.5 py-1 text-left text-xs transition-colors hover:bg-[var(--surface)]"
                                                                >
                                                                    <span
                                                                        className={cn(
                                                                            'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border transition-colors',
                                                                            checked
                                                                                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                                                                                : 'border-[var(--border)] bg-[var(--surface)]',
                                                                        )}
                                                                    >
                                                                        {checked && (
                                                                            <Check className="size-3" />
                                                                        )}
                                                                    </span>
                                                                    <span
                                                                        className={cn(
                                                                            'leading-snug',
                                                                            checked
                                                                                ? 'text-muted-foreground line-through'
                                                                                : 'text-foreground',
                                                                        )}
                                                                    >
                                                                        {item}
                                                                    </span>
                                                                </button>
                                                            </li>
                                                        );
                                                    },
                                                )}
                                            </ul>
                                        </div>
                                    )}

                                {/* Direct CTA */}
                                {chap.cta && (
                                    <div className="flex justify-end pt-1 print:hidden">
                                        <Link
                                            href={chap.cta.href}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent)] transition-opacity hover:opacity-90"
                                        >
                                            <span>{chap.cta.label}</span>
                                            <ArrowRight
                                                className="size-3.5"
                                                aria-hidden
                                            />
                                        </Link>
                                    </div>
                                )}
                            </div>
                        </article>
                    ))}

                    {/* Kamus Istilah */}
                    {visibleGlossary.length > 0 && (
                        <section
                            id="kamus-istilah"
                            className="scroll-mt-24 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]"
                        >
                            <div className="border-b border-[var(--border)] bg-[var(--raised)] px-5 py-3.5">
                                <h2 className="text-base font-bold text-foreground">
                                    Kamus Istilah Penting untuk Pemula
                                </h2>
                                <p className="text-xs text-muted-foreground">
                                    Singkatan yang sering muncul di layar
                                    VEKTORIS beserta artinya.
                                </p>
                            </div>
                            <div className="grid gap-3 p-5 sm:grid-cols-2">
                                {visibleGlossary.map((g) => (
                                    <div
                                        key={g.term}
                                        className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)]/60 p-3 text-xs"
                                    >
                                        <p className="font-mono font-bold text-[var(--accent)]">
                                            {g.term}
                                        </p>
                                        <p className="mt-0.5 font-semibold text-foreground">
                                            {g.fullName}
                                        </p>
                                        <p className="mt-1 leading-relaxed text-muted-foreground">
                                            {g.meaning}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                    {/* FAQ Accordion */}
                    {visibleFaqs.length > 0 && (
                        <section
                            id="faq-pemula"
                            className="scroll-mt-24 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]"
                        >
                            <div className="border-b border-[var(--border)] bg-[var(--raised)] px-5 py-3.5">
                                <h2 className="text-base font-bold text-foreground">
                                    Tanya Jawab Kendala Pemula (FAQ)
                                </h2>
                                <p className="text-xs text-muted-foreground">
                                    Klik pertanyaan di bawah untuk melihat
                                    penyebab dan cara mengatasinya.
                                </p>
                            </div>
                            <div className="divide-y divide-[var(--border)]">
                                {visibleFaqs.map((faq) => {
                                    const isOpen = Boolean(openFaqs[faq.id]);
                                    return (
                                        <div key={faq.id} className="px-5 py-3">
                                            <button
                                                type="button"
                                                aria-expanded={isOpen}
                                                onClick={() =>
                                                    toggleFaq(faq.id)
                                                }
                                                className="flex w-full cursor-pointer items-center justify-between gap-3 py-1 text-left text-sm font-semibold text-foreground hover:text-[var(--accent)]"
                                            >
                                                <span>{faq.question}</span>
                                                <ChevronDown
                                                    className={cn(
                                                        'size-4 shrink-0 text-muted-foreground transition-transform',
                                                        isOpen && 'rotate-180',
                                                    )}
                                                    aria-hidden
                                                />
                                            </button>
                                            {isOpen && (
                                                <div className="mt-2 space-y-1.5 rounded-[var(--radius-control)] bg-[var(--ground)] p-3 text-xs leading-relaxed">
                                                    <p className="text-muted-foreground">
                                                        <strong className="text-foreground">
                                                            Penyebab:
                                                        </strong>{' '}
                                                        {faq.cause}
                                                    </p>
                                                    <p className="text-foreground">
                                                        <strong className="text-[var(--accent)]">
                                                            Solusi:
                                                        </strong>{' '}
                                                        {faq.solution}
                                                    </p>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    )}
                </div>
            </main>

            {/* Lightbox Modal for Zooming Screenshots */}
            {zoomedImg && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={zoomedImg.caption}
                    onClick={() => setZoomedImg(null)}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="relative max-h-[92vh] w-full max-w-5xl overflow-auto rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-2xl"
                    >
                        <div className="mb-2 flex items-center justify-between gap-3 px-1">
                            <p className="text-xs font-medium text-foreground">
                                {zoomedImg.caption}
                            </p>
                            <button
                                type="button"
                                onClick={() => setZoomedImg(null)}
                                aria-label="Tutup perbesaran gambar"
                                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] text-foreground hover:bg-[var(--raised)]"
                            >
                                <X className="size-4" />
                            </button>
                        </div>
                        <Image
                            src={zoomedImg.src}
                            alt={zoomedImg.caption}
                            width={zoomedImg.width}
                            height={zoomedImg.height}
                            unoptimized
                            className="h-auto w-full rounded border border-[var(--border)] bg-white"
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
