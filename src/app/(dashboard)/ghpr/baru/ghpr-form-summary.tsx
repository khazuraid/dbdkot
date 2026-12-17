'use client';

import {
    CalendarClock,
    CheckCircle2,
    Circle,
    ShieldAlert,
} from 'lucide-react';
import { Panel } from '@/components/shell/page';
import { Badge } from '@/components/ui/badge';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import {
    formatGhprExposureLabel,
    generateVarScheduleSlots,
    GHPR_DOSE_DAY_DISPLAY,
    type GhprClinicalGuidance,
    type GhprExposureCategory,
    type GhprVarRegimen,
} from '@/lib/domain/ghpr-labels';
import { cn } from '@/lib/utils';

export type ChecklistItem = {
    key: string;
    label: string;
    done: boolean;
    sectionId: string;
};

export function GhprFormSummary({
    actorInstitutionName,
    exposureCategory,
    isHighRiskWound = false,
    patientName,
    patientGender,
    computedAge,
    kelurahan,
    checklist,
    guidance,
    varRegimen,
    scheduledSlots,
    onJumpSection,
}: {
    actorInstitutionName: string;
    exposureCategory: GhprExposureCategory;
    isHighRiskWound?: boolean;
    patientName: string;
    patientGender: 'L' | 'P';
    computedAge: number | null;
    kelurahan: string;
    checklist: {
        items: ChecklistItem[];
        pct: number;
    };
    guidance: GhprClinicalGuidance;
    varRegimen: GhprVarRegimen;
    scheduledSlots: ReturnType<typeof generateVarScheduleSlots>;
    onJumpSection: (id: string) => void;
}) {
    return (
        <aside className="lg:sticky lg:top-4 lg:self-start">
            <Panel
                padded
                title="Ringkasan Kasus"
                subtitle="Pratinjau & panduan tatalaksana"
            >
                <div className="divide-y divide-[var(--rule)]">
                    {/* Bagian 1: Identitas Mini + Progress + Checklist */}
                    <div className="space-y-3.5 pb-4">
                        <div className="space-y-1 rounded-lg border border-[var(--border)] bg-[var(--ground)]/70 p-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                                    {actorInstitutionName}
                                </span>
                                <Badge
                                    variant={
                                        exposureCategory === 'KATEGORI_3'
                                            ? 'destructive'
                                            : 'outline'
                                    }
                                    className="shrink-0 text-[10px]"
                                >
                                    {formatGhprExposureLabel(
                                        exposureCategory,
                                        isHighRiskWound,
                                    )}
                                </Badge>
                            </div>
                            <p className="truncate text-[13.5px] font-semibold text-foreground">
                                {patientName.trim() ||
                                    'Nama pasien belum diisi'}
                            </p>
                            <p className="truncate text-[11.5px] text-muted-foreground">
                                {patientGender}
                                {computedAge !== null
                                    ? ` · ${computedAge} th`
                                    : ''}
                                {kelurahan.trim()
                                    ? ` · Kel. ${kelurahan}`
                                    : ''}
                            </p>
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[12px]">
                                <span className="font-medium text-foreground">
                                    Kelengkapan Data Wajib
                                </span>
                                <span className="font-mono font-semibold tabular-nums text-[var(--accent)]">
                                    {checklist.pct}%
                                </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--raised)]">
                                <div
                                    className={cn(
                                        'h-full transition-all duration-300',
                                        checklist.pct === 100
                                            ? 'bg-[var(--positive)]'
                                            : 'bg-[var(--accent)]',
                                    )}
                                    style={{ width: `${checklist.pct}%` }}
                                />
                            </div>
                        </div>

                        <ul className="space-y-1">
                            {checklist.items.map((item) => (
                                <li key={item.key}>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            onJumpSection(item.sectionId)
                                        }
                                        className={cn(
                                            'flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12px] transition-colors hover:bg-[var(--raised)]',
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
                    </div>

                    {/* Bagian 2: Panduan Klinis Kemenkes */}
                    <div className="py-4">
                        <div
                            className={cn(
                                'rounded-lg border p-3 text-[12px]',
                                guidance.sarIndicated
                                    ? 'border-rose-500/40 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                                    : 'border-[var(--border)] bg-[var(--raised)]/40 text-foreground',
                            )}
                        >
                            <div className="flex items-center gap-1.5 font-semibold">
                                {guidance.sarIndicated ? (
                                    <ShieldAlert
                                        className="size-4 shrink-0 text-rose-600"
                                        aria-hidden
                                    />
                                ) : (
                                    <CheckCircle2
                                        className="size-4 shrink-0 text-[var(--accent)]"
                                        aria-hidden
                                    />
                                )}
                                <span>
                                    Panduan Kemenkes: {guidance.headline}
                                </span>
                            </div>
                            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11.5px] opacity-90">
                                {guidance.rationale.map((r) => (
                                    <li key={r}>{r}</li>
                                ))}
                            </ul>
                        </div>
                    </div>

                    {/* Bagian 3: Jadwal VAR Aktif */}
                    <div className="space-y-2 pt-4">
                        <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-foreground">
                            <CalendarClock
                                className="size-4 text-[var(--accent)]"
                                aria-hidden
                            />
                            <span>Jadwal VAR ({varRegimen})</span>
                        </div>
                        {scheduledSlots.length === 0 ? (
                            <p className="text-[12px] text-muted-foreground">
                                VAR tidak dijadwalkan pada pilihan saat ini.
                            </p>
                        ) : (
                            <ul className="space-y-1.5 text-[12px]">
                                {scheduledSlots.map((slot) => (
                                    <li
                                        key={slot.dayLabel}
                                        className="flex items-center justify-between gap-2"
                                    >
                                        <span className="text-muted-foreground">
                                            {
                                                GHPR_DOSE_DAY_DISPLAY[
                                                    slot.dayLabel
                                                ]
                                            }{' '}
                                            ({slot.doseCount}x)
                                        </span>
                                        <span className="font-mono font-semibold text-foreground">
                                            {slot.scheduledDate
                                                ? toDateIsoJakarta(
                                                      slot.scheduledDate,
                                                  )
                                                : '—'}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            </Panel>
        </aside>
    );
}
