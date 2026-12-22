'use client';

import {
    CheckCircle2,
    FileDown,
    Loader2,
    Plus,
    RotateCcw,
    Save,
    Search,
    Trash2,
    X,
    XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/shell/data-table';
import { Empty, Panel } from '@/components/shell/page';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Input } from '@/components/ui/input';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from '@/components/ui/input-group';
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
    currentWeekWib,
    LEPTO_WEEKLY_STATUS_LABEL,
    LEPTO_WEEKLY_STATUS_TONE,
    type LeptoWeeklyStatus,
} from '@/lib/domain/lepto-labels';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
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

type StatusFilterKey = 'ALL' | 'SUBMITTED' | 'VERIFIED' | 'DRAFT_REJECTED';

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
    const init = currentWeekWib();

    const [formOpen, setFormOpen] = useState(canInput && rows.length === 0);
    const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('ALL');
    const [searchQuery, setSearchQuery] = useState('');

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

    const counts = useMemo(() => {
        let submitted = 0;
        let verified = 0;
        let draftRejected = 0;
        for (const r of rows) {
            if (r.status === 'SUBMITTED') submitted += 1;
            else if (r.status === 'VERIFIED') verified += 1;
            else draftRejected += 1;
        }
        return {
            all: rows.length,
            submitted,
            verified,
            draftRejected,
        };
    }, [rows]);

    const filteredRows = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return rows.filter((r) => {
            if (statusFilter === 'SUBMITTED' && r.status !== 'SUBMITTED') {
                return false;
            }
            if (statusFilter === 'VERIFIED' && r.status !== 'VERIFIED') {
                return false;
            }
            if (
                statusFilter === 'DRAFT_REJECTED' &&
                r.status !== 'DRAFT' &&
                r.status !== 'REJECTED'
            ) {
                return false;
            }
            if (!q) return true;
            const hay =
                `${r.institutionName ?? ''} M${r.weekNumber} minggu ${r.weekNumber} ${r.year} ${r.officerName ?? ''} ${r.riskNote ?? ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [rows, statusFilter, searchQuery]);

    function resetForm(closeAfter = false) {
        const w = currentWeekWib();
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
        if (closeAfter) setFormOpen(false);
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
        setFormOpen(true);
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
                resetForm(true);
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

    const filterTabs: Array<{
        key: StatusFilterKey;
        label: string;
        count: number;
    }> = [
        { key: 'ALL', label: 'Semua', count: counts.all },
        {
            key: 'SUBMITTED',
            label: 'Menunggu Verifikasi',
            count: counts.submitted,
        },
        { key: 'VERIFIED', label: 'Terverifikasi', count: counts.verified },
        {
            key: 'DRAFT_REJECTED',
            label: 'Draf / Revisi',
            count: counts.draftRejected,
        },
    ];

    return (
        <div className="space-y-5">
            {canInput && formOpen && (
                <Panel>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] px-4 py-3">
                        <div>
                            <h2 className="text-[13.5px] font-semibold text-foreground">
                                {editingId
                                    ? `Ubah Laporan Mingguan — M${weekNumber}/${year}`
                                    : `Isi Laporan Mingguan — M${weekNumber}/${year}`}
                            </h2>
                            <p className="text-[12px] text-muted-foreground">
                                Isi daftar kasus minggu ini atau tandai NIHIL,
                                lalu kirim untuk verifikasi Dinkes.
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => resetForm(true)}
                        >
                            {editingId ? (
                                <>
                                    <RotateCcw
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                    Batalkan Ubah
                                </>
                            ) : (
                                <>
                                    <X className="size-3.5" aria-hidden />
                                    Tutup
                                </>
                            )}
                        </Button>
                    </div>

                    <div className="space-y-4 p-4">
                        {error && (
                            <div
                                role="alert"
                                className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-3 py-2 text-[12.5px] text-[var(--pill-negative-ink)]"
                            >
                                {error}
                            </div>
                        )}

                        <div className="grid gap-3 md:grid-cols-4">
                            {canSelectInstitution ? (
                                <div>
                                    <Label htmlFor="weeklyInstitution">
                                        Puskesmas *
                                    </Label>
                                    <Select
                                        value={institutionId || undefined}
                                        onValueChange={setInstitutionId}
                                    >
                                        <SelectTrigger
                                            id="weeklyInstitution"
                                            className="mt-1 w-full"
                                        >
                                            <SelectValue placeholder="Pilih Puskesmas" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {puskesmasOptions.map((p) => (
                                                <SelectItem
                                                    key={p.id}
                                                    value={p.id}
                                                >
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
                                <Label htmlFor="weeklyYear">Tahun *</Label>
                                <Input
                                    id="weeklyYear"
                                    className="mt-1 font-mono tabular-nums"
                                    type="number"
                                    min={2000}
                                    max={2100}
                                    value={year}
                                    onChange={(e) => setYear(e.target.value)}
                                />
                            </div>
                            <div>
                                <Label htmlFor="weeklyNumber">
                                    Minggu ke- *
                                </Label>
                                <Input
                                    id="weeklyNumber"
                                    className="mt-1 font-mono tabular-nums"
                                    type="number"
                                    min={1}
                                    max={53}
                                    value={weekNumber}
                                    onChange={(e) =>
                                        setWeekNumber(e.target.value)
                                    }
                                />
                            </div>
                            <div>
                                <Label htmlFor="weeklyReportDate">
                                    Tanggal Laporan
                                </Label>
                                <DateField
                                    id="weeklyReportDate"
                                    className="mt-1"
                                    value={reportDate}
                                    onChange={setReportDate}
                                />
                            </div>
                        </div>

                        <label
                            className={cn(
                                'flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] border px-3.5 py-2.5 text-[13px] font-medium transition-colors',
                                isNil
                                    ? 'border-[var(--accent)] bg-[var(--active)] text-foreground'
                                    : 'border-[var(--border)] bg-[var(--ground)] text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <input
                                type="checkbox"
                                className="size-4 accent-[var(--accent)]"
                                checked={isNil}
                                onChange={(e) => setIsNil(e.target.checked)}
                            />
                            <span>
                                NIHIL — tidak ada kasus Leptospirosis pada
                                minggu ini
                            </span>
                        </label>

                        {!isNil && (
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label>Daftar Kasus Mingguan</Label>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        onClick={addEntry}
                                    >
                                        <Plus
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Tambah Baris
                                    </Button>
                                </div>
                                <div className="overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)]">
                                    <table className="w-full min-w-[880px] text-[12.5px]">
                                        <thead className="border-b border-[var(--border)] bg-[var(--raised)]/60 text-left text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                            <tr>
                                                <th className="w-16 px-2.5 py-2">
                                                    No
                                                </th>
                                                <th className="px-2.5 py-2">
                                                    Nama Penderita
                                                </th>
                                                <th className="w-20 px-2.5 py-2">
                                                    Umur L
                                                </th>
                                                <th className="w-20 px-2.5 py-2">
                                                    Umur P
                                                </th>
                                                <th className="w-20 px-2.5 py-2">
                                                    Jumlah
                                                </th>
                                                <th className="px-2.5 py-2">
                                                    Kondisi Rentan / Risiko *
                                                </th>
                                                <th className="px-2.5 py-2">
                                                    Keterangan
                                                </th>
                                                <th className="w-12 px-2 py-2" />
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[var(--rule)]">
                                            {entries.map((entry, idx) => (
                                                <tr key={idx}>
                                                    <td className="px-2 py-2">
                                                        <Input
                                                            value={entry.no}
                                                            onChange={(e) =>
                                                                updateEntry(
                                                                    idx,
                                                                    'no',
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            inputMode="numeric"
                                                            className="h-8 font-mono tabular-nums"
                                                        />
                                                    </td>
                                                    <td className="px-2 py-2">
                                                        <Input
                                                            value={entry.name}
                                                            onChange={(e) =>
                                                                updateEntry(
                                                                    idx,
                                                                    'name',
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            placeholder="Nama penderita"
                                                            className="h-8"
                                                        />
                                                    </td>
                                                    <td className="px-2 py-2">
                                                        <Input
                                                            value={entry.ageL}
                                                            onChange={(e) =>
                                                                updateEntry(
                                                                    idx,
                                                                    'ageL',
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            inputMode="numeric"
                                                            className="h-8 font-mono tabular-nums"
                                                        />
                                                    </td>
                                                    <td className="px-2 py-2">
                                                        <Input
                                                            value={entry.ageP}
                                                            onChange={(e) =>
                                                                updateEntry(
                                                                    idx,
                                                                    'ageP',
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            inputMode="numeric"
                                                            className="h-8 font-mono tabular-nums"
                                                        />
                                                    </td>
                                                    <td className="px-2 py-2">
                                                        <Input
                                                            value={entry.jumlah}
                                                            onChange={(e) =>
                                                                updateEntry(
                                                                    idx,
                                                                    'jumlah',
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            inputMode="numeric"
                                                            className="h-8 font-mono tabular-nums"
                                                        />
                                                    </td>
                                                    <td className="px-2 py-2">
                                                        <Input
                                                            value={
                                                                entry.riskCondition
                                                            }
                                                            onChange={(e) =>
                                                                updateEntry(
                                                                    idx,
                                                                    'riskCondition',
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            placeholder="Banjir, sawah, kontak tikus..."
                                                            className="h-8"
                                                        />
                                                    </td>
                                                    <td className="px-2 py-2">
                                                        <Input
                                                            value={entry.note}
                                                            onChange={(e) =>
                                                                updateEntry(
                                                                    idx,
                                                                    'note',
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            className="h-8"
                                                        />
                                                    </td>
                                                    <td className="px-2 py-2 text-center">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon-sm"
                                                            disabled={
                                                                entries.length <=
                                                                1
                                                            }
                                                            onClick={() =>
                                                                removeEntry(idx)
                                                            }
                                                            aria-label="Hapus baris"
                                                        >
                                                            <Trash2
                                                                className="size-3.5"
                                                                aria-hidden
                                                            />
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        <div>
                            <Label htmlFor="weeklyRiskNote">
                                Catatan Risiko / Situasi Mingguan
                            </Label>
                            <Textarea
                                id="weeklyRiskNote"
                                className="mt-1"
                                rows={2}
                                placeholder="Ringkasan situasi banjir, populasi tikus, atau kesiapsiagaan minggu ini (opsional)"
                                value={riskNote}
                                onChange={(e) => setRiskNote(e.target.value)}
                            />
                        </div>

                        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--rule)] pt-3">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={pending}
                                onClick={() => submit('DRAFT')}
                            >
                                <Save className="size-3.5" aria-hidden />
                                Simpan Draf
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                disabled={pending}
                                onClick={() => submit('SUBMIT')}
                            >
                                {pending ? (
                                    <Loader2
                                        className="size-3.5 animate-spin"
                                        aria-hidden
                                    />
                                ) : (
                                    <CheckCircle2
                                        className="size-3.5"
                                        aria-hidden
                                    />
                                )}
                                Kirim Laporan
                            </Button>
                        </div>
                    </div>
                </Panel>
            )}

            <Panel>
                <div className="space-y-3 border-b border-[var(--rule)] px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div
                            role="tablist"
                            aria-label="Filter status laporan mingguan"
                            className="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-0.5"
                        >
                            {filterTabs.map((t) => {
                                const active = statusFilter === t.key;
                                return (
                                    <button
                                        key={t.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setStatusFilter(t.key)}
                                        className={cn(
                                            'inline-flex h-8 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-3 text-[12.5px] font-medium transition-colors',
                                            active
                                                ? 'bg-[var(--surface)] text-foreground shadow-2xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        <span>{t.label}</span>
                                        <span className="rounded-full bg-[var(--raised)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-muted-foreground tabular-nums">
                                            {formatNumber(t.count)}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {canInput && !formOpen && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                    resetForm(false);
                                    setFormOpen(true);
                                }}
                            >
                                <Plus className="size-3.5" aria-hidden />
                                Isi Laporan Mingguan
                            </Button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <InputGroup className="h-8 w-full sm:w-72">
                            <InputGroupAddon>
                                <Search className="size-3.5" aria-hidden />
                            </InputGroupAddon>
                            <InputGroupInput
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Cari Puskesmas / minggu / petugas..."
                                aria-label="Cari laporan mingguan"
                            />
                        </InputGroup>
                        <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                            {formatNumber(filteredRows.length)} laporan
                        </span>
                    </div>
                </div>

                {filteredRows.length === 0 ? (
                    <div className="p-6">
                        <Empty>
                            Belum ada laporan mingguan Leptospirosis pada filter
                            ini.
                        </Empty>
                    </div>
                ) : (
                    <DataTable
                        rows={filteredRows}
                        minWidth={860}
                        empty="Belum ada laporan mingguan Leptospirosis."
                        caption="Laporan pemantauan mingguan Leptospirosis (Lampiran 6)"
                        columns={[
                            {
                                key: 'minggu',
                                header: 'Minggu & Puskesmas',
                                cell: (r) => (
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums">
                                                M{r.weekNumber} · {r.year}
                                            </span>
                                            <span className="text-[12.5px] font-medium text-foreground">
                                                {r.institutionName ?? '—'}
                                            </span>
                                        </div>
                                        <p className="text-[11.5px] text-muted-foreground tabular-nums">
                                            {r.reportDate || '—'}
                                            {r.officerName
                                                ? ` · ${r.officerName}`
                                                : ''}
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
                                    <div className="space-y-1">
                                        <span
                                            className={cn(
                                                'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none',
                                                r.isNil
                                                    ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                    : 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                                            )}
                                        >
                                            {r.isNil
                                                ? 'NIHIL'
                                                : `${r.entries.length} kasus`}
                                        </span>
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
                                    const status =
                                        r.status as LeptoWeeklyStatus;
                                    return (
                                        <div className="space-y-0.5">
                                            <StatusText
                                                tone={
                                                    LEPTO_WEEKLY_STATUS_TONE[
                                                        status
                                                    ] ?? 'neutral'
                                                }
                                            >
                                                {LEPTO_WEEKLY_STATUS_LABEL[
                                                    status
                                                ] ?? r.status}
                                            </StatusText>
                                            {r.verifiedAt && (
                                                <p className="text-[11px] text-muted-foreground tabular-nums">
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
                                align: 'right',
                                cell: (r) => (
                                    <div className="space-y-2">
                                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                                            {canExport && (
                                                <Button
                                                    asChild
                                                    variant="ghost"
                                                    size="xs"
                                                >
                                                    <a
                                                        href={`/api/pdf/lepto-weekly/${r.id}`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                    >
                                                        <FileDown
                                                            className="size-3"
                                                            aria-hidden
                                                        />
                                                        PDF
                                                    </a>
                                                </Button>
                                            )}
                                            {canInput &&
                                                r.status !== 'VERIFIED' &&
                                                (canSelectInstitution ||
                                                    r.institutionId ===
                                                        defaultInstitutionId) && (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="xs"
                                                        onClick={() =>
                                                            loadRow(r)
                                                        }
                                                    >
                                                        Ubah
                                                    </Button>
                                                )}
                                            {canVerify &&
                                                r.status !== 'VERIFIED' && (
                                                    <>
                                                        <Button
                                                            type="button"
                                                            size="xs"
                                                            disabled={pending}
                                                            onClick={() =>
                                                                verify(
                                                                    r.id,
                                                                    'VERIFY',
                                                                )
                                                            }
                                                        >
                                                            Verifikasi
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="xs"
                                                            disabled={pending}
                                                            onClick={() => {
                                                                setRejectingId(
                                                                    rejectingId ===
                                                                        r.id
                                                                        ? null
                                                                        : r.id,
                                                                );
                                                                setRejectNotes(
                                                                    '',
                                                                );
                                                            }}
                                                        >
                                                            <XCircle
                                                                className="size-3"
                                                                aria-hidden
                                                            />
                                                            Kembalikan
                                                        </Button>
                                                    </>
                                                )}
                                        </div>
                                        {canVerify && rejectingId === r.id && (
                                            <div className="ml-auto max-w-[260px] space-y-1.5 text-left">
                                                <Textarea
                                                    rows={2}
                                                    placeholder="Alasan pengembalian..."
                                                    value={rejectNotes}
                                                    onChange={(e) =>
                                                        setRejectNotes(
                                                            e.target.value,
                                                        )
                                                    }
                                                />
                                                <Button
                                                    type="button"
                                                    variant="destructive"
                                                    size="xs"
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
                )}
            </Panel>
        </div>
    );
}
