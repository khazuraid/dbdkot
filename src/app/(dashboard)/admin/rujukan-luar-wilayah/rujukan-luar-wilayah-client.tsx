'use client';

import {
    CheckCircle2,
    Copy,
    Edit3,
    KeyRound,
    Link2,
    Lock,
    MapPin,
    Phone,
    Plus,
    RefreshCw,
    Search,
    Send,
    ShieldCheck,
    Trash2,
    XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { WilayahCascadingSelect } from '@/components/geo/wilayah-cascading-select';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

type PillTone = 'positive' | 'warning' | 'negative' | 'neutral' | 'info';

const PILL_TONE_CLASS: Record<PillTone, string> = {
    positive:
        'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
    warning:
        'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
    negative:
        'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
    neutral:
        'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
    info: 'border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]',
};

function StatusPill({
    tone,
    children,
}: {
    tone: PillTone;
    children: React.ReactNode;
}) {
    return (
        <span
            className={cn(
                'inline-flex h-6 items-center rounded-full border px-2.5 text-[11.5px] font-medium whitespace-nowrap',
                PILL_TONE_CLASS[tone],
            )}
        >
            {children}
        </span>
    );
}
import type {
    CrossBorderProgramScope,
    CrossBorderReferralProgram,
    CrossBorderWaRecipientLog,
} from '@/lib/domain/cross-border-referral';
import { cn } from '@/lib/utils';
import {
    deleteCrossBorderContactAction,
    resendCrossBorderReferralAction,
    revokeCrossBorderReferralAction,
    saveCrossBorderContactAction,
    toggleCrossBorderContactAction,
} from './actions';

export type SerializedContact = {
    id: string;
    targetCity: string;
    targetCityNorm: string;
    institutionName: string;
    picName: string | null;
    whatsappPhone: string;
    programScope: CrossBorderProgramScope;
    isActive: boolean;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
};

export type SerializedReferral = {
    id: string;
    program: CrossBorderReferralProgram;
    reportId: string;
    reportNumber: string;
    targetCity: string;
    dispositionNotes: string | null;
    verifiedByName: string | null;
    verifiedAt: string | null;
    tokenPrefix: string;
    failedPinAttempts: number;
    pinLockedUntil: string | null;
    expiresAt: string;
    revokedAt: string | null;
    viewCount: number;
    downloadCount: number;
    lastAccessedAt: string | null;
    acknowledgedAt: string | null;
    acknowledgedByName: string | null;
    acknowledgedInstitution: string | null;
    acknowledgedNote: string | null;
    waStatus: string;
    waRecipients: CrossBorderWaRecipientLog[];
    waLastSentAt: string | null;
    createdAt: string;
};

export type SerializedUnreferred = {
    program: CrossBorderReferralProgram;
    reportId: string;
    reportNumber: string;
    targetCity: string;
    dispositionNotes: string | null;
    updatedAt: string;
};

const SCOPE_LABELS: Record<CrossBorderProgramScope, string> = {
    ALL: 'Semua Program',
    DBD: 'DBD',
    GHPR: 'GHPR (Rabies)',
    PAGHBTB: 'PAGHBTB',
    LEPTO: 'Leptospirosis',
};

function formatDateTime(iso: string | null): string {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '-';
    return `${new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(d)} WIB`;
}

function getWaBadge(status: string): {
    label: string;
    tone: 'positive' | 'warning' | 'negative' | 'neutral';
} {
    switch (status) {
        case 'SENT_WITH_PDF':
            return { label: 'WA + PDF Terkirim', tone: 'positive' };
        case 'SENT_TEXT_ONLY':
            return { label: 'WA Teks Terkirim', tone: 'warning' };
        case 'NO_CONTACT':
            return { label: 'Belum Ada Kontak', tone: 'warning' };
        case 'FAILED':
            return { label: 'Gagal Kirim WA', tone: 'negative' };
        default:
            return { label: status, tone: 'neutral' };
    }
}

function getTokenStatus(
    r: SerializedReferral,
    nowMs: number,
): {
    label: string;
    tone: 'positive' | 'warning' | 'negative' | 'neutral' | 'info';
} {
    if (r.acknowledgedAt) return { label: 'Diterima Dinkes', tone: 'positive' };
    if (r.revokedAt) return { label: 'Dicabut', tone: 'neutral' };
    if (r.pinLockedUntil && new Date(r.pinLockedUntil).getTime() > nowMs) {
        return { label: 'Terkunci 15 mnt', tone: 'negative' };
    }
    const expMs = new Date(r.expiresAt).getTime();
    if (expMs <= nowMs) return { label: 'Kedaluwarsa', tone: 'neutral' };
    const hoursLeft = Math.max(
        1,
        Math.ceil((expMs - nowMs) / (60 * 60 * 1000)),
    );
    return { label: `Aktif · sisa ${hoursLeft} jam`, tone: 'info' };
}

export function RujukanLuarWilayahClient({
    serverNowMs,
    contacts,
    referrals,
    unreferredArchivedCases,
}: {
    serverNowMs: number;
    contacts: SerializedContact[];
    referrals: SerializedReferral[];
    unreferredArchivedCases: SerializedUnreferred[];
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [activeTab, setActiveTab] = useState<'contacts' | 'referrals'>(
        'contacts',
    );
    const [search, setSearch] = useState('');
    const [programFilter, setProgramFilter] = useState<string>('ALL');

    // Contact form dialog
    const [contactOpen, setContactOpen] = useState(false);
    const [contactFormKey, setContactFormKey] = useState(0);
    const [manualCityFallback, setManualCityFallback] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [targetCity, setTargetCity] = useState('');
    const [institutionName, setInstitutionName] = useState('');
    const [picName, setPicName] = useState('');
    const [whatsappPhone, setWhatsappPhone] = useState('');
    const [programScope, setProgramScope] =
        useState<CrossBorderProgramScope>('ALL');
    const [notes, setNotes] = useState('');

    // Resend / generate dialog
    const [sendTarget, setSendTarget] = useState<{
        program: CrossBorderReferralProgram;
        reportId: string;
        reportNumber: string;
        targetCity: string;
    } | null>(null);
    const [extraPhone, setExtraPhone] = useState('');

    // One-time token + PIN display dialog
    const [issuedSecret, setIssuedSecret] = useState<{
        reportNumber: string;
        targetCity: string;
        publicUrl: string;
        pin: string;
        expiresAt: string;
        waStatus: string;
        sentCount: number;
        pdfSentCount: number;
    } | null>(null);

    const kpis = useMemo(() => {
        const activeContacts = contacts.filter((c) => c.isActive).length;
        const sentWa = referrals.filter(
            (r) =>
                r.waStatus === 'SENT_WITH_PDF' ||
                r.waStatus === 'SENT_TEXT_ONLY',
        ).length;
        const activeTokens = referrals.filter(
            (r) =>
                !r.revokedAt && new Date(r.expiresAt).getTime() > serverNowMs,
        ).length;
        const ackCount = referrals.filter((r) => Boolean(r.acknowledgedAt)).length;
        return { activeContacts, sentWa, activeTokens, ackCount };
    }, [contacts, referrals, serverNowMs]);

    const filteredContacts = useMemo(() => {
        const q = search.trim().toLowerCase();
        return contacts.filter((c) => {
            if (programFilter !== 'ALL' && c.programScope !== 'ALL' && c.programScope !== programFilter) {
                return false;
            }
            if (!q) return true;
            return (
                c.targetCity.toLowerCase().includes(q) ||
                c.institutionName.toLowerCase().includes(q) ||
                (c.picName ?? '').toLowerCase().includes(q) ||
                c.whatsappPhone.toLowerCase().includes(q)
            );
        });
    }, [contacts, search, programFilter]);

    const filteredReferrals = useMemo(() => {
        const q = search.trim().toLowerCase();
        return referrals.filter((r) => {
            if (programFilter !== 'ALL' && r.program !== programFilter) {
                return false;
            }
            if (!q) return true;
            return (
                r.reportNumber.toLowerCase().includes(q) ||
                r.targetCity.toLowerCase().includes(q) ||
                (r.verifiedByName ?? '').toLowerCase().includes(q)
            );
        });
    }, [referrals, search, programFilter]);

    function openCreateContact() {
        setEditingId(null);
        setTargetCity('');
        setInstitutionName('');
        setPicName('');
        setWhatsappPhone('');
        setProgramScope('ALL');
        setNotes('');
        setManualCityFallback(false);
        setContactFormKey((k) => k + 1);
        setContactOpen(true);
    }

    function openEditContact(c: SerializedContact) {
        setEditingId(c.id);
        setTargetCity(c.targetCity);
        setInstitutionName(c.institutionName);
        setPicName(c.picName ?? '');
        setWhatsappPhone(c.whatsappPhone);
        setProgramScope(c.programScope);
        setNotes(c.notes ?? '');
        setManualCityFallback(false);
        setContactFormKey((k) => k + 1);
        setContactOpen(true);
    }

    function submitContact() {
        if (!targetCity.trim()) {
            toast.error(
                'Pilih Provinsi dan Kabupaten / Kota tujuan terlebih dahulu.',
            );
            return;
        }
        startTransition(async () => {
            const res = await saveCrossBorderContactAction({
                id: editingId ?? undefined,
                targetCity,
                institutionName,
                picName: picName || null,
                whatsappPhone,
                programScope,
                isActive: true,
                notes: notes || null,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(
                editingId
                    ? 'Kontak WA luar wilayah diperbarui.'
                    : 'Kontak WA luar wilayah ditambahkan.',
            );
            setContactOpen(false);
            router.refresh();
        });
    }

    function handleToggle(c: SerializedContact) {
        startTransition(async () => {
            const res = await toggleCrossBorderContactAction(c.id, !c.isActive);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(
                c.isActive ? 'Kontak dinonaktifkan.' : 'Kontak diaktifkan.',
            );
            router.refresh();
        });
    }

    function handleDelete(c: SerializedContact) {
        startTransition(async () => {
            const res = await deleteCrossBorderContactAction(c.id);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success('Kontak WA luar wilayah dihapus.');
            router.refresh();
        });
    }

    function handleSendOrResend() {
        if (!sendTarget) return;
        const extras = extraPhone
            .split(/[,;\n]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        startTransition(async () => {
            const res = await resendCrossBorderReferralAction({
                program: sendTarget.program,
                reportId: sendTarget.reportId,
                extraPhones: extras,
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setSendTarget(null);
            setExtraPhone('');
            setIssuedSecret({
                reportNumber: res.summary.reportNumber,
                targetCity: res.summary.targetCity,
                publicUrl: res.summary.publicUrl,
                pin: res.summary.pin,
                expiresAt: res.summary.expiresAt,
                waStatus: res.summary.waStatus,
                sentCount: res.summary.sentCount,
                pdfSentCount: res.summary.pdfSentCount,
            });
            toast.success(
                res.summary.waStatus === 'SENT_WITH_PDF'
                    ? `WA + PDF berhasil dikirim ke ${res.summary.pdfSentCount} nomor tujuan.`
                    : res.summary.waStatus === 'SENT_TEXT_ONLY'
                      ? `Pesan WA + link/PIN terkirim ke ${res.summary.sentCount} nomor (PDF fallback ke tautan).`
                      : res.summary.waStatus === 'NO_CONTACT'
                        ? 'Token & PIN dibuat. Belum ada kontak WA cocok — silakan salin manual atau tambah kontak.'
                        : 'Token dibuat, namun pengiriman WA gagal. Salin tautan & PIN untuk dikirim manual.',
            );
            router.refresh();
        });
    }

    function handleRevoke(r: SerializedReferral) {
        startTransition(async () => {
            const res = await revokeCrossBorderReferralAction(r.id);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(`Tautan rujukan ${r.reportNumber} telah dicabut.`);
            router.refresh();
        });
    }

    async function copyText(label: string, value: string) {
        try {
            await navigator.clipboard.writeText(value);
            toast.success(`${label} disalin ke clipboard.`);
        } catch {
            toast.error(`Gagal menyalin ${label}.`);
        }
    }

    return (
        <div className="space-y-5">
            {/* Compact KPI Strip */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                    <p className="text-[12px] font-medium text-muted-foreground">
                        Kontak WA Aktif
                    </p>
                    <p
                        data-numeric
                        className="mt-1.5 font-mono text-[26px] leading-none font-semibold text-foreground tabular-nums"
                    >
                        {kpis.activeContacts}
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                    <p className="text-[12px] font-medium text-muted-foreground">
                        Rujukan Terkirim WA
                    </p>
                    <p
                        data-numeric
                        className="mt-1.5 font-mono text-[26px] leading-none font-semibold text-foreground tabular-nums"
                    >
                        {kpis.sentWa}
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                    <p className="text-[12px] font-medium text-muted-foreground">
                        Tautan Aktif (3 Hari)
                    </p>
                    <p
                        data-numeric
                        className="mt-1.5 font-mono text-[26px] leading-none font-semibold text-foreground tabular-nums"
                    >
                        {kpis.activeTokens}
                    </p>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                    <p className="text-[12px] font-medium text-muted-foreground">
                        Dikonfirmasi Diterima
                    </p>
                    <p
                        data-numeric
                        className="mt-1.5 font-mono text-[26px] leading-none font-semibold text-foreground tabular-nums"
                    >
                        {kpis.ackCount}
                    </p>
                </div>
            </div>

            {/* Unified Ledger Panel */}
            <Panel>
                <div className="flex flex-col gap-3 border-b border-[var(--border)] px-4 pt-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <div
                        role="tablist"
                        aria-label="Tab manajemen rujukan luar wilayah"
                        className="flex items-center gap-5 overflow-x-auto"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'contacts'}
                            onClick={() => setActiveTab('contacts')}
                            className={cn(
                                'shrink-0 cursor-pointer border-b-2 pb-3 text-[13.5px] font-medium transition-colors',
                                activeTab === 'contacts'
                                    ? 'border-[var(--accent)] text-foreground'
                                    : 'border-transparent text-muted-foreground hover:text-foreground',
                            )}
                        >
                            Direktori Kontak WA ({contacts.length})
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'referrals'}
                            onClick={() => setActiveTab('referrals')}
                            className={cn(
                                'shrink-0 cursor-pointer border-b-2 pb-3 text-[13.5px] font-medium transition-colors',
                                activeTab === 'referrals'
                                    ? 'border-[var(--accent)] text-foreground'
                                    : 'border-transparent text-muted-foreground hover:text-foreground',
                            )}
                        >
                            Pantauan Rujukan &amp; Token ({referrals.length})
                        </button>
                    </div>

                    {activeTab === 'contacts' && (
                        <div className="pb-2.5 sm:pb-3">
                            <Button size="sm" onClick={openCreateContact}>
                                <Plus className="size-4" aria-hidden />
                                Tambah Kontak Luar Wilayah
                            </Button>
                        </div>
                    )}
                </div>

                {/* Filter Toolbar */}
                <div className="flex flex-col gap-2.5 border-b border-[var(--rule)] bg-[var(--ground)]/60 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                    <div className="relative flex-1">
                        <Search
                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                            aria-hidden
                        />
                        <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={
                                activeTab === 'contacts'
                                    ? 'Cari kab/kota, nama Dinkes, PIC, atau nomor WA...'
                                    : 'Cari nomor laporan, kab/kota tujuan, atau verifikator...'
                            }
                            className="bg-[var(--surface)] pl-9"
                        />
                    </div>
                    <Select
                        value={programFilter}
                        onValueChange={setProgramFilter}
                    >
                        <SelectTrigger className="w-full bg-[var(--surface)] sm:w-[190px]">
                            <SelectValue placeholder="Filter Program" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="ALL">Semua Program</SelectItem>
                            <SelectItem value="DBD">DBD</SelectItem>
                            <SelectItem value="GHPR">GHPR (Rabies)</SelectItem>
                            <SelectItem value="PAGHBTB">PAGHBTB</SelectItem>
                            <SelectItem value="LEPTO">Leptospirosis</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                {activeTab === 'contacts' ? (
                    <div className="overflow-x-auto">
                        {filteredContacts.length === 0 ? (
                            <div className="px-6 py-12 text-center">
                                <Phone
                                    className="mx-auto size-8 text-muted-foreground/60"
                                    aria-hidden
                                />
                                <p className="mt-3 text-[14px] font-medium text-foreground">
                                    Belum ada kontak WA luar wilayah yang sesuai
                                </p>
                                <p className="mx-auto mt-1 max-w-[48ch] text-[13px] text-muted-foreground">
                                    Tambahkan nomor WhatsApp Dinkes Kabupaten/Kota
                                    tujuan (contoh: Kabupaten Cirebon, Kabupaten
                                    Indramayu, Kabupaten Majalengka) agar rujukan
                                    otomatis terkirim saat kasus diverifikasi
                                    Dinkes.
                                </p>
                                <Button
                                    size="sm"
                                    className="mt-4"
                                    onClick={openCreateContact}
                                >
                                    <Plus className="size-4" aria-hidden />
                                    Tambah Kontak Pertama
                                </Button>
                            </div>
                        ) : (
                            <table className="ledger">
                                <thead>
                                    <tr>
                                        <th>Kabupaten / Kota</th>
                                        <th>Instansi &amp; PIC</th>
                                        <th>No. WhatsApp</th>
                                        <th>Cakupan Program</th>
                                        <th>Status</th>
                                        <th className="text-right">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredContacts.map((c) => (
                                        <tr key={c.id}>
                                            <td className="font-medium text-foreground">
                                                {c.targetCity}
                                            </td>
                                            <td>
                                                <p className="font-medium text-foreground">
                                                    {c.institutionName}
                                                </p>
                                                {c.picName ? (
                                                    <p className="text-[12px] text-muted-foreground">
                                                        PIC: {c.picName}
                                                    </p>
                                                ) : null}
                                            </td>
                                            <td className="font-mono text-[13px] tabular-nums">
                                                {c.whatsappPhone}
                                            </td>
                                            <td>
                                                <StatusPill tone="info">
                                                    {SCOPE_LABELS[
                                                        c.programScope
                                                    ] ?? c.programScope}
                                                </StatusPill>
                                            </td>
                                            <td>
                                                <StatusPill
                                                    tone={
                                                        c.isActive
                                                            ? 'positive'
                                                            : 'neutral'
                                                    }
                                                >
                                                    {c.isActive
                                                        ? 'Aktif'
                                                        : 'Nonaktif'}
                                                </StatusPill>
                                            </td>
                                            <td className="text-right">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={pending}
                                                        onClick={() =>
                                                            openEditContact(c)
                                                        }
                                                    >
                                                        <Edit3
                                                            className="size-3.5"
                                                            aria-hidden
                                                        />
                                                        Ubah
                                                    </Button>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={pending}
                                                        onClick={() =>
                                                            handleToggle(c)
                                                        }
                                                    >
                                                        {c.isActive
                                                            ? 'Nonaktifkan'
                                                            : 'Aktifkan'}
                                                    </Button>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={pending}
                                                        onClick={() =>
                                                            handleDelete(c)
                                                        }
                                                        aria-label={`Hapus kontak ${c.institutionName}`}
                                                    >
                                                        <Trash2
                                                            className="size-3.5 text-[var(--negative)]"
                                                            aria-hidden
                                                        />
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                ) : (
                    <div className="divide-y divide-[var(--border)]">
                        {unreferredArchivedCases.length > 0 && (
                            <div className="bg-[var(--pill-warning-bg)]/45 p-4 sm:p-5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <p className="text-[13px] font-semibold text-[var(--pill-warning-ink)]">
                                            {unreferredArchivedCases.length}{' '}
                                            kasus terverifikasi Dinkes belum
                                            memiliki tautan rujukan WA
                                        </p>
                                        <p className="text-[12px] text-muted-foreground">
                                            Buat token terenkripsi (3 hari) +
                                            PIN 6 digit dan kirim PDF ke Dinkes
                                            daerah tujuan.
                                        </p>
                                    </div>
                                </div>
                                <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
                                    {unreferredArchivedCases
                                        .slice(0, 8)
                                        .map((u) => (
                                            <div
                                                key={`${u.program}:${u.reportId}`}
                                                className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--pill-warning-border)] bg-[var(--surface)] px-3.5 py-2.5"
                                            >
                                                <div className="min-w-0">
                                                    <p className="truncate font-mono text-[12.5px] font-semibold text-foreground">
                                                        [{u.program}]{' '}
                                                        {u.reportNumber}
                                                    </p>
                                                    <p className="truncate text-[12px] text-muted-foreground">
                                                        Tujuan: {u.targetCity}
                                                    </p>
                                                </div>
                                                <Button
                                                    size="sm"
                                                    disabled={pending}
                                                    onClick={() => {
                                                        setExtraPhone('');
                                                        setSendTarget({
                                                            program: u.program,
                                                            reportId:
                                                                u.reportId,
                                                            reportNumber:
                                                                u.reportNumber,
                                                            targetCity:
                                                                u.targetCity,
                                                        });
                                                    }}
                                                >
                                                    <Send
                                                        className="size-3.5"
                                                        aria-hidden
                                                    />
                                                    Kirim WA
                                                </Button>
                                            </div>
                                        ))}
                                </div>
                            </div>
                        )}

                        <div className="overflow-x-auto">
                            {filteredReferrals.length === 0 ? (
                                <div className="px-6 py-12 text-center">
                                    <Link2
                                        className="mx-auto size-8 text-muted-foreground/60"
                                        aria-hidden
                                    />
                                    <p className="mt-3 text-[14px] font-medium text-foreground">
                                        Belum ada riwayat rujukan luar wilayah
                                    </p>
                                    <p className="mt-1 text-[13px] text-muted-foreground">
                                        Rujukan otomatis dibuat saat Dinkes
                                        memverifikasi &amp; meneruskan kasus
                                        luar wilayah dari DBD, GHPR, PAGHBTB,
                                        atau Leptospirosis.
                                    </p>
                                </div>
                            ) : (
                                <table className="ledger">
                                    <thead>
                                        <tr>
                                            <th>Laporan &amp; Tujuan</th>
                                            <th>Verifikator Dinkes</th>
                                            <th>Status WA</th>
                                            <th>Tautan Token (3 Hari)</th>
                                            <th className="num">
                                                Lihat / Unduh
                                            </th>
                                            <th className="text-right">Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredReferrals.map((r) => {
                                            const waBadge = getWaBadge(
                                                r.waStatus,
                                            );
                                            const tokenBadge = getTokenStatus(
                                                r,
                                                serverNowMs,
                                            );
                                            const isRevoked = Boolean(
                                                r.revokedAt,
                                            );
                                            return (
                                                <tr key={r.id}>
                                                    <td>
                                                        <p className="font-mono text-[12.5px] font-semibold text-foreground">
                                                            [{r.program}]{' '}
                                                            {r.reportNumber}
                                                        </p>
                                                        <p className="text-[12px] text-muted-foreground">
                                                            {r.targetCity} ·
                                                            Token{' '}
                                                            <span className="font-mono">
                                                                {r.tokenPrefix}…
                                                            </span>
                                                        </p>
                                                    </td>
                                                    <td>
                                                        <p className="inline-flex items-center gap-1 text-[12.5px] font-medium text-foreground">
                                                            <ShieldCheck
                                                                className="size-3.5 text-[var(--positive)]"
                                                                aria-hidden
                                                            />
                                                            {r.verifiedByName ??
                                                                'Dinkes'}
                                                        </p>
                                                        <p className="text-[11.5px] text-muted-foreground tabular-nums">
                                                            {formatDateTime(
                                                                r.verifiedAt ??
                                                                    r.createdAt,
                                                            )}
                                                        </p>
                                                    </td>
                                                    <td>
                                                        <StatusPill
                                                            tone={waBadge.tone}
                                                        >
                                                            {waBadge.label}
                                                        </StatusPill>
                                                        <p className="mt-1 text-[11px] text-muted-foreground">
                                                            {
                                                                r.waRecipients
                                                                    .length
                                                            }{' '}
                                                            penerima
                                                        </p>
                                                    </td>
                                                    <td>
                                                        <StatusPill
                                                            tone={
                                                                tokenBadge.tone
                                                            }
                                                        >
                                                            {tokenBadge.label}
                                                        </StatusPill>
                                                        {r.acknowledgedByName ? (
                                                            <p className="mt-1 text-[11px] text-muted-foreground">
                                                                {
                                                                    r.acknowledgedByName
                                                                }{' '}
                                                                (
                                                                {
                                                                    r.acknowledgedInstitution
                                                                }
                                                                )
                                                            </p>
                                                        ) : (
                                                            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                                                                s.d.{' '}
                                                                {formatDateTime(
                                                                    r.expiresAt,
                                                                )}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="num font-mono text-[13px] tabular-nums">
                                                        {r.viewCount} /{' '}
                                                        {r.downloadCount}
                                                    </td>
                                                    <td className="text-right">
                                                        <div className="inline-flex items-center gap-1.5">
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={
                                                                    pending
                                                                }
                                                                onClick={() => {
                                                                    setExtraPhone(
                                                                        '',
                                                                    );
                                                                    setSendTarget(
                                                                        {
                                                                            program:
                                                                                r.program,
                                                                            reportId:
                                                                                r.reportId,
                                                                            reportNumber:
                                                                                r.reportNumber,
                                                                            targetCity:
                                                                                r.targetCity,
                                                                        },
                                                                    );
                                                                }}
                                                            >
                                                                <RefreshCw
                                                                    className="size-3.5"
                                                                    aria-hidden
                                                                />
                                                                Kirim Ulang
                                                            </Button>
                                                            {!isRevoked && (
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    disabled={
                                                                        pending
                                                                    }
                                                                    onClick={() =>
                                                                        handleRevoke(
                                                                            r,
                                                                        )
                                                                    }
                                                                >
                                                                    <XCircle
                                                                        className="size-3.5 text-[var(--negative)]"
                                                                        aria-hidden
                                                                    />
                                                                    Cabut
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                )}
            </Panel>

            {/* Add/Edit Contact Dialog */}
            <Dialog open={contactOpen} onOpenChange={setContactOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[540px]">
                    <DialogHeader>
                        <DialogTitle>
                            {editingId
                                ? 'Ubah Kontak WA Luar Wilayah'
                                : 'Tambah Kontak WA Luar Wilayah'}
                        </DialogTitle>
                        <DialogDescription>
                            Nomor ini otomatis menerima PDF resmi, tautan
                            terenkripsi, dan PIN 6 digit saat kasus wilayah
                            tersebut diverifikasi Dinkes.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3.5">
                        <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--ground)]/50 p-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-foreground">
                                    <MapPin
                                        className="size-3.5 text-[var(--accent)]"
                                        aria-hidden
                                    />
                                    Wilayah Tujuan (Sinkron Otomatis)
                                </span>
                                <button
                                    type="button"
                                    disabled={pending}
                                    onClick={() =>
                                        setManualCityFallback((prev) => !prev)
                                    }
                                    className="cursor-pointer text-[11.5px] font-medium text-[var(--accent)] underline-offset-4 hover:underline"
                                >
                                    {manualCityFallback
                                        ? 'Pilih dari master wilayah'
                                        : 'Input manual'}
                                </button>
                            </div>

                            {!manualCityFallback ? (
                                <>
                                    <WilayahCascadingSelect
                                        key={contactFormKey}
                                        idPrefix="cb-contact-wilayah"
                                        maxLevel="kota"
                                        required={!editingId}
                                        disabled={pending}
                                        initialSelection={
                                            editingId
                                                ? undefined
                                                : { provinsi: 'Jawa Barat' }
                                        }
                                        onSelect={(sel) => {
                                            if (sel.kota) {
                                                setTargetCity(sel.kota);
                                                if (
                                                    !editingId &&
                                                    !institutionName.trim()
                                                ) {
                                                    setInstitutionName(
                                                        `Dinas Kesehatan ${sel.kota}`,
                                                    );
                                                }
                                            }
                                        }}
                                    />
                                    <div className="space-y-1.5">
                                        <Label
                                            htmlFor="cb-city"
                                            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-foreground"
                                        >
                                            <span>
                                                Kabupaten / Kota Tujuan{' '}
                                                <span className="text-[var(--negative)]">
                                                    *
                                                </span>
                                            </span>
                                            <Lock
                                                className="size-3 shrink-0 text-muted-foreground"
                                                aria-hidden
                                            />
                                        </Label>
                                        <Input
                                            id="cb-city"
                                            value={targetCity}
                                            readOnly
                                            disabled={pending}
                                            placeholder="Otomatis dari pilihan wilayah di atas"
                                            className="cursor-default bg-[var(--raised)]/70 text-muted-foreground focus-visible:border-[var(--border)] focus-visible:ring-0"
                                        />
                                        <p className="text-[11px] text-muted-foreground">
                                            {editingId
                                                ? 'Pilih Provinsi & Kota/Kab baru di atas hanya jika ingin mengubah wilayah tujuan.'
                                                : 'Format nama kota otomatis disamakan dengan form Tolak Kasus / Lintas Wilayah agar sinkron saat diverifikasi Dinkes.'}
                                        </p>
                                    </div>
                                </>
                            ) : (
                                <div className="space-y-1.5">
                                    <Label htmlFor="cb-city">
                                        Kabupaten / Kota Tujuan{' '}
                                        <span className="text-[var(--negative)]">
                                            *
                                        </span>
                                    </Label>
                                    <Input
                                        id="cb-city"
                                        value={targetCity}
                                        disabled={pending}
                                        onChange={(e) =>
                                            setTargetCity(e.target.value)
                                        }
                                        placeholder="Contoh: Kabupaten Cirebon"
                                    />
                                    <p className="text-[11px] text-muted-foreground">
                                        Mode cadangan manual. Gunakan awalan
                                        &ldquo;Kabupaten&rdquo; atau
                                        &ldquo;Kota&rdquo; secara lengkap agar
                                        pencocokan otomatis tepat.
                                    </p>
                                </div>
                            )}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="cb-inst">
                                Nama Instansi / Bidang
                            </Label>
                            <Input
                                id="cb-inst"
                                value={institutionName}
                                onChange={(e) =>
                                    setInstitutionName(e.target.value)
                                }
                                placeholder="Contoh: Dinkes Kab. Cirebon — P2P Surveilans"
                            />
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="cb-pic">
                                    Nama PIC (Opsional)
                                </Label>
                                <Input
                                    id="cb-pic"
                                    value={picName}
                                    onChange={(e) => setPicName(e.target.value)}
                                    placeholder="Nama petugas"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="cb-phone">Nomor WhatsApp</Label>
                                <Input
                                    id="cb-phone"
                                    value={whatsappPhone}
                                    onChange={(e) =>
                                        setWhatsappPhone(e.target.value)
                                    }
                                    placeholder="0812xxxxxxxx"
                                />
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Cakupan Program</Label>
                            <Select
                                value={programScope}
                                onValueChange={(v) =>
                                    setProgramScope(
                                        v as CrossBorderProgramScope,
                                    )
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {Object.entries(SCOPE_LABELS).map(
                                        ([val, label]) => (
                                            <SelectItem key={val} value={val}>
                                                {label}
                                            </SelectItem>
                                        ),
                                    )}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="cb-notes">Catatan (Opsional)</Label>
                            <Textarea
                                id="cb-notes"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                rows={2}
                                placeholder="Jam operasional atau catatan koordinasi..."
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setContactOpen(false)}
                            disabled={pending}
                        >
                            Batal
                        </Button>
                        <Button onClick={submitContact} disabled={pending}>
                            {pending ? 'Menyimpan...' : 'Simpan Kontak'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Resend / Generate Referral Dialog */}
            <Dialog
                open={Boolean(sendTarget)}
                onOpenChange={(open) => !open && setSendTarget(null)}
            >
                <DialogContent className="sm:max-w-[460px]">
                    <DialogHeader>
                        <DialogTitle>
                            Buat Token Baru &amp; Kirim WA Rujukan
                        </DialogTitle>
                        <DialogDescription>
                            Token lama untuk laporan{' '}
                            <span className="font-mono font-semibold text-foreground">
                                {sendTarget?.reportNumber}
                            </span>{' '}
                            ({sendTarget?.targetCity}) akan dicabut otomatis,
                            diganti token &amp; PIN 6 digit baru (berlaku 3
                            hari).
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <Label htmlFor="cb-extra-phone">
                            Nomor WA Tambahan (Opsional)
                        </Label>
                        <Input
                            id="cb-extra-phone"
                            value={extraPhone}
                            onChange={(e) => setExtraPhone(e.target.value)}
                            placeholder="Kosongkan untuk pakai direktori, atau isi 0812..."
                        />
                        <p className="text-[11.5px] text-muted-foreground">
                            Pisahkan dengan koma bila lebih dari satu nomor.
                        </p>
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setSendTarget(null)}
                            disabled={pending}
                        >
                            Batal
                        </Button>
                        <Button
                            onClick={handleSendOrResend}
                            disabled={pending}
                        >
                            <Send className="size-4" aria-hidden />
                            {pending
                                ? 'Memproses...'
                                : 'Buat Token & Kirim WA'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* One-Time Secret Display Dialog */}
            <Dialog
                open={Boolean(issuedSecret)}
                onOpenChange={(open) => !open && setIssuedSecret(null)}
            >
                <DialogContent className="sm:max-w-[500px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <CheckCircle2
                                className="size-5 text-[var(--positive)]"
                                aria-hidden
                            />
                            Tautan &amp; PIN Rujukan Dibuat
                        </DialogTitle>
                        <DialogDescription>
                            Salin sekarang bila ingin meneruskan secara manual.
                            Demi keamanan, PIN 6 digit tidak disimpan dalam teks
                            polos di database.
                        </DialogDescription>
                    </DialogHeader>

                    {issuedSecret && (
                        <div className="space-y-3">
                            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-3 text-[12.5px]">
                                <p className="font-medium text-foreground">
                                    {issuedSecret.reportNumber} ·{' '}
                                    {issuedSecret.targetCity}
                                </p>
                                <p className="mt-0.5 text-muted-foreground">
                                    Status WA: {issuedSecret.waStatus} (Teks:{' '}
                                    {issuedSecret.sentCount}, PDF:{' '}
                                    {issuedSecret.pdfSentCount}) · Berlaku s.d.{' '}
                                    {formatDateTime(issuedSecret.expiresAt)}
                                </p>
                            </div>

                            <div className="space-y-1.5">
                                <Label>Tautan Publik Terenkripsi</Label>
                                <div className="flex gap-2">
                                    <Input
                                        readOnly
                                        value={issuedSecret.publicUrl}
                                        className="font-mono text-[12px]"
                                    />
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        onClick={() =>
                                            copyText(
                                                'Tautan rujukan',
                                                issuedSecret.publicUrl,
                                            )
                                        }
                                        aria-label="Salin tautan"
                                    >
                                        <Copy className="size-4" aria-hidden />
                                    </Button>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label className="flex items-center gap-1.5">
                                    <KeyRound
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Kode PIN 6 Digit (Sekali Tampil)
                                </Label>
                                <div className="flex gap-2">
                                    <Input
                                        readOnly
                                        value={issuedSecret.pin}
                                        className="font-mono text-[20px] font-semibold tracking-[0.28em]"
                                    />
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        onClick={() =>
                                            copyText(
                                                'Kode PIN',
                                                issuedSecret.pin,
                                            )
                                        }
                                        aria-label="Salin PIN"
                                    >
                                        <Copy className="size-4" aria-hidden />
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}

                    <DialogFooter>
                        <Button onClick={() => setIssuedSecret(null)}>
                            Tutup
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
