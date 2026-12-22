'use client';

import {
    AlertTriangle,
    CheckCircle2,
    Clock,
    Download,
    KeyRound,
    Lock,
    ShieldCheck,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

type PillTone = 'positive' | 'negative' | 'info' | 'neutral';

const PILL_TONE_CLASS: Record<PillTone, string> = {
    positive:
        'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
    negative:
        'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
    info: 'border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]',
    neutral:
        'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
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
    CrossBorderReferralSnapshot,
    PublicReferralMeta,
} from '@/lib/domain/cross-border-referral';

function formatWib(iso: string | null | undefined): string {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '-';
    return `${new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(d)} WIB`;
}

export function RujukanPublicClient({
    token,
    branding,
    meta,
    initialUnlocked,
}: {
    token: string;
    branding: {
        title: string;
        institutionName: string;
        logoUrl: string | null;
    };
    meta: PublicReferralMeta;
    initialUnlocked: {
        snapshot: CrossBorderReferralSnapshot;
        acknowledgedAt: string | null;
        acknowledgedByName: string | null;
        acknowledgedInstitution: string | null;
    } | null;
}) {
    const [pin, setPin] = useState('');
    const [unlockError, setUnlockError] = useState<string | null>(null);
    const [unlocking, setUnlocking] = useState(false);

    const [unlocked, setUnlocked] = useState(initialUnlocked);
    const [receiverName, setReceiverName] = useState('');
    const [receiverInstitution, setReceiverInstitution] = useState(
        meta.targetCity ? `Dinas Kesehatan ${meta.targetCity}` : '',
    );
    const [ackNote, setAckNote] = useState('');
    const [ackPending, setAckPending] = useState(false);
    const [ackError, setAckError] = useState<string | null>(null);

    async function handleUnlock(e: FormEvent) {
        e.preventDefault();
        setUnlockError(null);
        const cleanPin = pin.replace(/\D/g, '');
        if (cleanPin.length !== 6) {
            setUnlockError('Masukkan tepat 6 digit kode PIN.');
            return;
        }
        setUnlocking(true);
        try {
            const res = await fetch(
                `/api/public/rujukan/${encodeURIComponent(token)}/unlock`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ pin: cleanPin }),
                },
            );
            const data = (await res.json()) as {
                ok?: boolean;
                error?: string;
                snapshot?: CrossBorderReferralSnapshot;
                acknowledgedAt?: string | null;
                acknowledgedByName?: string | null;
                acknowledgedInstitution?: string | null;
            };
            if (!res.ok || !data.ok || !data.snapshot) {
                setUnlockError(
                    data.error || 'Kode PIN tidak sesuai atau tautan tidak aktif.',
                );
                return;
            }
            setUnlocked({
                snapshot: data.snapshot,
                acknowledgedAt: data.acknowledgedAt ?? null,
                acknowledgedByName: data.acknowledgedByName ?? null,
                acknowledgedInstitution: data.acknowledgedInstitution ?? null,
            });
            setPin('');
        } catch {
            setUnlockError('Koneksi gagal. Silakan coba lagi.');
        } finally {
            setUnlocking(false);
        }
    }

    async function handleAcknowledge(e: FormEvent) {
        e.preventDefault();
        setAckError(null);
        if (receiverName.trim().length < 2 || receiverInstitution.trim().length < 2) {
            setAckError('Nama petugas dan instansi wajib diisi.');
            return;
        }
        setAckPending(true);
        try {
            const res = await fetch(
                `/api/public/rujukan/${encodeURIComponent(token)}/acknowledge`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        receiverName: receiverName.trim(),
                        receiverInstitution: receiverInstitution.trim(),
                        note: ackNote.trim() || null,
                    }),
                },
            );
            const data = (await res.json()) as {
                ok?: boolean;
                error?: string;
                acknowledgedAt?: string;
            };
            if (!res.ok || !data.ok) {
                setAckError(data.error || 'Gagal menyimpan konfirmasi.');
                return;
            }
            setUnlocked((prev) =>
                prev
                    ? {
                          ...prev,
                          acknowledgedAt:
                              data.acknowledgedAt ?? new Date().toISOString(),
                          acknowledgedByName: receiverName.trim(),
                          acknowledgedInstitution: receiverInstitution.trim(),
                      }
                    : prev,
            );
        } catch {
            setAckError('Koneksi gagal. Silakan coba lagi.');
        } finally {
            setAckPending(false);
        }
    }

    const pdfUrl = `/api/public/rujukan/${encodeURIComponent(token)}/pdf`;

    return (
        <div className="min-h-dvh bg-[var(--ground)] px-4 py-8 text-foreground sm:px-6 sm:py-12">
            <div className="mx-auto max-w-[760px] space-y-5">
                {/* Header Branding */}
                <header className="flex items-center justify-between gap-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-4">
                    <div className="flex min-w-0 items-center gap-3">
                        {branding.logoUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                                src={branding.logoUrl}
                                alt={branding.institutionName}
                                className="h-10 w-auto max-w-[56px] shrink-0 object-contain"
                            />
                        ) : (
                            <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)]">
                                <ShieldCheck
                                    className="size-5"
                                    aria-hidden
                                />
                            </span>
                        )}
                        <div className="min-w-0">
                            <p className="truncate text-[14.5px] font-semibold text-foreground">
                                {branding.institutionName}
                            </p>
                            <p className="truncate text-[12px] text-muted-foreground">
                                {branding.title} · Portal Rujukan Surveilans
                                Lintas Wilayah
                            </p>
                        </div>
                    </div>
                    <StatusPill tone="negative">Rahasia Medis</StatusPill>
                </header>

                {!meta.valid && !unlocked ? (
                    <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
                        <AlertTriangle
                            className="mx-auto size-9 text-[var(--warning)]"
                            aria-hidden
                        />
                        <h1 className="mt-4 text-[20px] font-semibold text-foreground">
                            {meta.status === 'EXPIRED'
                                ? 'Tautan rujukan telah kedaluwarsa'
                                : meta.status === 'REVOKED'
                                  ? 'Tautan rujukan telah dicabut'
                                  : meta.status === 'LOCKED'
                                    ? 'Tautan sementara terkunci'
                                    : 'Tautan rujukan tidak valid'}
                        </h1>
                        <p className="mx-auto mt-2 max-w-[50ch] text-[13.5px] leading-relaxed text-muted-foreground">
                            {meta.status === 'EXPIRED'
                                ? 'Demi keamanan data medis pasien, tautan rujukan hanya berlaku selama 3 hari (72 jam). Hubungi Dinas Kesehatan pengirim untuk tautan baru.'
                                : meta.status === 'REVOKED'
                                  ? 'Dinas Kesehatan pengirim telah mencabut akses tautan ini atau menerbitkan tautan pengganti.'
                                  : meta.status === 'LOCKED'
                                    ? 'Tautan dikunci sementara selama 15 menit karena terlalu banyak percobaan PIN yang salah.'
                                    : 'Periksa kembali tautan dari pesan WhatsApp resmi Dinas Kesehatan.'}
                        </p>
                    </div>
                ) : !unlocked ? (
                    <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
                        <div className="flex flex-wrap items-center gap-2">
                            <StatusPill tone="positive">
                                Terverifikasi Dinas Kesehatan
                            </StatusPill>
                            <StatusPill tone="info">
                                {meta.program}
                            </StatusPill>
                        </div>

                        <h1 className="mt-3 text-[22px] font-semibold tracking-[-0.02em] text-foreground">
                            Verifikasi PIN untuk membuka rujukan
                        </h1>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">
                            Dokumen rujukan untuk{' '}
                            <strong className="text-foreground">
                                {meta.targetCity}
                            </strong>{' '}
                            (No.{' '}
                            <span className="font-mono font-medium text-foreground">
                                {meta.reportNumber}
                            </span>
                            ) dilindungi enkripsi dan kode PIN 6 digit.
                        </p>

                        <dl className="mt-4 grid grid-cols-1 gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-4 text-[12.5px] sm:grid-cols-2">
                            <div>
                                <dt className="text-muted-foreground">
                                    Verifikator Dinkes
                                </dt>
                                <dd className="font-medium text-foreground">
                                    {meta.verifiedByName || 'Dinas Kesehatan'}
                                </dd>
                            </div>
                            <div>
                                <dt className="flex items-center gap-1 text-muted-foreground">
                                    <Clock className="size-3.5" aria-hidden />
                                    Berlaku hingga
                                </dt>
                                <dd className="font-medium text-foreground tabular-nums">
                                    {formatWib(meta.expiresAt)}
                                </dd>
                            </div>
                        </dl>

                        <form onSubmit={handleUnlock} className="mt-5 space-y-4">
                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="cbr-pin"
                                    className="flex items-center gap-1.5"
                                >
                                    <KeyRound
                                        className="size-3.5 text-[var(--accent)]"
                                        aria-hidden
                                    />
                                    Kode PIN 6 Digit (dari WhatsApp resmi)
                                </Label>
                                <Input
                                    id="cbr-pin"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    maxLength={6}
                                    value={pin}
                                    onChange={(e) =>
                                        setPin(e.target.value.replace(/\D/g, ''))
                                    }
                                    placeholder="000000"
                                    className="h-12 font-mono text-[22px] font-semibold tracking-[0.3em] tabular-nums"
                                />
                            </div>

                            {unlockError ? (
                                <p className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--pill-negative-ink)]">
                                    {unlockError}
                                </p>
                            ) : null}

                            <Button
                                type="submit"
                                className="h-11 w-full"
                                disabled={unlocking || pin.length !== 6}
                            >
                                <Lock className="size-4" aria-hidden />
                                {unlocking
                                    ? 'Memverifikasi...'
                                    : 'Buka Dokumen Rujukan'}
                            </Button>
                        </form>
                    </div>
                ) : (
                    <div className="space-y-5">
                        {/* Unlocked Header & PDF CTA */}
                        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <StatusPill tone="positive">
                                            Terverifikasi Dinas Kesehatan
                                        </StatusPill>
                                        <StatusPill tone="info">
                                            {unlocked.snapshot.program}
                                        </StatusPill>
                                    </div>
                                    <h1 className="mt-2.5 text-[21px] font-semibold tracking-[-0.02em] text-foreground">
                                        {unlocked.snapshot.reportNumber}
                                    </h1>
                                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                                        Tujuan: {unlocked.snapshot.targetCity} ·
                                        Verifikator:{' '}
                                        {unlocked.snapshot.verifiedByName ||
                                            'Dinas Kesehatan'}{' '}
                                        ({formatWib(unlocked.snapshot.verifiedAt)})
                                    </p>
                                </div>
                                <Button asChild className="shrink-0">
                                    <a href={pdfUrl}>
                                        <Download
                                            className="size-4"
                                            aria-hidden
                                        />
                                        Unduh PDF Resmi
                                    </a>
                                </Button>
                            </div>
                        </div>

                        {/* Identity & Clinical Summary */}
                        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                            <h2 className="text-[15px] font-semibold text-foreground">
                                Identitas &amp; Domisili Pasien
                            </h2>
                            <dl className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--rule)] pt-3 text-[13.5px] sm:grid-cols-2">
                                <div>
                                    <dt className="text-[12px] text-muted-foreground">
                                        Nama Pasien
                                    </dt>
                                    <dd className="font-semibold text-foreground">
                                        {unlocked.snapshot.patientName}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[12px] text-muted-foreground">
                                        NIK
                                    </dt>
                                    <dd className="font-mono text-foreground tabular-nums">
                                        {unlocked.snapshot.patientNik || '-'}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[12px] text-muted-foreground">
                                        Umur / Jenis Kelamin
                                    </dt>
                                    <dd className="text-foreground">
                                        {unlocked.snapshot.patientAgeLabel} /{' '}
                                        {unlocked.snapshot.patientGenderLabel}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-[12px] text-muted-foreground">
                                        Nomor Telepon
                                    </dt>
                                    <dd className="font-mono text-foreground tabular-nums">
                                        {unlocked.snapshot.patientPhone || '-'}
                                    </dd>
                                </div>
                                <div className="sm:col-span-2">
                                    <dt className="text-[12px] text-muted-foreground">
                                        Alamat Domisili Lengkap
                                    </dt>
                                    <dd className="text-foreground">
                                        {unlocked.snapshot.patientAddress}
                                        {unlocked.snapshot.kelurahan
                                            ? `, Kel. ${unlocked.snapshot.kelurahan}`
                                            : ''}
                                        {unlocked.snapshot.kecamatan
                                            ? `, Kec. ${unlocked.snapshot.kecamatan}`
                                            : ''}
                                        {unlocked.snapshot.kota
                                            ? `, ${unlocked.snapshot.kota}`
                                            : ''}
                                    </dd>
                                </div>
                            </dl>

                            <h2 className="mt-6 text-[15px] font-semibold text-foreground">
                                Ringkasan Klinis &amp; Epidemiologis
                            </h2>
                            <dl className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--rule)] pt-3 text-[13.5px] sm:grid-cols-2">
                                <div>
                                    <dt className="text-[12px] text-muted-foreground">
                                        Faskes Penemu
                                    </dt>
                                    <dd className="font-medium text-foreground">
                                        {unlocked.snapshot.sourceFacilityName}
                                    </dd>
                                </div>
                                {unlocked.snapshot.clinicalFields.map((f) => (
                                    <div key={f.label}>
                                        <dt className="text-[12px] text-muted-foreground">
                                            {f.label}
                                        </dt>
                                        <dd className="font-medium text-foreground">
                                            {f.value}
                                        </dd>
                                    </div>
                                ))}
                            </dl>

                            {unlocked.snapshot.dispositionNotes ? (
                                <div className="mt-5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-3.5 text-[13px]">
                                    <p className="text-[11.5px] font-medium text-muted-foreground">
                                        Catatan Disposisi Dinkes Pengirim
                                    </p>
                                    <p className="mt-1 text-foreground">
                                        {unlocked.snapshot.dispositionNotes}
                                    </p>
                                </div>
                            ) : null}
                        </div>

                        {/* Acknowledgement Form */}
                        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                            {unlocked.acknowledgedAt ? (
                                <div className="flex items-start gap-3">
                                    <CheckCircle2
                                        className="mt-0.5 size-5 shrink-0 text-[var(--positive)]"
                                        aria-hidden
                                    />
                                    <div>
                                        <h2 className="text-[15px] font-semibold text-foreground">
                                            Rujukan sudah dikonfirmasi diterima
                                        </h2>
                                        <p className="mt-0.5 text-[13px] text-muted-foreground">
                                            Oleh{' '}
                                            <strong className="text-foreground">
                                                {unlocked.acknowledgedByName}
                                            </strong>{' '}
                                            ({unlocked.acknowledgedInstitution})
                                            pada{' '}
                                            {formatWib(unlocked.acknowledgedAt)}.
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <form
                                    onSubmit={handleAcknowledge}
                                    className="space-y-3.5"
                                >
                                    <div>
                                        <h2 className="text-[15px] font-semibold text-foreground">
                                            Konfirmasi Penerimaan Rujukan
                                        </h2>
                                        <p className="text-[13px] text-muted-foreground">
                                            Tandai bahwa kasus ini telah
                                            diterima oleh tim surveilans daerah
                                            tujuan.
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="ack-name">
                                                Nama Petugas Penerima
                                            </Label>
                                            <Input
                                                id="ack-name"
                                                value={receiverName}
                                                onChange={(e) =>
                                                    setReceiverName(
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Nama lengkap petugas"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <Label htmlFor="ack-inst">
                                                Instansi Dinkes / Puskesmas
                                            </Label>
                                            <Input
                                                id="ack-inst"
                                                value={receiverInstitution}
                                                onChange={(e) =>
                                                    setReceiverInstitution(
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Dinkes Kab. Tujuan"
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="ack-note">
                                            Catatan Tindak Lanjut (Opsional)
                                        </Label>
                                        <Textarea
                                            id="ack-note"
                                            rows={2}
                                            value={ackNote}
                                            onChange={(e) =>
                                                setAckNote(e.target.value)
                                            }
                                            placeholder="Contoh: Sudah didisposisikan ke Puskesmas wilayah..."
                                        />
                                    </div>
                                    {ackError ? (
                                        <p className="text-[13px] font-medium text-[var(--negative)]">
                                            {ackError}
                                        </p>
                                    ) : null}
                                    <Button
                                        type="submit"
                                        disabled={ackPending}
                                    >
                                        <CheckCircle2
                                            className="size-4"
                                            aria-hidden
                                        />
                                        {ackPending
                                            ? 'Menyimpan...'
                                            : 'Konfirmasi Diterima'}
                                    </Button>
                                </form>
                            )}
                        </div>
                    </div>
                )}

                <footer className="text-center text-[11.5px] text-muted-foreground">
                    Dokumen ini bersifat rahasia medis sesuai ketentuan
                    perlindungan data kesehatan. Jangan bagikan tautan maupun
                    PIN kepada pihak yang tidak berwenang.
                </footer>
            </div>
        </div>
    );
}
