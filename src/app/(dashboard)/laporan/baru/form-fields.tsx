'use client';

import {
    CheckCircle2,
    Circle,
    Clock,
    Lock,
    Paperclip,
    ShieldCheck,
} from 'lucide-react';
import type { HTMLAttributes, ReactElement, ReactNode } from 'react';
import {
    type Control,
    Controller,
    type UseFormRegisterReturn,
} from 'react-hook-form';
import type { z } from 'zod';
import { Panel } from '@/components/shell/page';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { createReportSchema } from '@/lib/domain/form-contracts';
import { cn } from '@/lib/utils';

export type FormValues = z.input<typeof createReportSchema>;

export type KelurahanOption = {
    id?: string;
    name: string;
    kecamatan: string;
    kota: string;
    provinsi: string;
    rtCountsByRw?: number[] | null;
};

export type HospitalOption = {
    id: string;
    name: string;
    city: string | null;
};

export type PuskesmasOption = {
    id: string;
    name: string;
    city?: string | null;
    kelurahanList?: string[] | null;
};

export const NATIVE_SELECT_CLS =
    'h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 text-base text-foreground transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 disabled:cursor-not-allowed disabled:bg-[var(--raised)]/60 disabled:text-muted-foreground sm:text-[13.5px]';

export const READONLY_INPUT_CLS =
    'cursor-default bg-[var(--raised)]/70 text-muted-foreground focus-visible:border-[var(--control)] focus-visible:ring-[var(--control)]/30';

export function SubBlockHeader({
    title,
    aside,
    className,
}: {
    title: string;
    aside?: ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-5',
                className,
            )}
        >
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                {title}
            </h3>
            {aside}
        </div>
    );
}

export const CASE_TYPES: {
    value: FormValues['caseType'];
    label: string;
    badge: string;
    hint: string;
    tone: 'warn' | 'bad' | 'info';
}[] = [
    {
        value: 'DENGUE',
        label: 'DBD (DHF / Demam Berdarah Dengue)',
        badge: 'Terkonfirmasi',
        hint: 'Demam Berdarah Dengue (DHF Grade I–II) dengan kebocoran plasma / trombositopenia (<100.000)',
        tone: 'warn',
    },
    {
        value: 'SUSPECTED_DENGUE',
        label: 'DD (Demam Dengue / Suspek)',
        badge: 'Observasi',
        hint: 'Demam Dengue tanpa tanda kebocoran plasma / kasus suspek observasi',
        tone: 'info',
    },
    {
        value: 'DSS',
        label: 'DSS (Dengue Shock Syndrome)',
        badge: 'Kritis',
        hint: 'Sindrom Syok Dengue (DHF Grade III–IV) dengan kegagalan sirkulasi darah / hipotensi',
        tone: 'bad',
    },
];

export const LAB_RESULT_OPTIONS = [
    { value: 'TIDAK_DIPERIKSA', label: 'Tidak diperiksa' },
    { value: 'POSITIF', label: 'Positif (+)' },
    { value: 'NEGATIF', label: 'Negatif (-)' },
] as const;

export type ChecklistItem = {
    key: string;
    label: string;
    done: boolean;
    sectionId: string;
};

export function StepNavigator({
    steps,
    className,
}: {
    steps: { id: string; num: number; label: string; done: boolean }[];
    className?: string;
}) {
    const scrollTo = (id: string) => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    return (
        <nav
            aria-label="Navigasi bagian formulir"
            className={cn(
                'grid grid-cols-2 gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-2 shadow-2xs sm:grid-cols-3 xl:grid-cols-5',
                className,
            )}
        >
            {steps.map((s) => (
                <button
                    key={s.id}
                    type="button"
                    onClick={() => scrollTo(s.id)}
                    className={cn(
                        'flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors',
                        s.done
                            ? 'bg-[var(--pill-positive-bg)]/55 text-foreground hover:bg-[var(--pill-positive-bg)]'
                            : 'bg-[var(--ground)]/60 text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                    )}
                >
                    <span
                        className={cn(
                            'grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums',
                            s.done
                                ? 'bg-[var(--positive)] text-white'
                                : 'border border-[var(--border)] bg-[var(--surface)] text-foreground',
                        )}
                    >
                        {s.done ? '✓' : s.num}
                    </span>
                    <span className="truncate text-[12px] font-medium">
                        {s.label}
                    </span>
                </button>
            ))}
        </nav>
    );
}

export function SummarySidebar({
    checklist,
    pct,
    stagedCount,
    patientName,
    kelurahan,
    caseType,
    sourceType,
    facilityLabel,
}: {
    checklist: { items: ChecklistItem[]; completed: number; total: number };
    pct: number;
    stagedCount: number;
    patientName?: string;
    kelurahan?: string;
    caseType?: FormValues['caseType'];
    sourceType?: 'RS' | 'PUSKESMAS_POLI';
    facilityLabel?: string | null;
}) {
    const scrollTo = (id: string) => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const activeCase = CASE_TYPES.find((c) => c.value === caseType);

    return (
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            <Panel
                padded
                title="Ringkasan & Kelengkapan"
                subtitle="Pratinjau cepat sebelum dikirim"
            >
                <div className="space-y-4">
                    {/* Live Mini Dossier */}
                    <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--ground)]/70 p-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                                {facilityLabel?.trim()
                                    ? facilityLabel
                                    : sourceType === 'PUSKESMAS_POLI'
                                      ? 'Poli / IGD Puskesmas'
                                      : 'KDRS Rumah Sakit'}
                            </span>
                            {activeCase && (
                                <span
                                    className={cn(
                                        'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                        activeCase.tone === 'bad'
                                            ? 'bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]'
                                            : activeCase.tone === 'warn'
                                              ? 'bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]'
                                              : 'bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]',
                                    )}
                                >
                                    {activeCase.label}
                                </span>
                            )}
                        </div>
                        <p className="truncate text-[13.5px] font-semibold text-foreground">
                            {patientName?.trim()
                                ? patientName
                                : 'Nama pasien belum diisi'}
                        </p>
                        <p className="truncate text-[11.5px] text-muted-foreground">
                            {kelurahan?.trim()
                                ? `Kel. ${kelurahan}`
                                : 'Kelurahan domisili belum ditentukan'}
                        </p>
                    </div>

                    {/* Progress */}
                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[12px]">
                            <span className="font-medium text-foreground">
                                Kelengkapan Data Wajib
                            </span>
                            <span className="font-mono font-semibold text-[var(--accent)] tabular-nums">
                                {pct}%
                            </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                            <div
                                className={cn(
                                    'h-full transition-all duration-300',
                                    pct === 100
                                        ? 'bg-[var(--positive)]'
                                        : 'bg-[var(--accent)]',
                                )}
                                style={{ width: `${pct}%` }}
                            />
                        </div>
                    </div>

                    {/* Checklist */}
                    <ul className="space-y-1.5">
                        {checklist.items.map((item) => (
                            <li key={item.key}>
                                <button
                                    type="button"
                                    onClick={() => scrollTo(item.sectionId)}
                                    className={cn(
                                        'flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12.5px] transition-colors hover:bg-[var(--raised)]',
                                        item.done
                                            ? 'text-foreground'
                                            : 'text-muted-foreground',
                                    )}
                                >
                                    {item.done ? (
                                        <CheckCircle2
                                            className="size-3.5 shrink-0 text-[var(--positive)]"
                                            aria-hidden
                                        />
                                    ) : (
                                        <Circle
                                            className="size-3.5 shrink-0 text-muted-foreground/45"
                                            aria-hidden
                                        />
                                    )}
                                    <span className="truncate">
                                        {item.label}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>

                    {/* Staged Attachment Pill */}
                    <button
                        type="button"
                        onClick={() => scrollTo('sec-lampiran')}
                        className="flex w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--raised)]/40 px-3 py-2 text-[12px] transition-colors hover:bg-[var(--raised)]"
                    >
                        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                            <Paperclip
                                className="size-3.5 text-[var(--accent)]"
                                aria-hidden
                            />
                            Lampiran Berkas
                        </span>
                        <span className="font-mono text-[11.5px] text-muted-foreground tabular-nums">
                            {stagedCount > 0
                                ? `${stagedCount} berkas siap`
                                : 'Opsional'}
                        </span>
                    </button>

                    {/* SLA Protocol Callout */}
                    <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--raised)]/35 p-3 text-[12px]">
                        <div className="flex items-center gap-2 font-semibold text-foreground">
                            <Clock
                                className="size-3.5 text-[var(--accent)]"
                                aria-hidden
                            />
                            <span>Target Respon SLA 24 Jam</span>
                        </div>
                        <p className="leading-relaxed text-muted-foreground">
                            Puskesmas wilayah menerima penugasan otomatis dan
                            wajib memverifikasi serta memulai PE dalam 24 jam.
                        </p>
                    </div>

                    <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                        <ShieldCheck
                            className="size-4 shrink-0 text-[var(--positive)]"
                            aria-hidden
                        />
                        <span>
                            NIK, alamat & telepon dienkripsi AES-256-GCM sebelum
                            disimpan.
                        </span>
                    </div>
                </div>
            </Panel>
        </aside>
    );
}

export function Field({
    label,
    placeholder,
    error,
    hint,
    reg,
    required = false,
    readOnly = false,
    locked = false,
    type = 'text',
    inputMode,
    autoComplete,
    spellCheck,
    badge,
    min,
    max,
    step,
    suffix,
    className,
}: {
    label: string;
    placeholder?: string;
    error?: string;
    hint?: string;
    reg: UseFormRegisterReturn;
    required?: boolean;
    readOnly?: boolean;
    locked?: boolean;
    type?: string;
    inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
    autoComplete?: string;
    spellCheck?: boolean;
    badge?: ReactNode;
    min?: number;
    max?: number;
    step?: string;
    suffix?: string;
    className?: string;
}) {
    const invalid = Boolean(error);
    const id = `f-${reg.name}`;
    const hintId = hint ? `${id}-hint` : undefined;
    const errId = invalid ? `${id}-err` : undefined;
    const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;

    return (
        <div className={cn('min-w-0 space-y-1.5', className)}>
            <div className="flex min-h-5 items-center justify-between gap-2">
                <Label
                    htmlFor={id}
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-foreground"
                >
                    <span>
                        {label}
                        {required && (
                            <span
                                className="ml-0.5 text-[var(--negative)]"
                                aria-hidden="true"
                            >
                                *
                            </span>
                        )}
                    </span>
                    {locked && (
                        <Lock
                            className="size-3 shrink-0 text-muted-foreground"
                            aria-hidden
                        />
                    )}
                </Label>
                {badge}
            </div>
            {hint && (
                <p
                    id={hintId}
                    className="text-[11.5px] leading-snug text-muted-foreground"
                >
                    {hint}
                </p>
            )}
            <div className="relative">
                <Input
                    id={id}
                    type={type}
                    inputMode={inputMode}
                    autoComplete={autoComplete}
                    spellCheck={spellCheck}
                    min={min}
                    max={max}
                    step={step}
                    placeholder={placeholder}
                    required={required}
                    readOnly={readOnly}
                    aria-readonly={readOnly || undefined}
                    aria-invalid={invalid ? true : undefined}
                    aria-describedby={describedBy}
                    {...reg}
                    className={cn(
                        suffix && 'pr-14',
                        readOnly && READONLY_INPUT_CLS,
                        invalid &&
                            'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                    )}
                />
                {suffix && (
                    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[11.5px] font-medium text-muted-foreground">
                        {suffix}
                    </span>
                )}
            </div>
            {error && (
                <p
                    id={errId}
                    role="alert"
                    className="text-[12px] leading-snug font-medium text-[var(--negative)]"
                >
                    {error}
                </p>
            )}
        </div>
    );
}

export function ControllerField({
    name,
    label,
    required = false,
    hint,
    error,
    control,
    render,
    className,
}: {
    name: keyof FormValues;
    label?: string;
    required?: boolean;
    hint?: string;
    error?: string;
    control: Control<FormValues>;
    render: (props: {
        id: string;
        value: unknown;
        onChange: (value: unknown) => void;
        invalid: boolean;
        describedBy?: string;
    }) => ReactElement;
    className?: string;
}) {
    const invalid = Boolean(error);
    const id = `f-${String(name)}`;
    const hintId = hint ? `${id}-hint` : undefined;
    const errId = invalid ? `${id}-err` : undefined;
    const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;

    return (
        <div className={cn('min-w-0 space-y-1.5', className)}>
            {label && (
                <div className="flex min-h-5 items-center justify-between gap-2">
                    <Label
                        htmlFor={id}
                        className="text-[12.5px] font-medium text-foreground"
                    >
                        {label}
                        {required && (
                            <span
                                className="ml-0.5 text-[var(--negative)]"
                                aria-hidden="true"
                            >
                                *
                            </span>
                        )}
                    </Label>
                </div>
            )}
            {hint && (
                <p
                    id={hintId}
                    className="text-[11.5px] leading-snug text-muted-foreground"
                >
                    {hint}
                </p>
            )}
            <Controller
                name={name}
                control={control}
                render={({ field }) =>
                    render({
                        id,
                        value: field.value,
                        onChange: field.onChange,
                        invalid,
                        describedBy,
                    })
                }
            />
            {error && (
                <p
                    id={errId}
                    role="alert"
                    className="text-[12px] leading-snug font-medium text-[var(--negative)]"
                >
                    {error}
                </p>
            )}
        </div>
    );
}
