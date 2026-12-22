'use client';

import {
    CalendarDays,
    CheckCircle2,
    FileDown,
    ListPlus,
    Loader2,
    Plus,
    RotateCcw,
    Save,
    Search,
    StickyNote,
    Trash2,
    X,
    XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
    FormSection,
    FormSummaryPanel,
} from '@/components/forms/step-navigator';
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

    const [formOpen, setFormOpen] = useState(false);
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

    const filledEntries = entries.filter(
        (e) =>
            e.name.trim().length > 0 ||
            e.riskCondition.trim().length > 0 ||
            e.jumlah.trim().length > 0,
    ).length;

    const formChecklist = [
        {
            key: 'periode',
            label: canSelectInstitution
                ? 'Puskesmas & periode minggu'
                : 'Periode minggu',
            done:
                (!canSelectInstitution || Boolean(institutionId)) &&
                Boolean(year) &&
                Boolean(weekNumber),
            sectionId: 'sec-periode',
        },
        {
            key: 'isi',
            label: isNil ? 'Ditandai NIHIL' : 'Daftar kasus terisi',
            done: isNil || filledEntries > 0,
            sectionId: 'sec-kasus',
        },
        {
            key: 'catatan',
            label: 'Catatan risiko mingguan',
            done: riskNote.trim().length > 0,
            sectionId: 'sec-catatan',
            optional: true,
        },
    ];

    return (
        <div className="space-y-5">
            {canInput && formOpen && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
                    <div className="min-w-0 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                                <h2 className="text-[15px] leading-snug font-semibold tracking-[-0.01em] text-foreground">
                                    {editingId
                                        ? `Ubah laporan minggu M${weekNumber}/${year}`
                                        : `Isi laporan minggu M${weekNumber}/${year}`}
                                </h2>
                                <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                                    Catat kasus minggu ini atau tandai NIHIL,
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
                                        Batalkan ubah
                                    </>
                                ) : (
                                    <>
                                        <X className="size-3.5" aria-hidden />
                                        Tutup
                                    </>
                                )}
                            </Button>
                        </div>

                        {error && (
                            <div
                                role="alert"
                                className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-3.5 py-2.5 text-[12.5px] text-[var(--pill-negative-ink)]"
                            >
                                {error}
                            </div>
                        )}

                        <FormSection
                            id="sec-periode"
                            title="Periode & fasyankes"
                            icon={
                                <CalendarDays
                                    className="size-4"
                                    aria-hidden
                                />
                            }
                        >
                            <div className="grid gap-3 sm:grid-cols-2">
                                {canSelectInstitution ? (
                                    <div className="sm:col-span-2">
                                        <Label htmlFor="weeklyInstitution">
                                            Puskesmas
                                            <span
                                                aria-hidden
                                                className="ml-1 text-[var(--negative)]"
                                            >
                                                *
                                            </span>
                                        </Label>
                                        <Select
                                            value={institutionId || undefined}
                                            onValueChange={setInstitutionId}
                                        >
                                            <SelectTrigger
                                                id="weeklyInstitution"
                                                className="mt-1.5 w-full"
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
                                    <div className="sm:col-span-2">
                                        <Label>Puskesmas</Label>
                                        <Input
                                            className="mt-1.5"
                                            value="Puskesmas Anda"
                                            disabled
                                        />
                                    </div>
                                )}
                                <div>
                                    <Label htmlFor="weeklyYear">Tahun</Label>
                                    <Input
                                        id="weeklyYear"
                                        className="mt-1.5 font-mono tabular-nums"
                                        type="number"
                                        min={2000}
                                        max={2100}
                                        value={year}
                                        onChange={(e) =>
                                            setYear(e.target.value)
                                        }
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="weeklyNumber">
                                        Minggu ke-
                                    </Label>
                                    <Input
                                        id="weeklyNumber"
                                        className="mt-1.5 font-mono tabular-nums"
                                        type="number"
                                        min={1}
                                        max={53}
                                        value={weekNumber}
                                        onChange={(e) =>
                                            setWeekNumber(e.target.value)
                                        }
                                    />
                                </div>
                                <div className="sm:col-span-2">
                                    <Label htmlFor="weeklyReportDate">
                                        Tanggal laporan
                                    </Label>
                                    <DateField
                                        id="weeklyReportDate"
                                        className="mt-1.5"
                                        value={reportDate}
                                        onChange={setReportDate}
                                    />
                                </div>
                            </div>
                        </FormSection>

                        <FormSection
                            id="sec-kasus"
                            title={
                                isNil
                                    ? 'Nihil kasus'
                                    : `Daftar kasus (${entries.length} baris)`
                            }
                            hint={
                                isNil
                                    ? undefined
                                    : 'Satu kartu per penderita. Kosongkan nama bila belum diketahui.'
                            }
                            icon={<ListPlus className="size-4" aria-hidden />}
                            aside={
                                !isNil ? (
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
                                        Tambah
                                    </Button>
                                ) : undefined
                            }
                        >
                            <label
                                className={cn(
                                    'flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-control)] border px-3.5 py-2.5 text-[12.5px] font-medium transition-colors',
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
                                    NIHIL — tidak ada kasus leptospirosis pada
                                    minggu ini
                                </span>
                            </label>

                            {!isNil && (
                                <div className="space-y-3">
                                    {entries.map((entry, idx) => (
                                        <fieldset
                                            key={idx}
                                            className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3"
                                        >
                                            <legend className="sr-only">
                                                Kasus ke-{idx + 1}
                                            </legend>
                                            <div className="mb-2.5 flex items-center justify-between gap-2">
                                                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                                                    Kasus{' '}
                                                    {entry.no || idx + 1}
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    disabled={
                                                        entries.length <= 1
                                                    }
                                                    onClick={() =>
                                                        removeEntry(idx)
                                                    }
                                                    aria-label={`Hapus kasus ke-${idx + 1}`}
                                                >
                                                    <Trash2
                                                        className="size-3.5"
                                                        aria-hidden
                                                    />
                                                </Button>
                                            </div>
                                            <div className="grid gap-2.5 sm:grid-cols-6">
                                                <div className="sm:col-span-4">
                                                    <Label
                                                        htmlFor={`entry-name-${idx}`}
                                                        className="text-[11.5px]"
                                                    >
                                                        Nama penderita
                                                    </Label>
                                                    <Input
                                                        id={`entry-name-${idx}`}
                                                        value={entry.name}
                                                        onChange={(e) =>
                                                            updateEntry(
                                                                idx,
                                                                'name',
                                                                e.target.value,
                                                            )
                                                        }
                                                        placeholder="Nama penderita"
                                                        className="mt-1"
                                                    />
                                                </div>
                                                <div className="sm:col-span-2">
                                                    <Label
                                                        htmlFor={`entry-risk-${idx}`}
                                                        className="text-[11.5px]"
                                                    >
                                                        Kondisi rentan
                                                    </Label>
                                                    <Input
                                                        id={`entry-risk-${idx}`}
                                                        value={
                                                            entry.riskCondition
                                                        }
                                                        onChange={(e) =>
                                                            updateEntry(
                                                                idx,
                                                                'riskCondition',
                                                                e.target.value,
                                                            )
                                                        }
                                                        placeholder="Banjir, sawah, tikus"
                                                        className="mt-1"
                                                    />
                                                </div>
                                                <div className="sm:col-span-1">
                                                    <Label
                                                        htmlFor={`entry-agel-${idx}`}
                                                        className="text-[11.5px]"
                                                    >
                                                        Umur L
                                                    </Label>
                                                    <Input
                                                        id={`entry-agel-${idx}`}
                                                        value={entry.ageL}
                                                        onChange={(e) =>
                                                            updateEntry(
                                                                idx,
                                                                'ageL',
                                                                e.target.value,
                                                            )
                                                        }
                                                        inputMode="numeric"
                                                        className="mt-1 font-mono tabular-nums"
                                                    />
                                                </div>
                                                <div className="sm:col-span-1">
                                                    <Label
                                                        htmlFor={`entry-agep-${idx}`}
                                                        className="text-[11.5px]"
                                                    >
                                                        Umur P
                                                    </Label>
                                                    <Input
                                                        id={`entry-agep-${idx}`}
                                                        value={entry.ageP}
                                                        onChange={(e) =>
                                                            updateEntry(
                                                                idx,
                                                                'ageP',
                                                                e.target.value,
                                                            )
                                                        }
                                                        inputMode="numeric"
                                                        className="mt-1 font-mono tabular-nums"
                                                    />
                                                </div>
                                                <div className="sm:col-span-1">
                                                    <Label
                                                        htmlFor={`entry-jumlah-${idx}`}
                                                        className="text-[11.5px]"
                                                    >
                                                        Jumlah
                                                    </Label>
                                                    <Input
                                                        id={`entry-jumlah-${idx}`}
                                                        value={entry.jumlah}
                                                        onChange={(e) =>
                                                            updateEntry(
                                                                idx,
                                                                'jumlah',
                                                                e.target.value,
                                                            )
                                                        }
                                                        inputMode="numeric"
                                                        className="mt-1 font-mono tabular-nums"
                                                    />
                                                </div>
                                                <div className="sm:col-span-3">
                                                    <Label
                                                        htmlFor={`entry-note-${idx}`}
                                                        className="text-[11.5px]"
                                                    >
                                                        Keterangan
                                                    </Label>
                                                    <Input
                                                        id={`entry-note-${idx}`}
                                                        value={entry.note}
                                                        onChange={(e) =>
                                                            updateEntry(
                                                                idx,
                                                                'note',
                                                                e.target.value,
                                                            )
                                                        }
                                                        className="mt-1"
                                                    />
                                                </div>
                                            </div>
                                        </fieldset>
                                    ))}
                                </div>
                            )}
                        </FormSection>

                        <FormSection
                            id="sec-catatan"
                            title="Catatan risiko mingguan"
                            hint="Opsional — situasi banjir, populasi tikus, atau kesiapsiagaan."
                            icon={
                                <StickyNote className="size-4" aria-hidden />
                            }
                        >
                            <Textarea
                                id="weeklyRiskNote"
                                rows={3}
                                placeholder="Ringkasan situasi banjir, populasi tikus, atau kesiapsiagaan minggu ini"
                                value={riskNote}
                                onChange={(e) => setRiskNote(e.target.value)}
                                aria-label="Catatan risiko mingguan"
                            />
                        </FormSection>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={pending}
                                onClick={() => submit('DRAFT')}
                            >
                                <Save className="size-3.5" aria-hidden />
                                Simpan draf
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
                                Kirim laporan
                            </Button>
                        </div>
                    </div>

                    <FormSummaryPanel
                        title="Ringkasan kiriman"
                        subtitle="Minggu yang sedang diisi"
                        headline={
                            canSelectInstitution
                                ? (puskesmasOptions.find(
                                      (p) => p.id === institutionId,
                                  )?.name ?? null)
                                : 'Puskesmas Anda'
                        }
                        emptyHeadline="Puskesmas belum dipilih"
                        subheadline={`Minggu M${weekNumber || '–'} · ${year || '–'}`}
                        badge={isNil ? 'NIHIL' : `${filledEntries} kasus`}
                        badgeTone={isNil ? 'positive' : 'info'}
                        checklist={formChecklist}
                        extra={
                            <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--raised)]/35 p-3 text-[12px]">
                                <div className="flex items-center gap-2 font-semibold text-foreground">
                                    <CheckCircle2
                                        className="size-3.5 text-[var(--accent)]"
                                        aria-hidden
                                    />
                                    <span>Alur verifikasi</span>
                                </div>
                                <p className="leading-relaxed text-muted-foreground">
                                    Laporan terkirim masuk antrean Dinkes.
                                    Setelah diverifikasi, laporan terkunci dan
                                    tidak dapat diubah Puskesmas.
                                </p>
                            </div>
                        }
                    />
                </div>
            )}

            <Panel>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4">
                    <div
                        role="tablist"
                        aria-label="Filter status laporan mingguan"
                        className="-mb-px flex flex-wrap items-center gap-1"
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
                                        'inline-flex h-10 items-center gap-1.5 border-b-2 px-3 text-[12.5px] font-medium transition-colors',
                                        active
                                            ? 'border-[var(--accent)] text-foreground'
                                            : 'border-transparent text-muted-foreground hover:text-foreground',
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
                            className="my-1.5"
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

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--ground)]/35 px-4 py-2.5">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <InputGroup className="h-9 w-full max-w-md bg-[var(--surface)]">
                            <InputGroupAddon>
                                <Search className="size-3.5" aria-hidden />
                            </InputGroupAddon>
                            <InputGroupInput
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Cari puskesmas, minggu, petugas…"
                                aria-label="Cari laporan mingguan"
                            />
                        </InputGroup>
                        {(searchQuery.trim() !== '' ||
                            statusFilter !== 'ALL') && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                    setSearchQuery('');
                                    setStatusFilter('ALL');
                                }}
                            >
                                <RotateCcw className="size-3.5" aria-hidden />
                                Reset Filter
                            </Button>
                        )}
                    </div>
                    <span className="font-mono text-[12px] text-muted-foreground tabular-nums">
                        {formatNumber(filteredRows.length)} laporan
                    </span>
                </div>

                {filteredRows.length === 0 ? (
                    <div className="p-8">
                        <Empty>
                            <div className="space-y-3">
                                <p>
                                    {rows.length === 0
                                        ? 'Belum ada laporan mingguan Leptospirosis yang tercatat.'
                                        : 'Tidak ada laporan mingguan yang cocok dengan filter aktif.'}
                                </p>
                                {rows.length === 0 && canInput ? (
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => {
                                            resetForm(false);
                                            setFormOpen(true);
                                        }}
                                    >
                                        <Plus
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Isi Laporan Mingguan
                                    </Button>
                                ) : rows.length > 0 ? (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                            setSearchQuery('');
                                            setStatusFilter('ALL');
                                        }}
                                    >
                                        <RotateCcw
                                            className="size-3.5"
                                            aria-hidden
                                        />
                                        Reset Filter
                                    </Button>
                                ) : null}
                            </div>
                        </Empty>
                    </div>
                ) : (
                    <ul className="divide-y divide-[var(--rule)]">
                        {filteredRows.map((r) => {
                            const status = r.status as LeptoWeeklyStatus;
                            const canEditThis =
                                canInput &&
                                r.status !== 'VERIFIED' &&
                                (canSelectInstitution ||
                                    r.institutionId === defaultInstitutionId);
                            return (
                                <li
                                    key={r.id}
                                    className="transition-colors hover:bg-[var(--raised)]/25"
                                >
                                    <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
                                        <div className="flex min-w-0 items-start gap-3">
                                            <div className="grid w-14 shrink-0 place-items-center rounded-lg border border-[var(--border)] bg-[var(--raised)] px-1.5 py-1.5">
                                                <span className="font-mono text-[13px] leading-none font-semibold text-foreground tabular-nums">
                                                    M{r.weekNumber}
                                                </span>
                                                <span className="mt-0.5 font-mono text-[10.5px] leading-none text-muted-foreground tabular-nums">
                                                    {r.year}
                                                </span>
                                            </div>
                                            <div className="min-w-0 space-y-1">
                                                <p className="truncate text-[13.5px] font-semibold text-foreground">
                                                    {r.institutionName ?? '—'}
                                                </p>
                                                <p className="text-[11.5px] text-muted-foreground tabular-nums">
                                                    {r.reportDate || '—'}
                                                    {r.officerName
                                                        ? ` · ${r.officerName}`
                                                        : ''}
                                                </p>
                                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] leading-none font-medium',
                                                            r.isNil
                                                                ? 'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]'
                                                                : 'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
                                                        )}
                                                    >
                                                        {r.isNil
                                                            ? 'NIHIL'
                                                            : `${r.entries.length} kasus`}
                                                    </span>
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
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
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
                                            {canEditThis && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="xs"
                                                    onClick={() => loadRow(r)}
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
                                    </div>

                                    {(r.riskNote ||
                                        r.rejectionReason ||
                                        r.verifiedAt ||
                                        (rejectingId === r.id &&
                                            canVerify)) && (
                                        <div className="space-y-2 border-t border-[var(--rule)] bg-[var(--ground)]/45 px-4 py-2.5">
                                            {r.riskNote && (
                                                <p className="text-[12px] leading-relaxed text-muted-foreground">
                                                    {r.riskNote}
                                                </p>
                                            )}
                                            {r.verifiedAt && (
                                                <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                                    Diverifikasi {r.verifiedAt}
                                                </p>
                                            )}
                                            {r.rejectionReason && (
                                                <p className="text-[12px] leading-relaxed text-[var(--negative)]">
                                                    Dikembalikan:{' '}
                                                    {r.rejectionReason}
                                                </p>
                                            )}
                                            {rejectingId === r.id &&
                                                canVerify && (
                                                    <div className="space-y-2">
                                                        <Textarea
                                                            rows={2}
                                                            placeholder="Alasan pengembalian…"
                                                            value={rejectNotes}
                                                            onChange={(e) =>
                                                                setRejectNotes(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            aria-label="Alasan pengembalian"
                                                        />
                                                        <div className="flex justify-end">
                                                            <Button
                                                                type="button"
                                                                variant="destructive"
                                                                size="xs"
                                                                disabled={
                                                                    pending
                                                                }
                                                                onClick={() =>
                                                                    verify(
                                                                        r.id,
                                                                        'REJECT',
                                                                    )
                                                                }
                                                            >
                                                                Kirim
                                                                pengembalian
                                                            </Button>
                                                        </div>
                                                    </div>
                                                )}
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </Panel>
        </div>
    );
}
