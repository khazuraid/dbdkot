'use client';

import {
    CheckCircle2,
    Loader2,
    Plus,
    RotateCcw,
    Save,
    Trash2,
    XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/shell/data-table';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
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
import { leptoWeeklyMonitoringSchema } from '@/lib/domain/lepto-contracts';
import {
    LEPTO_WEEKLY_STATUS_LABEL,
    LEPTO_WEEKLY_STATUS_TONE,
    type LeptoWeeklyStatus,
} from '@/lib/domain/lepto-labels';
import { saveLeptoWeeklyAction, verifyLeptoWeeklyAction } from '../actions';

export type LeptoWeeklyRowView = {
    id: string;
    institutionId: string;
    institutionName: string | null;
    year: number;
    weekNumber: number;
    reportDate: string;
    entries: Array<Record<string, unknown>>;
    isNil: boolean;
    riskNote: string;
    status: string;
    officerName: string | null;
    verifiedAt: string | null;
    rejectionReason: string | null;
};

type EntryDraft = {
    no: string;
    name: string;
    ageL: string;
    ageP: string;
    jumlah: string;
    riskCondition: string;
    note: string;
};

function emptyEntry(index: number): EntryDraft {
    return {
        no: String(index + 1),
        name: '',
        ageL: '',
        ageP: '',
        jumlah: '',
        riskCondition: '',
        note: '',
    };
}

function currentWeek(): { year: number; weekNumber: number; today: string } {
    const now = new Date();
    const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
    }).format(now);
    const d = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNumber = Math.ceil(
        ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
    );
    return { year: d.getUTCFullYear(), weekNumber, today };
}

function entryToDraft(
    entry: Record<string, unknown>,
    index: number,
): EntryDraft {
    const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
    return {
        no: s(entry.no ?? index + 1),
        name: s(entry.name),
        ageL: s(entry.ageL),
        ageP: s(entry.ageP),
        jumlah: s(entry.jumlah),
        riskCondition: s(entry.riskCondition),
        note: s(entry.note),
    };
}

export function LeptoWeeklyClient({
    rows,
    canInput,
    canVerify,
    canExport,
    canSelectInstitution,
    puskesmasOptions,
    defaultInstitutionId,
}: {
    rows: LeptoWeeklyRowView[];
    canInput: boolean;
    canVerify: boolean;
    canExport: boolean;
    canSelectInstitution: boolean;
    puskesmasOptions: Array<{ id: string; name: string }>;
    defaultInstitutionId: string | null;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const init = currentWeek();

    const [editingId, setEditingId] = useState<string | null>(null);
    const [institutionId, setInstitutionId] = useState(
        defaultInstitutionId ??
            (puskesmasOptions.length === 1 ? puskesmasOptions[0].id : ''),
    );
    const [year, setYear] = useState(String(init.year));
    const [weekNumber, setWeekNumber] = useState(String(init.weekNumber));
    const [reportDate, setReportDate] = useState(init.today);
    const [isNil, setIsNil] = useState(false);
    const [riskNote, setRiskNote] = useState('');
    const [entries, setEntries] = useState<EntryDraft[]>([emptyEntry(0)]);
    const [error, setError] = useState<string | null>(null);
    const [rejectingId, setRejectingId] = useState<string | null>(null);
    const [rejectNotes, setRejectNotes] = useState('');

    function resetForm() {
        const w = currentWeek();
        setEditingId(null);
        setInstitutionId(
            defaultInstitutionId ??
                (puskesmasOptions.length === 1 ? puskesmasOptions[0].id : ''),
        );
        setYear(String(w.year));
        setWeekNumber(String(w.weekNumber));
        setReportDate(w.today);
        setIsNil(false);
        setRiskNote('');
        setEntries([emptyEntry(0)]);
        setError(null);
    }

    function loadRow(row: LeptoWeeklyRowView) {
        setEditingId(row.id);
        setInstitutionId(row.institutionId);
        setYear(String(row.year));
        setWeekNumber(String(row.weekNumber));
        setReportDate(row.reportDate || init.today);
        setIsNil(row.isNil);
        setRiskNote(row.riskNote ?? '');
        setEntries(
            row.entries.length > 0
                ? row.entries.map((e, i) => entryToDraft(e, i))
                : [emptyEntry(0)],
        );
        setError(null);
        if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }

    function updateEntry(
        index: number,
        field: keyof EntryDraft,
        value: string,
    ) {
        setEntries((prev) =>
            prev.map((e, i) => (i === index ? { ...e, [field]: value } : e)),
        );
    }

    function addEntry() {
        setEntries((prev) => [...prev, emptyEntry(prev.length)]);
    }

    function removeEntry(index: number) {
        setEntries((prev) =>
            prev
                .filter((_, i) => i !== index)
                .map((e, i) => ({ ...e, no: e.no || String(i + 1) })),
        );
    }

    function submit(mode: 'DRAFT' | 'SUBMIT') {
        setError(null);
        if (canSelectInstitution && !institutionId) {
            setError('Pilih Puskesmas terlebih dahulu.');
            return;
        }
        const payload = {
            institutionId: canSelectInstitution ? institutionId : undefined,
            year,
            weekNumber,
            reportDate,
            entries: isNil
                ? []
                : entries.map((e) => ({
                      no: e.no,
                      name: e.name || undefined,
                      ageL: e.ageL,
                      ageP: e.ageP,
                      jumlah: e.jumlah,
                      riskCondition: e.riskCondition,
                      note: e.note || undefined,
                  })),
            isNil,
            riskNote: riskNote || undefined,
            submitMode: mode,
        };
        const parsed = leptoWeeklyMonitoringSchema.safeParse(payload);
        if (!parsed.success) {
            const msg =
                parsed.error.issues[0]?.message ??
                'Periksa kembali isian laporan mingguan.';
            setError(msg);
            toast.error(msg);
            return;
        }
        startTransition(async () => {
            const res = await saveLeptoWeeklyAction(parsed.data);
            if (res.ok) {
                toast.success(
                    mode === 'DRAFT'
                        ? 'Draf laporan mingguan tersimpan.'
                        : 'Laporan mingguan tersimpan dan dikirim ke Dinkes.',
                );
                resetForm();
                router.refresh();
            } else {
                setError(res.error);
                toast.error(res.error);
            }
        });
    }

    function verify(id: string, decision: 'VERIFY' | 'REJECT') {
        if (decision === 'REJECT' && rejectNotes.trim().length < 3) {
            toast.error('Tulis alasan pengembalian minimal 3 karakter.');
            return;
        }
        startTransition(async () => {
            const res = await verifyLeptoWeeklyAction({
                id,
                decision,
                notes: decision === 'REJECT' ? rejectNotes.trim() : undefined,
            });
            if (res.ok) {
                toast.success(
                    decision === 'VERIFY'
                        ? 'Laporan mingguan terverifikasi.'
                        : 'Laporan mingguan dikembalikan ke Puskesmas.',
                );
                setRejectingId(null);
                setRejectNotes('');
                router.refresh();
            } else {
                toast.error(res.error);
            }
        });
    }

    return (
        <div className="space-y-4">
            {canInput && (
                <section className="surface space-y-4 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-[13.5px] font-semibold">
                            {editingId
                                ? 'Ubah Laporan Mingguan'
                                : 'Isi Laporan Mingguan Baru'}
                        </h2>
                        {editingId && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={resetForm}
                            >
                                <RotateCcw className="size-3.5" aria-hidden />
                                Batalkan Ubah
                            </Button>
                        )}
                    </div>
                    {error && (
                        <div className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-3 py-2 text-[12.5px] text-[var(--pill-negative-ink)]">
                            {error}
                        </div>
                    )}
                    <div className="grid gap-3 md:grid-cols-4">
                        {canSelectInstitution ? (
                            <div>
                                <Label>Puskesmas *</Label>
                                <Select
                                    value={institutionId || undefined}
                                    onValueChange={setInstitutionId}
                                >
                                    <SelectTrigger className="mt-1 w-full">
                                        <SelectValue placeholder="Pilih Puskesmas" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {puskesmasOptions.map((p) => (
                                            <SelectItem key={p.id} value={p.id}>
                                                {p.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        ) : (
                            <div>
                                <Label>Puskesmas</Label>
                                <Input
                                    className="mt-1"
                                    value="Puskesmas Anda"
                                    disabled
                                />
                            </div>
                        )}
                        <div>
                            <Label>Tahun *</Label>
                            <Input
                                className="mt-1"
                                type="number"
                                min={2000}
                                max={2100}
                                value={year}
                                onChange={(e) => setYear(e.target.value)}
                            />
                        </div>
                        <div>
                            <Label>Minggu ke- *</Label>
                            <Input
                                className="mt-1"
                                type="number"
                                min={1}
                                max={53}
                                value={weekNumber}
                                onChange={(e) => setWeekNumber(e.target.value)}
                            />
                        </div>
                        <div>
                            <Label>Tanggal Laporan</Label>
                            <DateField
                                id="weeklyReportDate"
                                className="mt-1"
                                value={reportDate}
                                onChange={setReportDate}
                            />
                        </div>
                    </div>

                    <label className="flex items-center gap-2 text-[12.5px] font-medium">
                        <input
                            type="checkbox"
                            className="size-4 accent-[var(--accent)]"
                            checked={isNil}
                            onChange={(e) => setIsNil(e.target.checked)}
                        />
                        NIHIL — tidak ada kasus Leptospirosis pada minggu ini
                    </label>

                    {!isNil && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <Label>Daftar Kasus Mingguan</Label>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={addEntry}
                                >
                                    <Plus className="size-3.5" aria-hidden />
                                    Tambah Kasus
                                </Button>
                            </div>
                            <div className="overflow-x-auto">
                                <div className="min-w-[900px] space-y-2">
                                    <div className="grid grid-cols-[56px_1.4fr_72px_72px_72px_1.6fr_1fr_36px] gap-2 px-1 text-[11.5px] font-medium text-muted-foreground">
                                        <span>No</span>
                                        <span>Nama Penderita</span>
                                        <span>Umur L</span>
                                        <span>Umur P</span>
                                        <span>Jumlah</span>
                                        <span>
                                            Kondisi Rentan / Faktor Risiko *
                                        </span>
                                        <span>Keterangan</span>
                                        <span />
                                    </div>
                                    {entries.map((entry, idx) => (
                                        <div
                                            key={idx}
                                            className="grid grid-cols-[56px_1.4fr_72px_72px_72px_1.6fr_1fr_36px] items-center gap-2"
                                        >
                                            <Input
                                                value={entry.no}
                                                onChange={(e) =>
                                                    updateEntry(
                                                        idx,
                                                        'no',
                                                        e.target.value,
                                                    )
                                                }
                                                inputMode="numeric"
                                            />
                                            <Input
                                                value={entry.name}
                                                onChange={(e) =>
                                                    updateEntry(
                                                        idx,
                                                        'name',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Nama penderita"
                                            />
                                            <Input
                                                value={entry.ageL}
                                                onChange={(e) =>
                                                    updateEntry(
                                                        idx,
                                                        'ageL',
                                                        e.target.value,
                                                    )
                                                }
                                                inputMode="numeric"
                                            />
                                            <Input
                                                value={entry.ageP}
                                                onChange={(e) =>
                                                    updateEntry(
                                                        idx,
                                                        'ageP',
                                                        e.target.value,
                                                    )
                                                }
                                                inputMode="numeric"
                                            />
                                            <Input
                                                value={entry.jumlah}
                                                onChange={(e) =>
                                                    updateEntry(
                                                        idx,
                                                        'jumlah',
                                                        e.target.value,
                                                    )
                                                }
                                                inputMode="numeric"
                                            />
                                            <Input
                                                value={entry.riskCondition}
                                                onChange={(e) =>
                                                    updateEntry(
                                                        idx,
                                                        'riskCondition',
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Banjir, sawah, kontak tikus, dll."
                                            />
                                            <Input
                                                value={entry.note}
                                                onChange={(e) =>
                                                    updateEntry(
                                                        idx,
                                                        'note',
                                                        e.target.value,
                                                    )
                                                }
                                            />
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                disabled={entries.length <= 1}
                                                onClick={() => removeEntry(idx)}
                                                aria-label="Hapus baris"
                                            >
                                                <Trash2
                                                    className="size-4"
                                                    aria-hidden
                                                />
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    <div>
                        <Label>Catatan Risiko / Situasi Mingguan</Label>
                        <Textarea
                            className="mt-1"
                            rows={2}
                            value={riskNote}
                            onChange={(e) => setRiskNote(e.target.value)}
                        />
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            disabled={pending}
                            onClick={() => submit('DRAFT')}
                        >
                            <Save className="size-4" aria-hidden />
                            Simpan Draf
                        </Button>
                        <Button
                            type="button"
                            disabled={pending}
                            onClick={() => submit('SUBMIT')}
                        >
                            {pending ? (
                                <Loader2
                                    className="size-4 animate-spin"
                                    aria-hidden
                                />
                            ) : (
                                <CheckCircle2 className="size-4" aria-hidden />
                            )}
                            Kirim Laporan
                        </Button>
                    </div>
                </section>
            )}

            <DataTable
                rows={rows}
                minWidth={860}
                empty="Belum ada laporan mingguan Leptospirosis."
                caption="Laporan pemantauan mingguan Leptospirosis (Lampiran 6)"
                columns={[
                    {
                        key: 'minggu',
                        header: 'Minggu / Puskesmas',
                        cell: (r) => (
                            <div className="space-y-0.5">
                                <p className="font-mono text-[12.5px] font-semibold">
                                    {r.year} — Minggu {r.weekNumber}
                                </p>
                                <p className="text-[12px] text-muted-foreground">
                                    {r.institutionName ?? '—'}
                                </p>
                                <p className="text-[11.5px] text-muted-foreground">
                                    {r.reportDate || '—'}
                                    {r.officerName ? ` · ${r.officerName}` : ''}
                                </p>
                            </div>
                        ),
                        sortBy: (r) =>
                            `${r.year}-${String(r.weekNumber).padStart(2, '0')}`,
                    },
                    {
                        key: 'isi',
                        header: 'Isi Laporan',
                        cell: (r) => (
                            <div className="space-y-0.5">
                                <p className="text-[12.5px]">
                                    {r.isNil
                                        ? 'NIHIL'
                                        : `${r.entries.length} kasus dilaporkan`}
                                </p>
                                {r.riskNote && (
                                    <p className="max-w-[280px] truncate text-[11.5px] text-muted-foreground">
                                        {r.riskNote}
                                    </p>
                                )}
                            </div>
                        ),
                    },
                    {
                        key: 'status',
                        header: 'Status',
                        cell: (r) => {
                            const status = r.status as LeptoWeeklyStatus;
                            return (
                                <div className="space-y-1">
                                    <StatusText
                                        tone={
                                            LEPTO_WEEKLY_STATUS_TONE[status] ??
                                            'neutral'
                                        }
                                    >
                                        {LEPTO_WEEKLY_STATUS_LABEL[status] ??
                                            r.status}
                                    </StatusText>
                                    {r.verifiedAt && (
                                        <p className="text-[11px] text-muted-foreground">
                                            {r.verifiedAt}
                                        </p>
                                    )}
                                    {r.rejectionReason && (
                                        <p className="max-w-[220px] text-[11.5px] text-[var(--negative)]">
                                            {r.rejectionReason}
                                        </p>
                                    )}
                                </div>
                            );
                        },
                        sortBy: (r) => r.status,
                    },
                    {
                        key: 'aksi',
                        header: 'Aksi',
                        cell: (r) => (
                            <div className="space-y-2">
                                <div className="flex flex-wrap gap-1.5">
                                    {canExport && (
                                        <Button
                                            asChild
                                            variant="ghost"
                                            size="sm"
                                        >
                                            <a
                                                href={`/api/pdf/lepto-weekly/${r.id}`}
                                                target="_blank"
                                                rel="noreferrer"
                                            >
                                                PDF
                                            </a>
                                        </Button>
                                    )}
                                    {canInput &&
                                        r.status !== 'VERIFIED' &&
                                        r.institutionId ===
                                            (defaultInstitutionId ??
                                                puskesmasOptions[0]?.id ??
                                                r.institutionId) && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => loadRow(r)}
                                            >
                                                Ubah
                                            </Button>
                                        )}
                                    {canVerify && r.status !== 'VERIFIED' && (
                                        <>
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={pending}
                                                onClick={() =>
                                                    verify(r.id, 'VERIFY')
                                                }
                                            >
                                                Verifikasi
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={pending}
                                                onClick={() => {
                                                    setRejectingId(
                                                        rejectingId === r.id
                                                            ? null
                                                            : r.id,
                                                    );
                                                    setRejectNotes('');
                                                }}
                                            >
                                                <XCircle
                                                    className="size-3.5"
                                                    aria-hidden
                                                />
                                                Kembalikan
                                            </Button>
                                        </>
                                    )}
                                </div>
                                {canVerify && rejectingId === r.id && (
                                    <div className="space-y-1.5">
                                        <Textarea
                                            rows={2}
                                            placeholder="Alasan pengembalian..."
                                            value={rejectNotes}
                                            onChange={(e) =>
                                                setRejectNotes(e.target.value)
                                            }
                                        />
                                        <Button
                                            type="button"
                                            variant="destructive"
                                            size="sm"
                                            disabled={pending}
                                            onClick={() =>
                                                verify(r.id, 'REJECT')
                                            }
                                        >
                                            Kirim Pengembalian
                                        </Button>
                                    </div>
                                )}
                            </div>
                        ),
                    },
                ]}
            />
        </div>
    );
}
